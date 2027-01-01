// "One new thing a month": things you want wait on a wish list, and near the end of each month you choose one (or none).
// Each wish is a note of kind 'wishlist' (so older wishlist notes carry over) with a few extra fields; one more note
// (kind 'wishlist-rule') holds the rule's numbers and the months closed with nothing. Everything syncs like any note.
import { addDays, addMonths, daysInMonth, diffDays, monthEnd, today } from './dates';
import { action, create, list, update } from './store';
import type { Rec } from './schema';

export type WishStatus = 'wanted' | 'picked' | 'secondhand' | 'dropped';
export interface Wish { id: string; title: string; price: number | null; url: string; why: string; added: string; status: WishStatus; month: string | null; decided: string | null; unplanned: boolean }
/** `since` is the month the rule began: earlier months are never asked about. */
export interface WishRule { perMonth: number; windowDays: number; none: string[]; since: string | null }
export const DEFAULT_RULE: WishRule = { perMonth: 1, windowDays: 5, none: [], since: null };
export const GRACE_DAYS = 2; // the first days of a new month can still settle the month just gone
const KIND = 'wishlist', RULE = 'wishlist-rule';
const ym = (d: string) => d.slice(0, 7);
const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
const int = (v: unknown, lo: number, hi: number, dflt: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : dflt; };

const toWish = (n: Rec): Wish => ({
  id: n.id, title: n.title || '', price: num(n.price), url: typeof n.url === 'string' ? n.url : '', why: typeof n.body === 'string' ? n.body : '', added: n.date || (n.createdAt || '').slice(0, 10),
  // a wish ticked off in the old plain list counts as bought, with no month recorded
  status: ['picked', 'secondhand', 'dropped'].includes(n.status) ? n.status : n.done ? 'picked' : 'wanted', month: typeof n.month === 'string' && /^\d{4}-\d{2}$/.test(n.month) ? n.month : null, decided: n.decided || null, unplanned: !!n.unplanned,
});
export const wishes = (): Wish[] => list('notes').filter((n) => n.kind === KIND).map(toWish).sort((a, b) => a.added.localeCompare(b.added) || a.title.localeCompare(b.title));
const ruleRec = () => list('notes').find((n) => n.kind === RULE);
export function wishRule(): WishRule { const r = ruleRec(); return { perMonth: int(r?.perMonth, 0, 10, DEFAULT_RULE.perMonth), windowDays: int(r?.windowDays, 1, 31, DEFAULT_RULE.windowDays), none: Array.isArray(r?.none) ? r!.none.filter((x: unknown) => typeof x === 'string') : [], since: typeof r?.since === 'string' && /^\d{4}-\d{2}$/.test(r.since) ? r.since : null }; }
/** Saves the rule. The first save also records the month the rule began. */
export function setWishRule(patch: Partial<WishRule> = {}) { const r = ruleRec(); if (r) update('notes', r.id, r.since ? patch : { since: ym(today()), ...patch }, { label: 'Changed the rule', silent: true }); else create('notes', { title: 'One new thing a month', kind: RULE, since: ym(today()), ...patch }, { silent: true }); }
const begin = () => { if (!ruleRec()?.since) setWishRule(); };

export interface MonthState { month: string; picks: Wish[]; used: number; allowed: number; left: number; over: number; closedNone: boolean; started: boolean; open: boolean; opens: string; daysToOpen: number; past: boolean }
/** Where one month stands. Pure: pass the wishes, the rule and today. */
export function monthState(ws: Wish[], rule: WishRule, month: string, d = today()): MonthState {
  const picks = ws.filter((w) => w.status === 'picked' && w.month === month), used = picks.length, first = month + '-01', end = monthEnd(first), opens = addDays(end, -(Math.min(rule.windowDays, daysInMonth(+month.slice(0, 4), +month.slice(5, 7))) - 1));
  const cur = ym(d) === month, grace = ym(addMonths(d.slice(0, 8) + '01', -1)) === month && +d.slice(8) <= GRACE_DAYS;
  const closedNone = rule.none.includes(month), left = Math.max(0, rule.perMonth - used), started = !rule.since || month >= rule.since;
  return { month, picks, used, allowed: rule.perMonth, left, over: Math.max(0, used - rule.perMonth), closedNone, started, open: started && left > 0 && !closedNone && ((cur && d >= opens) || grace), opens, daysToOpen: Math.max(0, diffDays(opens, d)), past: month < ym(d) };
}
/** The month you can decide for right now, if any: last month during the first days of a new one, otherwise this month once its window opens. */
export function decidingMonth(ws: Wish[], rule: WishRule, d = today()): string | null {
  const prev = ym(addMonths(d.slice(0, 8) + '01', -1));
  return monthState(ws, rule, prev, d).open ? prev : monthState(ws, rule, ym(d), d).open ? ym(d) : null;
}
export interface WishTotals { wanted: Wish[]; wantedValue: number; passed: Wish[]; passedValue: number; secondhand: Wish[]; monthsUsed: number; monthsSoFar: number; extra: number }
export function wishTotals(ws: Wish[], rule: WishRule, d = today()): WishTotals {
  const y = d.slice(0, 4), sum = (xs: Wish[]) => xs.reduce((t, w) => t + (w.price || 0), 0), inYear = (w: Wish) => (w.decided || w.added).slice(0, 4) === y;
  const wanted = ws.filter((w) => w.status === 'wanted'), passed = ws.filter((w) => w.status === 'dropped' && inYear(w)), secondhand = ws.filter((w) => w.status === 'secondhand' && inYear(w));
  const months = Array.from({ length: +d.slice(5, 7) }, (_, i) => monthState(ws, rule, `${y}-${String(i + 1).padStart(2, '0')}`, d)).filter((m) => m.started);
  return { wanted, wantedValue: sum(wanted), passed, passedValue: sum(passed), secondhand, monthsUsed: months.filter((m) => m.used > 0).length, monthsSoFar: months.length, extra: months.reduce((t, m) => t + m.over, 0) };
}

/** Where a wish's photo lives in the photo store (one photo per wish). */
export const wishPhoto = (id: string): [string, string] => ['wish:' + id, '2000-01-01'];
/** Split what was typed into a name and a link, so pasting a product page works. A bare link is named after its page. */
export function splitWish(text: string): { title: string; url: string } {
  const m = /https?:\/\/\S+/i.exec(text); if (!m) return { title: text.trim(), url: '' };
  const url = m[0].replace(/[),.]+$/, ''), rest = text.replace(m[0], ' ').replace(/\s+/g, ' ').trim(); if (rest) return { title: rest, url };
  try { const u = new URL(url), seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').replace(/\b\d{4,}\b/g, ' ').replace(/\s+/g, ' ').trim();
    const name = seg.length >= 3 ? seg : u.hostname.replace(/^www\./, ''); return { title: name.charAt(0).toUpperCase() + name.slice(1), url }; } catch { return { title: url, url }; }
}

// ── writes ──────────────────────────────────────────────────────────────────
export function addWish(title: string, o: { price?: unknown; url?: string; why?: string } = {}): Rec | null {
  const sp = splitWish(title), t = sp.title; if (!t) return null; begin();
  return create('notes', { title: t, kind: KIND, date: today(), price: num(o.price), url: (o.url || '').trim() || sp.url || null, body: (o.why || '').trim(), status: 'wanted' });
}
export const editWish = (id: string, o: { title?: string; price?: unknown; url?: string; why?: string }) => update('notes', id, { ...(o.title != null ? { title: o.title.trim() } : {}), ...(o.price !== undefined ? { price: num(o.price) } : {}), ...(o.url != null ? { url: o.url.trim() || null } : {}), ...(o.why != null ? { body: o.why.trim() } : {}) }, { label: 'Edited wish', silent: true });
/** Make a wish the month's one new thing. Refused when the month is not open for deciding or has no pick left. */
export function pickWish(id: string, month: string, d = today()): boolean {
  if (!monthState(wishes(), wishRule(), month, d).open) return false;
  update('notes', id, { status: 'picked', month, decided: d, done: true, unplanned: false }, { label: 'Chose the new thing', silent: true }); return true;
}
export const resolveWish = (id: string, status: 'secondhand' | 'dropped', d = today()) => update('notes', id, { status, month: null, decided: d, done: true }, { label: status === 'dropped' ? 'Passed on it' : 'Got it second-hand', silent: true });
export const reopenWish = (id: string) => update('notes', id, { status: 'wanted', month: null, decided: null, done: false, unplanned: false }, { label: 'Back on the wish list', silent: true });
/** Something bought new outside the plan. It is recorded against its month so the year stays honest. */
export function logPurchase(title: string, price: unknown, d = today()): Rec | null {
  const t = title.trim(); if (!t) return null; begin();
  return create('notes', { title: t, kind: KIND, date: d, price: num(price), status: 'picked', month: ym(d), decided: d, done: true, unplanned: true });
}
/** Close a month with nothing new (or reopen it). */
export function setMonthNone(month: string, on: boolean) { const r = wishRule(), none = r.none.filter((m) => m !== month); action(on ? 'Closed the month with nothing new' : 'Reopened the month', () => setWishRule({ none: on ? [...none, month].sort() : none })); }
