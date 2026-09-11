import * as React from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, Printer, ScreenShare, Upload } from "lucide-react";
import { defaultTestSettings, type Audience, type DeliveryMode } from "@parakh/core";
import { useClassGroups, usePublishTest, useTest } from "../../lib/queries";
import { Button } from "../../components/ui/button";
import { Input, Label } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { cn } from "../../lib/utils";
import { useToast } from "../../components/ui/toast";

export function TestPublish() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const { data: test } = useTest(testId);
  const { data: classGroups = [] } = useClassGroups();
  const publishTest = usePublishTest();
  const { toast } = useToast();

  const [mode, setMode] = React.useState<DeliveryMode>("live");
  const [audience, setAudience] = React.useState<Audience>("class");
  const [classGroupId, setClassGroupId] = React.useState<string | undefined>(classGroups[0]?.id);
  const [globalTimeLimit, setGlobalTimeLimit] = React.useState(60);
  const [negativeMarking, setNegativeMarking] = React.useState(false);
  const [negativeFraction, setNegativeFraction] = React.useState(0.25);
  const [allowBacktracking, setAllowBacktracking] = React.useState(true);
  const [published, setPublished] = React.useState<{ joinCode: string; qrPayloadUrl: string; sessionId: string } | null>(null);

  React.useEffect(() => {
    if (test) {
      setMode(test.mode);
      setAudience(test.audience);
      setClassGroupId(test.classGroupId ?? classGroups[0]?.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [test]);

  if (!test) return null;

  const selectedClass = classGroups.find((c) => c.id === classGroupId);

  async function handlePublish() {
    if (!testId) return;
    const settings = { ...defaultTestSettings(mode), allowBacktracking, negativeMarking: { enabled: negativeMarking, fraction: negativeFraction } };
    if (mode === "paper") settings.globalTimeLimitMinutes = globalTimeLimit;
    const { session } = await publishTest.mutateAsync({ testId, mode, audience, classGroupId: audience === "class" ? classGroupId : undefined, settings });
    setPublished({ joinCode: session.joinCode, qrPayloadUrl: session.qrPayloadUrl, sessionId: session.id });
    toast({ title: "Test published", description: `Join code ${session.joinCode} is live.` });
  }

  if (published) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
        <div className="w-full max-w-md rounded-xl border border-border bg-surface p-8 text-center">
          <p className="text-sm font-medium text-ink-muted">Join code</p>
          <p className="mt-2 font-code text-6xl font-semibold tracking-widest text-ink-primary">{published.joinCode}</p>
          {audience === "open" && (
            <div className="mt-6 flex justify-center rounded-lg bg-white p-4">
              <QRCodeSVG value={published.qrPayloadUrl} size={160} />
            </div>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => { navigator.clipboard?.writeText(published.qrPayloadUrl); toast({ title: "Link copied" }); }}>
              <Copy className="h-4 w-4" /> Copy link
            </Button>
            {audience === "open" && (
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Printable card
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Download className="h-4 w-4" /> Download PNG
            </Button>
          </div>
          <div className="mt-8 flex flex-col gap-2">
            {mode === "live" ? (
              <Button size="lg" onClick={() => navigate(`/teacher/sessions/${published.sessionId}/host`)}>
                <ScreenShare className="h-4 w-4" /> Open host console
              </Button>
            ) : (
              <Button size="lg" onClick={() => navigate("/teacher")}>Back to dashboard</Button>
            )}
            <Link to="/teacher" className="text-sm text-ink-muted hover:underline">Not now, take me to the dashboard</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="font-display text-2xl font-semibold text-ink-primary">Publish "{test.title}"</h1>
      <p className="mt-1 text-ink-muted">{test.questions.length} questions ready to go.</p>

      <div className="mt-8">
        <p className="text-sm font-semibold text-ink-secondary">Delivery</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <button
            onClick={() => setMode("live")}
            className={cn("rounded-lg border-2 p-4 text-left", mode === "live" ? "border-accent bg-accent/5" : "border-border")}
          >
            <p className="font-display font-semibold text-ink-primary">Live — I control the pace</p>
            <p className="mt-1 text-sm text-ink-muted">Mentimeter-style. One question at a time, a countdown, a leaderboard between rounds.</p>
          </button>
          <button
            onClick={() => setMode("paper")}
            className={cn("rounded-lg border-2 p-4 text-left", mode === "paper" ? "border-accent bg-accent/5" : "border-border")}
          >
            <p className="font-display font-semibold text-ink-primary">Paper — they get everything at once</p>
            <p className="mt-1 text-sm text-ink-muted">JEE-style. Students navigate freely against one global timer.</p>
          </button>
        </div>

        {mode === "live" ? (
          <p className="mt-3 text-sm text-ink-muted">Each question's timer is set per-slide in the builder — nothing more to configure here.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-4 rounded-lg border border-border bg-surface p-4">
            <div className="flex items-center gap-3">
              <Label htmlFor="time-limit" className="w-48">Global time limit (minutes)</Label>
              <Input id="time-limit" type="number" className="w-28" value={globalTimeLimit} onChange={(e) => setGlobalTimeLimit(Number(e.target.value) || 60)} />
            </div>
            <label className="flex items-center gap-3 text-sm text-ink-secondary">
              <input type="checkbox" checked={allowBacktracking} onChange={(e) => setAllowBacktracking(e.target.checked)} />
              Allow students to move back to earlier questions
            </label>
            <label className="flex items-center gap-3 text-sm text-ink-secondary">
              <input type="checkbox" checked={negativeMarking} onChange={(e) => setNegativeMarking(e.target.checked)} />
              Negative marking
              {negativeMarking && (
                <Input
                  type="number"
                  step={0.05}
                  min={0}
                  max={1}
                  value={negativeFraction}
                  onChange={(e) => setNegativeFraction(Number(e.target.value))}
                  className="w-20"
                />
              )}
            </label>
          </div>
        )}
      </div>

      <div className="mt-8">
        <p className="text-sm font-semibold text-ink-secondary">Audience</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <button
            onClick={() => setAudience("class")}
            className={cn("rounded-lg border-2 p-4 text-left", audience === "class" ? "border-accent bg-accent/5" : "border-border")}
          >
            <p className="font-display font-semibold text-ink-primary">My class</p>
            <p className="mt-1 text-sm text-ink-muted">Only students on the roster can enter, matched by email or roll number.</p>
          </button>
          <button
            onClick={() => setAudience("open")}
            className={cn("rounded-lg border-2 p-4 text-left", audience === "open" ? "border-accent bg-accent/5" : "border-border")}
          >
            <p className="font-display font-semibold text-ink-primary">Anyone with the code</p>
            <p className="mt-1 text-sm text-ink-muted">Guests can join with just a name. A QR code is generated for the room.</p>
          </button>
        </div>

        {audience === "class" && (
          <div className="mt-4 flex items-center gap-3">
            <Label className="w-32">Class</Label>
            <Select value={classGroupId} onValueChange={setClassGroupId}>
              <SelectTrigger className="w-64">
                <SelectValue placeholder="Choose a class" />
              </SelectTrigger>
              <SelectContent>
                {classGroups.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedClass && <span className="text-sm text-ink-muted">{selectedClass.roster.length} students on roster</span>}
          </div>
        )}
      </div>

      <div className="mt-10 flex items-center justify-between border-t border-border pt-6">
        <Link to={`/teacher/tests/${testId}/edit`} className="text-sm text-ink-muted hover:underline">
          <Upload className="mr-1 inline h-3.5 w-3.5" /> Back to editing
        </Link>
        <Button size="lg" onClick={handlePublish} disabled={publishTest.isPending || (audience === "class" && !classGroupId)}>
          {publishTest.isPending ? "Publishing…" : "Publish test"}
        </Button>
      </div>
    </div>
  );
}
