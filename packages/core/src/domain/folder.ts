import { z } from "zod";

export const FolderSchema = z.object({
  id: z.string(),
  parentId: z.string().nullable(),
  teacherId: z.string(),
  name: z.string().min(1),
});
export type Folder = z.infer<typeof FolderSchema>;
