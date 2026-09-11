import {
  seedTeacherWorkspace,
  createId,
  generateJoinCode,
  defaultTestSettings,
  scoreAnswer,
  type Test,
  type Folder,
  type ClassGroup,
  type Session,
  type Participant,
  type Answer,
  type UploadedAsset,
  type Question,
  type RosterEntry,
  type User,
} from "@parakh/core";

/**
 * The mock "backend": one in-memory database seeded once per browser tab.
 * Every function here is async and simulates latency so the UI's loading
 * states are real. A future API integration replaces the bodies of these
 * functions (or this whole module) without touching call sites, since
 * everything is consumed through the React Query hooks in queries.ts.
 */

interface MockDb {
  teacher: User;
  folders: Folder[];
  classGroups: ClassGroup[];
  tests: Test[];
  sessions: Session[];
  participants: Participant[];
  answers: Answer[];
  uploadedAssets: UploadedAsset[];
}

const STORAGE_KEY = "parakh:mockdb:v1";

function loadPersisted(): MockDb | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as MockDb) : null;
  } catch {
    return null;
  }
}

const seed = seedTeacherWorkspace();

/**
 * Persisted to localStorage so a host console tab and a student tab (two
 * separate JS heaps, same browser) see the same mock "database" — without
 * this, joining from a second tab would be invisible to the first.
 */
const db: MockDb = loadPersisted() ?? {
  teacher: seed.teacher,
  folders: [...seed.folders],
  classGroups: [...seed.classGroups],
  tests: [...seed.tests],
  sessions: [...seed.sessions],
  participants: [...seed.participants],
  answers: [...seed.answers],
  uploadedAssets: [...seed.uploadedAssets],
};

function persist(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota/serialization errors — this is a mock persistence layer.
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      Object.assign(db, JSON.parse(event.newValue) as MockDb);
    } catch {
      // Ignore malformed payloads from another tab.
    }
  });
}

function delay<T>(value: T, ms = 350 + Math.random() * 350): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

export async function getTeacher(): Promise<User> {
  return delay(db.teacher);
}

export async function listFolders(): Promise<Folder[]> {
  return delay([...db.folders]);
}

export async function createFolder(name: string, parentId: string | null): Promise<Folder> {
  const folder: Folder = { id: createId("folder"), parentId, teacherId: db.teacher.id, name };
  db.folders.push(folder);
  persist();
  return delay(folder, 200);
}

export async function renameFolder(id: string, name: string): Promise<Folder> {
  const folder = db.folders.find((f) => f.id === id);
  if (!folder) throw new Error("Folder not found");
  folder.name = name;
  persist();
  return delay(folder, 150);
}

export async function moveFolder(id: string, parentId: string | null): Promise<Folder> {
  const folder = db.folders.find((f) => f.id === id);
  if (!folder) throw new Error("Folder not found");
  folder.parentId = parentId;
  persist();
  return delay(folder, 150);
}

export async function listTests(): Promise<Test[]> {
  return delay([...db.tests].sort((a, b) => b.updatedAt - a.updatedAt));
}

export async function getTest(id: string): Promise<Test | undefined> {
  return delay(db.tests.find((t) => t.id === id));
}

export async function createTest(input: {
  title: string;
  mode: Test["mode"];
  audience: Test["audience"];
  folderId: string | null;
}): Promise<Test> {
  const now = Date.now();
  const test: Test = {
    id: createId("test"),
    folderId: input.folderId,
    teacherId: db.teacher.id,
    title: input.title,
    description: "",
    mode: input.mode,
    audience: input.audience,
    questions: [],
    settings: defaultTestSettings(input.mode),
    status: "draft",
    createdAt: now,
    updatedAt: now,
    source: "manual",
  };
  db.tests.push(test);
  persist();
  return delay(test, 250);
}

export async function updateTest(id: string, patch: Partial<Test>): Promise<Test> {
  const idx = db.tests.findIndex((t) => t.id === id);
  if (idx === -1) throw new Error("Test not found");
  const existing = db.tests[idx];
  if (!existing) throw new Error("Test not found");
  const updated: Test = { ...existing, ...patch, updatedAt: Date.now() };
  db.tests[idx] = updated;
  persist();
  return delay(updated, 200);
}

export async function deleteTest(id: string): Promise<void> {
  db.tests = db.tests.filter((t) => t.id !== id);
  persist();
  return delay(undefined, 200);
}

export async function moveTest(id: string, folderId: string | null): Promise<Test> {
  return updateTest(id, { folderId });
}

export async function upsertQuestion(testId: string, question: Question): Promise<Test> {
  const test = db.tests.find((t) => t.id === testId);
  if (!test) throw new Error("Test not found");
  const idx = test.questions.findIndex((q) => q.id === question.id);
  const questions = [...test.questions];
  if (idx === -1) questions.push(question);
  else questions[idx] = question;
  return updateTest(testId, { questions });
}

export async function deleteQuestion(testId: string, questionId: string): Promise<Test> {
  const test = db.tests.find((t) => t.id === testId);
  if (!test) throw new Error("Test not found");
  return updateTest(testId, { questions: test.questions.filter((q) => q.id !== questionId) });
}

export async function reorderQuestions(testId: string, orderedIds: string[]): Promise<Test> {
  const test = db.tests.find((t) => t.id === testId);
  if (!test) throw new Error("Test not found");
  const byId = new Map(test.questions.map((q) => [q.id, q]));
  const questions = orderedIds.map((id) => byId.get(id)).filter((q): q is Question => Boolean(q));
  return updateTest(testId, { questions });
}

export async function listClassGroups(): Promise<ClassGroup[]> {
  return delay([...db.classGroups]);
}

export async function getClassGroup(id: string): Promise<ClassGroup | undefined> {
  return delay(db.classGroups.find((c) => c.id === id));
}

export async function createClassGroup(name: string, institution: string): Promise<ClassGroup> {
  const group: ClassGroup = { id: createId("class"), teacherId: db.teacher.id, name, institution, roster: [] };
  db.classGroups.push(group);
  persist();
  return delay(group, 250);
}

export async function importRoster(classGroupId: string, entries: RosterEntry[]): Promise<ClassGroup> {
  const group = db.classGroups.find((c) => c.id === classGroupId);
  if (!group) throw new Error("Class not found");
  const byRoll = new Map(group.roster.map((r) => [r.rollNumber, r]));
  for (const entry of entries) byRoll.set(entry.rollNumber, entry);
  group.roster = Array.from(byRoll.values()).sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));
  persist();
  return delay(group, 400);
}

export async function publishTest(
  testId: string,
  input: { mode: Test["mode"]; audience: Test["audience"]; classGroupId?: string; settings: Test["settings"] }
): Promise<{ test: Test; session: Session }> {
  const test = await updateTest(testId, {
    mode: input.mode,
    audience: input.audience,
    classGroupId: input.classGroupId,
    settings: input.settings,
    status: input.mode === "live" ? "scheduled" : "scheduled",
  });
  const session: Session = {
    id: createId("session"),
    testId: test.id,
    joinCode: generateJoinCode(),
    qrPayloadUrl: `${typeof window !== "undefined" ? window.location.origin : "https://parakh.app"}/join/${
      db.sessions.length + 1000
    }`,
    startedAt: null,
    endedAt: null,
  };
  db.sessions.push(session);
  persist();
  return delay({ test, session }, 300);
}

export async function getSessionByJoinCode(joinCode: string): Promise<Session | undefined> {
  return delay(db.sessions.find((s) => s.joinCode.toUpperCase() === joinCode.toUpperCase()), 300);
}

export async function getSession(id: string): Promise<Session | undefined> {
  return delay(db.sessions.find((s) => s.id === id));
}

export async function listSessionsForTest(testId: string): Promise<Session[]> {
  return delay(db.sessions.filter((s) => s.testId === testId).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0)));
}

export async function startSession(id: string): Promise<Session> {
  const session = db.sessions.find((s) => s.id === id);
  if (!session) throw new Error("Session not found");
  session.startedAt = Date.now();
  const test = db.tests.find((t) => t.id === session.testId);
  if (test) test.status = "live";
  persist();
  return delay(session, 150);
}

export async function endSession(id: string): Promise<Session> {
  const session = db.sessions.find((s) => s.id === id);
  if (!session) throw new Error("Session not found");
  session.endedAt = Date.now();
  const test = db.tests.find((t) => t.id === session.testId);
  if (test) test.status = "closed";
  persist();
  return delay(session, 150);
}

export async function joinSession(
  sessionId: string,
  input: { displayName: string; kind: Participant["kind"]; email?: string; rollNumber?: string }
): Promise<Participant> {
  const participant: Participant = {
    id: createId("part"),
    sessionId,
    displayName: input.displayName,
    kind: input.kind,
    email: input.email,
    rollNumber: input.rollNumber,
    joinedAt: Date.now(),
  };
  db.participants.push(participant);
  persist();
  return delay(participant, 300);
}

export async function findRosterEntry(classGroupId: string, identifier: string): Promise<RosterEntry | undefined> {
  const group = db.classGroups.find((c) => c.id === classGroupId);
  if (!group) return delay(undefined, 200);
  const needle = identifier.trim().toLowerCase();
  return delay(
    group.roster.find((r) => r.rollNumber.toLowerCase() === needle || r.email.toLowerCase() === needle),
    250
  );
}

export async function listParticipants(sessionId: string): Promise<Participant[]> {
  return delay(db.participants.filter((p) => p.sessionId === sessionId));
}

export async function listAnswers(participantIds: string[]): Promise<Answer[]> {
  const set = new Set(participantIds);
  return delay(db.answers.filter((a) => set.has(a.participantId)));
}

export async function recordAnswerResult(answer: Answer): Promise<Answer> {
  const idx = db.answers.findIndex((a) => a.participantId === answer.participantId && a.questionId === answer.questionId);
  if (idx === -1) db.answers.push(answer);
  else db.answers[idx] = answer;
  persist();
  return delay(answer, 60);
}

export async function listUploadedAssets(): Promise<UploadedAsset[]> {
  return delay([...db.uploadedAssets]);
}

export async function addUploadedAsset(asset: UploadedAsset): Promise<UploadedAsset> {
  db.uploadedAssets.push(asset);
  persist();
  return delay(asset, 100);
}

export async function updateUploadedAsset(id: string, patch: Partial<UploadedAsset>): Promise<UploadedAsset> {
  const idx = db.uploadedAssets.findIndex((a) => a.id === id);
  if (idx === -1) throw new Error("Asset not found");
  const existing = db.uploadedAssets[idx];
  if (!existing) throw new Error("Asset not found");
  const updated = { ...existing, ...patch };
  db.uploadedAssets[idx] = updated;
  persist();
  return delay(updated, 60);
}

export function computeResults(test: Test, participants: Participant[], answers: Answer[]) {
  return participants
    .map((participant) => {
      const participantAnswers = answers.filter((a) => a.participantId === participant.id);
      let score = 0;
      let correctCount = 0;
      let totalTimeMs = 0;
      for (const question of test.questions) {
        const answer = participantAnswers.find((a) => a.questionId === question.id);
        if (!answer) continue;
        const { isCorrect, awardedPoints } = scoreAnswer(question, answer.value, test.settings);
        score += awardedPoints;
        if (isCorrect) correctCount += 1;
        totalTimeMs += answer.timeTakenMs;
      }
      return {
        participant,
        score: Math.round(score * 100) / 100,
        correctCount,
        attempted: participantAnswers.length,
        totalTimeMs,
      };
    })
    .sort((a, b) => b.score - a.score);
}
