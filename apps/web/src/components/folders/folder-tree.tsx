'use client';
import { ChevronRight, Folder, FolderOpen, Inbox, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { mapError } from '@parakh/core';
import { Button, cn, Dialog, Field, Input, Placeholder } from '@parakh/ui';
import { buildTree, descendantIds, type FolderNode, type FolderRow, useFolderMutations, useFolders } from './use-folders';


type TreeCtxValue = {
  expanded: Set<string>;
  setExpanded: React.Dispatch<React.SetStateAction<Set<string>>>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  over: string | null;
  dropProps: (target: string | null) => Record<string, unknown>;
  dropError: { id: string; message: string } | null;
  setDialog: (d: { mode: 'create' | 'rename'; parent?: string | null; node?: FolderRow }) => void;
  setMoveFor: (f: FolderRow) => void;
  setConfirmDelete: (f: FolderRow) => void;
};
const TreeCtx = createContext<TreeCtxValue | null>(null);

type Props = {
  selected: string | null;               // null = all
  onSelect: (id: string | null) => void;
  allLabel?: string;
  /** Accept other draggable things (materials, questions) dropped on a folder. */
  onDropItem?: (folderId: string | null, payload: string) => void;
};

export function FolderTree({ selected, onSelect, allLabel = 'All', onDropItem }: Props) {
  const folders = useFolders();
  const m = useFolderMutations();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<{ mode: 'create' | 'rename'; parent?: string | null; node?: FolderRow } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FolderRow | null>(null);
  const [dropError, setDropError] = useState<{ id: string; message: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [moveFor, setMoveFor] = useState<FolderRow | null>(null);

  useEffect(() => {
    if (!dropError) return;
    const t = setTimeout(() => setDropError(null), 5000);
    return () => clearTimeout(t);
  }, [dropError]);

  const rows = folders.data ?? [];
  const tree = buildTree(rows);

  async function moveFolder(id: string, parent: string | null) {
    if (id === parent) return;
    // Pre-check so the rejection appears on the drop target before anything re-renders.
    if (parent && descendantIds(rows, id).has(parent)) {
      setDropError({ id: parent, message: "A folder can't be moved inside itself or one of its own subfolders." });
      return;
    }
    try {
      await m.move.mutateAsync({ id, parent_id: parent });
      if (parent) setExpanded((s) => new Set(s).add(parent));
    } catch (e) {
      setDropError({ id: parent ?? 'root', message: m.dupe(e) || mapError(e).message });
    }
  }

  function onDrop(e: React.DragEvent, target: string | null) {
    e.preventDefault();
    setOver(null);
    const folderId = e.dataTransfer.getData('application/x-parakh-folder');
    if (folderId) return void moveFolder(folderId, target);
    const item = e.dataTransfer.getData('application/x-parakh-item');
    if (item && onDropItem) onDropItem(target, item);
  }

  const dropProps = (target: string | null) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(target ?? 'root'); },
    onDragLeave: () => setOver((o) => (o === (target ?? 'root') ? null : o)),
    onDrop: (e: React.DragEvent) => onDrop(e, target),
  });

  const ctxValue: TreeCtxValue = { expanded, setExpanded, selected, onSelect, over, dropProps, dropError, setDialog, setMoveFor, setConfirmDelete };
  return (
    <TreeCtx.Provider value={ctxValue}>
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-medium text-muted-foreground">Folders</h2>
        <Button variant="ghost" size="icon-sm" aria-label="New folder" onClick={() => setDialog({ mode: 'create', parent: null })}><Plus aria-hidden /></Button>
      </div>
      <div
        {...dropProps(null)}
        className={cn('flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm', selected === null ? 'bg-accent font-medium' : 'hover:bg-accent/60', over === 'root' && 'outline-2 outline-offset-[-2px] outline-foreground')}
        onClick={() => onSelect(null)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(null); }}
      >
        <Inbox className="size-4 text-muted-foreground" aria-hidden /> {allLabel}
      </div>
      {dropError?.id === 'root' ? <p role="alert" className="mx-2 rounded border border-foreground bg-card px-2 py-1.5 text-xs">{dropError.message}</p> : null}
      {folders.isPending ? <Placeholder className="h-24" /> : (
        <ul aria-label="Folder tree">{tree.map((n) => <Row key={n.id} node={n} />)}</ul>
      )}
      {!folders.isPending && !rows.length ? <p className="px-2 text-xs text-muted-foreground">No folders yet. Use + to make one, for example one per unit.</p> : null}
      {rows.length ? <p className="px-2 text-xs text-muted-foreground">Drag folders to nest them; drop on “{allLabel}” to move to the top.</p> : null}

      <NameDialog
        state={dialog}
        onClose={() => setDialog(null)}
        onSubmit={async (name) => {
          if (dialog?.mode === 'rename' && dialog.node) await m.rename.mutateAsync({ id: dialog.node.id, name });
          else {
            const r = await m.create.mutateAsync({ name, parent_id: dialog?.parent ?? null });
            if (dialog?.parent) setExpanded((s) => new Set(s).add(dialog.parent!));
            if (r) onSelect(r.id);
          }
          setDialog(null);
        }}
      />

      <Dialog open={!!moveFor} onClose={() => setMoveFor(null)} title={`Move “${moveFor?.name ?? ''}”`}>
        <ul className="space-y-0.5">
          <li><button type="button" className="h-9 w-full cursor-pointer rounded px-2 text-left text-sm hover:bg-accent" onClick={() => { void moveFolder(moveFor!.id, null); setMoveFor(null); }}>Top level</button></li>
          {moveFor ? rows.filter((r) => !descendantIds(rows, moveFor.id).has(r.id)).map((r) => (
            <li key={r.id}><button type="button" className="h-9 w-full cursor-pointer rounded px-2 text-left text-sm hover:bg-accent" onClick={() => { void moveFolder(moveFor.id, r.id); setMoveFor(null); }}>{pathOf(rows, r.id)}</button></li>
          )) : null}
        </ul>
      </Dialog>

      <Dialog open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title={`Delete “${confirmDelete?.name ?? ''}”?`}
        description="Subfolders are deleted too. Materials and questions inside are kept and move to “All”."
        footer={<><Button variant="ghost" onClick={() => setConfirmDelete(null)}>Keep folder</Button>
          <Button variant="destructive" onClick={async () => { await m.remove.mutateAsync(confirmDelete!.id); if (selected && descendantIds(rows, confirmDelete!.id).has(selected)) onSelect(null); setConfirmDelete(null); }}>Delete folder</Button></>} />
    </div>
    </TreeCtx.Provider>
  );
}

function Row({ node }: { node: FolderNode }) {
const { expanded, setExpanded, selected, onSelect, over, dropProps, dropError, setDialog, setMoveFor, setConfirmDelete } = useContext(TreeCtx)!;
  const open = expanded.has(node.id);
  const active = selected === node.id;
  const [menu, setMenu] = useState(false);
  return (
    <li>
      <div
        draggable
        onDragStart={(e) => { e.dataTransfer.setData('application/x-parakh-folder', node.id); e.dataTransfer.effectAllowed = 'move'; }}
        {...dropProps(node.id)}
        className={cn(
          'group flex h-9 items-center gap-1 rounded-md pr-1 text-sm',
          active ? 'bg-accent font-medium' : 'hover:bg-accent/60',
          over === node.id && 'outline-2 outline-offset-[-2px] outline-foreground',
        )}
        style={{ paddingLeft: 4 + node.depth * 14 }}
      >
        <button
          type="button"
          aria-label={open ? `Collapse ${node.name}` : `Expand ${node.name}`}
          className={cn('grid size-6 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground', !node.children.length && 'invisible')}
          onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(node.id)) n.delete(node.id); else n.add(node.id); return n; })}
        >
          <ChevronRight className={cn('size-3.5', open && 'rotate-90')} aria-hidden />
        </button>
        <button type="button" onClick={() => onSelect(node.id)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left">
          {active ? <FolderOpen className="size-4 shrink-0" aria-hidden /> : <Folder className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
          <span className="truncate">{node.name}</span>
        </button>
        <div className="relative">
          <button type="button" aria-label={`Actions for ${node.name}`} aria-expanded={menu} onClick={() => setMenu((x) => !x)}
            className="grid size-7 cursor-pointer place-items-center rounded text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-background aria-expanded:opacity-100">
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
          {menu ? (
            <>
              <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
              <div role="menu" className="absolute top-8 right-0 z-20 w-44 rounded-md border bg-card p-1 shadow-lg">
                {[
                  { label: 'New subfolder', Icon: Plus, fn: () => setDialog({ mode: 'create', parent: node.id }) },
                  { label: 'Rename', Icon: Pencil, fn: () => setDialog({ mode: 'rename', node }) },
                  { label: 'Move to…', Icon: Folder, fn: () => setMoveFor(node) },
                  { label: 'Delete', Icon: Trash2, fn: () => setConfirmDelete(node) },
                ].map(({ label, Icon, fn }) => (
                  <button key={label} role="menuitem" type="button" onClick={() => { setMenu(false); fn(); }}
                    className="flex h-9 w-full cursor-pointer items-center gap-2 rounded px-2 text-left text-sm hover:bg-accent">
                    <Icon className="size-4 text-muted-foreground" aria-hidden /> {label}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>
      {dropError?.id === node.id ? <p role="alert" className="mx-2 my-1 rounded border border-foreground bg-card px-2 py-1.5 text-xs">{dropError.message}</p> : null}
      {open && node.children.length ? <ul>{node.children.map((c) => <Row key={c.id} node={c} />)}</ul> : null}
    </li>
  );
}


function pathOf(rows: FolderRow[], id: string) {
  const parts: string[] = [];
  let cur = rows.find((r) => r.id === id);
  while (cur) { parts.unshift(cur.name); cur = rows.find((r) => r.id === cur!.parent_id); }
  return parts.join(' / ');
}

function NameDialog({ state, onClose, onSubmit }: { state: { mode: 'create' | 'rename'; node?: FolderRow } | null; onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!state} onClose={onClose} title={state?.mode === 'rename' ? 'Rename folder' : 'New folder'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="folder-name" disabled={busy}>{state?.mode === 'rename' ? 'Rename' : 'Create folder'}</Button></>}>
      <form id="folder-name" onSubmit={async (e) => {
        e.preventDefault();
        const name = ref.current?.value.trim();
        if (!name) return;
        setBusy(true);
        try { await onSubmit(name); } catch { /* toast already shown */ } finally { setBusy(false); }
      }}>
        <Field label="Name" htmlFor="folder-name-input">
          <Input ref={ref} id="folder-name-input" defaultValue={state?.node?.name ?? ''} autoFocus required maxLength={120} />
        </Field>
      </form>
    </Dialog>
  );
}
