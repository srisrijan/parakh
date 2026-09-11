export function setParticipantId(sessionId: string, participantId: string): void {
  window.localStorage.setItem(`parakh:participant:${sessionId}`, participantId);
}

export function getParticipantId(sessionId: string): string | null {
  return window.localStorage.getItem(`parakh:participant:${sessionId}`);
}
