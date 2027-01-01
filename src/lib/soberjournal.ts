// The words side of the alcohol-free tracker: a journal of how she feels through each day, her reasons for doing
// this, and questions she answers (and can answer again later, keeping the earlier answers to look back on).
// Every entry, reason and answer is its own small record in the habits collection, marked archived so it never shows
// in a habit list, so two devices writing at once merge per record instead of one overwriting the other.
// Private by construction: nothing here is written to the activity log, and habits are not searched, so none of it
// appears in search, Reviews, the briefing or the AI Workspace. It is stored only in the owner's own database.
import { addDays, diffDays, today, zoned, zonedToUtc } from './dates';
import { action, create, list, nowIso, update } from './store';
import { setNote, soberHabit } from './sober';
import type { Rec } from './schema';

const J = 'sober-journal', W = 'sober-why', A = 'sober-answer';
const rec = (kind: string, title: string) => ({ title, cadence: 'daily', kind, archived: true });
const clean = (s: unknown) => String(s ?? '').replace(/\r/g, '').trim();
const gone = (id: string, label: string) => { update('habits', id, { deletedAt: nowIso() }, { label, silent: true }); };

// ── feelings ────────────────────────────────────────────────────────────────
// A starting set to tap. She can type any word of her own; those are kept exactly as written.
export type Tone = 'up' | 'down' | 'pull' | 'own';
export const FEELINGS: [string, Tone][] = [
  ['Calm', 'up'], ['Proud', 'up'], ['Clear-headed', 'up'], ['Energised', 'up'], ['Happy', 'up'], ['Grateful', 'up'], ['Hopeful', 'up'], ['Relieved', 'up'], ['Strong', 'up'],
  ['Craving', 'pull'],
  ['Anxious', 'down'], ['Stressed', 'down'], ['Irritable', 'down'], ['Sad', 'down'], ['Lonely', 'down'], ['Bored', 'down'], ['Restless', 'down'], ['Tired', 'down'], ['Flat', 'down'], ['Overwhelmed', 'down'],
];
const TONE = new Map(FEELINGS.map(([n, t]) => [n.toLowerCase(), t]));
export const toneOf = (f: string): Tone => TONE.get(f.toLowerCase()) || 'own';
export const TONE_HUE: Record<Tone, string> = { up: 'sage', down: 'lav', pull: 'yel', own: 'grey' };
/** Tidy a typed feeling: trimmed, 24 characters at most, and matched to a listed one if it is the same word. */
export function feelingName(s: string): string {
  const t = clean(s).replace(/\s+/g, ' ').slice(0, 24); if (!t) return '';
  return FEELINGS.find(([n]) => n.toLowerCase() === t.toLowerCase())?.[0] || t[0].toUpperCase() + t.slice(1);
}

// ── journal ─────────────────────────────────────────────────────────────────
export interface Entry {
  id: string; date: string; at: string; /** minutes after midnight, or null when the entry has a day but no time */ min: number | null;
  feelings: string[]; text: string; /** a note typed on a calendar day before the journal existed; it becomes an entry when edited */ old?: boolean;
}
const toEntry = (r: Rec): Entry => ({ id: r.id, date: r.date, at: r.at || r.createdAt, min: r.noTime ? null : zoned(new Date(r.at || r.createdAt)).min, feelings: Array.isArray(r.feelings) ? r.feelings : [], text: r.text || '' });
/** Every entry, newest first. Day notes from before the journal existed are shown with their day. */
export function journal(): Entry[] {
  const out = list('habits').filter((r) => r.kind === J && r.date).map(toEntry), h = soberHabit();
  for (const [date, text] of Object.entries((h?.dayNotes || {}) as Record<string, string>)) if (clean(text)) out.push({ id: 'note:' + date, date, at: zonedToUtc(date, 0).toISOString(), min: null, feelings: [], text: clean(text), old: true });
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.min ?? -1) - (a.min ?? -1) || b.at.localeCompare(a.at));
}
export const journalOn = (date: string) => journal().filter((e) => e.date === date).reverse();
export interface EntryIn { text: string; feelings: string[]; /** leave both out for "now" */ date?: string; min?: number | null }
const stamp = (i: EntryIn) => {
  const now = zoned(), date = i.date && /^\d{4}-\d{2}-\d{2}$/.test(i.date) && i.date <= now.date ? i.date : now.date;
  if (i.min === null) return { date, at: zonedToUtc(date, 720).toISOString(), noTime: true };            // a day with no time
  if (i.min === undefined) return date === now.date ? { date, at: nowIso(), noTime: false } : { date, at: zonedToUtc(date, 720).toISOString(), noTime: true };
  return { date, at: zonedToUtc(date, Math.max(0, Math.min(1439, Math.round(i.min)))).toISOString(), noTime: false };
};
const feelingsOf = (f: string[]) => [...new Set(f.map(feelingName).filter(Boolean))].slice(0, 12);
export function addEntry(i: EntryIn): Rec | null {
  const text = clean(i.text), feelings = feelingsOf(i.feelings); if (!text && !feelings.length) return null;
  return create('habits', { ...rec(J, 'Journal entry'), ...stamp(i), text, feelings }, { silent: true });
}
/** Change an entry. An old day note becomes a proper entry (and the note is cleared) in one undoable step. */
export function saveEntry(id: string, i: EntryIn) {
  const text = clean(i.text), feelings = feelingsOf(i.feelings);
  if (id.startsWith('note:')) { const h = soberHabit(), date = id.slice(5); if (!h) return; action('Edited journal entry', () => { setNote(h, date, ''); if (text || feelings.length) create('habits', { ...rec(J, 'Journal entry'), ...stamp({ ...i, date: i.date || date, min: i.min === undefined ? null : i.min }), text, feelings }, { silent: true }); }); return; }
  if (!text && !feelings.length) return removeEntry(id);
  // an edit that leaves the day and minute alone keeps the entry's exact moment, so it does not shuffle among its neighbours
  const r = list('habits').find((x) => x.id === id), st = stamp(i), same = !!r && r.date === st.date && !!r.noTime === st.noTime && (st.noTime || zoned(new Date(r.at)).min === zoned(new Date(st.at)).min);
  update('habits', id, { ...(same ? {} : st), text, feelings }, { label: 'Edited journal entry', silent: true });
}
export function removeEntry(id: string) {
  if (id.startsWith('note:')) { const h = soberHabit(); if (h) setNote(h, id.slice(5), ''); return; }
  gone(id, 'Deleted journal entry');
}
/** How often each feeling was picked, most first. `days` limits it to the last n days (today included). */
export function feelingCounts(entries: Entry[], days?: number): [string, number][] {
  const from = days ? addDays(today(), -(days - 1)) : '', m = new Map<string, number>();
  for (const e of entries) if (e.date >= from) for (const f of e.feelings) m.set(f, (m.get(f) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
/** Feelings she has typed herself, so they can be tapped next time. */
export const ownFeelings = (entries: Entry[]): string[] => [...new Set(entries.flatMap((e) => e.feelings).filter((f) => toneOf(f) === 'own'))].sort();
export const daysWritten = (entries: Entry[]) => new Set(entries.map((e) => e.date)).size;

// ── why I am doing this ─────────────────────────────────────────────────────
export interface Why { id: string; text: string }
export const whys = (): Why[] => list('habits').filter((r) => r.kind === W && clean(r.text)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt)).map((r) => ({ id: r.id, text: r.text }));
/** Add one reason, or several when a list is pasted (one per line, bullets and numbers stripped). */
export function addWhys(text: string): number {
  const lines = clean(text).split(/\n+/).map((l) => l.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, '').trim()).filter(Boolean); if (!lines.length) return 0;
  action(lines.length === 1 ? 'Added a reason' : `Added ${lines.length} reasons`, () => { let n = whys().length; for (const t of lines) create('habits', { ...rec(W, 'Reason'), text: t.slice(0, 600), order: n++ }, { silent: true }); });
  return lines.length;
}
export function saveWhy(id: string, text: string) { const t = clean(text).slice(0, 600); if (t) update('habits', id, { text: t }, { label: 'Edited a reason', silent: true }); }
export const removeWhy = (id: string) => gone(id, 'Removed a reason');
export function moveWhy(id: string, index: number) {
  action('Moved a reason', () => { const ids = whys().map((w) => w.id).filter((x) => x !== id); ids.splice(Math.max(0, Math.min(index, ids.length)), 0, id); ids.forEach((x, i) => update('habits', x, { order: i }, { silent: true })); });
}
/** One reason for the day: steps through them in order, a new one each day, so every reason gets seen. */
export function whyOfDay(d = today()): Why | null { const w = whys(); return w.length ? w[((diffDays(d, '2027-01-01') % w.length) + w.length) % w.length] : null; }

// ── questions to answer, and answer again ───────────────────────────────────
// The first four are the core set and are listed first. The rest go with them; any can be removed and she can
// add her own. Custom questions and removed ones are kept on the tracker record.
export interface Question { id: string; text: string; own?: boolean }
export const QUESTIONS: Question[] = [
  { id: 'gives', text: 'What do I think alcohol gives me?' },
  { id: 'why-drink', text: 'Why do I drink?' },
  { id: 'takes', text: 'What does it take away?' },
  { id: 'goals', text: 'What are my goals here?' },
  { id: 'when', text: 'When do I most want a drink, and what is happening right before?' },
  { id: 'instead', text: 'What do I want to feel instead, and what else gets me there?' },
  { id: 'hard-night', text: 'What would I say to myself on a hard night?' },
  { id: 'changed', text: 'What have I noticed changing since I stopped?' },
  { id: 'year', text: 'What will be different a year from now if I keep going?' },
];
export const HERS = 4;   // how many of the list above are the core set, shown first
export function questions(h: Rec | undefined = soberHabit()): Question[] {
  const off = new Set<string>(h?.questionsOff || []);
  return [...QUESTIONS.filter((q) => !off.has(q.id)), ...((h?.questions || []) as Question[]).filter((q) => q?.id && clean(q.text)).map((q) => ({ ...q, own: true }))];
}
export const removedQuestions = (h: Rec | undefined = soberHabit()): Question[] => QUESTIONS.filter((q) => (h?.questionsOff || []).includes(q.id));
export function addQuestion(h: Rec, text: string): boolean {
  let t = clean(text).replace(/\s+/g, ' ').slice(0, 200); if (!t) return false; if (!/[?.!]$/.test(t)) t += '?';
  if (questions(h).some((q) => q.text.toLowerCase() === t.toLowerCase())) return false;
  update('habits', h.id, { questions: [...(h.questions || []), { id: 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: t }] }, { label: 'Added a question', silent: true }); return true;
}
/** Take a question off the page. Answers already written to it are kept and come back if the question does. */
export function removeQuestion(h: Rec, id: string) {
  if (QUESTIONS.some((q) => q.id === id)) update('habits', h.id, { questionsOff: [...new Set([...(h.questionsOff || []), id])] }, { label: 'Removed a question', silent: true });
  else update('habits', h.id, { questions: (h.questions || []).filter((q: Question) => q.id !== id) }, { label: 'Removed a question', silent: true });
}
export const restoreQuestions = (h: Rec) => { update('habits', h.id, { questionsOff: [] }, { label: 'Brought the questions back', silent: true }); };

export interface Answer { id: string; q: string; text: string; date: string; at: string }
export const answers = (): Answer[] => list('habits').filter((r) => r.kind === A && r.q && clean(r.text)).map((r) => ({ id: r.id, q: r.q, text: r.text, date: r.date, at: r.at || r.createdAt })).sort((a, b) => b.at.localeCompare(a.at));
/** Answers to one question, newest first. */
export const answersTo = (q: string, all: Answer[] = answers()) => all.filter((a) => a.q === q);
export function addAnswer(q: Question, text: string): Rec | null {
  const t = clean(text); if (!t) return null;
  return create('habits', { ...rec(A, 'Reflection'), q: q.id, question: q.text, text: t, date: today(), at: nowIso() }, { silent: true });
}
export function saveAnswer(id: string, text: string) { const t = clean(text); if (t) update('habits', id, { text: t }, { label: 'Edited an answer', silent: true }); else removeAnswer(id); }
export const removeAnswer = (id: string) => gone(id, 'Deleted an answer');

/** What the "read my why" view steps through: her reasons, then her latest answer to each question she has answered. */
export interface Card { label: string; text: string; date?: string }
export function whyCards(): Card[] {
  const all = answers();
  return [...whys().map((w) => ({ label: 'Why I am doing this', text: w.text })), ...questions().map((q) => ({ q, a: answersTo(q.id, all)[0] })).filter((x) => x.a).map((x) => ({ label: x.q.text, text: x.a.text, date: x.a.date }))];
}
