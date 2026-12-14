'use client';
import { currentUserId, sb, unwrap } from '@/lib/db';

export const MAX_BYTES = 50 * 1024 * 1024;
export const ACCEPT: Record<string, { type: 'pdf' | 'docx' | 'pptx' | 'txt' | 'md'; mime: string }> = {
  pdf: { type: 'pdf', mime: 'application/pdf' },
  docx: { type: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  pptx: { type: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  txt: { type: 'txt', mime: 'text/plain' },
  md: { type: 'md', mime: 'text/markdown' },
};

export function checkFile(f: File): string | null {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ACCEPT[ext]) return `“${f.name}” isn't a PDF, Word (.docx), PowerPoint (.pptx), .txt or .md file.`;
  if (f.size > MAX_BYTES) return `“${f.name}” is ${(f.size / 1024 ** 2).toFixed(0)} MB. The limit is 50 MB — split it or export a smaller PDF.`;
  if (f.size === 0) return `“${f.name}” is empty.`;
  return null;
}

/** SHA-256 in the browser. Web Crypto has no streaming digest; at ≤50 MB one buffer is fine. */
export async function sha256(f: File): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeName(name: string) {
  return name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'file';
}

export type UploadResult = { status: 'uploaded'; id: string } | { status: 'duplicate'; title: string };

/**
 * Path is fixed by the storage policy: materials/{auth.uid()}/{material_id}/{filename}.
 * material_id is generated here so the path exists before the row does.
 */
export async function uploadMaterial(f: File, folderId: string | null, onProgress: (pct: number) => void): Promise<UploadResult> {
  const uid = await currentUserId();
  const ext = f.name.split('.').pop()!.toLowerCase();
  const kind = ACCEPT[ext]!;
  const checksum = await sha256(f);

  const { data: existing } = await sb().from('materials').select('title').eq('checksum_sha256', checksum).maybeSingle();
  if (existing) return { status: 'duplicate', title: existing.title };

  const id = crypto.randomUUID();
  const path = `${uid}/${id}/${safeName(f.name)}`;
  const signed = unwrap(await sb().storage.from("materials").createSignedUploadUrl(path))!;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signed.signedUrl);
    xhr.setRequestHeader('content-type', f.type || kind.mime);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}). ${xhr.responseText.slice(0, 140)}`)));
    xhr.onerror = () => reject(new TypeError('Failed to fetch'));
    xhr.send(f);
  });

  const { error } = await sb().from('materials').insert({
    id, owner_id: uid, folder_id: folderId, title: f.name.replace(/\.[^.]+$/, ''),
    source_type: kind.type, storage_bucket: 'materials', storage_path: path,
    mime_type: f.type || kind.mime, size_bytes: f.size, checksum_sha256: checksum, status: 'queued',
  });
  if (error) {
    await sb().storage.from('materials').remove([path]);
    throw error;
  }
  return { status: 'uploaded', id };
}
