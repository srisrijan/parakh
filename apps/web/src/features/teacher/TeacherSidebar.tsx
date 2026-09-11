import { Link, NavLink, useNavigate } from "react-router-dom";
import { LogOut, Plus, Sparkles, Upload, Users2 } from "lucide-react";
import { useFolders, useTests, useClassGroups, useCreateTest } from "../../lib/queries";
import { FolderTree } from "./FolderTree";
import { Button } from "../../components/ui/button";
import { useAuthStore } from "../../lib/authStore";
import { cn } from "../../lib/utils";

export function TeacherSidebar() {
  const { data: folders = [] } = useFolders();
  const { data: tests = [] } = useTests();
  const { data: classGroups = [] } = useClassGroups();
  const createTest = useCreateTest();
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const teacherName = useAuthStore((s) => s.teacherName);

  const rootFolder = folders.find((f) => f.parentId === null);

  async function handleNewTest() {
    const test = await createTest.mutateAsync({
      title: "Untitled test",
      mode: "live",
      audience: "class",
      folderId: rootFolder?.id ?? null,
    });
    navigate(`/teacher/tests/${test.id}/edit`);
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border p-3">
        <Link to="/teacher" className="font-display text-base font-bold text-ink-primary">
          Parakh
        </Link>
        <Button size="sm" onClick={handleNewTest} disabled={createTest.isPending}>
          <Plus className="h-4 w-4" /> New test
        </Button>
      </div>

      <nav className="flex flex-col gap-0.5 border-b border-border p-2">
        <NavLink
          to="/teacher"
          end
          className={({ isActive }) =>
            cn(
              "rounded-md px-2 py-1.5 text-sm font-medium",
              isActive ? "bg-subtle text-ink-primary" : "text-ink-secondary hover:bg-subtle"
            )
          }
        >
          Recent tests
        </NavLink>
        <NavLink
          to="/teacher/tests/new/ai"
          className={({ isActive }) =>
            cn(
              "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium",
              isActive ? "bg-subtle text-ink-primary" : "text-ink-secondary hover:bg-subtle"
            )
          }
        >
          <Sparkles className="h-4 w-4" /> Generate with AI
        </NavLink>
      </nav>

      <div className="flex-1 overflow-y-auto p-2">
        <FolderTree folders={folders} tests={tests} />

        <div className="mt-5">
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Classes</span>
          </div>
          {classGroups.map((group) => (
            <NavLink
              key={group.id}
              to={`/teacher/classes/${group.id}`}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                  isActive ? "bg-subtle text-ink-primary" : "text-ink-secondary hover:bg-subtle"
                )
              }
            >
              <Users2 className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              <span className="truncate">{group.name}</span>
            </NavLink>
          ))}
          <NavLink
            to="/teacher/classes"
            className="mt-0.5 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-accent hover:underline"
          >
            <Plus className="h-3.5 w-3.5" /> New class
          </NavLink>
        </div>

        <div className="mt-5">
          <div className="mb-1 flex items-center gap-1.5 px-1">
            <Upload className="h-3.5 w-3.5 text-ink-muted" />
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Uploads</span>
          </div>
          <NavLink to="/teacher/tests/new/ai" className="block px-2 py-1 text-sm text-ink-secondary hover:text-ink-primary">
            Manage course material →
          </NavLink>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-border p-3">
        <span className="truncate text-sm text-ink-secondary">{teacherName ?? "Teacher"}</span>
        <button
          onClick={() => {
            logout();
            navigate("/");
          }}
          className="rounded p-1.5 text-ink-muted hover:bg-subtle hover:text-ink-primary"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
