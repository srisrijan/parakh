import { z } from "zod";
import { AnswerValueSchema } from "./question";

export const SyncStatusSchema = z.enum([
  "LOCAL_ONLY",
  "PENDING",
  "FORWARDED",
  "SERVER_ACKNOWLEDGED",
]);
export type SyncStatus = z.infer<typeof SyncStatusSchema>;

export const AnswerSchema = z.object({
  participantId: z.string(),
  questionId: z.string(),
  value: AnswerValueSchema,
  submittedAt: z.number(),
  sequenceNumber: z.number().int().nonnegative(),
  syncStatus: SyncStatusSchema,
  timeTakenMs: z.number().int().nonnegative(),
  isCorrect: z.boolean().optional(),
  awardedPoints: z.number().optional(),
});
export type Answer = z.infer<typeof AnswerSchema>;
