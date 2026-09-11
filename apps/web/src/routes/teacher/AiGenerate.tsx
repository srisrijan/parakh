import * as React from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Sparkles, Upload, X } from "lucide-react";
import type { AssetStatus, Question, QuestionType } from "@parakh/core";
import { createId } from "@parakh/core";
import { useCreateTest, useUploadedAssets, useUpdateTest } from "../../lib/queries";
import * as api from "../../lib/mockApi";
import { generateDraftQuestions } from "../../features/ai/aiFakeGeneration";
import { Filmstrip } from "../../features/builder/Filmstrip";
import { QuestionCanvas } from "../../features/builder/QuestionCanvas";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import { cn } from "../../lib/utils";
import { useToast } from "../../components/ui/toast";

interface StagedAsset {
  id: string;
  filename: string;
  status: AssetStatus;
  topics: string[];
}

const STAGE_SEQUENCE: AssetStatus[] = ["uploading", "extracting", "embedding", "ready"];
const TOPIC_POOL = ["Process Scheduling", "Deadlocks", "Synchronization", "Trees", "Tree Traversals"];
const ALL_TYPES: QuestionType[] = ["mcq_single", "mcq_multi", "true_false", "short_answer", "numeric"];

export function AiGenerate() {
  const navigate = useNavigate();
  const { data: existingAssets = [] } = useUploadedAssets();
  const createTest = useCreateTest();
  const { toast } = useToast();

  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [staged, setStaged] = React.useState<StagedAsset[]>([]);
  const [selectedAssetId, setSelectedAssetId] = React.useState<string | null>(null);

  const [count, setCount] = React.useState(8);
  const [difficultyMix, setDifficultyMix] = React.useState({ easy: 40, medium: 40, hard: 20 });
  const [types, setTypes] = React.useState<QuestionType[]>(["mcq_single", "true_false"]);
  const [topics, setTopics] = React.useState<string[]>([]);

  const [drafts, setDrafts] = React.useState<Question[]>([]);
  const [streamedCount, setStreamedCount] = React.useState(0);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [testId, setTestId] = React.useState<string | null>(null);
  const updateTest = useUpdateTest(testId ?? "");

  function handleFiles(files: FileList | null) {
    if (!files) return;
    Array.from(files).forEach((file) => {
      const id = createId("asset");
      const willFail = Math.random() < 0.15;
      setStaged((prev) => [...prev, { id, filename: file.name, status: "uploading", topics: [] }]);
      let stageIndex = 0;
      const advance = () => {
        stageIndex += 1;
        if (willFail && stageIndex === 2) {
          setStaged((prev) => prev.map((a) => (a.id === id ? { ...a, status: "failed" } : a)));
          return;
        }
        const nextStatus = STAGE_SEQUENCE[stageIndex];
        if (!nextStatus) return;
        setStaged((prev) =>
          prev.map((a) =>
            a.id === id
              ? { ...a, status: nextStatus, topics: nextStatus === "ready" ? TOPIC_POOL.slice(0, 3) : a.topics }
              : a
          )
        );
        if (nextStatus !== "ready") setTimeout(advance, 1200 + Math.random() * 1400);
        else setSelectedAssetId(id);
      };
      setTimeout(advance, 1500 + Math.random() * 1500);
    });
  }

  function retryUpload(id: string) {
    setStaged((prev) => prev.map((a) => (a.id === id ? { ...a, status: "uploading" } : a)));
    setTimeout(() => {
      setStaged((prev) => prev.map((a) => (a.id === id ? { ...a, status: "ready", topics: TOPIC_POOL.slice(0, 3) } : a)));
      setSelectedAssetId(id);
    }, 1800);
  }

  const chosenAsset = staged.find((a) => a.id === selectedAssetId) ?? existingAssets.find((a) => a.id === selectedAssetId);
  const availableTopics = staged.find((a) => a.id === selectedAssetId)?.topics ?? existingAssets.find((a) => a.id === selectedAssetId)?.topics ?? TOPIC_POOL;

  async function startGeneration() {
    const test = await createTest.mutateAsync({ title: `Draft from ${chosenAsset?.filename ?? "course material"}`, mode: "live", audience: "class", folderId: null });
    setTestId(test.id);
    const generated = generateDraftQuestions({
      count,
      difficultyMix,
      types: types.length ? types : ALL_TYPES,
      topics,
      assetName: chosenAsset?.filename ?? "Course material",
      assetId: selectedAssetId ?? "asset",
    });
    setStep(3);
    setDrafts([]);
    setStreamedCount(0);
    generated.forEach((q, i) => {
      setTimeout(() => {
        setDrafts((prev) => {
          const next = [...prev, q];
          updateTest.mutate({ questions: next });
          return next;
        });
        setStreamedCount((c) => c + 1);
        setActiveId((prev) => prev ?? q.id);
      }, i * 550);
    });
  }

  const unreviewedCount = drafts.filter((q) => !q.reviewed).length;

  function updateDraft(id: string, patch: Partial<Question>) {
    setDrafts((prev) => {
      const next = prev.map((q) => (q.id === id ? { ...q, ...patch } : q));
      updateTest.mutate({ questions: next });
      return next;
    });
  }

  function approve(id: string) {
    updateDraft(id, { reviewed: true });
  }

  function deleteDraft(id: string) {
    setDrafts((prev) => {
      const next = prev.filter((q) => q.id !== id);
      updateTest.mutate({ questions: next });
      return next;
    });
  }

  function regenerate(id: string) {
    const [replacement] = generateDraftQuestions({ count: 1, difficultyMix, types: types.length ? types : ALL_TYPES, topics, assetName: chosenAsset?.filename ?? "Course material", assetId: selectedAssetId ?? "asset" });
    if (replacement) updateDraft(id, { ...replacement, id });
  }

  const activeDraft = drafts.find((q) => q.id === activeId) ?? null;

  if (step === 3) {
    return (
      <div className="flex h-screen flex-col bg-canvas">
        <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5">
          <p className="flex items-center gap-2 font-display font-semibold text-ink-primary">
            <Sparkles className="h-4 w-4 text-accent" /> Reviewing AI drafts
          </p>
          <div className="flex items-center gap-3">
            <span className="text-sm text-ink-muted">{unreviewedCount} unreviewed</span>
            <Button disabled={unreviewedCount > 0 || !testId} onClick={() => navigate(`/teacher/tests/${testId}/publish`)}>
              Publish
            </Button>
          </div>
        </header>
        <div className="flex min-h-0 flex-1">
          <Filmstrip
            questions={drafts}
            activeId={activeId}
            onSelect={setActiveId}
            onAdd={() => {}}
            onDuplicate={() => {}}
            onDelete={deleteDraft}
            onMove={() => {}}
          />
          {activeDraft ? (
            <div className="flex flex-1 flex-col">
              <div className="flex items-center gap-2 border-b border-border bg-subtle px-6 py-2 text-sm">
                <Badge variant="accent">
                  From {activeDraft.sourceRef?.assetName} · {activeDraft.sourceRef?.chunkLabel}
                </Badge>
                {activeDraft.reviewed && <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Approved</Badge>}
              </div>
              <QuestionCanvas question={activeDraft} onChange={(patch) => updateDraft(activeDraft.id, patch)} />
              <div className="flex items-center gap-2 border-t border-border p-4">
                <Button onClick={() => approve(activeDraft.id)} disabled={activeDraft.reviewed}>
                  <CheckCircle2 className="h-4 w-4" /> Approve
                </Button>
                <Button variant="secondary" onClick={() => regenerate(activeDraft.id)}>Regenerate</Button>
                <Button variant="ghost" className="text-destructive" onClick={() => deleteDraft(activeDraft.id)}>Delete</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-ink-muted">
              {streamedCount < count ? "Drafting questions…" : "No questions left to review."}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="flex items-center gap-2 font-display text-2xl font-semibold text-ink-primary">
        <Sparkles className="h-5 w-5 text-accent" /> Generate a test from your material
      </h1>

      <div className="mt-2 flex gap-4 text-sm text-ink-muted">
        <span className={step === 1 ? "font-semibold text-accent" : ""}>1. Source</span>
        <span className={step === 2 ? "font-semibold text-accent" : ""}>2. Configure</span>
        <span>3. Review</span>
      </div>

      {step === 1 && (
        <div className="mt-6">
          <label
            className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface p-10 text-center hover:border-accent"
          >
            <Upload className="h-8 w-8 text-ink-muted" />
            <p className="font-medium text-ink-primary">Drop a PDF or click to upload</p>
            <p className="text-sm text-ink-muted">Lecture notes, slides, or a textbook chapter</p>
            <input type="file" className="hidden" multiple accept=".pdf" onChange={(e) => handleFiles(e.target.files)} />
          </label>

          {staged.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              {staged.map((asset) => (
                <div key={asset.id} className="flex items-center justify-between rounded-lg border border-border bg-surface p-3">
                  <div>
                    <p className="text-sm font-medium text-ink-primary">{asset.filename}</p>
                    <p className="text-xs capitalize text-ink-muted">{asset.status === "failed" ? "Failed" : asset.status}</p>
                  </div>
                  {asset.status === "failed" ? (
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-destructive" />
                      <Button size="sm" variant="secondary" onClick={() => retryUpload(asset.id)}>Retry</Button>
                    </div>
                  ) : asset.status === "ready" ? (
                    <button
                      onClick={() => setSelectedAssetId(asset.id)}
                      className={cn("rounded-full border px-3 py-1 text-xs font-medium", selectedAssetId === asset.id ? "border-accent bg-accent/10 text-accent" : "border-border text-ink-secondary")}
                    >
                      {selectedAssetId === asset.id ? "Selected" : "Use this"}
                    </button>
                  ) : (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                  )}
                </div>
              ))}
            </div>
          )}

          {existingAssets.length > 0 && (
            <div className="mt-6">
              <p className="text-sm font-medium text-ink-secondary">Or use previously uploaded material</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {existingAssets.map((asset) => (
                  <button
                    key={asset.id}
                    onClick={() => setSelectedAssetId(asset.id)}
                    className={cn("rounded-lg border px-3 py-2 text-left text-sm", selectedAssetId === asset.id ? "border-accent bg-accent/10" : "border-border")}
                  >
                    {asset.filename}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-8 flex justify-end">
            <Button disabled={!selectedAssetId} onClick={() => setStep(2)}>Continue</Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="mt-6 flex flex-col gap-6">
          <div className="flex items-center gap-3">
            <label className="w-40 text-sm font-medium text-ink-secondary">Number of questions</label>
            <Input type="number" className="w-24" value={count} onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))} />
          </div>

          <div>
            <p className="text-sm font-medium text-ink-secondary">Difficulty mix (must total 100%)</p>
            <div className="mt-2 flex flex-col gap-2">
              {(["easy", "medium", "hard"] as const).map((level) => (
                <div key={level} className="flex items-center gap-3">
                  <span className="w-16 text-sm capitalize text-ink-secondary">{level}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={difficultyMix[level]}
                    onChange={(e) => setDifficultyMix((prev) => ({ ...prev, [level]: Number(e.target.value) }))}
                    className="flex-1"
                  />
                  <span className="w-10 font-tabular text-sm text-ink-secondary">{difficultyMix[level]}%</span>
                </div>
              ))}
              <p className={cn("text-xs", Object.values(difficultyMix).reduce((a, b) => a + b, 0) === 100 ? "text-ink-muted" : "text-destructive")}>
                Total: {Object.values(difficultyMix).reduce((a, b) => a + b, 0)}%
              </p>
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-ink-secondary">Question types</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ALL_TYPES.map((t) => (
                <button
                  key={t}
                  onClick={() => setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))}
                  className={cn("rounded-full border px-3 py-1 text-xs font-medium capitalize", types.includes(t) ? "border-accent bg-accent/10 text-accent" : "border-border text-ink-secondary")}
                >
                  {t.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-ink-secondary">Topics detected</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {availableTopics.map((topic) => {
                const active = topics.includes(topic);
                return (
                  <button
                    key={topic}
                    onClick={() => setTopics((prev) => (active ? prev.filter((t) => t !== topic) : [...prev, topic]))}
                    className={cn("flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium", active ? "border-accent bg-accent/10 text-accent" : "border-border text-ink-secondary")}
                  >
                    {topic}
                    {active && <X className="h-3 w-3" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between border-t border-border pt-6">
            <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
            <Button onClick={startGeneration} disabled={createTest.isPending || types.length === 0}>Generate questions</Button>
          </div>
        </div>
      )}
    </div>
  );
}
