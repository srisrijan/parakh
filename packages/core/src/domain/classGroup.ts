import { z } from "zod";

export const RosterEntryStatusSchema = z.enum(["active", "invited"]);
export type RosterEntryStatus = z.infer<typeof RosterEntryStatusSchema>;

export const RosterEntrySchema = z.object({
  rollNumber: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  status: RosterEntryStatusSchema,
});
export type RosterEntry = z.infer<typeof RosterEntrySchema>;

export const ClassGroupSchema = z.object({
  id: z.string(),
  teacherId: z.string(),
  name: z.string().min(1),
  institution: z.string().min(1),
  roster: z.array(RosterEntrySchema),
});
export type ClassGroup = z.infer<typeof ClassGroupSchema>;
