import * as React from "react";
import { useParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Upload } from "lucide-react";
import type { RosterEntry } from "@parakh/core";
import { useClassGroup, useImportRoster } from "../../lib/queries";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import { useToast } from "../../components/ui/toast";

interface ParsedRow {
  raw: string;
  rollNumber?: string;
  name?: string;
  email?: string;
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseCsv(text: string): ParsedRow[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((raw) => {
      const parts = raw.split(",").map((p) => p.trim());
      const [rollNumber, name, email] = parts;
      if (parts.length < 3) return { raw, error: "Expected 3 columns: roll number, name, email" };
      if (!rollNumber) return { raw, error: "Missing roll number" };
      if (!name) return { raw, error: "Missing name" };
      if (!email || !EMAIL_RE.test(email)) return { raw, error: "Invalid email" };
      return { raw, rollNumber, name, email };
    });
}

export function ClassRoster() {
  const { classId } = useParams();
  const { data: classGroup, isLoading } = useClassGroup(classId);
  const importRoster = useImportRoster(classId ?? "");
  const { toast } = useToast();
  const [csvText, setCsvText] = React.useState("");
  const [preview, setPreview] = React.useState<ParsedRow[] | null>(null);

  if (isLoading) return <div className="p-6"><div className="h-64 animate-pulse rounded-lg bg-subtle" /></div>;
  if (!classGroup) return <div className="p-6 text-ink-muted">Class not found.</div>;

  const validRows = preview?.filter((r) => !r.error) ?? [];
  const invalidRows = preview?.filter((r) => r.error) ?? [];

  async function confirmImport() {
    const entries: RosterEntry[] = validRows.map((r) => ({
      rollNumber: r.rollNumber!,
      name: r.name!,
      email: r.email!,
      status: "active",
    }));
    await importRoster.mutateAsync(entries);
    toast({ title: "Roster updated", description: `${entries.length} students imported.` });
    setPreview(null);
    setCsvText("");
  }

  return (
    <div className="p-6">
      <h1 className="font-display text-2xl font-semibold text-ink-primary">{classGroup.name}</h1>
      <p className="text-sm text-ink-muted">{classGroup.institution} · {classGroup.roster.length} students</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[480px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-subtle text-left text-xs uppercase tracking-wide text-ink-muted">
                <th className="px-4 py-2 font-medium">Roll number</th>
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Email</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {classGroup.roster.map((entry) => (
                <tr key={entry.rollNumber} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 font-tabular text-ink-secondary">{entry.rollNumber}</td>
                  <td className="px-4 py-2 text-ink-primary">{entry.name}</td>
                  <td className="px-4 py-2 text-ink-secondary">{entry.email}</td>
                  <td className="px-4 py-2">
                    <Badge variant={entry.status === "active" ? "success" : "outline"}>{entry.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="flex items-center gap-2 font-display font-semibold text-ink-primary">
            <Upload className="h-4 w-4" /> Add students
          </p>
          <p className="mt-1 text-xs text-ink-muted">Paste CSV rows: roll number, name, email</p>
          <Textarea
            className="mt-3 h-32 font-code text-xs"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"21CSED063, Aarav Sharma, aarav.sharma63@nietstudents.in"}
          />
          <Button className="mt-3 w-full" variant="secondary" onClick={() => setPreview(parseCsv(csvText))} disabled={!csvText.trim()}>
            Preview import
          </Button>

          {preview && (
            <div className="mt-4 flex flex-col gap-2 text-sm">
              <p className="flex items-center gap-1.5 text-success">
                <CheckCircle2 className="h-4 w-4" /> {validRows.length} rows look good
              </p>
              {invalidRows.length > 0 && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2">
                  <p className="flex items-center gap-1.5 font-medium text-destructive">
                    <AlertTriangle className="h-4 w-4" /> {invalidRows.length} rows need fixing
                  </p>
                  <ul className="mt-1 max-h-24 overflow-y-auto text-xs text-destructive/90">
                    {invalidRows.map((row, i) => (
                      <li key={i} className="truncate">{row.raw} — {row.error}</li>
                    ))}
                  </ul>
                </div>
              )}
              <Button onClick={confirmImport} disabled={validRows.length === 0 || importRoster.isPending}>
                Import {validRows.length} students
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
