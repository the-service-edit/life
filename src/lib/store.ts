// Local-first store. Everything renders from memory; IndexedDB makes it durable on this device;
// sync.ts mirrors it to Supabase when signed in. Deletes are soft so they sync and can be undone.
import { useSyncExternalStore } from 'react';
import { COLLS, DEFAULT_SETTINGS, SCHEMA, titleOf, type Coll, type Rec, type Settings } from './schema';
import { setTz } from './dates';

export type DB = Record<Coll, Rec[]>;
const emptyDB = () => Object.fromEntries(COLLS.map((c) => [c, []])) as unknown as DB;

interface Persisted { db: DB; settings: Settings; dirty: Record<string, 1>; cursor: string | null; settingsDirty?: boolean }
const S: Persisted & { loaded: boolean } = { db: emptyDB(), settings: structuredClone(DEFAULT_SETTINGS), dirty: {}, cursor: null, settingsDirty: false, loaded: false };

// ── change notification ─────────────────────────────────────────────────────
let ver = 0, batching = 0, pending = false;
const subs = new Set<() => void>();
const idx = new Map<Coll, Map<string, Rec>>();
const live = new Map<Coll, Rec[]>();
function emit() {
  if (batching) { pending = true; return; }
  ver++; idx.clear(); live.clear(); subs.forEach((f) => f()); schedulePersist();
}
export const batch = <T,>(fn: () => T): T => { batching++; try { return fn(); } finally { batching--; if (!batching && pending) { pending = false; emit(); } } };
/** Subscribe a component to every data change. */
export const useDB = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => ver);
export const version = () => ver;

// ── persistence (IndexedDB → localStorage → memory) ─────────────────────────
const KEY = 'life2027';
let idb: IDBDatabase | null = null;
const openIdb = () => new Promise<IDBDatabase | null>((res) => {
  try {
    const r = indexedDB.open(KEY, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
  } catch { res(null); }
});
const idbGet = (k: string) => new Promise<any>((res) => { if (!idb) return res(null); const r = idb.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result ?? null); r.onerror = () => res(null); });
const idbSet = (k: string, v: any) => new Promise<boolean>((res) => { if (!idb) return res(false); try { const t = idb.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = () => res(false); } catch { res(false); } });
let pTimer: any = null;
export let storageKind: 'indexeddb' | 'localstorage' | 'memory' = 'memory';
function schedulePersist() { if (!S.loaded) return; clearTimeout(pTimer); pTimer = setTimeout(persistNow, 250); }
export async function persistNow() {
  const snap: Persisted = { db: S.db, settings: S.settings, dirty: S.dirty, cursor: S.cursor, settingsDirty: S.settingsDirty };
  if (idb && (await idbSet('state', snap))) { storageKind = 'indexeddb'; return; }
  try { localStorage.setItem(KEY, JSON.stringify(snap)); storageKind = 'localstorage'; } catch { storageKind = 'memory'; }
}
export async function loadStore() {
  idb = await openIdb();
  let snap: Persisted | null = await idbGet('state');
  if (snap) storageKind = 'indexeddb';
  if (!snap) { try { const raw = localStorage.getItem(KEY); if (raw) { snap = JSON.parse(raw); storageKind = 'localstorage'; } } catch { /* private mode */ } }
  if (snap) {
    S.db = { ...emptyDB(), ...snap.db }; S.settings = { ...structuredClone(DEFAULT_SETTINGS), ...snap.settings };
    S.dirty = snap.dirty || {}; S.cursor = snap.cursor || null; S.settingsDirty = !!snap.settingsDirty;
  } else if (idb) storageKind = 'indexeddb';
  setTz(S.settings.tz); S.loaded = true; emit();
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { persistNow(); });
}

// ── reads ───────────────────────────────────────────────────────────────────
export const settings = () => S.settings;
export const raw = () => S;
/** Live (not deleted) records of a collection. Stable array per version. */
export function list(c: Coll): Rec[] {
  let l = live.get(c);
  if (!l) { l = S.db[c].filter((r) => !r.deletedAt); live.set(c, l); }
  return l;
}
export function get(c: Coll, id?: string | null): Rec | undefined {
  if (!id) return undefined;
  let m = idx.get(c);
  if (!m) { m = new Map(S.db[c].map((r) => [r.id, r])); idx.set(c, m); }
  const r = m.get(id);
  return r && !r.deletedAt ? r : undefined;
}
export const nameOf = (c: Coll, id?: string | null) => titleOf(c, get(c, id));

// ── writes ──────────────────────────────────────────────────────────────────
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => { const r = (Math.random() * 16) | 0; return (ch === 'x' ? r : (r & 3) | 8).toString(16); }));
export const nowIso = () => new Date().toISOString();
type Undo = { label: string; ops: { c: Coll; id: string; prev: Rec | null }[] };
const undoStack: Undo[] = [];
let curUndo: Undo | null = null;
const record = (c: Coll, id: string, prev: Rec | null) => { if (c !== 'activity' && curUndo) curUndo.ops.push({ c, id, prev: prev ? { ...prev } : null }); };
/** Group writes into one undoable step. */
export function action<T>(label: string, fn: () => T): T {
  if (curUndo) return fn();
  curUndo = { label, ops: [] };
  try { return batch(fn); } finally { if (curUndo.ops.length) { undoStack.push(curUndo); if (undoStack.length > 40) undoStack.shift(); } curUndo = null; }
}
/** Housekeeping writes that should not appear in undo (for example mirroring another app's records). */
export function quietly<T>(fn: () => T): T {
  if (curUndo) return fn();
  curUndo = { label: '', ops: [] };
  try { return batch(fn); } finally { curUndo = null; }
}
export function undo(): string | null {
  const u = undoStack.pop(); if (!u) return null;
  batch(() => { for (const o of u.ops.reverse()) {
    const arr = S.db[o.c], i = arr.findIndex((r) => r.id === o.id);
    if (o.prev) { const back = { ...o.prev, updatedAt: nowIso() }; if (i >= 0) arr[i] = back; else arr.push(back); extWrite(o.c, back, o.prev); }
    else if (i >= 0) arr[i] = { ...arr[i], deletedAt: nowIso(), updatedAt: nowIso() };
    markDirty(o.c, o.id);
  } emit(); });
  return u.label;
}
const markDirty = (c: Coll, id: string) => { if (!(SCHEMA[c] as any).external) S.dirty[c + ':' + id] = 1; };
// Hook for the live CRM: when connected, prospect writes are forwarded to the existing CRM tables.
let extWriter: ((rec: Rec, patch: Partial<Rec>, prev: Rec | null) => void) | null = null;
export const setProspectWriter = (fn: typeof extWriter) => { extWriter = fn; };
const extWrite = (c: Coll, rec: Rec, patch: Partial<Rec>, prev: Rec | null = null) => { if (c === 'prospects' && extWriter) extWriter(rec, patch, prev); };

function log(verb: string, c: Coll, r: Rec) {
  if (c === 'activity' || c === 'reviews') return;
  const a: Rec = { id: uid(), createdAt: nowIso(), updatedAt: nowIso(), at: nowIso(), verb, coll: c, refId: r.id, summary: `${verb} ${SCHEMA[c].label.toLowerCase()}: ${titleOf(c, r)}`.slice(0, 200), demo: r.demo };
  S.db.activity.push(a); markDirty('activity', a.id);
  if (S.db.activity.length > 1500) S.db.activity.splice(0, S.db.activity.length - 1500);
}
export function create(c: Coll, data: Partial<Rec> = {}, o: { silent?: boolean } = {}): Rec {
  return action(`Added ${SCHEMA[c].label.toLowerCase()}`, () => {
    const t = nowIso();
    const r: Rec = { ...data, id: data.id || uid(), createdAt: data.createdAt || t, updatedAt: t } as Rec;
    S.db[c].push(r); markDirty(c, r.id); record(c, r.id, null);
    if (!o.silent) log('Added', c, r);
    extWrite(c, r, r, null); emit(); return r;
  });
}
export function update(c: Coll, id: string, patch: Partial<Rec>, o: { silent?: boolean; label?: string } = {}): Rec | undefined {
  const arr = S.db[c], i = arr.findIndex((r) => r.id === id);
  if (i < 0) return undefined;
  return action(o.label || `Edited ${SCHEMA[c].label.toLowerCase()}`, () => {
    const prev = arr[i]; record(c, id, prev);
    const next = { ...prev, ...patch, updatedAt: nowIso() } as Rec;
    arr[i] = next; markDirty(c, id);
    if (!o.silent && o.label) log(o.label, c, next);
    extWrite(c, next, patch, prev); emit(); return next;
  });
}
export function remove(c: Coll, id: string) {
  const r = S.db[c].find((x) => x.id === id); if (!r) return;
  action(`Deleted ${SCHEMA[c].label.toLowerCase()}`, () => { update(c, id, { deletedAt: nowIso() }, { silent: true }); log('Deleted', c, r); });
}
export function setSettings(patch: Partial<Settings>) {
  S.settings = { ...S.settings, ...patch, updatedAt: nowIso() }; S.settingsDirty = true; setTz(S.settings.tz); emit();
}
/** Replace everything (import / reset). */
export function replaceAll(db: Partial<DB>, st?: Settings, markAllDirty = true) {
  S.db = { ...emptyDB(), ...(db as DB) }; if (st) S.settings = { ...structuredClone(DEFAULT_SETTINGS), ...st };
  if (markAllDirty) { S.dirty = {}; for (const c of COLLS) for (const r of S.db[c]) markDirty(c, r.id); S.settingsDirty = true; }
  undoStack.length = 0; emit();
}
/** Used by sync.ts — applies remote rows without marking them dirty. */
export function applyRemote(c: Coll, rows: Rec[]) {
  if (!rows.length) return 0;
  const arr = S.db[c], pos = new Map(arr.map((r, i) => [r.id, i])); let n = 0;
  for (const r of rows) {
    const i = pos.get(r.id);
    if (i == null) { arr.push(r); pos.set(r.id, arr.length - 1); n++; }
    else if (!S.dirty[c + ':' + r.id] || (r.updatedAt || '') > (arr[i].updatedAt || '')) { arr[i] = r; delete S.dirty[c + ':' + r.id]; n++; }
  }
  if (n) emit();
  return n;
}
export function setExternal(c: Coll, rows: Rec[]) { S.db[c] = rows; emit(); }
export const touch = () => emit();

// ── device UI preferences (never synced) ────────────────────────────────────
export interface UI { side: boolean; groups: Record<string, boolean>; inspW: number; plannerView: string; taskView: string; crmView: string; crmPipe: string; showDone: boolean; todayDays: number; installHint: boolean; mode: 'unset' | 'local' | 'cloud'; shortcuts: { label: string; path: string }[]; calFilter: Record<string, boolean> }
const UIKEY = 'life2027.ui';
const uiDefault: UI = { side: true, groups: {}, inspW: 380, plannerView: 'week', taskView: 'today', crmView: 'board', crmPipe: 'email', showDone: false, todayDays: 1, installHint: true, mode: 'unset', shortcuts: [], calFilter: {} };
let ui: UI = (() => { try { return { ...uiDefault, ...JSON.parse(localStorage.getItem(UIKEY) || '{}') }; } catch { return { ...uiDefault }; } })();
const uiSubs = new Set<() => void>();
export const useUI = () => useSyncExternalStore((f) => { uiSubs.add(f); return () => uiSubs.delete(f); }, () => ui);
export const getUI = () => ui;
export function setUI(p: Partial<UI>) { ui = { ...ui, ...p }; try { localStorage.setItem(UIKEY, JSON.stringify(ui)); } catch { /* ignore */ } uiSubs.forEach((f) => f()); }

// ── transient app state: route, inspector selection, overlays, toasts ───────
export interface Toast { id: number; msg: string; action?: { label: string; fn: () => void }; kind?: 'ok' | 'err' }
export interface App { path: string; query: Record<string, string>; sel: { c: Coll; id: string } | null; palette: boolean; capture: null | { type?: string; text?: string }; focus: string | null; toasts: Toast[]; confirm: null | { title: string; body?: string; danger?: boolean; ok: string; fn: () => void } }
const parseHash = () => { const h = location.hash.replace(/^#/, '') || '/today'; const [p, q] = h.split('?'); return { path: p, query: Object.fromEntries(new URLSearchParams(q || '')) as Record<string, string> }; };
let app: App = { ...parseHash(), sel: null, palette: false, capture: null, focus: null, toasts: [], confirm: null };
const appSubs = new Set<() => void>();
export const useApp = () => useSyncExternalStore((f) => { appSubs.add(f); return () => appSubs.delete(f); }, () => app);
export const getApp = () => app;
export const setApp = (p: Partial<App>) => { app = { ...app, ...p }; appSubs.forEach((f) => f()); };
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => setApp({ ...parseHash() }));
export const nav = (path: string) => { if (location.hash !== '#' + path) location.hash = path; else setApp({ ...parseHash() }); };
export const openRec = (c: Coll, id: string) => setApp({ sel: { c, id } });
export const closeRec = () => setApp({ sel: null });
let tid = 0;
export function toast(msg: string, o: { action?: Toast['action']; kind?: Toast['kind']; ms?: number } = {}) {
  const t: Toast = { id: ++tid, msg, action: o.action, kind: o.kind };
  setApp({ toasts: [...app.toasts.slice(-2), t] });
  setTimeout(() => setApp({ toasts: getApp().toasts.filter((x) => x.id !== t.id) }), o.ms || (o.action ? 6000 : 2800));
}
export const toastUndo = (msg: string) => toast(msg, { action: { label: 'Undo', fn: () => { const l = undo(); if (l) toast('Undone'); } } });
export const confirmDo = (c: NonNullable<App['confirm']>) => setApp({ confirm: c });
/** Delete with confirmation and an undo toast. */
export function removeWithConfirm(c: Coll, id: string, after?: () => void) {
  const r = get(c, id); if (!r) return;
  confirmDo({ title: `Delete this ${SCHEMA[c].label.toLowerCase()}?`, body: `"${titleOf(c, r)}" will be removed. You can undo straight afterwards.`, danger: true, ok: 'Delete', fn: () => { remove(c, id); if (getApp().sel?.id === id) closeRec(); after?.(); toastUndo(`${SCHEMA[c].label} deleted`); } });
}
