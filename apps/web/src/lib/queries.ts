import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as api from "./mockApi";
import type { Question, RosterEntry, Test } from "@parakh/core";

export const qk = {
  teacher: ["teacher"] as const,
  folders: ["folders"] as const,
  tests: ["tests"] as const,
  test: (id: string) => ["tests", id] as const,
  classGroups: ["classGroups"] as const,
  classGroup: (id: string) => ["classGroups", id] as const,
  uploadedAssets: ["uploadedAssets"] as const,
  session: (id: string) => ["sessions", id] as const,
  participants: (sessionId: string) => ["participants", sessionId] as const,
  answers: (participantIds: string[]) => ["answers", ...participantIds] as const,
};

export function useTeacher() {
  return useQuery({ queryKey: qk.teacher, queryFn: api.getTeacher });
}

export function useFolders() {
  return useQuery({ queryKey: qk.folders, queryFn: api.listFolders });
}

export function useTests() {
  return useQuery({ queryKey: qk.tests, queryFn: api.listTests });
}

export function useTest(id: string | undefined) {
  return useQuery({ queryKey: qk.test(id ?? ""), queryFn: () => api.getTest(id!), enabled: Boolean(id) });
}

export function useClassGroups() {
  return useQuery({ queryKey: qk.classGroups, queryFn: api.listClassGroups });
}

export function useClassGroup(id: string | undefined) {
  return useQuery({ queryKey: qk.classGroup(id ?? ""), queryFn: () => api.getClassGroup(id!), enabled: Boolean(id) });
}

export function useUploadedAssets() {
  return useQuery({ queryKey: qk.uploadedAssets, queryFn: api.listUploadedAssets });
}

export function useCreateTest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createTest,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.tests }),
  });
}

export function useUpdateTest(testId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Test>) => api.updateTest(testId, patch),
    onSuccess: (test) => {
      client.setQueryData(qk.test(testId), test);
      client.invalidateQueries({ queryKey: qk.tests });
    },
  });
}

export function useUpsertQuestion(testId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (question: Question) => api.upsertQuestion(testId, question),
    onSuccess: (test) => client.setQueryData(qk.test(testId), test),
  });
}

export function useDeleteQuestion(testId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (questionId: string) => api.deleteQuestion(testId, questionId),
    onSuccess: (test) => client.setQueryData(qk.test(testId), test),
  });
}

export function useReorderQuestions(testId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (orderedIds: string[]) => api.reorderQuestions(testId, orderedIds),
    onSuccess: (test) => client.setQueryData(qk.test(testId), test),
  });
}

export function useDeleteTest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.deleteTest,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.tests }),
  });
}

export function useCreateFolder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ name, parentId }: { name: string; parentId: string | null }) => api.createFolder(name, parentId),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.folders }),
  });
}

export function useRenameFolder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.renameFolder(id, name),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.folders }),
  });
}

export function useMoveTest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string | null }) => api.moveTest(id, folderId),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.tests }),
  });
}

export function useCreateClassGroup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ name, institution }: { name: string; institution: string }) => api.createClassGroup(name, institution),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.classGroups }),
  });
}

export function useImportRoster(classGroupId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (entries: RosterEntry[]) => api.importRoster(classGroupId, entries),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.classGroup(classGroupId) });
      client.invalidateQueries({ queryKey: qk.classGroups });
    },
  });
}

export function usePublishTest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof api.publishTest>[1] & { testId: string }) =>
      api.publishTest(input.testId, input),
    onSuccess: ({ test }) => {
      client.setQueryData(qk.test(test.id), test);
      client.invalidateQueries({ queryKey: qk.tests });
    },
  });
}

export function useSession(id: string | undefined) {
  return useQuery({ queryKey: qk.session(id ?? ""), queryFn: () => api.getSession(id!), enabled: Boolean(id), refetchInterval: 2000 });
}

export function useSessionByJoinCode(code: string | undefined) {
  return useQuery({
    queryKey: ["sessionByJoinCode", code ?? ""],
    queryFn: () => api.getSessionByJoinCode(code!),
    enabled: Boolean(code),
  });
}

export function useJoinSession() {
  return useMutation({
    mutationFn: (input: { sessionId: string } & Parameters<typeof api.joinSession>[1]) =>
      api.joinSession(input.sessionId, input),
  });
}

export function useFindRosterEntry() {
  return useMutation({
    mutationFn: ({ classGroupId, identifier }: { classGroupId: string; identifier: string }) =>
      api.findRosterEntry(classGroupId, identifier),
  });
}

export function useSessionsForTest(testId: string | undefined) {
  return useQuery({
    queryKey: ["sessionsForTest", testId ?? ""],
    queryFn: () => api.listSessionsForTest(testId!),
    enabled: Boolean(testId),
  });
}

export function useParticipants(sessionId: string | undefined) {
  return useQuery({
    queryKey: qk.participants(sessionId ?? ""),
    queryFn: () => api.listParticipants(sessionId!),
    enabled: Boolean(sessionId),
    refetchInterval: 2000,
  });
}

export function useAnswersFor(participantIds: string[]) {
  return useQuery({
    queryKey: qk.answers(participantIds),
    queryFn: () => api.listAnswers(participantIds),
    enabled: participantIds.length > 0,
  });
}

/** Polls answers for a live host console — the mock "database" (localStorage-backed) is the cross-tab source of truth, not the transport's in-memory broker. */
export function useLiveAnswers(participantIds: string[]) {
  return useQuery({
    queryKey: ["liveAnswers", ...participantIds],
    queryFn: () => api.listAnswers(participantIds),
    enabled: participantIds.length > 0,
    refetchInterval: 1200,
  });
}
