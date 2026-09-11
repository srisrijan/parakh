import { z } from "zod";

export const QuestionTypeSchema = z.enum([
  "mcq_single",
  "mcq_multi",
  "true_false",
  "short_answer",
  "numeric",
]);
export type QuestionType = z.infer<typeof QuestionTypeSchema>;

export const DifficultySchema = z.enum(["easy", "medium", "hard"]);
export type Difficulty = z.infer<typeof DifficultySchema>;

/** A single answer value: an option id, a set of option ids, free text, or a number. */
export const AnswerValueSchema = z.union([
  z.string(),
  z.array(z.string()),
  z.number(),
]);
export type AnswerValue = z.infer<typeof AnswerValueSchema>;

export const QuestionOptionSchema = z.object({
  id: z.string(),
  text: z.string(),
});
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;

export const QuestionMediaSchema = z.object({
  kind: z.enum(["image"]),
  url: z.string(),
  alt: z.string().optional(),
});
export type QuestionMedia = z.infer<typeof QuestionMediaSchema>;

export const QuestionSchema = z.object({
  id: z.string(),
  type: QuestionTypeSchema,
  prompt: z.string(),
  media: QuestionMediaSchema.optional(),
  options: z.array(QuestionOptionSchema).optional(),
  correctAnswer: AnswerValueSchema,
  explanation: z.string().optional(),
  points: z.number().int().positive(),
  timeLimitSeconds: z.number().int().positive().optional(),
  difficulty: DifficultySchema,
  topic: z.string(),
  bloomLevel: z
    .enum(["remember", "understand", "apply", "analyze", "evaluate", "create"])
    .optional(),
  sourceRef: z
    .object({
      assetId: z.string(),
      assetName: z.string(),
      chunkLabel: z.string(),
    })
    .optional(),
  reviewed: z.boolean().default(true),
});
export type Question = z.infer<typeof QuestionSchema>;

export function isMultiSelect(type: QuestionType): boolean {
  return type === "mcq_multi";
}

export function optionsRequired(type: QuestionType): boolean {
  return type === "mcq_single" || type === "mcq_multi" || type === "true_false";
}
