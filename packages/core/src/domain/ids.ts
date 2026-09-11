import { z } from "zod";

export const idSchema = z.string().min(1);

let counter = 0;

/** Deterministic-enough id generator with no crypto/DOM dependency. */
export function createId(prefix: string): string {
  counter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${random}`;
}
