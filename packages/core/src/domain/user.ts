import { z } from "zod";

export const UserRoleSchema = z.enum(["teacher", "student"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  email: z.string().email(),
  role: UserRoleSchema,
  avatarSeed: z.string(),
  institution: z.string().optional(),
  subject: z.string().optional(),
});
export type User = z.infer<typeof UserSchema>;
