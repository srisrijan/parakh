import { z } from "zod";

export const ParticipantKindSchema = z.enum(["verified", "guest"]);
export type ParticipantKind = z.infer<typeof ParticipantKindSchema>;

export const ParticipantSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  displayName: z.string().min(1),
  kind: ParticipantKindSchema,
  email: z.string().email().optional(),
  rollNumber: z.string().optional(),
  joinedAt: z.number(),
});
export type Participant = z.infer<typeof ParticipantSchema>;
