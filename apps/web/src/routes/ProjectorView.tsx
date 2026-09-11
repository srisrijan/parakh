import * as React from "react";
import { useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import type { LiveQuestionFrame } from "@parakh/core";
import { useSession, useTest } from "../lib/queries";
import { useExamTransport, catchUpOnRetainedBroadcasts } from "../providers/transport";
import { QuestionOptionButton } from "../components/QuestionOptionButton";

export function ProjectorView() {
  const { sessionId } = useParams();
  const { data: session } = useSession(sessionId);
  const { data: test } = useTest(session?.testId);
  const [frame, setFrame] = React.useState<LiveQuestionFrame | null>(null);
  const transport = useExamTransport();

  React.useEffect(() => {
    if (!sessionId) return;
    let unsub: (() => void) | undefined;
    transport.connect({ sessionId, participantId: "projector" }).then(() => {
      unsub = transport.onQuestionPush(setFrame);
      catchUpOnRetainedBroadcasts(sessionId);
    });
    return () => unsub?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  if (!session || !test) return null;

  return (
    <div className="flex min-h-screen flex-col bg-stage-bg p-10 text-stage-text">
      <div className="fixed left-6 top-6 flex items-center gap-3 rounded-lg bg-white/5 px-4 py-2">
        <QRCodeSVG value={session.qrPayloadUrl} size={56} />
        <span className="font-code text-xl tracking-widest">{session.joinCode}</span>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center text-center">
        {frame ? (
          <>
            <p className="mb-6 text-2xl text-stage-subtle">Question {frame.questionIndex + 1} of {frame.totalQuestions}</p>
            <p className="max-w-5xl font-display text-6xl font-bold leading-tight">{frame.question.prompt}</p>
            <div className="mt-14 grid w-full max-w-4xl gap-4 sm:grid-cols-2">
              {frame.question.options?.map((option, index) => (
                <QuestionOptionButton key={option.id} index={index} text={option.text} size="stage" disabled />
              ))}
            </div>
          </>
        ) : (
          <>
            <p className="font-display text-5xl font-bold">{test.title}</p>
            <p className="mt-4 text-xl text-stage-subtle">Waiting for the host to start…</p>
          </>
        )}
      </div>
    </div>
  );
}
