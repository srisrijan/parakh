import { createId } from "../ids";
import type { User } from "../user";
import type { ClassGroup } from "../classGroup";
import type { Folder } from "../folder";
import type { Test, TestSettings } from "../test";
import { defaultTestSettings } from "../test";
import type { Session } from "../session";
import { generateJoinCode } from "../session";
import type { Participant } from "../participant";
import type { Answer } from "../answer";
import type { UploadedAsset } from "../uploadedAsset";
import type { Question } from "../question";
import { scoreAnswer } from "../scoring";
import { createRng, normalish, pick } from "./random";
import { buildRoster } from "./roster";
import { osQuestions, dsQuestions } from "./questionBanks";

export interface SeedWorkspace {
  teacher: User;
  folders: Folder[];
  classGroups: ClassGroup[];
  tests: Test[];
  sessions: Session[];
  participants: Participant[];
  answers: Answer[];
  uploadedAssets: UploadedAsset[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function makeTest(params: {
  folderId: string | null;
  teacherId: string;
  title: string;
  description: string;
  questions: Question[];
  mode: Test["mode"];
  audience: Test["audience"];
  classGroupId?: string;
  status: Test["status"];
  createdAt: number;
  source?: Test["source"];
  settingsOverride?: Partial<TestSettings>;
}): Test {
  return {
    id: createId("test"),
    folderId: params.folderId,
    teacherId: params.teacherId,
    title: params.title,
    description: params.description,
    mode: params.mode,
    audience: params.audience,
    classGroupId: params.classGroupId,
    questions: params.questions,
    settings: { ...defaultTestSettings(params.mode), ...params.settingsOverride },
    status: params.status,
    createdAt: params.createdAt,
    updatedAt: params.createdAt,
    source: params.source ?? "manual",
  };
}

function generateResultsForTest(
  rng: () => number,
  test: Test,
  roster: ClassGroup["roster"],
  sessionId: string,
  attendanceFraction: number
): { participants: Participant[]; answers: Answer[] } {
  const participants: Participant[] = [];
  const answers: Answer[] = [];

  for (const entry of roster) {
    if (rng() > attendanceFraction) continue; // absent

    const participant: Participant = {
      id: createId("part"),
      sessionId,
      displayName: entry.name,
      kind: "verified",
      email: entry.email,
      rollNumber: entry.rollNumber,
      joinedAt: test.createdAt,
    };
    participants.push(participant);

    // Roughly-normal ability with a left tail of strugglers.
    const isStruggler = rng() < 0.1;
    const ability = isStruggler
      ? normalish(rng, 0.32, 0.14)
      : normalish(rng, 0.72, 0.16);
    const clampedAbility = Math.min(0.98, Math.max(0.05, ability));

    let sequenceNumber = 0;
    for (const question of test.questions) {
      sequenceNumber += 1;
      const difficultyPenalty =
        question.difficulty === "hard" ? 0.15 : question.difficulty === "medium" ? 0.05 : 0;
      const willAnswerCorrectly = rng() < clampedAbility - difficultyPenalty;

      let value: Answer["value"];
      if (willAnswerCorrectly) {
        value = question.correctAnswer;
      } else if (question.options && question.options.length > 0) {
        const wrongOptions = question.options.filter((o) => o.id !== question.correctAnswer);
        value = wrongOptions.length > 0 ? pick(rng, wrongOptions).id : question.correctAnswer;
      } else if (typeof question.correctAnswer === "number") {
        value = question.correctAnswer + (rng() > 0.5 ? 1 : -1);
      } else {
        value = "unsure";
      }

      const { isCorrect, awardedPoints } = scoreAnswer(question, value, test.settings);
      answers.push({
        participantId: participant.id,
        questionId: question.id,
        value,
        submittedAt: test.createdAt,
        sequenceNumber,
        syncStatus: "SERVER_ACKNOWLEDGED",
        timeTakenMs: Math.round(4000 + rng() * 20000),
        isCorrect,
        awardedPoints,
      });
    }
  }

  return { participants, answers };
}

export function seedTeacherWorkspace(seed = 7): SeedWorkspace {
  const rng = createRng(seed);
  const now = Date.now();

  const teacher: User = {
    id: createId("user"),
    name: "Dr. Meenal Kulkarni",
    email: "meenal.kulkarni@nietstudents.in",
    role: "teacher",
    avatarSeed: "meenal-kulkarni",
    institution: "National Institute of Engineering & Technology",
    subject: "Computer Science & Engineering",
  };

  const rootFolder: Folder = { id: createId("folder"), parentId: null, teacherId: teacher.id, name: "My tests" };
  const osFolder: Folder = { id: createId("folder"), parentId: rootFolder.id, teacherId: teacher.id, name: "Operating Systems" };
  const dsFolder: Folder = { id: createId("folder"), parentId: rootFolder.id, teacherId: teacher.id, name: "Data Structures" };
  const osUnit2: Folder = { id: createId("folder"), parentId: osFolder.id, teacherId: teacher.id, name: "Unit 2 — Scheduling & Deadlocks" };
  const folders = [rootFolder, osFolder, dsFolder, osUnit2];

  const roster = buildRoster("CSE-D", 62, seed);
  const classGroup: ClassGroup = {
    id: createId("class"),
    teacherId: teacher.id,
    name: "CSE-D, Sem 5",
    institution: teacher.institution ?? "",
    roster,
  };

  const uploadedAssets: UploadedAsset[] = [
    {
      id: createId("asset"),
      folderId: osFolder.id,
      filename: "OS-Unit2-Scheduling-Deadlocks.pdf",
      sizeBytes: 2_340_000,
      pageCount: 34,
      status: "ready",
      chunkCount: 58,
      topics: ["Process Scheduling", "Deadlocks", "Synchronization"],
    },
    {
      id: createId("asset"),
      folderId: dsFolder.id,
      filename: "DS-Trees-and-Traversals-Notes.pdf",
      sizeBytes: 1_120_000,
      pageCount: 21,
      status: "ready",
      chunkCount: 33,
      topics: ["Trees", "Tree Traversals"],
    },
  ];

  const tests: Test[] = [];
  const sessions: Session[] = [];
  const participants: Participant[] = [];
  const answers: Answer[] = [];

  // Three finished sessions with believable score spreads.
  const closedConfigs = [
    { title: "Process Scheduling Quiz", days: 21, mode: "live" as const, folderId: osUnit2.id, questions: osQuestions().slice(0, 6) },
    { title: "Deadlocks Midterm Check", days: 12, mode: "paper" as const, folderId: osUnit2.id, questions: osQuestions() },
    { title: "Tree Traversals Practice Test", days: 4, mode: "paper" as const, folderId: dsFolder.id, questions: dsQuestions() },
  ];

  for (const cfg of closedConfigs) {
    const createdAt = now - cfg.days * DAY_MS;
    const test = makeTest({
      folderId: cfg.folderId,
      teacherId: teacher.id,
      title: cfg.title,
      description: `Covers ${cfg.questions[0]?.topic ?? "course"} material for CSE-D.`,
      questions: cfg.questions,
      mode: cfg.mode,
      audience: "class",
      classGroupId: classGroup.id,
      status: "closed",
      createdAt,
      settingsOverride: cfg.mode === "paper" ? { negativeMarking: { enabled: true, fraction: 0.25 } } : {},
    });
    tests.push(test);

    const session: Session = {
      id: createId("session"),
      testId: test.id,
      joinCode: generateJoinCode(rng),
      qrPayloadUrl: `https://parakh.app/join/${test.id}`,
      startedAt: createdAt,
      endedAt: createdAt + 40 * 60 * 1000,
    };
    sessions.push(session);

    const { participants: p, answers: a } = generateResultsForTest(rng, test, roster, session.id, 0.88);
    participants.push(...p);
    answers.push(...a);
  }

  // One scheduled test.
  tests.push(
    makeTest({
      folderId: osUnit2.id,
      teacherId: teacher.id,
      title: "Synchronization & Semaphores Live Quiz",
      description: "Quick-fire live quiz on semaphores and mutexes ahead of the unit test.",
      questions: osQuestions().slice(6, 10),
      mode: "live",
      audience: "class",
      classGroupId: classGroup.id,
      status: "scheduled",
      createdAt: now - 1 * DAY_MS,
    })
  );

  // Two drafts.
  tests.push(
    makeTest({
      folderId: dsFolder.id,
      teacherId: teacher.id,
      title: "Balanced Trees — Draft",
      description: "Draft covering AVL and red-black tree properties.",
      questions: dsQuestions().slice(0, 3),
      mode: "paper",
      audience: "open",
      status: "draft",
      createdAt: now - 2 * DAY_MS,
    })
  );
  tests.push(
    makeTest({
      folderId: rootFolder.id,
      teacherId: teacher.id,
      title: "Untitled test",
      description: "",
      questions: [],
      mode: "live",
      audience: "class",
      classGroupId: classGroup.id,
      status: "draft",
      createdAt: now - 0.2 * DAY_MS,
    })
  );

  return { teacher, folders, classGroups: [classGroup], tests, sessions, participants, answers, uploadedAssets };
}
