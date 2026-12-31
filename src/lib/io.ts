// Import, export and backup. All of it works with no account and no network.
import { COLLS, SCHEMA, fieldsOf, type Coll, type Rec } from './schema';
import { action, create, get, list, nowIso, raw, replaceAll, settings, update } from './store';
import { addDays, fmtTime24, getTz, today, zoned, zonedToUtc } from './dates';
import { num } from './logic';

export function download(name: string, data: string | Blob, mime = 'text/plain') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
export function pickFile(accept: string): Promise<{ name: string; text: string } | null> {
  return new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none'; document.body.appendChild(i);
    i.onchange = async () => { const f = i.files?.[0]; i.remove(); res(f ? { name: f.name, text: await f.text() } : null); };
    i.oncancel = () => { i.remove(); res(null); }; i.click();
  });
}
export function pickImage(maxPx = 1100, quality = 0.72): Promise<string | null> {
  return new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => { const f = i.files?.[0]; if (!f) return res(null); const img = new Image(); img.onload = () => {
      const k = Math.min(1, maxPx / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', quality));
    }; img.onerror = () => res(null); img.src = URL.createObjectURL(f); };
    i.click();
  });
}

// ── full backup ─────────────────────────────────────────────────────────────
export const exportAll = () => JSON.stringify({ app: 'LIFE / 2027', format: 1, exportedAt: nowIso(), settings: settings(), db: raw().db }, null, 1);
export function importAll(text: string): string {
  const j = JSON.parse(text);
  if (j.app !== 'LIFE / 2027' || !j.db) throw new Error('This is not a LIFE / 2027 backup file.');
  const db: any = {}; let n = 0;
  for (const c of COLLS) { db[c] = Array.isArray(j.db[c]) ? j.db[c].filter((r: any) => r && typeof r.id === 'string') : []; n += db[c].length; }
  replaceAll(db, j.settings);
  return `Restored ${n} records from ${String(j.exportedAt || '').slice(0, 10)}`;
}

// ── CSV ─────────────────────────────────────────────────────────────────────
const esc = (v: any) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCSV = (rows: Rec[], cols: string[]) => [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n');
export function parseCSV(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some((x) => x !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
export const exportCSV = (c: Coll) => download(`life-${c}-${today()}.csv`, toCSV(list(c), ['id', ...fieldsOf(c).map((f) => f.k), 'createdAt', 'updatedAt']), 'text/csv');

// ── prospects: CSV or validated JSON from Claude / Fable research ───────────
const ALIASES: Record<string, string> = { business: 'name', 'business name': 'name', company: 'name', 'company name': 'name', contact: 'contactName', 'contact name': 'contactName', role: 'contactRole', 'contact role': 'contactRole', 'email address': 'email', city: 'location', suburb: 'location', category: 'industry', url: 'website', site: 'website', ig: 'instagram', social: 'instagram', 'social profiles': 'instagram', platforms: 'platform', 'marketing platforms': 'platform', 'contract value': 'value', 'estimated contract value': 'value', 'recurring revenue': 'mrr', 'estimated recurring revenue': 'mrr', 'monthly recurring': 'mrr', 'follow up': 'nextFollowUp', 'follow-up date': 'nextFollowUp', 'next follow up': 'nextFollowUp', 'pain points': 'painPoints', 'lead source': 'source', 'marketing maturity': 'maturity', 'qualification rationale': 'qualification', mockup: 'mockupUrl', 'outreach strategy': 'strategy' };
export function readProspects(text: string, filename: string): { rows: Partial<Rec>[]; errors: string[] } {
  const errors: string[] = []; let src: any[] = [];
  try { if (/\.json$/i.test(filename) || /^\s*[[{]/.test(text)) { const j = JSON.parse(text); src = Array.isArray(j) ? j : j.prospects || j.leads || []; if (!Array.isArray(src)) throw new Error('Expected a JSON array, or an object with a "prospects" array.'); } else src = parseCSV(text); }
  catch (e: any) { return { rows: [], errors: ['Could not read the file: ' + e.message] }; }
  const known = new Set(fieldsOf('prospects').map((f) => f.k)), existing = new Set(list('prospects').map((p) => String(p.name).toLowerCase()));
  const rows: Partial<Rec>[] = [];
  src.forEach((o, i) => {
    if (!o || typeof o !== 'object') return errors.push(`Row ${i + 1}: not an object`);
    const r: any = {};
    for (const [k, v] of Object.entries(o)) { const key = known.has(k) ? k : ALIASES[k.toLowerCase().trim()] || (known.has(k.toLowerCase()) ? k.toLowerCase() : null); if (key && v != null && v !== '') r[key] = typeof v === 'string' ? v.trim() : v; }
    if (!r.name) return errors.push(`Row ${i + 1}: missing business name`);
    if (existing.has(String(r.name).toLowerCase())) return errors.push(`Row ${i + 1}: "${r.name}" is already in the CRM (skipped)`);
    if (r.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) { errors.push(`Row ${i + 1}: "${r.email}" is not a valid email (left blank)`); delete r.email; }
    if (r.nextFollowUp && !/^\d{4}-\d{2}-\d{2}$/.test(r.nextFollowUp)) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(r.nextFollowUp); r.nextFollowUp = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; }
    for (const k of ['value', 'mrr']) if (r[k] != null) r[k] = num(String(r[k]).replace(/[$,\s]/g, '')) || null;
    existing.add(String(r.name).toLowerCase()); rows.push(r);
  });
  return { rows, errors };
}
export const PROSPECT_TEMPLATE = 'name,industry,website,location,contactName,contactRole,email,instagram,platform,maturity,pipeline,stage,value,mrr,source,opportunities,painPoints,nextFollowUp,notes\r\nExample Brewing Co,Brewery,https://example.com,"Fremantle, WA",Sam Example,Owner,sam@example.com,@examplebrewing,Mailchimp,basic,email,Research pool,,750,Research batch,No welcome flow,List not emailed in months,2027-01-12,Replace this row\r\n';
export const WORKOUT_TEMPLATE = 'date,type,title,duration,distanceKm,avgHr,rpe,notes\r\n2027-01-04,run,Easy run,45,7.5,,4,Replace this row\r\n';

// ── workouts: Garmin (via the existing ironlog-sync file) and CSV ───────────
const GARMIN_TYPE = (s: string) => { const t = (s || '').toLowerCase(); return /run|treadmill/.test(t) ? 'run' : /cycl|bik|ride/.test(t) ? 'ride' : /swim/.test(t) ? 'swim' : /strength|weight|hiit|cardio/.test(t) ? 'strength' : /walk|hik/.test(t) ? 'walk' : /yoga|pilates|mobility|stretch/.test(t) ? 'mobility' : /multi|tri/.test(t) ? 'brick' : 'other'; };
export function importGarminSync(text: string): string {
  const j = JSON.parse(text); const acts: any[] = j.activities || (Array.isArray(j) ? j : []);
  if (!acts.length) throw new Error('No activities found in this file.');
  const have = new Set(list('workouts').map((w) => w.externalId).filter(Boolean)); let n = 0;
  action('Imported Garmin activities', () => { for (const a of acts) {
    const ext = 'garmin:' + a.started_at + ':' + a.activity_type; if (!a.started_at || have.has(ext)) continue;
    const z = zoned(new Date(a.started_at), getTz());
    const planned = list('workouts').find((w) => w.status === 'planned' && w.date === z.date && w.type === GARMIN_TYPE(a.activity_type));
    const data = { status: 'done', duration: Math.round(num(a.duration_s) / 60) || null, distanceKm: a.distance_m ? Math.round(num(a.distance_m) / 10) / 100 : null, avgHr: a.avg_hr || null, externalId: ext, completedAt: a.started_at, start: z.min };
    if (planned) update('workouts', planned.id, data, { silent: true }); else create('workouts', { title: a.name || a.activity_type, type: GARMIN_TYPE(a.activity_type), date: z.date, ...data }, { silent: true });
    have.add(ext); n++;
  } });
  return `${n} activit${n === 1 ? 'y' : 'ies'} imported, ${acts.length - n} already here`;
}
export function importWorkoutsCSV(text: string): string {
  const rows = parseCSV(text); if (!rows.length) throw new Error('No rows found.');
  const g = (r: any, ...ks: string[]) => { for (const k of ks) if (r[k] != null && r[k] !== '' && r[k] !== '--') return r[k]; return ''; };
  const hms = (s: string) => { if (!s) return 0; const p = s.split(':').map(Number); return p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p.length === 2 ? p[0] + p[1] / 60 : +s; };
  const have = new Set(list('workouts').map((w) => w.externalId).filter(Boolean)); let n = 0;
  action('Imported workouts', () => { for (const r of rows) {
    const rawDate = g(r, 'date', 'Date'); const m = /^(\d{4}-\d{2}-\d{2})/.exec(rawDate) || null; const au = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(rawDate);
    const date = m ? m[1] : au ? `${au[3]}-${au[2].padStart(2, '0')}-${au[1].padStart(2, '0')}` : ''; if (!date) continue;
    const type = GARMIN_TYPE(g(r, 'type', 'Activity Type')), title = g(r, 'title', 'Title') || type, dur = Math.round(hms(g(r, 'duration', 'Time', 'Moving Time')));
    const ext = `csv:${rawDate}:${type}:${dur}`; if (have.has(ext)) continue;
    create('workouts', { title, type, status: 'done', date, duration: dur || null, distanceKm: num(String(g(r, 'distanceKm', 'Distance')).replace(',', '')) || null, avgHr: num(g(r, 'avgHr', 'Avg HR')) || null, rpe: num(g(r, 'rpe')) || null, notes: g(r, 'notes'), externalId: ext, completedAt: date }, { silent: true }); have.add(ext); n++;
  } });
  return `${n} workout${n === 1 ? '' : 's'} imported`;
}

// ── calendar: .ics out and in (works with Google, Apple and Outlook calendars) ──
const icsDate = (d: string) => d.replace(/-/g, '');
const icsStamp = (dt: Date) => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const RR: Record<string, string> = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', fortnightly: 'FREQ=WEEKLY;INTERVAL=2', monthly: 'FREQ=MONTHLY', quarterly: 'FREQ=MONTHLY;INTERVAL=3', yearly: 'FREQ=YEARLY' };
export function exportICS(): string {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Service Edit//LIFE 2027//EN', 'CALSCALE:GREGORIAN'];
  const ev = (uidv: string, title: string, date: string, start: number | null | undefined, dur: number, o: { end?: string; rr?: string; notes?: string; loc?: string; tz?: string } = {}) => {
    L.push('BEGIN:VEVENT', `UID:${uidv}@life2027`, `DTSTAMP:${icsStamp(new Date())}`, `SUMMARY:${icsText(title)}`);
    if (start == null) L.push(`DTSTART;VALUE=DATE:${icsDate(date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(o.end || date, 1))}`);
    else { const s = zonedToUtc(date, start, o.tz || getTz()); L.push(`DTSTART:${icsStamp(s)}`, `DTEND:${icsStamp(new Date(s.getTime() + dur * 60000))}`); }
    if (o.rr) L.push('RRULE:' + o.rr); if (o.notes) L.push('DESCRIPTION:' + icsText(o.notes)); if (o.loc) L.push('LOCATION:' + icsText(o.loc)); L.push('END:VEVENT');
  };
  for (const e of list('events')) ev(e.id, e.title, e.date, e.allDay ? null : e.start, e.duration || 60, { end: e.endDate, rr: RR[e.recur?.freq], notes: e.notes, loc: e.location, tz: e.tz });
  for (const t of list('tasks')) if (t.date && t.start != null && t.status !== 'done') ev(t.id, t.title, t.date, t.start, t.duration || 30, { notes: t.notes });
  for (const w of list('workouts')) if (w.status === 'planned') ev(w.id, w.title, w.date, w.start, w.duration || 45);
  L.push('END:VCALENDAR'); return L.join('\r\n');
}
export function importICS(text: string): string {
  const lines = text.replace(/\r\n[ \t]/g, '').split(/\r?\n/); let cur: Record<string, string> | null = null, n = 0;
  const have = new Set(list('events').map((e) => e.externalId).filter(Boolean));
  const un = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  action('Imported calendar', () => { for (const ln of lines) {
    if (ln === 'BEGIN:VEVENT') cur = {};
    else if (ln === 'END:VEVENT' && cur) {
      const ds = Object.keys(cur).find((k) => k.startsWith('DTSTART')), de = Object.keys(cur).find((k) => k.startsWith('DTEND')), ext = 'ics:' + (cur.UID || cur.SUMMARY + (ds ? cur[ds] : ''));
      if (ds && !have.has(ext)) {
        const v = cur[ds], allDay = v.length === 8, tzid = /TZID=([^;:]+)/.exec(ds)?.[1];
        const mk = (s: string) => { const d = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`; if (s.length === 8) return { date: d, min: 0 }; const min = +s.slice(9, 11) * 60 + +s.slice(11, 13); if (s.endsWith('Z')) { const z = zoned(new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 0, min)), getTz()); return { date: z.date, min: z.min }; } if (tzid && tzid !== getTz()) { try { const z = zoned(zonedToUtc(d, min, tzid), getTz()); return { date: z.date, min: z.min }; } catch { /* unknown zone */ } } return { date: d, min }; };
        const s = mk(v), e = de ? mk(cur[de]) : null; const rr = cur.RRULE || '';
        const freq = /FREQ=DAILY/.test(rr) ? 'daily' : /FREQ=WEEKLY/.test(rr) ? (/INTERVAL=2/.test(rr) ? 'fortnightly' : /BYDAY=MO,TU,WE,TH,FR/.test(rr) ? 'weekdays' : 'weekly') : /FREQ=MONTHLY/.test(rr) ? (/INTERVAL=3/.test(rr) ? 'quarterly' : 'monthly') : /FREQ=YEARLY/.test(rr) ? 'yearly' : '';
        const endDate = allDay && e && addDays(e.date, -1) > s.date ? addDays(e.date, -1) : null;
        create('events', { title: un(cur.SUMMARY || '(no title)'), kind: 'event', date: s.date, allDay, start: allDay ? null : s.min, duration: allDay || !e ? null : Math.max(15, (e.date === s.date ? e.min : e.min + 1440) - s.min), endDate, location: un(cur.LOCATION || ''), notes: un(cur.DESCRIPTION || ''), recur: freq ? { freq } : null, externalId: ext }, { silent: true }); have.add(ext); n++;
      }
      cur = null;
    } else if (cur) { const i = ln.indexOf(':'); if (i > 0) { const k = ln.slice(0, i), key = k.startsWith('DTSTART') || k.startsWith('DTEND') ? k : k.split(';')[0]; cur[key] = ln.slice(i + 1); } }
  } });
  return `${n} event${n === 1 ? '' : 's'} imported`;
}
export const timeInput = (m?: number | null) => (m == null ? '' : fmtTime24(m));

/** Remove every record flagged as demonstration data. */
export function removeDemo(): number {
  let n = 0;
  action('Removed demonstration data', () => { for (const c of COLLS) for (const r of list(c)) if (r.demo) { update(c, r.id, { deletedAt: nowIso() }, { silent: true }); n++; } });
  if ((SCHEMA.prospects as any).external) raw().db.prospects = raw().db.prospects.filter((p) => !p.demo);
  return n;
}
export const countDemo = () => COLLS.reduce((s, c) => s + list(c).filter((r) => r.demo && c !== 'activity').length, 0);
export const refLabel = (c: Coll, id: string) => get(c, id)?.[SCHEMA[c].title] || '';
