// Date helpers. Days are 'YYYY-MM-DD' strings in the app timezone; times are minutes from midnight.
// Weeks start on Monday. Display is Australian English (day month year).

export const DEFAULT_TZ = 'Australia/Perth';
export const AU_ZONES: [string, string][] = [
  ['Australia/Perth', 'Perth (AWST)'], ['Australia/Adelaide', 'Adelaide (ACST/ACDT)'], ['Australia/Darwin', 'Darwin (ACST)'],
  ['Australia/Brisbane', 'Brisbane (AEST)'], ['Australia/Sydney', 'Sydney (AEST/AEDT)'], ['Australia/Melbourne', 'Melbourne (AEST/AEDT)'],
  ['Australia/Hobart', 'Hobart (AEST/AEDT)'], ['Pacific/Auckland', 'Auckland'], ['America/New_York', 'New York'], ['Europe/London', 'London'],
];
let TZ = DEFAULT_TZ;
export const setTz = (tz?: string) => { TZ = tz || DEFAULT_TZ; };
export const getTz = () => TZ;

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
/** A Date at UTC noon for a day string; safe for day arithmetic in any zone. */
export const toDate = (d: string) => new Date(d + 'T12:00:00Z');
export const fromDate = (dt: Date) => ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());

/** Wall-clock parts of an instant in a timezone. */
export function zoned(at: Date | number = Date.now(), tz = TZ): { date: string; min: number; sec: number } {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  const g = (t: string) => +(p.find((x) => x.type === t)?.value || 0);
  return { date: ymd(g('year'), g('month'), g('day')), min: g('hour') * 60 + g('minute'), sec: g('second') };
}
export const today = (tz = TZ) => zoned(Date.now(), tz).date;
export const nowMin = (tz = TZ) => zoned(Date.now(), tz).min;

/** The UTC instant for a wall-clock date + minutes in a timezone (handles daylight saving). */
export function zonedToUtc(date: string, min: number, tz = TZ): Date {
  const guess = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), 0, min);
  let t = guess;
  for (let i = 0; i < 3; i++) {
    const z = zoned(t, tz);
    const asUtc = Date.UTC(+z.date.slice(0, 4), +z.date.slice(5, 7) - 1, +z.date.slice(8, 10), 0, z.min);
    const diff = guess - asUtc;
    if (!diff) break;
    t += diff;
  }
  return new Date(t);
}
/** Convert a wall-clock time from one zone to another. */
export function convertZone(date: string, min: number, from: string, to: string) {
  if (from === to) return { date, min };
  const z = zoned(zonedToUtc(date, min, from), to);
  return { date: z.date, min: z.min };
}
export const tzAbbr = (tz: string, date = today()) => {
  const s = new Intl.DateTimeFormat('en-AU', { timeZone: tz, timeZoneName: 'short' }).formatToParts(toDate(date)).find((p) => p.type === 'timeZoneName')?.value || '';
  return s;
};

export const addDays = (d: string, n: number) => { const t = toDate(d); t.setUTCDate(t.getUTCDate() + n); return fromDate(t); };
export const addMonths = (d: string, n: number) => {
  const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n, day = +d.slice(8, 10);
  const ny = y + Math.floor(m / 12), nm = ((m % 12) + 12) % 12;
  return ymd(ny, nm + 1, Math.min(day, daysInMonth(ny, nm + 1)));
};
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const diffDays = (a: string, b: string) => Math.round((toDate(a).getTime() - toDate(b).getTime()) / 86400000);
/** Monday = 0 … Sunday = 6 */
export const dow = (d: string) => (toDate(d).getUTCDay() + 6) % 7;
export const weekStart = (d: string) => addDays(d, -dow(d));
export const weekDays = (d: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(d), i));
export const monthStart = (d: string) => d.slice(0, 8) + '01';
export const monthEnd = (d: string) => ymd(+d.slice(0, 4), +d.slice(5, 7), daysInMonth(+d.slice(0, 4), +d.slice(5, 7)));
export const quarterOf = (d: string) => Math.floor((+d.slice(5, 7) - 1) / 3) + 1;
export const quarterStart = (d: string) => ymd(+d.slice(0, 4), (quarterOf(d) - 1) * 3 + 1, 1);
export const quarterEnd = (d: string) => monthEnd(addMonths(quarterStart(d), 2));
export const yearStart = (d: string) => d.slice(0, 4) + '-01-01';
export const yearEnd = (d: string) => d.slice(0, 4) + '-12-31';
export const inRange = (d: string | undefined | null, a: string, b: string) => !!d && d >= a && d <= b;
export const isoDay = (iso?: string | null, tz = TZ) => (iso ? (iso.length <= 10 ? iso : zoned(new Date(iso), tz).date) : '');
/** ISO-8601 week number. */
export function isoWeek(d: string) {
  const t = toDate(d); t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7));
  const w1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((t.getTime() - w1.getTime()) / 86400000 - 3 + ((w1.getUTCDay() + 6) % 7)) / 7);
}
/** 6-week month grid starting Monday. */
export function monthGrid(d: string) {
  const first = weekStart(monthStart(d));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DOWL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DOW_SHORT = DOW;
type Fmt = 'short' | 'med' | 'long' | 'full' | 'dm' | 'dow' | 'my' | 'num' | 'rel';
/** Australian date formats: 'Thu 31 Dec', '31 Dec 2026', 'Thursday 31 December', '31/12/2026'. */
export function fmtDate(d?: string | null, f: Fmt = 'short'): string {
  if (!d) return '';
  d = d.slice(0, 10);
  const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1, day = +d.slice(8, 10), w = dow(d);
  switch (f) {
    case 'short': return `${DOW[w]} ${day} ${MON[m]}`;
    case 'med': return `${day} ${MON[m]} ${y}`;
    case 'long': return `${DOWL[w]} ${day} ${MONL[m]}`;
    case 'full': return `${DOWL[w]} ${day} ${MONL[m]} ${y}`;
    case 'dm': return `${day} ${MON[m]}`;
    case 'dow': return DOW[w];
    case 'my': return `${MONL[m]} ${y}`;
    case 'num': return `${pad(day)}/${pad(m + 1)}/${y}`;
    case 'rel': {
      const n = diffDays(d, today());
      if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
      if (n < 0) return `${-n}d late`;
      if (n < 7) return DOW[w];
      return y === +today().slice(0, 4) ? `${day} ${MON[m]}` : `${day} ${MON[m]} ${String(y).slice(2)}`;
    }
  }
}
export function fmtTime(min?: number | null): string {
  if (min == null || isNaN(min)) return '';
  const m = ((Math.round(min) % 1440) + 1440) % 1440, h = Math.floor(m / 60), mm = m % 60;
  return `${((h + 11) % 12) + 1}:${pad(mm)} ${h < 12 ? 'am' : 'pm'}`;
}
export const fmtTime24 = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const parseTime = (s: string): number | null => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
export function fmtDur(min?: number | null): string {
  if (!min) return '0m';
  const m = Math.round(min), h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}
export const fmtAgo = (iso?: string | null) => {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

// ── Recurrence ───────────────────────────────────────────────────────────────
export type Recur = { freq: 'daily' | 'weekdays' | 'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly'; until?: string } | null | undefined;
export const RECUR_OPTS: [string, string][] = [['', 'Does not repeat'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['fortnightly', 'Fortnightly'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['yearly', 'Yearly']];
export const recurLabel = (r: Recur) => (r?.freq ? RECUR_OPTS.find((o) => o[0] === r.freq)?.[1] || '' : '');
/** Next occurrence strictly after `d`. */
export function nextOccurrence(d: string, r: Recur): string | null {
  if (!r?.freq) return null;
  let n: string;
  switch (r.freq) {
    case 'daily': n = addDays(d, 1); break;
    case 'weekdays': n = addDays(d, 1); while (dow(n) > 4) n = addDays(n, 1); break;
    case 'weekly': n = addDays(d, 7); break;
    case 'fortnightly': n = addDays(d, 14); break;
    case 'monthly': n = addMonths(d, 1); break;
    case 'quarterly': n = addMonths(d, 3); break;
    case 'yearly': n = addMonths(d, 12); break;
    default: return null;
  }
  return r.until && n > r.until ? null : n;
}
/** Does a series starting at `start` land on `d`? */
export function occursOn(start: string, r: Recur, d: string): boolean {
  if (d < start) return false;
  if (!r?.freq) return d === start;
  if (r.until && d > r.until) return false;
  const n = diffDays(d, start);
  switch (r.freq) {
    case 'daily': return true;
    case 'weekdays': return dow(d) < 5;
    case 'weekly': return n % 7 === 0;
    case 'fortnightly': return n % 14 === 0;
    case 'monthly': case 'quarterly': case 'yearly': {
      const step = r.freq === 'monthly' ? 1 : r.freq === 'quarterly' ? 3 : 12;
      const months = (+d.slice(0, 4) - +start.slice(0, 4)) * 12 + (+d.slice(5, 7) - +start.slice(5, 7));
      return months % step === 0 && addMonths(start, months) === d;
    }
  }
  return false;
}
