'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mapError } from '@parakh/core';
import { toast } from '@parakh/ui';
import { currentUserId, sb, unwrap } from '@/lib/db';

export type FolderRow = { id: string; name: string; parent_id: string | null; position: number };
export type FolderNode = FolderRow & { children: FolderNode[]; depth: number };

export function buildTree(rows: FolderRow[]): FolderNode[] {
  const byId = new Map<string, FolderNode>();
  rows.forEach((r) => byId.set(r.id, { ...r, children: [], depth: 0 }));
  const roots: FolderNode[] = [];
  byId.forEach((n) => {
    const p = n.parent_id ? byId.get(n.parent_id) : undefined;
    if (p) p.children.push(n);
    else roots.push(n);
  });
  const sort = (list: FolderNode[], depth: number) => {
    list.sort((a, b) => a.name.localeCompare(b.name));
    list.forEach((n) => { n.depth = depth; sort(n.children, depth + 1); });
  };
  sort(roots, 0);
  return roots;
}

export function descendantIds(rows: FolderRow[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of rows) if (r.parent_id && out.has(r.parent_id) && !out.has(r.id)) { out.add(r.id); grew = true; }
  }
  return out;
}

export function folderPath(rows: FolderRow[], id: string | null): string {
  const parts: string[] = [];
  let cur = rows.find((r) => r.id === id);
  while (cur) { parts.unshift(cur.name); cur = rows.find((r) => r.id === cur!.parent_id); }
  return parts.join(' / ');
}

export function useFolders() {
  return useQuery({
    queryKey: ['folders'],
    queryFn: async () => unwrap(await sb().from('folders').select('id, name, parent_id, position').order('name')) as FolderRow[],
  });
}

export function useFolderMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['folders'] });
  const dupe = (e: unknown) => ((e as { code?: string }).code === '23505' ? 'A folder with that name already exists here.' : mapError(e).message);

  const create = useMutation({
    mutationFn: async (v: { name: string; parent_id: string | null }) => {
      const uid = await currentUserId();
      return unwrap(await sb().from('folders').insert({ owner_id: uid, name: v.name, parent_id: v.parent_id }).select('id').single());
    },
    onSuccess: done,
    onError: (e) => toast("Couldn't create the folder", { description: dupe(e) }),
  });
  const rename = useMutation({
    mutationFn: async (v: { id: string; name: string }) => unwrap(await sb().from('folders').update({ name: v.name }).eq('id', v.id)),
    onSuccess: done,
    onError: (e) => toast("Couldn't rename the folder", { description: dupe(e) }),
  });
  /** Errors are returned to the caller so the drop target can show them inline. */
  const move = useMutation({
    mutationFn: async (v: { id: string; parent_id: string | null }) => unwrap(await sb().from('folders').update({ parent_id: v.parent_id }).eq('id', v.id)),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await sb().from('folders').delete().eq('id', id)),
    onSuccess: () => { done(); qc.invalidateQueries({ queryKey: ['materials'] }); qc.invalidateQueries({ queryKey: ['questions'] }); },
    onError: (e) => toast("Couldn't delete the folder", { description: mapError(e).message }),
  });
  return { create, rename, move, remove, dupe };
}
