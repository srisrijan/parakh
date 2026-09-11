import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useClassGroup, useFindRosterEntry, useJoinSession, useSessionByJoinCode, useTest } from "../../lib/queries";
import { Button } from "../../components/ui/button";
import { Input, Label } from "../../components/ui/input";
import { setParticipantId } from "../../lib/participantSession";

export function JoinDetails() {
  const { code } = useParams();
  const navigate = useNavigate();
  const { data: session, isLoading: sessionLoading } = useSessionByJoinCode(code);
  const { data: test } = useTest(session?.testId);
  const { data: classGroup } = useClassGroup(test?.classGroupId);
  const findRosterEntry = useFindRosterEntry();
  const joinSession = useJoinSession();

  const [identifier, setIdentifier] = React.useState("");
  const [guestName, setGuestName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  if (sessionLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-canvas"><div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" /></div>;
  }

  if (!session || !test) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas px-4 text-center">
        <p className="font-display text-xl font-semibold text-ink-primary">That code doesn't match a test</p>
        <p className="text-sm text-ink-muted">Double check with your teacher and try again.</p>
        <Button asChild variant="secondary"><Link to="/join">Try another code</Link></Button>
      </div>
    );
  }

  async function goToLobby(participantId: string) {
    setParticipantId(session!.id, participantId);
    navigate(`/s/${session!.id}/lobby`);
  }

  async function handleVerifiedSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!test!.classGroupId) return;
    const entry = await findRosterEntry.mutateAsync({ classGroupId: test!.classGroupId, identifier });
    if (!entry) {
      setError(
        `We couldn't find that roll number or email on the ${classGroup?.name ?? "class"} roster. Check with your teacher.`
      );
      return;
    }
    const participant = await joinSession.mutateAsync({
      sessionId: session!.id,
      displayName: entry.name,
      kind: "verified",
      email: entry.email,
      rollNumber: entry.rollNumber,
    });
    goToLobby(participant.id);
  }

  async function handleGuestSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = guestName.trim();
    if (!trimmed) return setError("Enter a name to continue.");
    if (trimmed.length > 40) return setError("That name is a bit long — try something shorter.");
    const participant = await joinSession.mutateAsync({ sessionId: session!.id, displayName: trimmed, kind: "guest" });
    goToLobby(participant.id);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4">
      <Link to="/" className="mb-8 font-display text-lg font-bold text-ink-primary">Parakh</Link>
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-8">
        <p className="text-sm font-medium text-ink-muted">{test.title}</p>
        <h1 className="mt-1 font-display text-xl font-semibold text-ink-primary">
          {test.audience === "class" ? `Verify you're on ${classGroup?.name ?? "the class"}` : "What should we call you?"}
        </h1>

        {test.audience === "class" ? (
          <form onSubmit={handleVerifiedSubmit} className="mt-5 flex flex-col gap-3">
            <Label htmlFor="identifier">Roll number or institutional email</Label>
            <Input id="identifier" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="21CSED001 or you@nietstudents.in" required />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" size="lg" disabled={findRosterEntry.isPending || joinSession.isPending}>
              Continue
            </Button>
          </form>
        ) : (
          <form onSubmit={handleGuestSubmit} className="mt-5 flex flex-col gap-3">
            <Label htmlFor="guest-name">Display name</Label>
            <Input id="guest-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Your name" required />
            <p className="text-xs text-ink-muted">This name will appear on the leaderboard.</p>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" size="lg" disabled={joinSession.isPending}>
              Continue
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
