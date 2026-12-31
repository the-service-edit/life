// Keeps the STRONG database the same on every device you sign in on.
//
// STRONG stores everything in one on-device SQLite file. This module copies that file (gzipped) to one
// owner-only row in Supabase and brings it back down on your other devices:
//   • a change you make here      → pushed a few seconds later
//   • a newer copy on the server  → pulled when Fitness opens, when the app regains focus, and once a minute
//   • both sides changed          → nothing is overwritten; you are asked which copy to keep and the other is stashed
// Background writes that every device repeats for itself (start-up housekeeping, the automatic Garmin pull)
// run inside quiet() so they never count as "your change" and cannot cause a conflict.
// Progress photos travel separately, one row each, and are fetched on demand.
import { useSyncExternalStore } from 'react';
import { exportBytes, importBytes, flush, setDirtyListener, IdbStorage } from './db/sqlite';
import { IdbPhotoStore, MemoryPhotoStore, openIdb, type PhotoStore } from './db/photos';

// ── remote (Supabase by default; replaceable so the rules can be tested without a network) ─────────────
export interface Head { version: number; device: string; updated_at: string; bytes: number }
export interface Payload { data: string; enc: 'gz' | 'raw'; bytes: number; device: string; updated_at: string }
export interface Remote {
  ready(): Promise<boolean>;
  head(): Promise<Head | null>;
  get(): Promise<(Head & { data: string; enc: string }) | null>;
  /** Write only if the server is still at `base` (0 = no copy yet). Returns the new version, or 'conflict'. */
  put(base: number, p: Payload): Promise<number | 'conflict'>;
  /** Overwrite whatever is there (used only after you choose "keep this device"). */
  force(version: number, p: Payload): Promise<void>;
  photoPut(key: string, mime: string, data: string, bytes: number): Promise<void>;
  photoGet(key: string): Promise<{ mime: string; data: string } | null>;
  photoDel(key: string): Promise<void>;
}

let remote: Remote | null = null;
export function setRemote(r: Remote | null) { remote = r; }

type SB = { auth: { getSession(): Promise<{ data: { session: unknown } }> }; from(t: string): any };
export function supabaseRemote(getClient: () => SB | null): Remote {
  const T = 'life_fitness_db', P = 'life_fitness_photos';
  const sb = () => { const c = getClient(); if (!c) throw new Error('Not signed in'); return c; };
  const fail = (e: any) => { if (e) throw new Error(e.message || String(e)); };
  return {
    async ready() { const c = getClient(); if (!c) return false; try { return !!(await c.auth.getSession()).data.session; } catch { return false; } },
    async head() { const { data, error } = await sb().from(T).select('version,device,updated_at,bytes').maybeSingle(); fail(error); return data ? { ...data, version: Number(data.version) } : null; },
    async get() { const { data, error } = await sb().from(T).select('version,device,updated_at,bytes,data,enc').maybeSingle(); fail(error); return data ? { ...data, version: Number(data.version) } : null; },
    async put(base, p) {
      if (base === 0) { const { error } = await sb().from(T).insert({ ...p, version: 1 }); if (error?.code === '23505') return 'conflict'; fail(error); return 1; }
      const { data, error } = await sb().from(T).update({ ...p, version: base + 1 }).eq('version', base).select('version'); fail(error);
      return data && data.length ? base + 1 : 'conflict';
    },
    async force(version, p) { const { error } = await sb().from(T).upsert({ ...p, version }, { onConflict: 'user_id' }); fail(error); },
    async photoPut(key, mime, data, bytes) { const { error } = await sb().from(P).upsert({ key, mime, data, bytes }, { onConflict: 'user_id,key' }); fail(error); },
    async photoGet(key) { const { data, error } = await sb().from(P).select('mime,data').eq('key', key).maybeSingle(); fail(error); return data || null; },
    async photoDel(key) { const { error } = await sb().from(P).delete().eq('key', key); fail(error); },
  };
}

// ── local bookkeeping ───────────────────────────────────────────────────────────────────────────────────
const KEY = 'life2027.strong';
interface Local { base: number; dirty: boolean; last: string | null; photoUp: string[]; photoDel: string[] }
const mem: Record<string, string> = {};
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { mem[k] = v; } } };
let L: Local = { base: 0, dirty: false, last: null, photoUp: [], photoDel: [], ...(() => { try { return JSON.parse(ls.get(KEY) || '{}'); } catch { return {}; } })() };
const save = (p: Partial<Local>) => { L = { ...L, ...p }; ls.set(KEY, JSON.stringify(L)); };

export interface CloudState {
  status: 'off' | 'idle' | 'working' | 'conflict' | 'error';
  dirty: boolean; last: string | null; error: string | null;
  conflict: Head | null;
  /** Bumped whenever the local database was replaced by a copy from another device, so screens can reload. */
  rev: number;
  photosWaiting: number;
}
let S: CloudState = { status: 'off', dirty: L.dirty, last: L.last, error: null, conflict: null, rev: 0, photosWaiting: L.photoUp.length };
const subs = new Set<() => void>();
const set = (p: Partial<CloudState>) => { S = { ...S, ...p, dirty: L.dirty, last: L.last, photosWaiting: L.photoUp.length }; subs.forEach((f) => f()); };
export const cloudState = () => S;
export const useCloud = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => S);

// ── encoding ────────────────────────────────────────────────────────────────────────────────────────────
function b64(bytes: Uint8Array): string { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(s); }
function unb64(s: string): Uint8Array { const bin = atob(s.replace(/\s/g, '')), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
async function pipe(bytes: Uint8Array, stream: any): Promise<Uint8Array> { return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream)).arrayBuffer()); }
const canGz = () => typeof (globalThis as any).CompressionStream === 'function' && typeof (globalThis as any).DecompressionStream === 'function';
export async function pack(bytes: Uint8Array): Promise<{ data: string; enc: 'gz' | 'raw' }> {
  if (canGz()) { try { return { data: b64(await pipe(bytes, new (globalThis as any).CompressionStream('gzip'))), enc: 'gz' }; } catch { /* fall through to raw */ } }
  return { data: b64(bytes), enc: 'raw' };
}
export async function unpack(data: string, enc: string): Promise<Uint8Array> {
  const raw = unb64(data); if (enc !== 'gz') return raw;
  if (!canGz()) throw new Error('This browser cannot open the copy from your other device (no gzip support).');
  return pipe(raw, new (globalThis as any).DecompressionStream('gzip'));
}
const device = () => { const u = typeof navigator === 'undefined' ? '' : navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Macintosh/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows PC' : 'Browser'; };

// ── stash: the copy that was NOT kept after a conflict, so nothing is ever silently lost ────────────────
async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  if (typeof indexedDB === 'undefined') return undefined;
  const d = await openIdb();
  return new Promise((res, rej) => { const tx = d.transaction('db', mode), r = fn(tx.objectStore('db')); tx.oncomplete = () => { res(r ? (r as IDBRequest<T>).result : undefined); d.close(); }; tx.onerror = () => { rej(tx.error); d.close(); }; });
}
let memStash: { bytes: Uint8Array; from: string; at: string } | null = null;
async function stash(bytes: Uint8Array, from: string) {
  const v = { bytes, from, at: new Date().toISOString() }; memStash = v;
  try { await idb('readwrite', (s) => { s.put(v, 'stash'); }); } catch { /* kept in memory for this session at least */ }
}
export async function getStash(): Promise<{ bytes: Uint8Array; from: string; at: string } | null> {
  try { const v = await idb<any>('readonly', (s) => s.get('stash')); if (v?.bytes) return { ...v, bytes: new Uint8Array(v.bytes) }; } catch { /* fall back */ }
  return memStash;
}

// ── the rules ───────────────────────────────────────────────────────────────────────────────────────────
let quietDepth = 0, applying = false, started = false, timer: ReturnType<typeof setTimeout> | null = null, running: Promise<void> | null = null;
/** Run background housekeeping whose writes every device makes for itself, without marking the data as changed by you. */
export async function quiet<T>(fn: () => T | Promise<T>): Promise<T> { quietDepth++; try { return await fn(); } finally { quietDepth--; } }
export const isQuiet = () => quietDepth > 0 || applying;

function onDirty() {
  if (isQuiet()) return;
  if (!L.dirty) { save({ dirty: true }); set({}); }
  schedule(3000);
}
export function schedule(ms = 3000) { if (timer) clearTimeout(timer); timer = setTimeout(() => { void check(); }, ms); }

async function payload(): Promise<Payload> {
  await flush(); const bytes = exportBytes(), p = await pack(bytes);
  return { ...p, bytes: bytes.length, device: device(), updated_at: new Date().toISOString() };
}
async function applyRemoteCopy(r: Head & { data: string; enc: string }) {
  const bytes = await unpack(r.data, r.enc);
  applying = true;
  try { await importBytes(bytes); } finally { applying = false; }
  save({ base: r.version, dirty: false, last: new Date().toISOString() });
  set({ status: 'idle', conflict: null, error: null, rev: S.rev + 1 });
}

/** Before the database opens: if another device has a newer copy and this one has no changes of its own, start from that copy. */
export async function prepare(storage: { save(b: Uint8Array): Promise<void> } = new IdbStorage(), timeoutMs = 6000): Promise<void> {
  if (!remote) return;
  const work = (async () => {
    if (!(await remote!.ready())) return;
    const h = await remote!.head(); if (!h || h.version <= L.base) return;
    if (L.dirty) { set({ status: 'conflict', conflict: h }); return; }
    const r = await remote!.get(); if (!r) return;
    await storage.save(await unpack(r.data, r.enc));
    save({ base: r.version, dirty: false, last: new Date().toISOString() });
  })();
  try { await Promise.race([work, new Promise((res) => setTimeout(res, timeoutMs))]); } catch { /* offline or unreachable: open what is on this device */ }
}

/** Compare with the server and push or pull as needed. Safe to call any time; calls are serialised. */
export function check(): Promise<void> {
  if (running) return running.then(() => check0());
  return check0();
}
function check0(): Promise<void> {
  running = (async () => {
    if (!remote) { set({ status: 'off' }); return; }
    try {
      if (!(await remote.ready())) { set({ status: 'off' }); return; }
      if (S.status === 'conflict') { void flushPhotos(); return; }
      set({ status: 'working', error: null });
      const h = await remote.head();
      if (h && h.version > L.base) {
        if (L.dirty) { set({ status: 'conflict', conflict: h }); return; }
        const r = await remote.get(); if (r) await applyRemoteCopy(r);
      } else if (L.dirty) {
        const before = L.base, p = await payload(), v = await remote.put(before, p);
        if (v === 'conflict') { const now = await remote.head(); set({ status: 'conflict', conflict: now }); return; }
        // a change made while the upload was in flight keeps the flag set and triggers another push
        const again = stillDirtySince(p.updated_at);
        save({ base: v, dirty: again, last: new Date().toISOString() }); if (again) schedule(1500);
      }
      set({ status: 'idle', conflict: null });
      void flushPhotos();
    } catch (e: any) { set({ status: 'error', error: e?.message || 'Could not reach the server' }); }
  })().finally(() => { running = null; });
  return running;
}
let lastWrite = '';
function stillDirtySince(at: string) { return lastWrite > at; }

/** After a conflict: 'mine' keeps this device's data, 'theirs' takes the other device's. The copy not kept is stashed. */
export async function resolve(choice: 'mine' | 'theirs'): Promise<void> {
  if (!remote) return;
  set({ status: 'working', error: null });
  try {
    const r = await remote.get();
    if (choice === 'theirs') {
      await flush(); await stash(exportBytes(), device());
      if (r) await applyRemoteCopy(r); else { save({ dirty: false }); set({ status: 'idle', conflict: null }); }
    } else {
      if (r) await stash(await unpack(r.data, r.enc), r.device || 'other device');
      const p = await payload(), v = (r?.version || 0) + 1;
      await remote.force(v, p);
      save({ base: v, dirty: false, last: new Date().toISOString() }); set({ status: 'idle', conflict: null });
    }
  } catch (e: any) { set({ status: 'conflict', error: e?.message || 'Could not finish. Nothing was changed.' }); }
}

/** Call once the database is open. */
export function start() {
  if (started) return; started = true;
  setDirtyListener(() => { if (!isQuiet()) lastWrite = new Date().toISOString(); onDirty(); });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
    window.addEventListener('online', () => { void check(); });
    setInterval(() => { if (document.visibilityState === 'visible') void check(); }, 60000);
  }
  void check();
}
/** Test hook. */
export function _reset() { started = false; quietDepth = 0; applying = false; running = null; if (timer) clearTimeout(timer); L = { base: 0, dirty: false, last: null, photoUp: [], photoDel: [] }; save({}); S = { status: 'off', dirty: false, last: null, error: null, conflict: null, rev: 0, photosWaiting: 0 }; memStash = null; lastWrite = ''; setDirtyListener(null); }
export const _local = () => L;

// ── progress photos ─────────────────────────────────────────────────────────────────────────────────────
// Image bytes stay in the on-device photo store (as STRONG already does). Each photo is also uploaded once,
// and a device that has the entry but not the image downloads it the first time it is shown.
let localPhotos: PhotoStore | null = null;
export function photoStore(): PhotoStore {
  const local = (localPhotos = typeof indexedDB !== 'undefined' ? new IdbPhotoStore() : new MemoryPhotoStore());
  return {
    async put(key, blob) { await local.put(key, blob); if (!applying) { save({ photoUp: [...new Set([...L.photoUp, key])] }); set({}); void flushPhotos(); } },
    async get(key) {
      const b = await local.get(key); if (b && b.size > 0) return b;
      if (!remote) return b;
      try {
        if (!(await remote.ready())) return b;
        const r = await remote.photoGet(key); if (!r) return b;
        const blob = new Blob([unb64(r.data) as BlobPart], { type: r.mime || 'image/jpeg' });
        await local.put(key, blob); return blob;
      } catch { return b; }
    },
    async remove(key) { await local.remove(key); save({ photoUp: L.photoUp.filter((k) => k !== key), photoDel: [...new Set([...L.photoDel, key])] }); void flushPhotos(); },
    clear: () => local.clear(),
    keys: () => local.keys(),
  };
}
let photoRun: Promise<void> | null = null;
/** Upload queued photos and apply queued deletions. Calls made while one is running share its result. */
export function flushPhotos(): Promise<void> {
  if (photoRun) return photoRun;
  if (!remote || !localPhotos || (!L.photoUp.length && !L.photoDel.length)) return Promise.resolve();
  const store = localPhotos, r = remote;
  photoRun = (async () => {
    try {
      if (!(await r.ready())) return;
      for (const key of [...L.photoUp]) {
        const b = await store.get(key);
        if (b && b.size > 0) await r.photoPut(key, b.type || 'image/jpeg', b64(new Uint8Array(await b.arrayBuffer())), b.size);
        save({ photoUp: L.photoUp.filter((k) => k !== key) }); set({});
      }
      for (const key of [...L.photoDel]) { await r.photoDel(key); save({ photoDel: L.photoDel.filter((k) => k !== key) }); }
    } catch { /* stays queued; retried on the next check */ }
  })().finally(() => { photoRun = null; });
  return photoRun;
}
