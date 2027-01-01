// The words side of Sober: a journal of how she feels through each day, her reasons for doing this, and questions
// she answers and can answer again. Everything shown here is her own writing; nothing is filled in for her.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { nav, toast, toastUndo, useDB } from '../lib/store';
import { addDays, fmtDate, fmtTime, fmtTime24, parseTime, today } from '../lib/dates';
import { daysFrom } from '../lib/sober';
import { addAnswer, addEntry, addQuestion, addWhys, answers, answersTo, daysWritten, feelingCounts, feelingName, journal, journalOn, moveWhy, ownFeelings, questions, removeAnswer, removeEntry, removedQuestions, removeQuestion, removeWhy, restoreQuestions, saveAnswer, saveEntry, saveWhy, toneOf, whyCards, whyOfDay, whys, FEELINGS, HERS, QUESTIONS, TONE_HUE, type Answer, type Entry, type Question } from '../lib/soberjournal';
import type { Rec } from '../lib/schema';
import { Icon, Menu, MenuItem, Modal, Seg, useMobile } from '../ui/kit';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const dayLabel = (h: Rec, date: string) => (date < h.startDate ? 'Before you started' : `Day ${daysFrom(h.startDate, date) + 1}`);
const dayTitle = (date: string, d = today()) => (date === d ? 'Today' : date === addDays(d, -1) ? 'Yesterday' : fmtDate(date, date.slice(0, 4) === d.slice(0, 4) ? 'long' : 'full'));

/** A text box that grows with what is typed, so long thoughts are never stuck in a small scrolling window. */
function AutoText({ value, min = 0, ...rest }: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> & { value: string; min?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = 'auto'; el.style.height = Math.max(min, el.scrollHeight + 2) + 'px'; };
  useLayoutEffect(fit, [value, min]);
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);
  return <textarea ref={ref} rows={1} value={value} {...rest} style={{ resize: 'none', overflow: 'hidden', ...rest.style }} />;
}
const Feeling = ({ name, small }: { name: string; small?: boolean }) => <span className={`pill c-${TONE_HUE[toneOf(name)]} ${small ? '' : '!text-[.88rem] !py-1 !px-2'}`}>{name}</span>;

// ── writing an entry ────────────────────────────────────────────────────────
/** New entry, or an edit of one. A new entry is stamped with the moment it is saved unless she sets another day or time. */
export function Composer({ h, entry, onDone }: { h: Rec; entry?: Entry; onDone?: () => void }) {
  useDB(); const d = today(), all = journal();
  const [text, setText] = useState(entry?.text || ''), [picked, setPicked] = useState<string[]>(entry?.feelings || []), [own, setOwn] = useState('');
  const [when, setWhen] = useState<{ date: string; time: string } | null>(entry ? { date: entry.date, time: entry.min == null ? '' : fmtTime24(entry.min) } : null);
  const chips = [...new Set([...FEELINGS.map(([n]) => n), ...ownFeelings(all), ...picked])];
  const toggle = (n: string) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));
  const addOwn = () => { const n = feelingName(own); if (n && !picked.includes(n)) setPicked((p) => [...p, n]); setOwn(''); };
  const badDate = !!when && (!/^\d{4}-\d{2}-\d{2}$/.test(when.date) || when.date > d), can = (text.trim() !== '' || picked.length > 0) && !badDate;
  const save = () => {
    if (!can) return;
    const at = when ? { date: when.date, min: when.time ? parseTime(when.time) : null } : {};
    if (entry) saveEntry(entry.id, { text, feelings: picked, ...at }); else addEntry({ text, feelings: picked, ...at });
    toast(entry ? 'Entry saved' : 'Saved to your journal'); setText(''); setPicked([]); setWhen(null); onDone?.();
  };
  return (
    <div data-sober="composer">
      <div className="lbl mb-2">How do you feel? <span className="faint font-normal">Tap any that fit.</span></div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Feelings">
        {chips.map((n) => { const on = picked.includes(n); return <button key={n} type="button" aria-pressed={on} onClick={() => toggle(n)} className={`h-8 max-md:h-[42px] px-3 rounded-full border font-medium transition-colors ${on ? `c-${TONE_HUE[toneOf(n)]} border-transparent` : 'border-bd bg-bg muted hover:bg-bg2'}`}>{n}</button>; })}
        <span className="inline-flex items-center h-8 max-md:h-[42px] rounded-full border border-dashed border-bd pl-3 pr-1 gap-1"><input className="bg-transparent outline-none w-[9.5ch] min-w-0 max-md:text-[16px]" placeholder="Your word" value={own} maxLength={24} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } }} onBlur={addOwn} aria-label="Add a feeling in your own word" /><Icon n="plus" s={13} className="faint mr-1.5" /></span>
      </div>
      <AutoText className="inp mt-3 !text-[1.02rem] max-md:!text-[16px]" min={entry ? 120 : 96} placeholder="What is going on? What set it off, what helped, what you want to remember." value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }} aria-label="Journal entry" />
      <div className="flex items-center gap-2 flex-wrap mt-3">
        {when ? <span className="flex items-center gap-2 flex-wrap"><input className="inp !w-[170px]" type="date" value={when.date} max={d} onChange={(e) => setWhen({ ...when, date: e.target.value })} aria-label="Day of this entry" /><input className="inp !w-[130px]" type="time" value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} aria-label="Time of this entry" />{!entry && <button type="button" className="btn ghost sm" onClick={() => setWhen(null)}>Back to now</button>}</span>
          : <span className="muted text-[.9rem] flex items-center gap-1.5 flex-wrap"><Icon n="clock" s={13} />Saved with the time now · {dayLabel(h, d)}<button type="button" className="btn ghost sm max-md:!h-[42px] !font-normal underline underline-offset-2" onClick={() => setWhen({ date: d, time: '' })}>Another day or time</button></span>}
        <span className="flex-1" />
        {entry && <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>}
        <button type="button" className="btn pri max-md:!h-[44px]" disabled={!can} onClick={save}>{entry ? 'Save' : 'Save entry'}</button>
      </div>
      {badDate && <div className="text-red text-[.85rem] mt-1.5">Pick a day up to today.</div>}
    </div>
  );
}

function EntryRow({ e, onEdit, onFeeling }: { e: Entry; onEdit: (e: Entry) => void; onFeeling?: (f: string) => void }) {
  return (
    <div className="grid grid-cols-[4.6rem_minmax(0,1fr)_auto] max-md:grid-cols-[3.9rem_minmax(0,1fr)_auto] gap-x-2 py-3 border-t border-bd2 first:border-t-0" data-sober="entry">
      <div className="num muted text-[.88rem] pt-0.5">{e.min == null ? (e.old ? 'Day note' : 'Added later') : fmtTime(e.min)}</div>
      <div className="min-w-0">
        {e.feelings.length > 0 && <div className="flex flex-wrap gap-1.5 mb-1.5">{e.feelings.map((f) => onFeeling ? <button key={f} type="button" className="p-0 border-0 bg-transparent" onClick={() => onFeeling(f)} aria-label={`Show entries tagged ${f}`}><Feeling name={f} /></button> : <Feeling key={f} name={f} />)}</div>}
        {e.text && <div className="whitespace-pre-wrap break-words leading-relaxed text-[1.02rem]">{e.text}</div>}
      </div>
      <Menu button={<button className="btn ghost icon sm max-md:!w-11 max-md:!h-11" aria-label="Entry options"><Icon n="more" /></button>}>{(close) => <>
        <MenuItem icon="edit" onClick={() => { close(); onEdit(e); }}>Edit</MenuItem>
        <MenuItem icon="trash" danger onClick={() => { close(); removeEntry(e.id); toastUndo('Entry deleted'); }}>Delete</MenuItem>
      </>}</Menu>
    </div>
  );
}

// ── Journal tab ─────────────────────────────────────────────────────────────
export function JournalTab({ h }: { h: Rec }) {
  useDB(); const all = journal(), [filter, setFilter] = useState<string | null>(null), [edit, setEdit] = useState<Entry | null>(null), [range, setRange] = useState<'7' | 'all'>('7');
  const shown = filter ? all.filter((e) => e.feelings.includes(filter)) : all, days = [...new Set(shown.map((e) => e.date))];
  const counts = feelingCounts(all, range === '7' ? 7 : undefined), top = counts[0]?.[1] || 1;
  const pick = (f: string) => setFilter((x) => (x === f ? null : f));
  return (
    <div className="grid gap-4 items-start xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] min-[137.5rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,0.8fr)] max-w-[1500px] min-[137.5rem]:max-w-[2700px]" data-sober="journal">
      {/* phone: write, read, feelings. Wide: write and read on the left, feelings on the right. Ultrawide: one column each. */}
        <div className="card p-4 min-w-0 xl:col-start-1 xl:row-start-1 min-[137.5rem]:sticky min-[137.5rem]:top-0"><Composer h={h} /></div>
        <div className="card p-4 min-w-0 xl:col-start-1 xl:row-start-2 min-[137.5rem]:col-start-2 min-[137.5rem]:row-start-1">
          <div className="flex items-center gap-2 flex-wrap mb-1"><h3 className="mr-auto">Your journal</h3>
            {filter ? <button className="btn sm" onClick={() => setFilter(null)}><Feeling name={filter} small />only<Icon n="x" s={12} /></button> : all.length > 0 && <span className="muted text-[.9rem]">{all.length} {all.length === 1 ? 'entry' : 'entries'} over {plural(daysWritten(all), 'day')}</span>}
          </div>
          {all.length === 0 ? <div className="rounded-lg border border-dashed border-bd p-6 text-center mt-3"><div className="font-medium">Nothing written yet</div><div className="muted mt-1 max-w-[48ch] mx-auto">A line or two, a few times a day, is enough: what you feel and what was happening. Over weeks it shows you what sets you off and what gets easier.</div></div>
            : shown.length === 0 ? <div className="muted py-4">No entries tagged {filter}.</div>
            : days.map((date) => <div key={date} className="mt-4 first:mt-2" data-sober="journal-day">
              <div className="flex items-baseline gap-2 pb-1 border-b border-bd"><div className="font-semibold text-[1.05rem]">{dayTitle(date)}</div><span className="muted text-[.9rem]">{dayLabel(h, date)}</span></div>
              {shown.filter((e) => e.date === date).map((e) => <EntryRow key={e.id} e={e} onEdit={setEdit} onFeeling={pick} />)}
            </div>)}
        </div>
      <div className="card p-4 min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-2 min-[137.5rem]:col-start-3 min-[137.5rem]:row-span-1" data-sober="feelings">
        <div className="flex items-center gap-2 mb-1"><h3 className="mr-auto">How it has felt</h3><Seg value={range} onChange={setRange} opts={[['7', 'Last 7 days'], ['all', 'All time']]} label="Feelings period" /></div>
        {counts.length === 0 ? <div className="muted mt-2 max-w-[44ch]">{all.length ? 'No feelings tagged in this period.' : 'Once you tag feelings on your entries, this shows which ones come up most, and you can tap one to read just those entries.'}</div>
          : <><div className="faint text-[.82rem] mb-3">Counted from the feelings you tagged. Tap one to read those entries.</div>
            <div className="flex flex-col gap-1">{counts.map(([f, n]) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => pick(f)} className={`flex items-center gap-3 w-full text-left border-0 rounded-lg px-2 h-9 max-md:h-11 ${filter === f ? 'bg-bg2' : 'bg-transparent row-h'}`}>
              <span className="w-[8.5rem] flex-none trunc font-medium">{f}</span>
              <span className="flex-1 h-2 rounded-full bg-bg2 overflow-hidden"><i className="block h-full rounded-full" style={{ width: `${Math.max(6, Math.round((n / top) * 100))}%`, background: `var(--${TONE_HUE[toneOf(f)]}-s)` }} /></span>
              <span className="num muted w-7 text-right">{n}</span></button>)}</div></>}
        <div className="faint text-[.8rem] mt-4 flex items-start gap-1.5"><Icon n="lock" s={12} className="mt-0.5" /><span>Private to your login. Your journal is not in search, Reviews, the briefing or the AI Workspace.</span></div>
      </div>
      {edit && <Modal title={<span>{dayTitle(edit.date)} <span className="muted font-normal">· {dayLabel(h, edit.date)}</span></span>} onClose={() => setEdit(null)} w={620}><div className="p-4"><Composer h={h} entry={edit} onDone={() => setEdit(null)} /></div></Modal>}
    </div>
  );
}

/** One day's entries inside the calendar's day sheet, with a box to add to that day. */
export function DayJournal({ date }: { date: string }) {
  useDB(); const entries = journalOn(date), [text, setText] = useState(''), d = today();
  useEffect(() => { setText(''); }, [date]);
  const add = () => { if (!text.trim()) return; addEntry({ text, feelings: [], date }); setText(''); toast(date === d ? 'Saved to your journal' : `Added to ${fmtDate(date, 'short')}`); };
  return (
    <div data-sober="day-journal">
      <div className="flex items-center mb-1.5"><span className="lbl mr-auto">Journal</span><button type="button" className="btn ghost sm" onClick={() => nav('/sober/journal')}>Open journal<Icon n="right" s={12} /></button></div>
      {entries.length > 0 && <div className="rounded-lg border border-bd2 px-3 mb-2">{entries.map((e) => <div key={e.id} className="py-2.5 border-t border-bd2 first:border-t-0"><div className="flex items-center gap-1.5 flex-wrap"><span className="num muted text-[.85rem]">{e.min == null ? (e.old ? 'Day note' : 'Added later') : fmtTime(e.min)}</span>{e.feelings.map((f) => <Feeling key={f} name={f} small />)}</div>{e.text && <div className="whitespace-pre-wrap break-words mt-1">{e.text}</div>}</div>)}</div>}
      <AutoText className="inp" min={68} placeholder={date === d ? 'How you feel, what helped, what was hard' : 'Add something about this day'} value={text} onChange={(e) => setText(e.target.value)} aria-label="Add to this day's journal" />
      <div className="flex mt-2"><button type="button" className="btn ml-auto max-md:!h-[44px]" disabled={!text.trim()} onClick={add}>Add to journal</button></div>
    </div>
  );
}

// ── reading it back ─────────────────────────────────────────────────────────
/** Her own words, one at a time and large: her reasons, then her latest answer to each question. Made to be read slowly. */
export function Reader({ onClose, lead }: { onClose: () => void; lead?: string }) {
  useDB(); const cards = whyCards(), [i, setI] = useState(0), n = cards.length, c = cards[Math.min(i, n - 1)], last = i >= n - 1;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') setI((x) => Math.min(n - 1, x + 1)); else if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1)); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [n]);
  const write = () => { onClose(); nav('/sober/journal'); };
  if (!n) return <Modal title="My why" onClose={onClose} w={520}><div className="p-6 text-center"><div className="font-medium text-[1.1rem]">You have not written your why yet</div><div className="muted mt-1.5 max-w-[42ch] mx-auto">Write it while it is clear to you. This is where it will be waiting on the days it is not.</div><button className="btn pri mt-4 !h-10" onClick={() => { onClose(); nav('/sober/why'); }}>Write my why</button></div></Modal>;
  return (
    <Modal title={lead || 'My why'} onClose={onClose} w={720} full footer={<>
      <button className="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}><Icon n="left" s={14} />Back</button>
      <span className="muted num mx-auto" aria-live="polite">{i + 1} of {n}</span>
      {last ? <button className="btn pri" onClick={write}>Write how I feel</button> : <button className="btn pri" onClick={() => setI(i + 1)}>Next<Icon n="right" s={14} /></button>}
    </>}>
      <div className="px-8 max-md:px-5 pt-5 pb-8 flex flex-col min-h-[50vh] max-md:min-h-[72dvh]" data-sober="reader">
        <div className="flex gap-1 flex-none" aria-hidden="true">{cards.map((_, k) => <i key={k} className="h-[3px] flex-1 rounded-full" style={{ background: k <= i ? 'var(--tx)' : 'var(--bd)' }} />)}</div>
        <div className="flex-1 flex flex-col justify-center py-8">
        <div className="cap mb-3">{c.label}</div>
        <div key={i} className="fade-in whitespace-pre-wrap break-words font-medium tracking-tight leading-[1.25] text-[2.2rem] max-md:text-[1.7rem]" style={c.text.length > 220 ? { fontSize: '1.25rem', lineHeight: 1.5, fontWeight: 400, letterSpacing: 0 } : c.text.length > 90 ? { fontSize: '1.6rem' } : undefined}>{c.text}</div>
        {c.date && <div className="faint mt-4">You wrote this on {fmtDate(c.date, 'med')}.</div>}
        </div>
      </div>
    </Modal>
  );
}

/** On the tracker: one of her reasons (a different one each day), and the way in to reading them all and to the journal. */
export function WhyStrip({ onRead }: { onRead: () => void }) {
  useDB(); const w = whyOfDay(), n = whys().length;
  return (
    <div className="card p-4 flex items-center gap-x-6 gap-y-3 flex-wrap" data-sober="why-strip">
      <div className="min-w-0 flex-1 basis-[22rem]">
        <div className="cap">Why I am doing this</div>
        {w ? <div className="font-medium tracking-tight leading-snug text-[1.3rem] max-md:text-[1.15rem] mt-1.5 break-words" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{w.text}</div>
          : <div className="muted mt-1.5 max-w-[56ch]">Write down why you are doing this while it is clear to you. One of your reasons will sit here each day, and all of them are a tap away on a hard one.</div>}
      </div>
      <div className="flex gap-2 flex-wrap">
        {w ? <button className="btn max-md:!h-[44px]" onClick={onRead}>{n > 1 ? `Read all ${n}` : 'Read my why'}</button> : <button className="btn pri max-md:!h-[44px]" onClick={() => nav('/sober/why')}><Icon n="edit" s={14} />Write my why</button>}
        <button className="btn max-md:!h-[44px]" onClick={() => nav('/sober/journal')}><Icon n="plus" s={14} />Journal entry</button>
      </div>
    </div>
  );
}

// ── My why tab ──────────────────────────────────────────────────────────────
function WhyRow({ id, text, i, n }: { id: string; text: string; i: number; n: number }) {
  const [v, setV] = useState(text); useEffect(() => { setV(text); }, [text]);
  return (
    <li className="flex items-start gap-2 pl-4 pr-2 py-1.5 border-t border-bd2" data-sober="why">
      <span className="num faint w-5 flex-none text-right pt-[.55rem]">{i + 1}</span>
      <AutoText className="inp bare flex-1 !text-[1.1rem] font-medium leading-snug !py-1.5" value={v} maxLength={600} onChange={(e) => setV(e.target.value)} aria-label={`Reason ${i + 1}`}
        onBlur={() => { if (!v.trim()) { setV(text); return; } if (v.trim() !== text) saveWhy(id, v); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }} />
      <Menu button={<button className="btn ghost icon sm max-md:!w-11 max-md:!h-11 mt-0.5" aria-label={`Options for reason ${i + 1}`}><Icon n="more" /></button>}>{(close) => <>
        {i > 0 && <MenuItem icon="up" onClick={() => { close(); moveWhy(id, i - 1); }}>Move up</MenuItem>}
        {i < n - 1 && <MenuItem icon="down" onClick={() => { close(); moveWhy(id, i + 1); }}>Move down</MenuItem>}
        <MenuItem icon="trash" danger onClick={() => { close(); removeWhy(id); toastUndo('Reason removed'); }}>Remove</MenuItem>
      </>}</Menu>
    </li>
  );
}

function QuestionCard({ h, q, all }: { h: Rec; q: Question; all: Answer[] }) {
  const list = answersTo(q.id, all), latest = list[0], older = list.slice(1);
  const [mode, setMode] = useState<null | 'new' | string>(null), [draft, setDraft] = useState(''), [open, setOpen] = useState(false);
  const start = (m: 'new' | string, text = '') => { setDraft(text); setMode(m); }, stop = () => { setMode(null); setDraft(''); };
  const save = () => { if (!draft.trim()) return; if (mode === 'new') { addAnswer(q, draft); toast(latest ? 'New answer saved. The earlier one is kept.' : 'Answer saved'); } else if (mode) { saveAnswer(mode, draft); toast('Answer saved'); } stop(); };
  const when = (a: Answer) => `${dayLabel(h, a.date)} · ${fmtDate(a.date, 'med')}`;
  return (
    <div className="card p-4" data-sober="question">
      <div className="flex items-start gap-2">
        <div className="font-semibold text-[1.1rem] leading-snug tracking-tight flex-1 min-w-0">{q.text}</div>
        <Menu button={<button className="btn ghost icon sm max-md:!w-11 max-md:!h-11 -mt-1 -mr-1" aria-label={`Options for: ${q.text}`}><Icon n="more" /></button>}>{(close) => <>
          <MenuItem icon="trash" danger onClick={() => { close(); removeQuestion(h, q.id); toastUndo(list.length ? 'Question removed. Your answers are kept.' : 'Question removed'); }}>Remove this question</MenuItem>
        </>}</Menu>
      </div>
      {mode ? <div className="mt-2.5">
        <AutoText className="inp !text-[1.02rem] max-md:!text-[16px]" min={110} autoFocus placeholder="Write what is true for you, not what sounds right." value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }} aria-label={q.text} />
        <div className="flex gap-2 mt-2 items-center flex-wrap">{mode === 'new' && latest && <span className="faint text-[.85rem] mr-auto">Your answer from {fmtDate(latest.date, 'dm')} stays underneath.</span>}<span className="flex-1" /><button className="btn ghost" onClick={stop}>Cancel</button><button className="btn pri" disabled={!draft.trim()} onClick={save}>Save answer</button></div>
      </div> : latest ? <div className="mt-2">
        <div className="whitespace-pre-wrap break-words leading-relaxed text-[1.02rem]" data-sober="answer">{latest.text}</div>
        <div className="flex items-center gap-2 flex-wrap mt-2.5"><span className="faint text-[.85rem] mr-auto">{when(latest)}</span>
          <button className="btn sm" onClick={() => start(latest.id, latest.text)}><Icon n="edit" s={12} />Edit</button>
          <button className="btn sm" onClick={() => start('new')} title="Write a fresh answer and keep this one to look back on"><Icon n="plus" s={12} />Answer again</button></div>
      </div> : <button className="mt-2.5 w-full text-left rounded-lg border border-dashed border-bd px-3 h-11 muted bg-transparent hover:bg-bg2 flex items-center gap-2" onClick={() => start('new')}><Icon n="edit" s={14} />Write my answer</button>}
      {older.length > 0 && !mode && <div className="mt-3 border-t border-bd2 pt-2">
        <button className="flex items-center gap-1.5 bg-transparent border-0 p-0 muted text-[.9rem]" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n={open ? 'down' : 'right'} s={12} />{plural(older.length, 'earlier answer')}, first on {fmtDate(list[list.length - 1].date, 'dm')}</button>
        {open && older.map((a) => <div key={a.id} className="mt-2.5 pl-3 border-l-2 border-bd" data-sober="earlier">
          <div className="whitespace-pre-wrap break-words muted">{a.text}</div>
          <div className="flex items-center gap-2 mt-1"><span className="faint text-[.82rem] mr-auto">{when(a)}</span><button className="btn ghost sm" onClick={() => start(a.id, a.text)}>Edit</button><button className="btn ghost sm danger" onClick={() => { removeAnswer(a.id); toastUndo('Answer deleted'); }}>Delete</button></div>
        </div>)}
      </div>}
    </div>
  );
}

export function WhyTab({ h, onRead }: { h: Rec; onRead: () => void }) {
  useDB(); const mob = useMobile(), ws = whys(), qs = questions(h), all = answers(), off = removedQuestions(h), [v, setV] = useState(''), [nq, setNq] = useState('');
  const add = (t: string) => { if (addWhys(t)) setV(''); };
  const addQ = () => { if (!nq.trim()) return; if (addQuestion(h, nq)) { setNq(''); toast('Question added'); } else toast('That question is already here', { kind: 'err' }); };
  const answered = qs.filter((q) => answersTo(q.id, all).length).length, canRead = ws.length > 0 || answered > 0;
  const hers = new Set(QUESTIONS.slice(0, HERS).map((q) => q.id)), mine = qs.filter((q) => hers.has(q.id)), more = qs.filter((q) => !hers.has(q.id));
  return (
    <div className="grid gap-4 items-start xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] min-[137.5rem]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] max-w-[1700px] min-[137.5rem]:max-w-[2700px]" data-sober="why-tab">
      <div className="min-w-0 xl:sticky xl:top-0">
        <div className="card overflow-hidden" data-sober="whys">
          <div className="px-5 pt-5 pb-4 c-sage">
            <div className="flex items-start gap-3"><h2 className="!text-[1.7rem] max-md:!text-[1.45rem] !font-semibold tracking-tight leading-tight flex-1">Why I am doing this</h2>{canRead && <button className="btn max-md:!h-[44px] !border-transparent" onClick={onRead}><Icon n="play" s={13} />Read it back</button>}</div>
            <div className="mt-1.5 opacity-80 max-w-[52ch]">Your reasons, in your words. Written for the version of you who is tired, or out, or has had a bad day.</div>
          </div>
          <ol className="list-none m-0 p-0" aria-label="My reasons">{ws.map((w, i) => <WhyRow key={w.id} id={w.id} text={w.text} i={i} n={ws.length} />)}</ol>
          <div className="flex items-center gap-2 pl-5 pr-3 min-h-[52px] border-t border-bd2 bg-bg2">
            <Icon n="plus" s={15} className="faint flex-none" />
            <input className="flex-1 bg-transparent outline-none h-10 min-w-0 max-md:text-[16px]" value={v} maxLength={600} onChange={(e) => setV(e.target.value)} placeholder={ws.length ? 'Add another reason' : 'I am doing this because…'} aria-label="Add a reason"
              onKeyDown={(e) => { if (e.key === 'Enter') add(v); }} onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/\n/.test(t)) { e.preventDefault(); add(t); } }} />
            {v.trim() && <button className="btn sm pri" onClick={() => add(v)}>Add</button>}
          </div>
        </div>
        <div className="faint text-[.82rem] mt-2.5 px-1">{ws.length ? `One reason shows at the top of the tracker each day, in turn.${mob ? '' : ' Press Enter to add; paste a list to add each line.'}` : 'Nothing is written for you here. Start with one true sentence.'}</div>
      </div>
      <div className="min-w-0 flex flex-col gap-3" data-sober="questions">
        <div className="flex items-baseline gap-2 flex-wrap"><h3 className="mr-auto">Questions to sit with</h3><span className="muted text-[.9rem]">{answered} of {qs.length} answered</span></div>
        <div className="muted -mt-1.5 max-w-[66ch]">Answer them now, then again in a month. Each earlier answer is kept under the new one, so you can see how your thinking moves.</div>
        <div className="grid gap-3 items-start min-[137.5rem]:grid-cols-2">{mine.map((q) => <QuestionCard key={q.id} h={h} q={q} all={all} />)}</div>
        {more.length > 0 && <div className="cap mt-2">More to think about</div>}
        <div className="grid gap-3 items-start min-[137.5rem]:grid-cols-2">{more.map((q) => <QuestionCard key={q.id} h={h} q={q} all={all} />)}</div>
        <div className="card flex items-center gap-2 pl-4 pr-3 min-h-[52px]">
          <Icon n="plus" s={15} className="faint flex-none" />
          <input className="flex-1 bg-transparent outline-none h-10 min-w-0 max-md:text-[16px]" value={nq} maxLength={200} onChange={(e) => setNq(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addQ(); }} placeholder="Add a question of your own" aria-label="Add a question of your own" />
          {nq.trim() && <button className="btn sm pri" onClick={addQ}>Add</button>}
        </div>
        {off.length > 0 && <button className="self-start bg-transparent border-0 p-0 muted underline underline-offset-2" onClick={() => { restoreQuestions(h); toast(`${plural(off.length, 'question')} brought back`); }}>Bring back {off.length === 1 ? 'the question' : `the ${off.length} questions`} you removed</button>}
      </div>
    </div>
  );
}
