// Cloud sync (Supabase). Local-first: the app never waits on the network.
//  • life_* tables: push dirty rows in dependency order, pull changes since a server cursor, last write wins.
//  • TSE CRM: prospects are read live from the EXISTING crm_companies / crm_opps tables and written back
//    through the CRM's own crm_merge() function, so the CRM app and LIFE always show the same pipeline.
import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { SCHEMA, SYNCED, fieldsOf, snake, tableOf, type Coll, type Rec } from './schema';
import { applyRemote, getUI, list, nowIso, persistNow, raw, setExternal, setProspectWriter, setSettings, setUI, toast } from './store';
import { setTz } from './dates';
import { dedupeHolidays } from './seed';

const env = (import.meta as any).env || {};
const stored = (() => { try { return JSON.parse(localStorage.getItem('life2027.sb') || 'null'); } catch { return null; } })();
export const SB_URL: string = stored?.url || env.VITE_SUPABASE_URL || '';
export const SB_KEY: string = stored?.key || env.VITE_SUPABASE_ANON_KEY || '';
export const cloudConfigured = !!(SB_URL && SB_KEY);
export const CRM_APP_URL: string = env.VITE_CRM_URL || '';
export function saveCloudConfig(url: string, key: string) { localStorage.setItem('life2027.sb', JSON.stringify({ url: url.trim(), key: key.trim() })); location.reload(); }

export interface SyncState { status: 'local' | 'signedout' | 'syncing' | 'synced' | 'offline' | 'error' | 'setup'; email: string | null; pending: number; last: string | null; error: string | null; crm: 'off' | 'live' | 'noaccess'; crmStages: Record<string, string[]> | null; crmQueue: number }
let st: SyncState = { status: cloudConfigured ? 'signedout' : 'local', email: null, pending: 0, last: null, error: null, crm: 'off', crmStages: null, crmQueue: 0 };
const subs = new Set<() => void>();
const set = (p: Partial<SyncState>) => { st = { ...st, ...p }; subs.forEach((f) => f()); };
export const useSync = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st);
export const syncState = () => st;
export const onSyncChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

let sb: SupabaseClient | null = null, session: Session | null = null;
export const client = () => sb;
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const iso = (v: any) => (v ? new Date(v).toISOString() : null);

// ── row mapping ─────────────────────────────────────────────────────────────
const BASE = new Set(['id', 'createdAt', 'updatedAt', 'deletedAt', 'demo']);
export function toRow(c: Coll, r: Rec) {
  const row: any = { id: r.id, created_at: r.createdAt, updated_at: r.updatedAt, deleted_at: r.deletedAt || null, demo: !!r.demo }, known = new Set<string>();
  for (const f of fieldsOf(c)) {
    known.add(f.k); let v = r[f.k];
    if (v === '' || v === undefined) v = null;
    if (v == null && f.t === 'text' && (f.req || f.k === 'title' || f.k === 'name')) v = ''; // these columns are NOT NULL; a record you have not named yet must still sync
    if (v != null) {
      if (['int', 'dur', 'time'].includes(f.t)) v = isNaN(+v) ? null : Math.round(+v);
      else if (['num', 'money', 'pct'].includes(f.t)) v = isNaN(+v) ? null : +v;
      else if (f.t === 'bool') v = !!v;
      else if (f.t === 'date') v = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
      else if (f.t === 'ref') v = /^[0-9a-f-]{36}$/i.test(v) ? v : null;
    }
    row[snake(f.k)] = v;
  }
  const extra: any = {}; for (const k of Object.keys(r)) if (!known.has(k) && !BASE.has(k)) extra[k] = r[k];
  row.extra = extra; return row;
}
export function fromRow(row: any): Rec {
  const { extra, user_id, synced_at, ...rest } = row, r: any = { ...(extra || {}) };
  for (const [k, v] of Object.entries(rest)) r[camel(k)] = v;
  r.createdAt = iso(r.createdAt) || nowIso(); r.updatedAt = iso(r.updatedAt) || r.createdAt; r.deletedAt = iso(r.deletedAt);
  return r as Rec;
}

// ── auth ────────────────────────────────────────────────────────────────────
export async function initSync() {
  loadQueue();
  if (!cloudConfigured) return;
  sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'life2027-auth' } });
  const { data } = await sb.auth.getSession(); onSession(data.session);
  sb.auth.onAuthStateChange((_e, s) => onSession(s));
  window.addEventListener('online', () => { syncNow(); flushCrm(); });
  window.addEventListener('offline', () => set({ status: session ? 'offline' : st.status }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { syncNow(); loadCRM(); } });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 30000);
  setInterval(() => { if (document.visibilityState === 'visible' && st.crm === 'live') loadCRM(); }, 120000);
}
function onSession(s: Session | null) {
  const was = session?.user?.id; session = s;
  if (!s) { set({ status: cloudConfigured ? 'signedout' : 'local', email: null, crm: 'off' }); setProspectWriter(null); return; }
  set({ email: s.user.email || null });
  if (was !== s.user.id) { if (getUI().mode !== 'cloud') setUI({ mode: 'cloud' }); syncNow(); loadCRM(); }
}
export async function signIn(email: string, password: string): Promise<string | null> {
  if (!sb) return 'Cloud sync is not configured in this build.';
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  return error ? (/invalid/i.test(error.message) ? 'That email and password do not match.' : error.message) : null;
}
export async function signOut() { await sb?.auth.signOut(); }

// ── push / pull ─────────────────────────────────────────────────────────────
let running = false, again = false, timer: any = null, backoff = 0;
/** Called by the app after local changes; debounced. */
export function scheduleSync(ms = 1200) { const S = raw(); set({ pending: Object.keys(S.dirty).length + (S.settingsDirty ? 1 : 0) }); if (!session) return; clearTimeout(timer); timer = setTimeout(syncNow, ms); }
const LEVEL: Record<string, number> = { vision: 0, annual: 1, quarter: 2, month: 3, week: 4 };
export async function syncNow(): Promise<void> {
  if (!sb || !session) return;
  if (!navigator.onLine) { set({ status: 'offline' }); return; }
  if (running) { again = true; return; }
  running = true; set({ status: 'syncing', error: null });
  try {
    const S = raw();
    // push
    if (S.settingsDirty) { const { error } = await sb.from('life_settings').upsert({ user_id: session.user.id, data: S.settings, updated_at: S.settings.updatedAt || nowIso() }, { onConflict: 'user_id' }); if (error) throw error; S.settingsDirty = false; }
    for (const c of SYNCED) {
      const ids = Object.keys(S.dirty).filter((k) => k.startsWith(c + ':')).map((k) => k.slice(c.length + 1)); if (!ids.length) continue;
      const want = new Set(ids); let recs = S.db[c].filter((r) => want.has(r.id));
      if (c === 'goals') recs = recs.sort((a, b) => (LEVEL[a.level] ?? 9) - (LEVEL[b.level] ?? 9));
      const sent = new Map(recs.map((r) => [r.id, r.updatedAt]));
      for (let i = 0; i < recs.length; i += 200) {
        const rows = recs.slice(i, i + 200).map((r) => toRow(c, r));
        let { error } = await sb.from(tableOf(c)).upsert(rows, { onConflict: 'id' });
        if (error && error.code === '23503') { // a linked record is missing remotely: save rows one at a time, dropping only the broken link
          for (const row of rows) { let e = (await sb.from(tableOf(c)).upsert(row, { onConflict: 'id' })).error; if (e?.code === '23503') { for (const f of fieldsOf(c)) if (f.t === 'ref') row[snake(f.k)] = null; e = (await sb.from(tableOf(c)).upsert(row, { onConflict: 'id' })).error; } if (e) throw e; }
          error = null;
        }
        if (error) throw error;
      }
      for (const [id, at] of sent) { const now = S.db[c].find((r) => r.id === id); if (!now || now.updatedAt === at) delete S.dirty[c + ':' + id]; }
      for (const id of ids) if (!sent.has(id)) delete S.dirty[c + ':' + id];
    }
    // pull (10 s overlap covers rows committed while the last pull was in flight)
    const since = S.cursor ? new Date(new Date(S.cursor).getTime() - 10000).toISOString() : null;
    const { data, error } = await sb.rpc('life_pull', { since }); if (error) throw error;
    for (const c of SYNCED) applyRemote(c, ((data.tables?.[c] as any[]) || []).map(fromRow));
    dedupeHolidays(); // copies made by older versions on each device; the removals go up on the next sync
    if (data.settings?.data && !S.settingsDirty && (data.settings.data.updatedAt || '') > (S.settings.updatedAt || '')) { S.settings = { ...S.settings, ...data.settings.data }; setTz(S.settings.tz); setSettings({}); S.settingsDirty = false; }
    S.cursor = iso(data.now); backoff = 0; await persistNow();
    set({ status: 'synced', last: nowIso(), pending: Object.keys(S.dirty).length });
  } catch (e: any) {
    const msg = String(e?.message || e), missing = e?.code === 'PGRST202' || e?.code === '42P01' || e?.code === 'PGRST205' || /life_pull|does not exist|schema cache/i.test(msg);
    set(missing ? { status: 'setup', error: 'The LIFE tables are not installed in this Supabase project yet. Your data is safe on this device and will upload once they are.' } : { status: navigator.onLine ? 'error' : 'offline', error: msg });
    if (!missing) { backoff = Math.min(backoff ? backoff * 3 : 5000, 120000); clearTimeout(timer); timer = setTimeout(syncNow, backoff); }
  } finally { running = false; if (again) { again = false; scheduleSync(300); } }
}

// ── TSE CRM bridge ──────────────────────────────────────────────────────────
type QItem = { t: string; id: string; data: any; company?: string | null };
let queue: QItem[] = [];
const QKEY = 'life2027.crmq';
const loadQueue = () => { try { queue = JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { queue = []; } set({ crmQueue: queue.length }); };
const saveQueue = () => { try { localStorage.setItem(QKEY, JSON.stringify(queue)); } catch { /* ignore */ } set({ crmQueue: queue.length }); };
let flushing = false;
export async function flushCrm() {
  if (!sb || !session || flushing || !queue.length || !navigator.onLine) return;
  flushing = true;
  try { while (queue.length) { const q = queue[0]; const { error } = await sb.rpc('crm_merge', { p_table: q.t, p_id: q.id, p_data: q.data, p_company: q.company ?? null }); if (error) throw error; queue.shift(); saveQueue(); } }
  catch (e: any) { toast('A CRM change could not be saved yet. It will retry. ' + (e?.message || ''), { kind: 'err', ms: 6000 }); }
  finally { flushing = false; }
}
const enqueue = (q: QItem) => { queue.push(q); saveQueue(); flushCrm(); };
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'prospect';
const OPP_KEYS = ['stage', 'nextFollowUp', 'nextAction', 'priority', 'value', 'mrr', 'onHold', 'mockupUrl', 'platform', 'pipeline', 'lostReason'];
const CO_KEYS: Record<string, string> = { name: 'name', industry: 'category', website: 'website', contactName: 'contactName', email: 'email', phone: 'phone', instagram: 'instagram', source: 'source', notes: 'notes' };
const EXT_KEYS = fieldsOf('prospects').filter((f) => f.ext).map((f) => f.k);

export function mapProspect(opp: { id: string; data: any }, co: { id: string; data: any } | undefined): Rec {
  const o = opp.data || {}, c = co?.data || {}, life = o.life || {};
  return { ...life, id: opp.id, companyId: o.companyId || co?.id || null, name: c.name || opp.id, industry: c.category || '', website: c.website || '', location: [c.city, c.state].filter(Boolean).join(', '), contactName: c.contactName || '', email: c.email || '', phone: c.phone || '', instagram: c.instagram || '', source: c.source || '', notes: c.notes || '',
    pipeline: o.pipeline || 'email', stage: o.stage || '', priority: o.priority || '', value: o.value === '' ? null : o.value ?? o.setupFee ?? null, mrr: o.mrr === '' ? null : o.mrr ?? null, nextFollowUp: o.nextFollowUp || null, nextAction: o.nextAction || '', lastContact: o.lastContact || null,
    mockupUrl: o.mockupUrl || '', platform: o.platform || '', onHold: !!o.onHold, lostReason: o.lostReason || '', batch: o.batch || '', stageChangedAt: o.stageChangedAt || null, hot: !!o.track?.hot, createdAt: o.createdAt || nowIso(), updatedAt: o.updatedAt || nowIso() } as Rec;
}
async function fetchAll(t: string) { const out: any[] = []; for (let from = 0; ; from += 1000) { const { data, error } = await sb!.from(t).select('id,data').range(from, from + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; }
let crmLoading = false;
export async function loadCRM() {
  if (!sb || !session || crmLoading || !navigator.onLine) return;
  crmLoading = true;
  try {
    const { data: owner, error } = await sb.rpc('is_crm_owner');
    if (error || !owner) { set({ crm: 'noaccess' }); setProspectWriter(null); return; }
    await flushCrm();
    const [cos, opps, sets] = await Promise.all([fetchAll('crm_companies'), fetchAll('crm_opps'), sb.from('crm_settings').select('id,data').eq('id', 'main').maybeSingle()]);
    const byId = new Map(cos.map((c) => [c.id, c]));
    if (st.crm !== 'live') { const local = list('prospects').filter((p) => !p.demo); if (local.length) try { localStorage.setItem('life2027.localProspects', JSON.stringify(local)); } catch { /* ignore */ } }
    setExternal('prospects', opps.map((o) => mapProspect(o, byId.get(o.data?.companyId))));
    const stages = sets.data?.data?.stages; set({ crm: 'live', crmStages: stages && typeof stages === 'object' ? stages : null });
    setProspectWriter(writeProspect);
  } catch (e: any) { if (st.crm !== 'live') set({ crm: 'off' }); console.warn('CRM load failed', e); }
  finally { crmLoading = false; }
}
/** Forward a prospect change to the CRM tables, touching only the fields that changed. */
function writeProspect(rec: Rec, patch: Partial<Rec>, prev: Rec | null) {
  const t = nowIso();
  if (patch.deletedAt) { toast('Prospects can only be deleted in the TSE CRM app. Nothing was removed there.', { kind: 'err', ms: 5000 }); loadCRM(); return; }
  if (!prev) { // new prospect captured in LIFE → new company + opportunity using the CRM's id convention
    const { id: oid, companyId: cid } = /^o-/.test(rec.id) && rec.companyId ? { id: rec.id, companyId: rec.companyId } : prospectIds(rec.name, rec.pipeline);
    const [city, state] = String(rec.location || '').split(',').map((x) => x.trim());
    const stages = st.crmStages?.[rec.pipeline || 'email'] || [], stage = rec.stage && stages.includes(rec.stage) ? rec.stage : stages[0] || 'Lead identified';
    enqueue({ t: 'crm_companies', id: cid, data: { name: rec.name, category: rec.industry || '', website: rec.website || '', city: city || '', state: state || '', contactName: rec.contactName || '', email: rec.email || '', phone: rec.phone || '', instagram: rec.instagram || '', source: rec.source || 'LIFE / 2027', notes: rec.notes || '', createdAt: t, updatedAt: t } });
    const life: any = {}; for (const k of EXT_KEYS) if (rec[k] != null && rec[k] !== '') life[k] = rec[k];
    enqueue({ t: 'crm_opps', id: oid, company: cid, data: { companyId: cid, pipeline: rec.pipeline || 'email', stage, priority: rec.priority || '', mrr: rec.mrr ?? '', value: rec.value ?? '', nextFollowUp: rec.nextFollowUp || '', nextAction: rec.nextAction || '', batch: 'LIFE / 2027', maxRank: Math.max(0, stages.indexOf(stage)), stageChangedAt: t, createdAt: t, updatedAt: t, ...(Object.keys(life).length ? { life } : {}) } });
    const arr = raw().db.prospects, i = arr.findIndex((p) => p.id === rec.id); if (i >= 0) arr[i] = { ...arr[i], id: oid, companyId: cid, stage };
    return;
  }
  const opp: any = {}, co: any = {};
  for (const k of Object.keys(patch)) { if (patch[k] === prev[k]) continue; if (OPP_KEYS.includes(k)) opp[k] = patch[k] ?? ''; else if (CO_KEYS[k]) co[CO_KEYS[k]] = patch[k] ?? ''; }
  if (EXT_KEYS.some((k) => k in patch && patch[k] !== prev[k])) { const life: any = {}; for (const k of EXT_KEYS) if (rec[k] != null && rec[k] !== '') life[k] = rec[k]; opp.life = life; }
  if ('location' in patch && patch.location !== prev.location) { const [city, state] = String(patch.location || '').split(',').map((x) => x.trim()); co.city = city || ''; co.state = state || ''; }
  if (opp.stage && opp.stage !== prev.stage) {
    opp.stageChangedAt = t; const stages = st.crmStages?.[rec.pipeline] || []; if (stages.includes(opp.stage)) opp.maxRank = Math.max(stages.indexOf(opp.stage), stages.indexOf(prev.stage));
    if (/^won$/i.test(opp.stage)) opp.wonAt = t; if (/^lost$/i.test(opp.stage)) opp.lostAt = t;
    enqueue({ t: 'crm_acts', id: 'life-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), company: rec.companyId, data: { type: 'stage', subject: `${prev.stage || '—'} → ${opp.stage}`, body: 'Moved in LIFE / 2027', at: t, createdAt: t, companyId: rec.companyId, oppId: rec.id } });
  }
  if (Object.keys(opp).length) enqueue({ t: 'crm_opps', id: rec.id, company: rec.companyId, data: { ...opp, updatedAt: t } });
  if (Object.keys(co).length && rec.companyId) enqueue({ t: 'crm_companies', id: rec.companyId, data: { ...co, updatedAt: t } });
}
/** CRM-style ids for a new prospect (c-<slug>, o-<slug>-<pipeline>), unique against what is loaded. */
export function prospectIds(name: string, pipeline = 'email') {
  const taken = new Set(list('prospects').flatMap((p) => [p.id, p.companyId])); let s = slug(name), n = 2;
  while (taken.has('c-' + s) || taken.has(`o-${s}-${pipeline}`)) s = slug(name) + '-' + n++;
  return { id: `o-${s}-${pipeline}`, companyId: 'c-' + s };
}
export const crmLive = () => st.crm === 'live';
export const isExternal = (c: Coll) => !!(SCHEMA[c] as any).external;
