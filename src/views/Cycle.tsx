// Period tracker: log bleeding, symptoms and a note per day; see the cycle day, when the next period is expected,
// the months at a glance and the history. Everything shown is worked out from the dates that were logged.
import { useEffect, useState } from 'react';
import { confirmDo, nav, toast, toastUndo, useDB } from '../lib/store';
import { addDays, addMonths, daysInMonth, diffDays, dow, fmtDate, monthStart, today, MONL } from '../lib/dates';
import { ASSUMED_CYCLE, FLOWS, SYMPTOMS, addPeriod, cycleCfg, cycleDay, cycleDayNo, cycleDays, cycleNow, eraseCycle, isBleed, logDay, setCycleCfg, toggleSymptom, type CycleCfg, type CycleStats, type Flow, type Phase } from '../lib/cycle';
import { Icon, Menu, MenuItem, Modal, useMobile } from '../ui/kit';
import { Page } from '../ui/parts';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const PHASE: Record<Exclude<Phase, null>, string> = { period: 'Period', follicular: 'Follicular phase', fertile: 'Fertile window', luteal: 'Luteal phase', late: 'Late' };
const NOTE = 'Estimates only, worked out from the dates you log. They are not medical advice and not a reliable way to prevent or plan a pregnancy.';
const flowBg = (f?: Flow | null) => (f === 'heavy' ? 'var(--pink-s)' : f === 'medium' ? 'color-mix(in srgb, var(--pink-s) 70%, var(--bg))' : f === 'light' ? 'color-mix(in srgb, var(--pink-s) 40%, var(--bg))' : undefined);
const when = (date: string, d: string) => (date.slice(0, 4) === d.slice(0, 4) ? fmtDate(date, 'short') : `${fmtDate(date, 'short')} ${date.slice(0, 4)}`);

/** One line on where the cycle is, used on the page and on Today. */
export function cycleLine(s: CycleStats, d = today()): string {
  if (!s.last) return 'Nothing logged yet.';
  if (s.bleeding) return `Period day ${diffDays(d, s.last.start) + 1}.`;
  if (s.stale) return `Last period logged ${fmtDate(s.last.start, 'med')}. Log your latest period to restart the estimates.`;
  const u = s.until as number;
  return u > 1 ? `Next period expected around ${when(s.next!, d)}, in ${u} days.` : u === 1 ? 'Next period expected around tomorrow.' : u === 0 ? 'Period expected around today.' : `Period was expected ${plural(-u, 'day')} ago.`;
}
const basis = (s: CycleStats) => s.cycleFrom === 'logged'
  ? `From your last ${plural(s.cycleN, 'cycle')}: usually ${s.cycleLen} days${s.cycleMin !== s.cycleMax ? `, ranging ${s.cycleMin} to ${s.cycleMax}` : ''}.`
  : s.cycleFrom === 'set' ? `Using your usual ${s.cycleLen}-day cycle until two full cycles are logged.`
    : `Assuming a ${ASSUMED_CYCLE}-day cycle for now. It switches to your own pattern once a second period is logged.`;

// ── pieces shared by the page and the day sheet ─────────────────────────────
function FlowPick({ date }: { date: string }) {
  const cur = cycleDay(date)?.flow ?? null, opts: [Flow | null, string][] = [[null, 'None'], ...FLOWS];
  return <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Bleeding">{opts.map(([v, l]) => <button key={l} aria-pressed={cur === v} className={`btn max-md:!h-[44px] max-md:!px-2 ${cur === v ? (v ? 'c-pink !border-[var(--pink-s)] font-semibold' : '!bg-[var(--grey)] font-semibold') : ''}`} onClick={() => cur !== v && logDay(date, { flow: v }, v ? `Logged ${l.toLowerCase()}${v === 'spotting' ? '' : ' flow'}` : 'Cleared bleeding')}>{l}</button>)}</div>;
}
function SymptomPick({ date }: { date: string }) {
  const cur = cycleDay(date)?.symptoms || [];
  return <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Symptoms">{SYMPTOMS.map((x) => <button key={x} aria-pressed={cur.includes(x)} className={`btn sm max-md:!h-9 ${cur.includes(x) ? 'c-lav !border-[var(--lav-s)] font-semibold' : ''}`} onClick={() => toggleSymptom(date, x)}>{x}</button>)}</div>;
}
function NoteBox({ date }: { date: string }) {
  const saved = cycleDay(date)?.note || '', [v, setV] = useState(saved);
  useEffect(() => { setV(saved); }, [date, saved]);
  return <textarea className="inp mt-1.5" rows={2} placeholder="Anything worth remembering about today" aria-label="Note" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== saved && logDay(date, { note: v.trim() }, 'Saved note')} />;
}

// ── Today card ──────────────────────────────────────────────────────────────
export function CycleCard() {
  useDB(); const cfg = cycleCfg(), s = cycleNow(), d = today();
  if (!cfg.started || !cfg.showToday || !s.has) return null;
  const soon = !s.stale && !s.bleeding && s.until != null && s.until <= 2;
  return (
    <div className="card p-3 flex items-center gap-3">
      <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-none ${s.bleeding || soon ? 'c-pink' : 'bg-bg2 muted'}`}><Icon n="cycle" s={18} /></span>
      <button className="min-w-0 flex-1 text-left bg-transparent border-0 p-0" onClick={() => nav('/cycle')}>
        <div className="cap">Cycle</div>
        <div className="flex items-baseline gap-1.5"><span className="text-[1.3rem] font-semibold tracking-tight num leading-tight">Day {s.cycleDay}</span>{(s.phase === 'period' || s.phase === 'late') && <span className="muted trunc">{PHASE[s.phase]}</span>}</div>
        <div className="faint text-[.82rem] trunc">{cycleLine(s, d)}</div>
      </button>
      <button className="btn flex-none max-md:!h-[44px]" onClick={() => nav('/cycle')}>Log</button>
    </div>
  );
}
/** Small mark for a day in the Planner: filled for a logged period day, dashed for an expected one. */
export function CycleMark({ d }: { d: string }) {
  const cfg = cycleCfg(); if (!cfg.started || !cfg.showPlanner) return null;
  const f = cycleDay(d)?.flow, exp = !f && cycleNow().predicted.has(d);
  if (!isBleed(f) && !exp) return null;
  return <i role="img" aria-label={exp ? 'Period expected (estimate)' : 'Period'} title={exp ? 'Period expected (estimate)' : 'Period'} className="inline-block w-[9px] h-[9px] rounded-full flex-none" style={exp ? { border: '1.5px dashed var(--pink-s)' } : { background: 'var(--pink-s)' }} />;
}

// ── page ────────────────────────────────────────────────────────────────────
export default function Cycle() {
  useDB(); const cfg = cycleCfg(), s = cycleNow(), mob = useMobile(), d = today();
  const [open, setOpen] = useState<string | null>(null), [adding, setAdding] = useState(false), [prefs, setPrefs] = useState(false), [whole, setWhole] = useState(false), [year, setYear] = useState(+d.slice(0, 4)), [allRows, setAllRows] = useState(false);
  if (!cfg.started && !cycleDays().length) return <Setup />;
  const day = cycleDay(d), estimates = cfg.showFertile && !s.stale;
  const actions = <>
    <button className="btn" onClick={() => setAdding(true)}><Icon n="plus" s={14} />Add a past period</button>
    <Menu button={<button className="btn ghost icon" aria-label="Cycle options"><Icon n="more" /></button>}>{(close) => <>
      <MenuItem icon="settings" onClick={() => { close(); setPrefs(true); }}>Cycle settings</MenuItem>
      <MenuItem icon="trash" danger onClick={() => { close(); confirmDo({ title: 'Erase all cycle data?', body: 'Every logged day, symptom, note and setting in the tracker is removed from this device and, at the next sync, from your account. Nothing else in LIFE is touched.', ok: 'Erase everything', danger: true, fn: () => { const n = eraseCycle(); toastUndo(`Erased ${plural(n, 'logged day')}`); } }); }}>Erase all cycle data</MenuItem>
    </>}</Menu>
  </>;

  const status = (
    <div className="card p-4">
      <div className="flex items-end gap-4 flex-wrap">
        <div className="mr-auto">
          <div className="cap">{s.has ? 'Today' : 'Getting started'}</div>
          {s.has ? <div className="flex items-baseline gap-2 flex-wrap"><span className="text-[3.2rem] max-md:text-[2.7rem] font-semibold tracking-tight num leading-none">Day {s.cycleDay}</span>{s.phase && (estimates || s.phase === 'period' || s.phase === 'late') && <span className={`pill !py-1.5 ${s.phase === 'period' ? 'c-pink' : s.phase === 'fertile' ? 'c-teal' : s.phase === 'late' ? 'c-yel' : ''}`}>{PHASE[s.phase]}{s.phase !== 'period' && s.phase !== 'late' ? ' · estimate' : ''}</span>}</div>
            : <div className="text-[1.3rem] font-semibold mt-1">Log the first day of a period to begin.</div>}
        </div>
      </div>
      {s.has && <div className="mt-2 text-[1.05rem]" data-cycle="line">{cycleLine(s, d)}{!s.stale && !s.bleeding && s.nextLo && <span className="muted"> Likely between {fmtDate(s.nextLo, 'dm')} and {fmtDate(s.nextHi, 'dm')}.</span>}</div>}
      {s.has && <div className="faint text-[.85rem] mt-1 flex items-baseline gap-2 flex-wrap"><span data-cycle="basis">{basis(s)}</span><button className="border-0 bg-transparent p-0 underline faint" onClick={() => setPrefs(true)}>Change</button></div>}
      <div className="mt-4 border-t border-bd2 pt-3">
        <div className="lbl mb-1.5">Bleeding today</div>
        <FlowPick date={d} />
        <div className="lbl mt-3.5 mb-1.5">Symptoms today</div>
        <SymptomPick date={d} />
        <label className="block mt-3.5"><span className="lbl">Note</span><NoteBox date={d} /></label>
        {day && <div className="faint text-[.8rem] mt-1.5">Saved as you tap. Change any other day from the calendar.</div>}
      </div>
      {s.has && <div className="grid grid-cols-3 mt-4 border-t border-bd2 pt-3 gap-3">
        <div><div className="lbl">Usual cycle</div><div className="text-[1.3rem] font-semibold num">{s.cycleLen}<span className="muted font-normal text-[.95rem]"> days</span></div><div className="faint text-[.8rem]">{s.cycleFrom === 'logged' ? `from ${plural(s.cycleN, 'cycle')}` : s.cycleFrom === 'set' ? 'your number' : 'assumed'}</div></div>
        <div><div className="lbl">Usual period</div><div className="text-[1.3rem] font-semibold num">{s.periodLen}<span className="muted font-normal text-[.95rem]"> days</span></div><div className="faint text-[.8rem]">{s.periodFrom === 'logged' ? 'from your log' : s.periodFrom === 'set' ? 'your number' : 'assumed'}</div></div>
        <div><div className="lbl">Periods logged</div><div className="text-[1.3rem] font-semibold num">{s.periods.length}</div><div className="faint text-[.8rem]">since {fmtDate(s.periods[0].start, 'med')}</div></div>
      </div>}
    </div>
  );

  const first = monthStart(d), minYear = Math.min(+d.slice(0, 4) - 3, s.periods[0] ? +s.periods[0].start.slice(0, 4) : 9999), maxYear = +d.slice(0, 4) + 1;
  const months = whole ? Array.from({ length: 12 }, (_, m) => `${year}-${String(m + 1).padStart(2, '0')}-01`) : [-1, 0, 1, 2].map((k) => addMonths(first, k));
  const calendar = (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3 flex-wrap"><h3 className="mr-auto">{whole ? year : 'Last month to two months ahead'}</h3>
        {whole && <><button className="btn ghost icon sm" disabled={year <= minYear} onClick={() => setYear(year - 1)} aria-label="Previous year"><Icon n="left" /></button><button className="btn ghost icon sm" disabled={year >= maxYear} onClick={() => setYear(year + 1)} aria-label="Next year"><Icon n="right" /></button></>}
        <button className="btn sm" onClick={() => { setWhole(!whole); setYear(+d.slice(0, 4)); }}>{whole ? 'Show four months' : 'Show whole year'}</button>
      </div>
      <div className={`grid gap-x-5 gap-y-4 ${whole ? 'grid-cols-2 sm:grid-cols-3 2xl:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4'}`}>
        {months.map((m) => <Month key={m} first={m} s={s} cfg={cfg} d={d} onOpen={setOpen} big={!whole && !mob} />)}
      </div>
      <div className="flex items-center gap-x-4 gap-y-1 flex-wrap faint text-[.8rem] mt-3"><Key style={{ background: 'var(--pink-s)' }} l="Period" /><Key style={{ background: 'var(--pink)', border: '1.5px dotted var(--pink-s)' }} l="Spotting" />{!s.stale && <Key style={{ border: '1.5px dashed var(--pink-s)' }} l="Expected" />}{estimates && <Key style={{ background: 'var(--teal)' }} l="Fertile window (estimate)" />}<Key dot l="Symptoms or a note" /></div>
      <div className="faint text-[.8rem] mt-2">Tap any day up to today to log or change it.</div>
    </div>
  );

  const rows = [...s.rows].reverse(), shown = allRows ? rows : rows.slice(0, 8), longest = Math.max(35, ...rows.map((r) => r.length || 0));
  const history = (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-2"><h3 className="mr-auto">History</h3>{rows.length > 0 && <span className="muted text-[.9rem]">{plural(rows.length, 'period')}</span>}</div>
      {!rows.length ? <div className="rounded-lg border border-dashed border-bd p-5 text-center"><div className="font-medium">No periods logged yet</div><div className="muted mt-1 max-w-[46ch] mx-auto">Mark bleeding on the days it happens, or add earlier periods so the estimates have something to work from.</div><button className="btn mt-3 max-md:!h-[44px]" onClick={() => setAdding(true)}><Icon n="plus" s={14} />Add a past period</button></div>
        : <div className="flex flex-col">
          <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,.8fr)_minmax(0,1.5fr)] gap-x-3 cap pb-1.5 border-b border-bd2"><span>Started</span><span>Period</span><span>Cycle</span></div>
          {shown.map((r, i) => <button key={r.start} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,.8fr)_minmax(0,1.5fr)] gap-x-3 items-center text-left bg-transparent border-0 border-b border-solid border-bd2 py-2 px-0 min-h-[44px] hover:bg-hover" onClick={() => setOpen(r.start)} aria-label={`Open ${fmtDate(r.start, 'full')}`}>
            <span className="font-medium trunc">{fmtDate(r.start, 'med')}</span>
            <span className="num">{plural(r.days, 'day')}</span>
            {r.length == null ? <span className="muted">{i === 0 ? `day ${s.cycleDay} so far` : ''}</span>
              : <span className="flex items-center gap-2 min-w-0"><span className="num flex-none w-[4.2rem]">{r.length} days</span>{r.counted ? <span className="flex-1 h-1.5 rounded-full bg-bg2 overflow-hidden min-w-0"><i className="block h-full rounded-full" style={{ width: `${Math.round((r.length / longest) * 100)}%`, background: 'var(--pink-s)' }} /></span> : <span className="faint text-[.8rem] trunc" title="Shorter than 15 or longer than 45 days, so it is left out of the usual cycle length. Often this means a period was not logged. If your cycles really are this long, set your usual length in Cycle settings.">not counted</span>}</span>}
          </button>)}
          {rows.length > 8 && <button className="btn ghost sm self-start mt-2" onClick={() => setAllRows(!allRows)}>{allRows ? 'Show fewer' : `Show all ${rows.length}`}</button>}
        </div>}
      <div className="faint text-[.8rem] mt-3 flex items-start gap-1.5"><Icon n="lock" s={12} className="mt-[3px] flex-none" /><span>Private to your login and the same on your devices. {NOTE}</span></div>
    </div>
  );

  return (
    <Page title="Cycle" sub={s.has ? `${plural(s.periods.length, 'period')} logged.` : 'Log a period to start.'} actions={actions}>
      <div className="grid gap-4 items-start xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-w-[1900px]">
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">{status}</div>
        <div className="min-w-0 xl:col-start-2 xl:row-start-1">{calendar}</div>
        <div className="min-w-0 xl:col-start-1 xl:row-start-2 xl:col-span-2">{history}</div>
      </div>
      {open && <DaySheet date={open} s={s} onClose={() => setOpen(null)} onGo={setOpen} />}
      {adding && <AddPeriod s={s} onClose={() => setAdding(false)} />}
      {prefs && <Prefs cfg={cfg} s={s} onClose={() => setPrefs(false)} />}
    </Page>
  );
}

const Key = ({ l, style, dot }: { l: string; style?: React.CSSProperties; dot?: boolean }) => <span className="inline-flex items-center gap-1.5">{dot ? <i className="w-[5px] h-[5px] rounded-full inline-block mx-[3px]" style={{ background: 'var(--tx2)' }} /> : <i className="w-3 h-3 rounded-[3px] inline-block box-border" style={style} />}{l}</span>;

function Month({ first, s, cfg, d, onOpen, big }: { first: string; s: CycleStats; cfg: CycleCfg; d: string; onOpen: (date: string) => void; big?: boolean }) {
  const y = +first.slice(0, 4), m = +first.slice(5, 7) - 1, off = dow(first), n = daysInMonth(y, m + 1), from = s.last?.start || '9999';
  return (
    <div>
      <div className="lbl mb-1.5">{MONL[m]}{y !== +d.slice(0, 4) ? ` ${y}` : ''}</div>
      <div className="grid grid-cols-7 gap-[3px]">
        {Array.from({ length: off }, (_, i) => <span key={'o' + i} />)}
        {Array.from({ length: n }, (_, i) => {
          const date = addDays(first, i), day = cycleDay(date), f = day?.flow, bleed = isBleed(f), future = date > d, exp = !bleed && s.predicted.has(date), fert = cfg.showFertile && !s.stale && !bleed && !exp && date >= from && s.fertileDays.has(date), ov = fert && s.ovulationDays.has(date), extra = !!day && (day.symptoms.length > 0 || !!day.note);
          const what = bleed ? `${f} flow` : f === 'spotting' ? 'spotting' : exp ? 'period expected (estimate)' : ov ? 'ovulation (estimate)' : fert ? 'fertile window (estimate)' : future ? 'to come' : 'nothing logged';
          return <button key={date} disabled={future} onClick={() => onOpen(date)} title={`${fmtDate(date, 'short')}: ${what}${extra ? ', has symptoms or a note' : ''}`} aria-label={`${fmtDate(date, 'long')}, ${what}`} data-cycle={bleed ? 'period' : f === 'spotting' ? 'spotting' : exp ? 'expected' : fert ? 'fertile' : 'none'}
            className={`relative rounded-[4px] p-0 flex items-center justify-center num box-border ${big ? 'text-[.78rem]' : 'text-[.62rem]'}`}
            style={{ aspectRatio: '1', background: bleed ? flowBg(f) : f === 'spotting' ? 'var(--pink)' : fert ? 'var(--teal)' : 'transparent', color: f === 'heavy' || f === 'medium' ? '#4a1730' : bleed || f === 'spotting' ? 'var(--pink-t)' : fert ? 'var(--teal-t)' : future ? 'var(--tx3)' : 'var(--tx2)',
              border: exp ? '1.5px dashed var(--pink-s)' : f === 'spotting' ? '1.5px dotted var(--pink-s)' : ov ? '1.5px solid var(--teal-s)' : '1px solid var(--bd2)', outline: date === d ? '2px solid var(--tx)' : undefined, outlineOffset: 1, cursor: future ? 'default' : 'pointer', fontWeight: bleed ? 600 : 400 }}>
            {i + 1}{extra && <i className="absolute right-[2px] top-[2px] w-[4px] h-[4px] rounded-full" style={{ background: bleed ? '#4a1730' : 'var(--tx2)' }} />}
          </button>;
        })}
      </div>
    </div>
  );
}

function DaySheet({ date, s, onClose, onGo }: { date: string; s: CycleStats; onClose: () => void; onGo: (d: string) => void }) {
  const d = today(), no = cycleDayNo(s, date), prev = addDays(date, -1), next = addDays(date, 1);
  return (
    <Modal title={<span>{fmtDate(date, 'full')}{no != null && no <= 120 && <span className="muted font-normal"> · Day {no}</span>}</span>} onClose={onClose} w={520} footer={<><button className="btn ghost" onClick={() => onGo(prev)}><Icon n="left" s={14} />Day before</button><span className="flex-1" /><button className="btn ghost" disabled={next > d} onClick={() => onGo(next)}>Day after<Icon n="right" s={14} /></button></>}>
      <div className="p-4 flex flex-col gap-4">
        <div><div className="lbl mb-1.5">Bleeding</div><FlowPick date={date} /></div>
        <div><div className="lbl mb-1.5">Symptoms</div><SymptomPick date={date} /></div>
        <label><span className="lbl">Note</span><NoteBox date={date} /></label>
      </div>
    </Modal>
  );
}

function AddPeriod({ s, onClose }: { s: CycleStats; onClose: () => void }) {
  const d = today(), [start, setStart] = useState(''), [len, setLen] = useState(String(s.periodLen)), [flow, setFlow] = useState<Flow>('medium');
  const n = Math.round(Number(len)), ok = !!start && start <= d && n >= 1 && n <= 14;
  const save = () => { const done = addPeriod(start, n, flow); toastUndo(`Added a ${plural(done, 'day')} period from ${fmtDate(start, 'med')}`); onClose(); };
  return (
    <Modal title="Add a past period" onClose={onClose} w={460} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!ok} onClick={save}>Add period</button></>}>
      <div className="p-4 flex flex-col gap-3.5">
        <label><span className="lbl">First day</span><input className="inp mt-1.5" type="date" max={d} value={start} onChange={(e) => setStart(e.target.value)} aria-label="First day of the period" /></label>
        <label><span className="lbl">How many days it lasted</span><input className="inp mt-1.5" type="number" inputMode="numeric" min={1} max={14} value={len} onChange={(e) => setLen(e.target.value)} aria-label="Days it lasted" /></label>
        <label><span className="lbl">Flow to record on each day</span><select className="inp mt-1.5" value={flow} onChange={(e) => setFlow(e.target.value as Flow)} aria-label="Flow">{FLOWS.filter(([f]) => f !== 'spotting').map(([f, l]) => <option key={f} value={f}>{l}</option>)}</select></label>
        <div className="faint text-[.82rem]">Days after today are left out. You can change any single day afterwards from the calendar.</div>
      </div>
    </Modal>
  );
}

function Prefs({ cfg, s, onClose }: { cfg: CycleCfg; s: CycleStats; onClose: () => void }) {
  const [cyc, setCyc] = useState(cfg.typicalCycle ? String(cfg.typicalCycle) : ''), [per, setPer] = useState(cfg.typicalPeriod ? String(cfg.typicalPeriod) : '');
  const num = (v: string, lo: number, hi: number) => { const n = Math.round(Number(v)); return v.trim() && n >= lo && n <= hi ? n : null; };
  const bad = (cyc.trim() !== '' && num(cyc, 15, 60) == null) || (per.trim() !== '' && num(per, 1, 14) == null);
  const save = () => { setCycleCfg({ typicalCycle: num(cyc, 15, 60), typicalPeriod: num(per, 1, 14) }); toast('Cycle settings saved'); onClose(); };
  const Tog = ({ k, title, body }: { k: 'showToday' | 'showPlanner' | 'showFertile'; title: string; body: string }) => <label className="flex items-start gap-2.5 cursor-pointer"><input type="checkbox" className="mt-1" checked={cfg[k]} onChange={(e) => setCycleCfg({ [k]: e.target.checked } as Partial<CycleCfg>)} /><span><span className="font-medium">{title}</span><span className="block muted">{body}</span></span></label>;
  return (
    <Modal title="Cycle settings" onClose={onClose} w={500} footer={<><button className="btn ghost" onClick={onClose}>Close</button><button className="btn pri" disabled={bad} onClick={save}>Save lengths</button></>}>
      <div className="p-4 flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <label><span className="lbl">Usual cycle length (days)</span><input className="inp mt-1.5" type="number" inputMode="numeric" min={15} max={60} placeholder="Not sure" value={cyc} onChange={(e) => setCyc(e.target.value)} aria-label="Usual cycle length" /></label>
          <label><span className="lbl">Usual period length (days)</span><input className="inp mt-1.5" type="number" inputMode="numeric" min={1} max={14} placeholder="Not sure" value={per} onChange={(e) => setPer(e.target.value)} aria-label="Usual period length" /></label>
        </div>
        <div className="faint text-[.82rem] -mt-2">Optional. Your numbers are used until two full cycles are logged; after that the estimates come from your own log{s.cycleFrom === 'logged' && s.cycleN >= 2 ? ` (currently ${s.cycleLen} days)` : ''}. Cycle 15 to 60 days, period 1 to 14.</div>
        <Tog k="showToday" title="Show on Today" body="A small card with the cycle day and when the next period is expected." />
        <Tog k="showPlanner" title="Show on the Planner" body="A pink dot on period days and a dashed ring on expected ones." />
        <Tog k="showFertile" title="Show fertile-window and phase estimates" body="Worked out as about 14 days before the next expected period. A rough guide only." />
        <div className="faint text-[.82rem]">{NOTE}</div>
      </div>
    </Modal>
  );
}

function Setup() {
  const d = today(), [start, setStart] = useState(''), [len, setLen] = useState(''), [cyc, setCyc] = useState('');
  const n = Math.round(Number(len)), c = Math.round(Number(cyc)), okLen = len.trim() === '' || (n >= 1 && n <= 14), okCyc = cyc.trim() === '' || (c >= 15 && c <= 60), ok = okLen && okCyc && (start === '' || start <= d);
  const go = () => { setCycleCfg({ typicalCycle: cyc.trim() ? c : null, typicalPeriod: len.trim() ? n : null }); if (start) addPeriod(start, len.trim() ? n : 1, 'medium'); toast('Cycle tracking started'); };
  return (
    <Page title="Cycle" sub="Log your period, see where you are in your cycle and when the next one is expected.">
      <div className="card p-5 max-w-[560px]">
        <h3>When did your last period start?</h3>
        <div className="muted mt-1">Leave anything blank if you are not sure. Its days are recorded as medium flow, which you can change day by day. Add earlier periods afterwards and the estimates improve with each one.</div>
        <label className="block mt-4"><span className="lbl">First day of your last period</span><input className="inp mt-1 max-w-[220px]" type="date" max={d} value={start} onChange={(e) => setStart(e.target.value)} aria-label="First day of your last period" /></label>
        <div className="grid grid-cols-2 gap-3 mt-4 max-w-[440px]">
          <label><span className="lbl">Days it lasted</span><input className="inp mt-1" type="number" inputMode="numeric" min={1} max={14} placeholder="Not sure" value={len} onChange={(e) => setLen(e.target.value)} aria-label="Days it lasted" /></label>
          <label><span className="lbl">Usual cycle length</span><input className="inp mt-1" type="number" inputMode="numeric" min={15} max={60} placeholder="Not sure" value={cyc} onChange={(e) => setCyc(e.target.value)} aria-label="Usual cycle length" /></label>
        </div>
        {!ok && <div className="text-[.85rem] mt-2" style={{ color: 'var(--red)' }}>Period 1 to 14 days, cycle 15 to 60 days, and the date cannot be in the future.</div>}
        <button className="btn pri mt-5 !h-10 max-md:!h-[44px]" disabled={!ok} onClick={go}>Start tracking</button>
        <div className="faint text-[.82rem] mt-4 flex items-start gap-1.5"><Icon n="lock" s={12} className="mt-[3px] flex-none" /><span>Private to your login, like the rest of LIFE. {NOTE}</span></div>
      </div>
    </Page>
  );
}
