import { z } from "zod";

export const JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

export function generateJoinCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    const index = Math.floor(random() * JOIN_CODE_ALPHABET.length);
    code += JOIN_CODE_ALPHABET[index];
  }
  return code;
}

export const SessionSchema = z.object({
  id: z.string(),
  testId: z.string(),
  joinCode: z.string().length(6),
  qrPayloadUrl: z.string(),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
});
export type Session = z.infer<typeof SessionSchema>;
