import { createId, type Difficulty, type Question, type QuestionType } from "@parakh/core";
import { dsQuestions, osQuestions } from "@parakh/core";

const BANK: Question[] = [...osQuestions(), ...dsQuestions()];

export interface GenerationConfig {
  count: number;
  difficultyMix: { easy: number; medium: number; hard: number };
  types: QuestionType[];
  topics: string[];
  assetName: string;
  assetId: string;
}

function pickDifficulty(mix: GenerationConfig["difficultyMix"], index: number): Difficulty {
  const roll = ((index * 37) % 100) + 1;
  if (roll <= mix.easy) return "easy";
  if (roll <= mix.easy + mix.medium) return "medium";
  return "hard";
}

/** Simulates an AI drafting pass by remixing the seeded question bank with matching provenance metadata. */
export function generateDraftQuestions(config: GenerationConfig): Question[] {
  const pool = BANK.filter(
    (q) => (config.topics.length === 0 || config.topics.includes(q.topic)) && config.types.includes(q.type)
  );
  const source = pool.length > 0 ? pool : BANK;
  const drafts: Question[] = [];
  for (let i = 0; i < config.count; i += 1) {
    const template = source[i % source.length]!;
    drafts.push({
      ...template,
      id: createId("q"),
      difficulty: pickDifficulty(config.difficultyMix, i),
      reviewed: false,
      sourceRef: {
        assetId: config.assetId,
        assetName: config.assetName,
        chunkLabel: `p. ${4 + ((i * 3) % 28)}`,
      },
    });
  }
  return drafts;
}
