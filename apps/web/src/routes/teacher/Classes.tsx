import * as React from "react";
import { Link } from "react-router-dom";
import { Plus, Users2 } from "lucide-react";
import { useClassGroups, useCreateClassGroup } from "../../lib/queries";
import { Button } from "../../components/ui/button";
import { Input, Label } from "../../components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../components/ui/dialog";

export function Classes() {
  const { data: classGroups = [], isLoading } = useClassGroups();
  const createClassGroup = useCreateClassGroup();
  const [name, setName] = React.useState("");
  const [institution, setInstitution] = React.useState("");
  const [open, setOpen] = React.useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await createClassGroup.mutateAsync({ name, institution });
    setOpen(false);
    setName("");
    setInstitution("");
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold text-ink-primary">Classes</h1>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4" /> New class
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New class</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCreate} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="class-name">Class name</Label>
                <Input id="class-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="CSE-D, Sem 5" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="class-institution">Institution</Label>
                <Input
                  id="class-institution"
                  required
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="National Institute of Engineering & Technology"
                />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createClassGroup.isPending}>
                  Create class
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="mt-6 h-32 animate-pulse rounded-lg bg-subtle" />
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {classGroups.map((group) => (
            <Link
              key={group.id}
              to={`/teacher/classes/${group.id}`}
              className="rounded-lg border border-border bg-surface p-4 hover:border-border-strong"
            >
              <Users2 className="h-5 w-5 text-ink-muted" />
              <p className="mt-2 font-display font-semibold text-ink-primary">{group.name}</p>
              <p className="text-sm text-ink-muted">{group.institution}</p>
              <p className="mt-2 font-tabular text-sm text-ink-secondary">{group.roster.length} students</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
