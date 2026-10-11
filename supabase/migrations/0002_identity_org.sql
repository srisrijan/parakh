-- =====================================================================
-- Nikash — 0002: identity, institutions, courses, enrollment
-- =====================================================================

create table public.institutions (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  slug         text not null unique,
  timezone     text not null default 'Asia/Kolkata',
  settings     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- One row per auth.users row. Created by the handle_new_user trigger below.
create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  institution_id  uuid references public.institutions(id) on delete set null,
  role            public.user_role not null default 'student',
  full_name       text,
  display_name    text,
  avatar_url      text,
  roll_number     text,
  department      text,
  locale          text not null default 'en',
  is_active       boolean not null default true,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint profiles_roll_unique unique (institution_id, roll_number)
);

create index profiles_institution_idx on public.profiles (institution_id);
create index profiles_role_idx        on public.profiles (role);

create table public.courses (
  id              uuid primary key default gen_random_uuid(),
  institution_id  uuid references public.institutions(id) on delete cascade,
  owner_id        uuid not null references public.profiles(id) on delete restrict,
  code            text,
  name            text not null,
  description     text,
  is_archived     boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index courses_owner_idx on public.courses (owner_id);

-- Co-teachers / TAs on a course
create table public.course_teachers (
  course_id   uuid not null references public.courses(id) on delete cascade,
  teacher_id  uuid not null references public.profiles(id) on delete cascade,
  can_edit    boolean not null default true,
  can_grade   boolean not null default true,
  added_at    timestamptz not null default now(),
  primary key (course_id, teacher_id)
);

create table public.class_sections (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses(id) on delete cascade,
  name        text not null,
  term        text,
  join_code   text unique,
  is_open     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index class_sections_course_idx on public.class_sections (course_id);

create table public.enrollments (
  id             uuid primary key default gen_random_uuid(),
  section_id     uuid not null references public.class_sections(id) on delete cascade,
  student_id     uuid not null references public.profiles(id) on delete cascade,
  status         text not null default 'active'
                   check (status in ('active', 'dropped', 'pending')),
  enrolled_at    timestamptz not null default now(),
  unique (section_id, student_id)
);

create index enrollments_student_idx on public.enrollments (student_id);

-- ---------------------------------------------------------------------
-- New user bootstrap
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, display_name, role)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name'),
    coalesce((new.raw_user_meta_data ->> 'role')::public.user_role, 'student')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- RLS helper functions
--
-- All SECURITY DEFINER + STABLE so they bypass RLS on the tables they
-- read. This is what prevents infinite recursion when a policy on
-- `profiles` needs to know the caller's role.
-- ---------------------------------------------------------------------

create or replace function public.current_role_of()
returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function public.is_teacher()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('teacher', 'admin')
  );
$$;

create or replace function public.my_institution()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select institution_id from public.profiles where id = (select auth.uid());
$$;

-- Am I enrolled in this class section?
create or replace function public.is_enrolled(p_section_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments
    where section_id = p_section_id
      and student_id = (select auth.uid())
      and status = 'active'
  );
$$;

-- Do I teach (own or co-teach) this course?
create or replace function public.can_edit_course(p_course_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.courses c
    where c.id = p_course_id and c.owner_id = (select auth.uid())
  ) or exists (
    select 1 from public.course_teachers ct
    where ct.course_id = p_course_id
      and ct.teacher_id = (select auth.uid())
      and ct.can_edit
  ) or public.is_admin();
$$;

-- Only an admin (or service_role) may change a role. A WITH CHECK clause
-- cannot enforce this: a SECURITY DEFINER lookup inside the same
-- transaction already sees the new value, so it always agrees with itself.
create or replace function public.guard_role_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if current_setting('request.jwt.claims', true) is null then
      return new;                      -- service_role / direct SQL
    end if;
    if not public.is_admin() then
      raise exception 'ROLE_CHANGE_NOT_PERMITTED';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_role
  before update of role on public.profiles
  for each row execute function public.guard_role_change();

create trigger institutions_touch   before update on public.institutions   for each row execute function public.touch_updated_at();
create trigger profiles_touch       before update on public.profiles       for each row execute function public.touch_updated_at();
create trigger courses_touch        before update on public.courses        for each row execute function public.touch_updated_at();
create trigger class_sections_touch before update on public.class_sections for each row execute function public.touch_updated_at();
