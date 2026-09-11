import { z } from "zod";
import { QuestionSchema } from "./question";

export const DeliveryModeSchema = z.enum(["live", "paper"]);
export type DeliveryMode = z.infer<typeof DeliveryModeSchema>;

export const AudienceSchema = z.enum(["class", "open"]);
export type Audience = z.infer<typeof AudienceSchema>;

export const TestStatusSchema = z.enum(["draft", "scheduled", "live", "closed"]);
export type TestStatus = z.infer<typeof TestStatusSchema>;

export const TestSourceSchema = z.enum(["manual", "ai", "mixed"]);
export type TestSource = z.infer<typeof TestSourceSchema>;

export const TestSettingsSchema = z.object({
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  allowBacktracking: z.boolean(),
  showScoreImmediately: z.boolean(),
  negativeMarking: z.object({
    enabled: z.boolean(),
    fraction: z.number().min(0).max(1),
  }),
  globalTimeLimitMinutes: z.number().int().positive().optional(),
});
export type TestSettings = z.infer<typeof TestSettingsSchema>;

export const defaultTestSettings = (mode: DeliveryMode): TestSettings => ({
  shuffleQuestions: mode === "paper",
  shuffleOptions: true,
  allowBacktracking: mode === "paper",
  showScoreImmediately: mode === "live",
  negativeMarking: { enabled: false, fraction: 0.25 },
  globalTimeLimitMinutes: mode === "paper" ? 60 : undefined,
});

export const TestSchema = z.object({
  id: z.string(),
  folderId: z.string().nullable(),
  teacherId: z.string(),
  title: z.string().min(1),
  description: z.string().optional().default(""),
  mode: DeliveryModeSchema,
  audience: AudienceSchema,
  classGroupId: z.string().optional(),
  questions: z.array(QuestionSchema),
  settings: TestSettingsSchema,
  status: TestStatusSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
  source: TestSourceSchema,
});
export type Test = z.infer<typeof TestSchema>;
