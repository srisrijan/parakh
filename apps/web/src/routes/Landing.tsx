import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, QrCode, ScreenShare, Sparkles, Upload, WifiOff } from "lucide-react";
import { LiveQuestionHero } from "../features/landing/LiveQuestionHero";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

export function Landing() {
  const navigate = useNavigate();
  const [code, setCode] = React.useState("");

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim()) navigate(`/join/${code.trim().toUpperCase()}`);
  }

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link to="/" className="font-display text-lg font-bold text-ink-primary">
            Parakh
          </Link>
          <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Join code"
              className="w-32 uppercase tracking-widest font-code sm:w-40"
              maxLength={6}
            />
            <Button type="submit" variant="secondary" size="sm">
              Join
            </Button>
          </form>
          <Link to="/teacher/login" className="hidden text-sm font-medium text-ink-secondary hover:text-ink-primary sm:block">
            Teacher sign in
          </Link>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:py-24">
          <div>
            <h1 className="font-display text-4xl font-bold leading-tight text-ink-primary sm:text-5xl">
              Build a test in minutes.
              <br />
              Run it in a way that fits the room.
            </h1>
            <p className="mt-5 max-w-lg text-lg text-ink-secondary">
              Parakh lets teachers build assessments by hand or from course material, then run
              them live like a quiz show or all-at-once like an entrance exam — for a verified
              class roster or anyone with a code.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" asChild>
                <Link to="/teacher/signup">
                  Start building a test <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="secondary" asChild>
                <Link to="/join">I have a join code</Link>
              </Button>
            </div>
          </div>
          <LiveQuestionHero />
        </section>

        <section className="border-t border-border bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 className="font-display text-2xl font-semibold text-ink-primary">Two ways to run a test</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2">
              <div className="rounded-xl border border-border p-6">
                <ScreenShare className="h-6 w-6 text-live" />
                <h3 className="mt-3 font-display text-lg font-semibold">Live, like a quiz show</h3>
                <p className="mt-2 text-sm text-ink-secondary">
                  You control the pace from a host console. One question at a time, a countdown,
                  a leaderboard that updates between rounds — great for warm-ups and revision.
                </p>
              </div>
              <div className="rounded-xl border border-border p-6">
                <Upload className="h-6 w-6 text-accent" />
                <h3 className="mt-3 font-display text-lg font-semibold">Paper, like an entrance exam</h3>
                <p className="mt-2 text-sm text-ink-secondary">
                  The whole paper releases at once. Students navigate freely with a question
                  palette and one global timer — built for midterms and formal assessments.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-accent" />
            <h2 className="font-display text-2xl font-semibold text-ink-primary">Draft questions from your material</h2>
          </div>
          <ol className="mt-8 grid gap-6 sm:grid-cols-5">
            {["Upload", "Extract", "Draft", "You approve", "Publish"].map((step, i) => (
              <li key={step} className="flex flex-col gap-2">
                <span className="font-tabular text-sm font-semibold text-accent">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-sm font-medium text-ink-primary">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-t border-border">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <div className="flex items-start gap-3 rounded-xl border border-border bg-subtle p-6">
              <WifiOff className="mt-1 h-5 w-5 shrink-0 text-ink-muted" />
              <div>
                <h3 className="font-display text-lg font-semibold text-ink-primary">Offline exams</h3>
                <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
                  We're building support for exam halls with no Wi-Fi, where student phones relay
                  answers to the exam server over a local mesh. It's in development — the web
                  product you see here is built so nothing changes for you when it ships.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-border bg-surface">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-14 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="font-display text-2xl font-semibold text-ink-primary">Ready when you are</h2>
              <p className="mt-1 text-ink-secondary">Half of everyone here just wants to get into a test.</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Button size="lg" asChild>
                <Link to="/teacher/signup">Start building a test</Link>
              </Button>
              <Button size="lg" variant="secondary" asChild>
                <Link to="/join">
                  <QrCode className="h-4 w-4" /> I have a join code
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border px-4 py-8 text-center text-sm text-ink-muted sm:px-6">
        Parakh — built for the room you're actually teaching in.
      </footer>
    </div>
  );
}
