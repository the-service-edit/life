// Dated photos (one per day per kind), kept on the device and, when signed in, copied privately to the owner's
// own database so every device shows the same set.
//   • The image is shrunk on the device first (long edge 1280 px, JPEG) and a small thumbnail is made.
//   • Other devices receive thumbnails straight away and fetch a full image the first time it is opened.
//   • "This device only" (see setLocalOnly) stops all upload and download.
// Bytes are stored as ArrayBuffers, not Blobs: iOS can drop Blob-backed IndexedDB records under storage pressure.
import { useSyncExternalStore } from 'react';
import { client, onSyncChange, syncState } from './sync';

export interface PhotoMeta { key: string; kind: string; date: string; mime: string; w: number; h: number; bytes: number; thumb: string; updatedAt: string; hasFull: boolean }
interface Row extends Omit<PhotoMeta, 'hasFull'> { full: ArrayBuffer | null; dirty: 0 | 1; deletedAt: string | null }

const DBN = 'life2027-photos', STORE = 'photos', CURSOR = 'life2027.photos.cursor', LOCAL = 'life2027.photos.local';
const keyOf = (kind: string, date: string) => `${kind}:${date}`;
let rows = new Map<string, Row>(), loaded: Promise<void> | null = null, ver = 0, mem = false;
const subs = new Set<() => void>();
const emit = () => { ver++; subs.forEach((f) => f()); };

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'key' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  if (mem) return undefined;
  const d = await open();
  return new Promise((res, rej) => { const t = d.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => { res(q ? (q as IDBRequest<T>).result : undefined); d.close(); }; t.onerror = () => { rej(t.error); d.close(); }; t.onabort = () => { rej(t.error); d.close(); }; });
}
export function loadPhotos(): Promise<void> {
  return (loaded ??= (async () => {
    try { const all = (await tx<Row[]>('readonly', (s) => s.getAll())) || []; rows = new Map(all.map((r) => [r.key, r])); try { navigator.storage?.persist?.(); } catch { /* optional */ } }
    catch { mem = true; } // private browsing or blocked storage: photos last for this visit only
    emit(); void syncPhotos();
  })());
}
const put = async (r: Row) => { rows.set(r.key, r); await tx('readwrite', (s) => { s.put(r); }); };
const del = async (key: string) => { rows.delete(key); await tx('readwrite', (s) => { s.delete(key); }); };
const meta = (r: Row): PhotoMeta => ({ key: r.key, kind: r.kind, date: r.date, mime: r.mime, w: r.w, h: r.h, bytes: r.bytes, thumb: r.thumb, updatedAt: r.updatedAt, hasFull: !!r.full });

/** Photos of one kind, oldest first. Re-renders when anything changes. */
export function usePhotos(kind: string): PhotoMeta[] {
  useSyncExternalStore((f) => { subs.add(f); void loadPhotos(); return () => { subs.delete(f); }; }, () => ver);
  return listPhotos(kind);
}
let cache: { v: number; kind: string; list: PhotoMeta[] } | null = null;
export function listPhotos(kind: string): PhotoMeta[] {
  if (cache && cache.v === ver && cache.kind === kind) return cache.list;
  const list = [...rows.values()].filter((r) => r.kind === kind && !r.deletedAt).sort((a, b) => (a.date < b.date ? -1 : 1)).map(meta);
  cache = { v: ver, kind, list }; return list;
}
export const photoOn = (kind: string, date: string) => { const r = rows.get(keyOf(kind, date)); return r && !r.deletedAt ? meta(r) : undefined; };
export const photosTemporary = () => mem;

// ── making the two sizes ────────────────────────────────────────────────────
async function draw(src: Blob, max: number, q: number): Promise<{ blob: Blob; w: number; h: number }> {
  const url = URL.createObjectURL(src), img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('That file could not be read as a photo. Try a JPEG or PNG.'); }
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q)); if (!blob) throw new Error('The photo could not be saved.');
  return { blob, w: c.width, h: c.height };
}
const dataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
const b64 = (buf: ArrayBuffer) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); return btoa(s); };
const unb64 = (s: string) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };

/** Save (or replace) the photo for a day. */
export async function addPhoto(kind: string, date: string, file: Blob): Promise<PhotoMeta> {
  await loadPhotos();
  const full = await draw(file, 1280, 0.78), th = await draw(full.blob, 260, 0.6);
  const r: Row = { key: keyOf(kind, date), kind, date, mime: 'image/jpeg', w: full.w, h: full.h, bytes: full.blob.size, thumb: await dataUrl(th.blob), full: await full.blob.arrayBuffer(), updatedAt: new Date().toISOString(), dirty: 1, deletedAt: null };
  await put(r); urls.delete(r.key); emit(); schedule(); return meta(r);
}
export async function removePhoto(kind: string, date: string): Promise<void> {
  const r = rows.get(keyOf(kind, date)); if (!r) return;
  await put({ ...r, full: null, thumb: '', deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), dirty: 1 }); urls.delete(r.key); emit(); schedule();
}
const urls = new Map<string, string>();
/** Object URL for the full-size photo, fetched from the server the first time on a device that only has the thumbnail. */
export async function fullUrl(kind: string, date: string): Promise<string | null> {
  const key = keyOf(kind, date), r = rows.get(key); if (!r || r.deletedAt) return null;
  if (urls.has(key)) return urls.get(key)!;
  let buf = r.full;
  if (!buf && canSync()) {
    const { data } = await client()!.from('life_photos').select('data').eq('kind', kind).eq('date', date).maybeSingle();
    if (data?.data) { buf = unb64(data.data); await put({ ...r, full: buf }); emit(); }
  }
  if (!buf) return null;
  const u = URL.createObjectURL(new Blob([buf], { type: r.mime || 'image/jpeg' })); urls.set(key, u); return u;
}
export async function photoBlob(kind: string, date: string): Promise<Blob | null> { const u = await fullUrl(kind, date); return u ? (await fetch(u)).blob() : null; }

// ── sync ────────────────────────────────────────────────────────────────────
export interface PhotoSync { status: 'off' | 'local' | 'idle' | 'working' | 'error'; waiting: number; error: string | null; last: string | null }
let S: PhotoSync = { status: 'off', waiting: 0, error: null, last: null };
const sSubs = new Set<() => void>();
const setS = (p: Partial<PhotoSync>) => { S = { ...S, ...p, waiting: [...rows.values()].filter((r) => r.dirty).length }; sSubs.forEach((f) => f()); };
export const usePhotoSync = () => useSyncExternalStore((f) => { sSubs.add(f); return () => { sSubs.delete(f); }; }, () => S);
export const localOnly = () => { try { return localStorage.getItem(LOCAL) === '1'; } catch { return false; } };
const canSync = () => !!client() && !!syncState().email && !localOnly();
let timer: ReturnType<typeof setTimeout> | null = null, running: Promise<void> | null = null;
const schedule = (ms = 1500) => { setS({}); if (timer) clearTimeout(timer); timer = setTimeout(() => { void syncPhotos(); }, ms); };

export function syncPhotos(): Promise<void> {
  if (running) return running;
  running = (async () => {
    if (localOnly()) { setS({ status: 'local', error: null }); return; }
    if (!canSync()) { setS({ status: 'off', error: null }); return; }
    const sb = client()!; setS({ status: 'working', error: null });
    try {
      for (const r of [...rows.values()].filter((x) => x.dirty)) {
        const base = { kind: r.kind, date: r.date, updated_at: r.updatedAt, deleted_at: r.deletedAt };
        const row: Record<string, unknown> = r.deletedAt ? { ...base, mime: null, w: null, h: null, bytes: null, thumb: null, data: null } : { ...base, mime: r.mime, w: r.w, h: r.h, bytes: r.bytes, thumb: r.thumb, data: r.full ? b64(r.full) : undefined };
        if (!r.deletedAt && !r.full) { await put({ ...r, dirty: 0 }); continue; } // nothing to send (thumbnail-only copy from another device)
        const { error } = await sb.from('life_photos').upsert(row, { onConflict: 'user_id,kind,date' }); if (error) throw new Error(error.message);
        const cur = rows.get(r.key); if (cur && cur.updatedAt === r.updatedAt) { if (r.deletedAt) await del(r.key); else await put({ ...cur, dirty: 0 }); }
        setS({});
      }
      let cursor = (() => { try { return localStorage.getItem(CURSOR) || ''; } catch { return ''; } })(), changed = false;
      for (let page = 0; page < 50; page++) {
        let q = sb.from('life_photos').select('kind,date,mime,w,h,bytes,thumb,updated_at,deleted_at,synced_at').order('synced_at', { ascending: true }).limit(60);
        if (cursor) q = q.gt('synced_at', cursor);
        const { data, error } = await q; if (error) throw new Error(error.message); if (!data?.length) break;
        for (const x of data) {
          const key = keyOf(x.kind, x.date), cur = rows.get(key), at = new Date(x.updated_at).toISOString();
          if (cur && (cur.dirty ? cur.updatedAt > at : cur.updatedAt >= at)) continue; // this device's copy is the same or newer
          if (x.deleted_at) { if (cur) { await del(key); urls.delete(key); changed = true; } continue; }
          await put({ key, kind: x.kind, date: x.date, mime: x.mime || 'image/jpeg', w: x.w || 0, h: x.h || 0, bytes: x.bytes || 0, thumb: x.thumb || '', full: null, updatedAt: at, dirty: 0, deletedAt: null }); urls.delete(key); changed = true;
        }
        cursor = data[data.length - 1].synced_at; try { localStorage.setItem(CURSOR, cursor); } catch { /* next pull repeats */ }
        if (data.length < 60) break;
      }
      if (changed) emit();
      setS({ status: 'idle', last: new Date().toISOString() });
    } catch (e: any) { setS({ status: 'error', error: e?.message || 'Could not reach the server' }); }
  })().finally(() => { running = null; });
  return running;
}
/** Keep photos on this device only (on = true), or sync them again. Turning it on can also erase the server copies. */
export async function setLocalOnly(on: boolean, eraseServer = false): Promise<string | null> {
  if (on && eraseServer && client() && syncState().email) { const { error } = await client()!.from('life_photos').delete().neq('kind', ''); if (error) return error.message; }
  try { if (on) localStorage.setItem(LOCAL, '1'); else { localStorage.removeItem(LOCAL); localStorage.removeItem(CURSOR); } } catch { /* not remembered */ }
  if (!on) { for (const r of rows.values()) if (r.full && !r.deletedAt) await put({ ...r, dirty: 1 }); }
  setS({ status: on ? 'local' : 'off' }); void syncPhotos(); return null;
}
if (typeof window !== 'undefined') {
  onSyncChange(() => { if (loaded && syncState().email && S.status === 'off') void syncPhotos(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && loaded) void syncPhotos(); });
  window.addEventListener('online', () => { if (loaded) void syncPhotos(); });
}
