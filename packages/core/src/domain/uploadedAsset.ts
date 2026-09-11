import { z } from "zod";

export const AssetStatusSchema = z.enum([
  "uploading",
  "extracting",
  "embedding",
  "ready",
  "failed",
]);
export type AssetStatus = z.infer<typeof AssetStatusSchema>;

export const UploadedAssetSchema = z.object({
  id: z.string(),
  folderId: z.string().nullable(),
  filename: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  pageCount: z.number().int().nonnegative(),
  status: AssetStatusSchema,
  chunkCount: z.number().int().nonnegative(),
  errorMessage: z.string().optional(),
  topics: z.array(z.string()).default([]),
});
export type UploadedAsset = z.infer<typeof UploadedAssetSchema>;
