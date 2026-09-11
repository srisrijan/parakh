import { Link, useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { MoreHorizontal, Plus, Sparkles, Trash2 } from "lucide-react";
import { useCreateTest, useDeleteTest, useFolders, useTests } from "../../lib/queries";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { useToast } from "../../components/ui/toast";

const STATUS_VARIANT = {
  draft: "neutral",
  scheduled: "accent",
  live: "live",
  closed: "success",
} as const;

export function Dashboard() {
  const { data: tests, isLoading } = useTests();
  const { data: folders = [] } = useFolders();
  const createTest = useCreateTest();
  const deleteTest = useDeleteTest();
  const navigate = useNavigate();
  const { toast } = useToast();

  const rootFolder = folders.find((f) => f.parentId === null);
  const folderName = (id: string | null) => (id ? folders.find((f) => f.id === id)?.name ?? "—" : "—");

  async function handleNewTest() {
    const test = await createTest.mutateAsync({
      title: "Untitled test",
      mode: "live",
      audience: "class",
      folderId: rootFolder?.id ?? null,
    });
    navigate(`/teacher/tests/${test.id}/edit`);
  }

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="h-8 w-48 animate-pulse rounded bg-subtle" />
        <div className="mt-6 h-64 animate-pulse rounded-lg bg-subtle" />
      </div>
    );
  }

  if (!tests || tests.length === 0) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="font-display text-xl font-semibold text-ink-primary">No tests here yet</p>
        <p className="max-w-sm text-sm text-ink-muted">Build one by hand, slide by slide, or draft it from course material.</p>
        <div className="flex gap-3">
          <Button onClick={handleNewTest}>
            <Plus className="h-4 w-4" /> Build manually
          </Button>
          <Button variant="secondary" asChild>
            <Link to="/teacher/tests/new/ai">
              <Sparkles className="h-4 w-4" /> Generate with AI
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold text-ink-primary">Recent tests</h1>
        <Button onClick={handleNewTest} disabled={createTest.isPending}>
          <Plus className="h-4 w-4" /> New test
        </Button>
      </div>

      <div className="mt-6 overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-subtle text-left text-xs uppercase tracking-wide text-ink-muted">
              <th className="px-4 py-2 font-medium">Title</th>
              <th className="px-4 py-2 font-medium">Folder</th>
              <th className="px-4 py-2 font-medium">Mode</th>
              <th className="px-4 py-2 font-medium">Audience</th>
              <th className="px-4 py-2 font-medium">Questions</th>
              <th className="px-4 py-2 font-medium">Last run</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {tests.map((test) => (
              <tr key={test.id} className="border-b border-border last:border-0 hover:bg-subtle/60">
                <td className="px-4 py-2.5">
                  <Link to={`/teacher/tests/${test.id}/edit`} className="font-medium text-ink-primary hover:underline">
                    {test.title}
                  </Link>
                </td>
                <td className="px-4 py-2.5 text-ink-secondary">{folderName(test.folderId)}</td>
                <td className="px-4 py-2.5 capitalize text-ink-secondary">{test.mode}</td>
                <td className="px-4 py-2.5 capitalize text-ink-secondary">{test.audience}</td>
                <td className="px-4 py-2.5 font-tabular text-ink-secondary">{test.questions.length}</td>
                <td className="px-4 py-2.5 text-ink-secondary">
                  {formatDistanceToNow(test.updatedAt, { addSuffix: true })}
                </td>
                <td className="px-4 py-2.5">
                  <Badge variant={STATUS_VARIANT[test.status]}>{test.status}</Badge>
                </td>
                <td className="px-2 py-2.5 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="rounded p-1.5 text-ink-muted hover:bg-border/40" aria-label="Row actions">
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => navigate(`/teacher/tests/${test.id}/edit`)}>Edit</DropdownMenuItem>
                      {test.status !== "draft" && (
                        <DropdownMenuItem onSelect={() => navigate(`/teacher/tests/${test.id}/results`)}>
                          View results
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => navigate(`/teacher/tests/${test.id}/publish`)}>
                        Publish
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive"
                        onSelect={async () => {
                          await deleteTest.mutateAsync(test.id);
                          toast({ title: "Test deleted", description: test.title });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
