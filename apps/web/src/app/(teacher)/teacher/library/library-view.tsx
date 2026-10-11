'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, MoreHorizontal, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Badge, Button, Dialog, EmptyState, PageHeader, Placeholder, Select, Table, TBody, Td, Th, THead, toast, Tr,
} from '@parakh/ui';
import { FolderTree } from '@/components/folders/folder-tree';
import { folderPath, useFolders } from '@/components/folders/use-folders';
import { sb, toastError, unwrap } from '@/lib/db';
import { fmtBytes, fmtDate } from '@/lib/format';
import { ACCEPT, checkFile, uploadMaterial } from './upload';

type Material = {
  id: string; title: string; source_type: string; size_bytes: number | null; status: string;
  error_message: string | null; storage_path: string | null; folder_id: string | null; created_at: string;
};

const STATUS: Record<string, string> = {
  queued: 'Uploaded · AI processing not yet enabled',
  extracting: 'Extracting text', chunking: 'Chunking', embedding: 'Embedding', ready: 'Ready', failed: 'Failed',
};

export function LibraryView() {
  const qc = useQueryClient();
  const folders = useFolders();
  const [folder, setFolder] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [confirm, setConfirm] = useState<Material | null>(null);

  const materials = useQuery({
    queryKey: ['materials', folder],
    queryFn: async () => {
      let q = sb().from('materials').select('id, title, source_type, size_bytes, status, error_message, storage_path, folder_id, created_at').order('created_at', { ascending: false });
      if (folder) q = q.eq('folder_id', folder);
      return unwrap(await q) as Material[];
    },
  });

  const move = useMutation({
    mutationFn: async (v: { id: string; folder_id: string | null }) => unwrap(await sb().from('materials').update({ folder_id: v.folder_id }).eq('id', v.id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['materials'] }); toast('Material moved'); },
    onError: (e) => toastError(e),
  });
  const remove = useMutation({
    mutationFn: async (m: Material) => {
      if (m.storage_path) await sb().storage.from('materials').remove([m.storage_path]);
      unwrap(await sb().from('materials').delete().eq('id', m.id));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['materials'] }); toast('Material deleted'); setConfirm(null); },
    onError: (e) => toastError(e),
  });

  async function download(m: Material) {
    if (!m.storage_path) return;
    const { data, error } = await sb().storage.from('materials').createSignedUrl(m.storage_path, 60);
    if (error) return toastError(error);
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  const rows = folders.data ?? [];
  return (
    <>
      <PageHeader
        title="Library"
        description="Your course material, organised in folders. Uploads are stored now; question generation from them arrives with the AI pipeline."
        actions={<Button onClick={() => setUploadOpen(true)}><Upload aria-hidden /> Upload material</Button>}
      />
      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <div className="lg:border-r lg:pr-4">
          <FolderTree selected={folder} onSelect={setFolder} allLabel="All material" onDropItem={(fid, id) => move.mutate({ id, folder_id: fid })} />
        </div>
        <section aria-label="Materials" className="min-w-0">
          <h2 className="mb-3 text-sm text-muted-foreground">{folder ? folderPath(rows, folder) : 'All material'}</h2>
          {materials.isPending ? <Placeholder className="h-48" /> : materials.isError ? (
            <EmptyState title="Couldn't load your material">Check your connection and reload.</EmptyState>
          ) : !materials.data.length ? (
            <EmptyState icon={<FileText />} title={folder ? 'This folder is empty' : 'Upload your first PDF'}
              action={<Button onClick={() => setUploadOpen(true)}><Upload aria-hidden /> Upload material</Button>}>
              Add lecture notes, slides or a textbook chapter — PDF, Word, PowerPoint, .txt or .md, up to 50 MB each.
            </EmptyState>
          ) : (
            <div className="rounded-lg border bg-card">
              <Table>
                <THead><Tr><Th>Title</Th><Th>Type</Th><Th className="text-right">Size</Th><Th>Status</Th><Th>Uploaded</Th><Th /></Tr></THead>
                <TBody>
                  {materials.data.map((m) => (
                    <Tr key={m.id} draggable onDragStart={(e) => e.dataTransfer.setData('application/x-parakh-item', m.id)}>
                      <Td className="max-w-72"><span className="block truncate font-medium">{m.title}</span>{!folder && m.folder_id ? <span className="block truncate text-xs text-muted-foreground">{folderPath(rows, m.folder_id)}</span> : null}</Td>
                      <Td className="font-mono text-xs uppercase">{m.source_type}</Td>
                      <Td className="text-right tabular-nums">{fmtBytes(m.size_bytes)}</Td>
                      <Td><Badge variant={m.status === 'failed' ? 'strong' : 'muted'} title={m.error_message ?? undefined}>{STATUS[m.status] ?? m.status}</Badge></Td>
                      <Td className="whitespace-nowrap text-muted-foreground">{fmtDate(m.created_at)}</Td>
                      <Td className="text-right"><RowMenu m={m} folders={rows} onMove={(fid) => move.mutate({ id: m.id, folder_id: fid })} onDownload={() => download(m)} onDelete={() => setConfirm(m)} /></Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </section>
      </div>

      <UploadDialog open={uploadOpen} folder={folder} folderName={folder ? folderPath(rows, folder) : null} onClose={() => setUploadOpen(false)} />
      <Dialog open={!!confirm} onClose={() => setConfirm(null)} title={`Delete “${confirm?.title ?? ''}”?`}
        description="The file is removed from storage. Questions you wrote by hand are not affected."
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Keep it</Button><Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(confirm!)}><Trash2 aria-hidden /> Delete material</Button></>} />
    </>
  );
}

function RowMenu({ m, folders, onMove, onDownload, onDelete }: { m: Material; folders: { id: string; name: string; parent_id: string | null; position: number }[]; onMove: (f: string | null) => void; onDownload: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-block text-left">
      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${m.title}`} aria-expanded={open} onClick={() => setOpen((x) => !x)}><MoreHorizontal aria-hidden /></Button>
      {open ? (
        <>
          <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 z-20 mt-1 w-64 space-y-1 rounded-md border bg-card p-2 shadow-lg">
            <button role="menuitem" type="button" className="flex h-9 w-full cursor-pointer items-center gap-2 rounded px-2 text-sm hover:bg-accent" onClick={() => { setOpen(false); onDownload(); }}><Download className="size-4" aria-hidden /> Download</button>
            <label className="block px-2 pt-1 text-xs text-muted-foreground" htmlFor={`mv-${m.id}`}>Move to folder</label>
            <Select id={`mv-${m.id}`} value={m.folder_id ?? ''} onChange={(e) => { setOpen(false); onMove(e.target.value || null); }}>
              <option value="">No folder</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{folderPath(folders, f.id)}</option>)}
            </Select>
            <button role="menuitem" type="button" className="flex h-9 w-full cursor-pointer items-center gap-2 rounded px-2 text-sm hover:bg-accent" onClick={() => { setOpen(false); onDelete(); }}><Trash2 className="size-4" aria-hidden /> Delete</button>
          </div>
        </>
      ) : null}
    </div>
  );
}

type Item = { file: File; state: 'waiting' | 'uploading' | 'done' | 'duplicate' | 'rejected' | 'error'; pct: number; note?: string };

function UploadDialog({ open, folder, folderName, onClose }: { open: boolean; folder: string | null; folderName: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function add(files: FileList | null) {
    if (!files) return;
    setItems((cur) => [...cur, ...Array.from(files).map((file) => {
      const problem = checkFile(file);
      return { file, pct: 0, state: problem ? 'rejected' : 'waiting', note: problem ?? undefined } as Item;
    })]);
  }

  async function start() {
    setBusy(true);
    for (let i = 0; i < items.length; i++) {
      if (items[i]!.state !== 'waiting') continue;
      const patch = (p: Partial<Item>) => setItems((cur) => cur.map((it, j) => (j === i ? { ...it, ...p } : it)));
      patch({ state: 'uploading' });
      try {
        const r = await uploadMaterial(items[i]!.file, folder, (pct) => patch({ pct }));
        patch(r.status === 'duplicate' ? { state: 'duplicate', note: `Already in your library as “${r.title}”.` } : { state: 'done', pct: 100 });
      } catch (e) {
        patch({ state: 'error', note: e instanceof Error ? e.message : 'Upload failed. Try again.' });
      }
    }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ['materials'] });
  }

  const close = () => { if (!busy) { setItems([]); onClose(); } };
  const waiting = items.filter((i) => i.state === 'waiting').length;
  return (
    <Dialog open={open} onClose={close} title="Upload material" description={folderName ? `Into ${folderName}` : 'Into your library (no folder)'}
      footer={<><Button variant="ghost" onClick={close} disabled={busy}>{items.some((i) => i.state === 'done') ? 'Done' : 'Cancel'}</Button>
        <Button onClick={start} disabled={busy || !waiting}><Upload aria-hidden /> Upload {waiting ? `${waiting} file${waiting === 1 ? '' : 's'}` : ''}</Button></>}>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={`flex flex-col items-center rounded-lg border-2 border-dashed px-4 py-8 text-center ${drag ? 'border-foreground bg-accent' : 'border-input'}`}
      >
        <Upload className="mb-2 size-6 text-muted-foreground" aria-hidden />
        <p className="text-sm">Drop files here, or</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => input.current?.click()}>Choose files</Button>
        <input ref={input} type="file" multiple hidden accept={Object.keys(ACCEPT).map((e) => '.' + e).join(',')} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <p className="mt-3 text-xs text-muted-foreground">PDF, DOCX, PPTX, TXT or MD · up to 50 MB each</p>
      </div>
      {items.length ? (
        <ul className="mt-4 space-y-2">
          {items.map((it, i) => (
            <li key={i} className="rounded-md border px-3 py-2">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate">{it.file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {it.state === 'uploading' ? `${it.pct}%` : it.state === 'done' ? 'Uploaded' : it.state === 'waiting' ? fmtBytes(it.file.size) : it.state === 'duplicate' ? 'Skipped' : 'Not uploaded'}
                </span>
              </div>
              {it.state === 'uploading' || it.state === 'done' ? (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={it.pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-foreground" style={{ width: `${it.pct}%` }} />
                </div>
              ) : null}
              {it.note ? <p className="mt-1 text-xs text-muted-foreground">{it.note}</p> : null}
              {it.state === 'done' ? <p className="mt-1 text-xs text-muted-foreground">Uploaded · AI processing not yet enabled.</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Dialog>
  );
}
