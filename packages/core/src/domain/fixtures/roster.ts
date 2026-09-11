import type { RosterEntry } from "../classGroup";
import { createRng, pick, shuffleInPlace } from "./random";
import { FIRST_NAMES, LAST_NAMES } from "./names";

export function buildRoster(section: string, count: number, seed = 42): RosterEntry[] {
  const rng = createRng(seed);
  const used = new Set<string>();
  const entries: RosterEntry[] = [];

  for (let i = 0; i < count; i += 1) {
    let first = pick(rng, FIRST_NAMES);
    let last = pick(rng, LAST_NAMES);
    let key = `${first} ${last}`;
    let guard = 0;
    while (used.has(key) && guard < 10) {
      last = pick(rng, LAST_NAMES);
      key = `${first} ${last}`;
      guard += 1;
    }
    used.add(key);

    const rollNumber = `21${section.replace(/[^A-Z]/gi, "").toUpperCase()}${String(i + 1).padStart(3, "0")}`;
    const emailHandle = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "");
    entries.push({
      rollNumber,
      name: `${first} ${last}`,
      email: `${emailHandle}${i + 1}@nietstudents.in`,
      status: rng() > 0.06 ? "active" : "invited",
    });
  }

  return shuffleInPlace(rng, entries).sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));
}
