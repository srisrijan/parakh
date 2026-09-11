import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, Eye } from "lucide-react";
import { createId, type Question } from "@parakh/core";
import { useTest, useUpdateTest } from "../../lib/queries";
import { Filmstrip } from "../../features/builder/Filmstrip";
import { QuestionCanvas } from "../../features/builder/QuestionCanvas";
import { Inspector } from "../../features/builder/Inspector";
import { createBlankQuestion, questionIsComplete } from "../../features/builder/questionDefaults";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";

export function TestBuilder() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const { data: test, isLoading } = useTest(testId);
  const updateTest = useUpdateTest(testId ?? "");

  const [title, setTitle] = React.useState("");
  const [questions, setQuestions] = React.useState<Question[]>([]);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [lastSaved, setLastSaved] = React.useState<Date | null>(null);
  const hydrated = React.useRef(false);

  React.useEffect(() => {
    if (test && !hydrated.current) {
      setTitle(test.title);
      setQuestions(test.questions);
      setActiveId(test.questions[0]?.id ?? null);
      hydrated.current = true;
    }
  }, [test]);

  const saveTimer = React.useRef<ReturnType<typeof setTimeout>>();
  const scheduleSave = React.useCallback(
    (patch: { title?: string; questions?: Question[] }) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        updateTest.mutate(patch, { onSuccess: () => setLastSaved(new Date()) });
      }, 500);
    },
    [updateTest]
  );

  function updateQuestion(id: string, patch: Partial<Question>) {
    setQuestions((prev) => {
      const next = prev.map((q) => (q.id === id ? { ...q, ...patch } : q));
      scheduleSave({ questions: next });
      return next;
    });
  }

  function replaceQuestion(id: string, replacement: Question) {
    setQuestions((prev) => {
      const next = prev.map((q) => (q.id === id ? replacement : q));
      scheduleSave({ questions: next });
      return next;
    });
  }

  function addQuestion() {
    const q = createBlankQuestion();
    setQuestions((prev) => {
      const next = [...prev, q];
      scheduleSave({ questions: next });
      return next;
    });
    setActiveId(q.id);
  }

  function duplicateQuestion(id: string) {
    setQuestions((prev) => {
      const source = prev.find((q) => q.id === id);
      if (!source) return prev;
      const index = prev.indexOf(source);
      const copy: Question = { ...source, id: createId("q") };
      const next = [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)];
      scheduleSave({ questions: next });
      setActiveId(copy.id);
      return next;
    });
  }

  function deleteQuestion(id: string) {
    setQuestions((prev) => {
      const next = prev.filter((q) => q.id !== id);
      scheduleSave({ questions: next });
      if (activeId === id) setActiveId(next[0]?.id ?? null);
      return next;
    });
  }

  function moveQuestion(id: string, direction: "up" | "down") {
    setQuestions((prev) => {
      const index = prev.findIndex((q) => q.id === id);
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      if (!moved) return prev;
      next.splice(targetIndex, 0, moved);
      scheduleSave({ questions: next });
      return next;
    });
  }

  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const isMeta = e.metaKey || e.ctrlKey;
      if (!isMeta) return;
      if (e.key === "d" && activeId) {
        e.preventDefault();
        duplicateQuestion(activeId);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, questions]);

  if (isLoading || !test) {
    return <div className="flex h-screen items-center justify-center bg-canvas"><div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" /></div>;
  }

  const activeQuestion = questions.find((q) => q.id === activeId) ?? null;
  const incompleteCount = questions.filter((q) => !questionIsComplete(q)).length;

  return (
    <div className="flex h-screen flex-col bg-canvas">
      <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5">
        <div className="flex items-center gap-3">
          <Link to="/teacher" className="rounded p-1.5 text-ink-muted hover:bg-subtle" aria-label="Back to dashboard">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <Input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleSave({ title: e.target.value });
            }}
            className="h-8 w-64 border-none bg-transparent px-1 font-display text-base font-semibold shadow-none focus-visible:ring-1"
          />
          <span className="text-xs text-ink-muted">
            {lastSaved ? `Saved ${format(lastSaved, "h:mm a")}` : "All changes saved"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {incompleteCount > 0 && (
            <span className="text-xs text-destructive">{incompleteCount} incomplete question{incompleteCount > 1 ? "s" : ""}</span>
          )}
          <Button variant="secondary" size="sm">
            <Eye className="h-4 w-4" /> Preview
          </Button>
          <Button size="sm" onClick={() => navigate(`/teacher/tests/${testId}/publish`)}>
            Publish
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <Filmstrip
          questions={questions}
          activeId={activeId}
          onSelect={setActiveId}
          onAdd={addQuestion}
          onDuplicate={duplicateQuestion}
          onDelete={deleteQuestion}
          onMove={moveQuestion}
        />
        {activeQuestion ? (
          <>
            <QuestionCanvas question={activeQuestion} onChange={(patch) => updateQuestion(activeQuestion.id, patch)} />
            <Inspector
              question={activeQuestion}
              onChange={(patch) => updateQuestion(activeQuestion.id, patch)}
              onConvertType={(replacement) => replaceQuestion(activeQuestion.id, replacement)}
            />
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-ink-muted">
            <div className="text-center">
              <p>No questions yet.</p>
              <Button className="mt-3" onClick={addQuestion}>Add your first slide</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
