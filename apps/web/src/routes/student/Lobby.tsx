import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useParticipants, useSession, useTeacher, useTest } from "../../lib/queries";
import { getParticipantId } from "../../lib/participantSession";
import { Button } from "../../components/ui/button";

export function Lobby() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { data: session } = useSession(sessionId);
  const { data: test } = useTest(session?.testId);
  const { data: teacher } = useTeacher();
  const { data: participants = [] } = useParticipants(sessionId);
  const participantId = sessionId ? getParticipantId(sessionId) : null;
  const me = participants.find((p) => p.id === participantId);

  React.useEffect(() => {
    if (session?.startedAt && test?.mode === "live") {
      navigate(`/s/${sessionId}/live`, { replace: true });
    }
  }, [session, test, sessionId, navigate]);

  if (!session || !test) return null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-center">
      <p className="text-sm text-ink-muted">You're in as</p>
      <p className="font-display text-xl font-semibold text-ink-primary">{me?.displayName ?? "…"}</p>
      <h1 className="mt-6 font-display text-2xl font-semibold text-ink-primary">{test.title}</h1>
      <p className="mt-1 text-ink-secondary">{teacher?.name} · {test.questions.length} questions</p>

      {test.mode === "live" ? (
        <div className="mt-8 flex flex-col items-center gap-2">
          <div className="h-2 w-2 animate-pulse rounded-full bg-live" />
          <p className="text-ink-secondary">Waiting for your teacher to start…</p>
        </div>
      ) : (
        <div className="mt-8 flex flex-col items-center gap-3">
          {test.settings.globalTimeLimitMinutes && (
            <p className="text-sm text-ink-muted">You'll have {test.settings.globalTimeLimitMinutes} minutes once you begin.</p>
          )}
          <Button size="lg" onClick={() => navigate(`/s/${sessionId}/paper`)}>
            Begin
          </Button>
        </div>
      )}
    </div>
  );
}
