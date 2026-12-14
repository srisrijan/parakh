import type { Database } from './database.types';

export type { Database };
export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
export type Views<T extends keyof Database['public']['Views']> = Database['public']['Views'][T]['Row'];
export type Enums<T extends keyof Database['public']['Enums']> = Database['public']['Enums'][T];

export type Profile = Tables<'profiles'>;
export type Test = Tables<'tests'>;
export type Attempt = Tables<'attempts'>;
export type Question = Tables<'questions'>;
export type Folder = Tables<'folders'>;
export type Material = Tables<'materials'>;
export type UserRole = Enums<'user_role'>;
export type PaletteStateEnum = Enums<'palette_state'>;
