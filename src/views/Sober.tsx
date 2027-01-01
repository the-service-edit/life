// Alcohol-free tracker: a daily check-in, the year at a glance, and one photo a day to compare over time.
// Only days you mark are counted. A drink day is logged without wiping what came before it.
import { useEffect, useRef, useState } from 'react';
import { confirmDo, nav, toast, update, useDB } from '../lib/store';
import { addDays, daysInMonth, dow, fmtDate, today, MONL } from '../lib/dates';
import { daysFrom, setDay, setNote, soberHabit, soberStats, startSober, statusOf, type DayStatus } from '../lib/sober';
import { addPhoto, fullUrl, localOnly, photoBlob, photoOn, photosTemporary, removePhoto, setLocalOnly, syncPhotos, usePhotoSync, usePhotos, type PhotoMeta } from '../lib/photos';
import { useSync } from '../lib/sync';
import { download, pickFile } from '../lib/io';
import type { Rec } from '../lib/schema';
import { Icon, Menu, MenuItem, Modal, Progress, Seg, useMobile } from '../ui/kit';
import { Page } from '../ui/parts';

const KIND = 'sober';
const dayNo = (h: Rec, date: string) => daysFrom(h.startDate, date) + 1;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ── photo plumbing ──────────────────────────────────────────────────────────
function usePick(onFile: (f: File) => void) {
  const cam = useRef<HTMLInputElement>(null), lib = useRef<HTMLInputElement>(null);
  const on = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); };
  const inputs = <><input ref={cam} type="file" accept="image/*" capture="user" className="hidden" onChange={on} aria-label="Take a photo" /><input ref={lib} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={on} aria-label="Upload a photo" /></>;
  // camera: straight to the front camera. upload: no "capture", so a phone offers its photo library, the camera or Files.
  return { inputs, camera: () => cam.current?.click(), upload: () => lib.current?.click() };
}
async function savePhoto(date: string, f: File) {
  try { await addPhoto(KIND, date, f); toast(date === today() ? "Today's photo saved" : `Photo saved for ${fmtDate(date, 'short')}`); }
  catch (e: any) { toast(e?.message || 'The photo could not be saved.', { kind: 'err' }); }
}
/** Full-size photo; shows the thumbnail until the full image is ready (or if it is only on another device). */
function Full({ date, className, style }: { date: string; className?: string; style?: React.CSSProperties }) {
  const p = photoOn(KIND, date), [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let live = true; setSrc(null); fullUrl(KIND, date).then((u) => { if (live) setSrc(u); }).catch(() => {}); return () => { live = false; }; }, [date, p?.updatedAt]);
  return <img src={src || p?.thumb || ''} alt={`Photo from ${fmtDate(date, 'med')}`} className={className} style={style} draggable={false} />;
}

// ── Today card ──────────────────────────────────────────────────────────────
export function SoberCard() {
  useDB(); const h = soberHabit(), photos = usePhotos(KIND), d = today();
  const pick = usePick((f) => savePhoto(d, f));
  if (!h) return null;
  const s = soberStats(h, d), has = photos.some((p) => p.date === d), last = photos[photos.length - 1];
  return (
    <div className="card p-3 flex items-center gap-3">
      {pick.inputs}
      <button className="w-14 h-[74px] rounded-lg overflow-hidden flex-none border border-bd bg-bg2 flex items-center justify-center p-0" onClick={() => (has ? nav('/sober') : pick.upload())} aria-label={has ? "Open today's photo" : "Add today's photo"}>
        {has ? <img src={photoOn(KIND, d)!.thumb} alt="" className="w-full h-full object-cover" /> : <span className="flex flex-col items-center gap-1 muted text-[.72rem] leading-none"><Icon n="image" s={18} />Photo</span>}
      </button>
      <button className="min-w-0 flex-1 text-left bg-transparent border-0 p-0" onClick={() => nav('/sober')}>
        <div className="cap">Alcohol-free</div>
        <div className="flex items-baseline gap-1.5"><span className="text-[1.7rem] font-semibold tracking-tight num leading-tight">{s.streak}</span><span className="muted">{s.streak === 1 ? 'day' : 'days'} in a row</span></div>
        <div className="faint text-[.82rem] trunc">{s.today === 'af' ? (has ? 'Checked in, photo taken.' : last ? 'Checked in. No photo yet today.' : 'Checked in. Add your first photo.') : s.today === 'drank' ? 'Logged. Tomorrow is a new day one.' : 'Not checked in yet today.'}</div>
      </button>
      {s.today === 'af' ? <span className="pill c-sage flex-none"><Icon n="check" s={12} />Done</span>
        : <button className="btn pri flex-none !h-10 max-md:!h-[44px]" onClick={() => setDay(h, d, 'af')}><Icon n="check" s={15} />Alcohol-free today</button>}
    </div>
  );
}

// ── page ────────────────────────────────────────────────────────────────────
export default function Sober() {
  useDB(); const h = soberHabit(), mob = useMobile(), d = today(), photos = usePhotos(KIND), ps = usePhotoSync(), sync = useSync();
  const [open, setOpen] = useState<string | null>(null), [play, setPlay] = useState(false), [year, setYear] = useState(+d.slice(0, 4)), [, force] = useState(0);
  const pick = usePick((f) => savePhoto(d, f));
  if (!h) return <Setup />;
  const s = soberStats(h, d), hasToday = photos.some((p) => p.date === d), startYear = +s.start.slice(0, 4);
  const importClearing = async () => { try { const f = await pickFile('.json,application/json'); if (!f) return; toast(await importFromClearing(h, f.text)); } catch (e: any) { toast(e?.message || 'That file could not be imported.', { kind: 'err' }); } };
  const toggleLocal = () => {
    if (localOnly()) { setLocalOnly(false).then(() => { toast('Photos will sync to your other devices again'); force((x) => x + 1); }); return; }
    confirmDo({ title: 'Keep photos on this device only?', body: 'New photos will stop being saved online, so they will not show on your other devices and are not backed up. You can also erase the copies already saved online.', ok: 'This device only, and erase online copies', danger: true,
      fn: () => { setLocalOnly(true, true).then((err) => { toast(err ? `Could not erase online copies: ${err}` : 'Photos now stay on this device. Online copies erased.', err ? { kind: 'err' } : {}); force((x) => x + 1); }); } });
  };
  const actions = <>
    {photos.length > 1 && <button className="btn" onClick={() => setPlay(true)}><Icon n="play" s={14} />Play the change</button>}
    <Menu button={<button className="btn ghost icon" aria-label="Tracker options"><Icon n="more" /></button>}>{(close) => <>
      <MenuItem icon="upload" onClick={() => { close(); importClearing(); }}>Import from Clearing</MenuItem>
      <MenuItem icon="lock" onClick={() => { close(); toggleLocal(); }}>{localOnly() ? 'Sync photos again' : 'Keep photos on this device only'}</MenuItem>
      <MenuItem icon="edit" onClick={() => { close(); setOpen(s.start); }}>Open day one</MenuItem>
      <MenuItem icon="trash" danger onClick={() => { close(); confirmDo({ title: 'Stop tracking?', body: 'The tracker is hidden. Your marked days, notes and photos are kept and come back if you start again from the same record in Personal planning → Habits.', ok: 'Stop tracking', danger: true, fn: () => { update('habits', h.id, { archived: true }); } }); }}>Stop tracking</MenuItem>
    </>}</Menu>
  </>;
  const photoNote = photosTemporary() ? 'This browser is blocking storage, so photos will not be kept after you close it.' : localOnly() ? 'Photos stay on this device only.' : !sync.email ? 'Photos are on this device only until you sign in.' : ps.status === 'error' ? `Photos could not sync: ${ps.error}` : ps.waiting ? `${plural(ps.waiting, 'photo')} still uploading.` : 'Photos are private to your login and the same on all your devices.';

  const checkin = (
    <div className="card p-4">
      {pick.inputs}
      <div className="flex items-end gap-4 flex-wrap">
        <div className="mr-auto"><div className="cap">In a row</div><div className="flex items-baseline gap-2"><span className="text-[3.6rem] max-md:text-[3rem] font-semibold tracking-tight num leading-none">{s.streak}</span><span className="muted text-[1.1rem]">{s.streak === 1 ? 'day' : 'days'} alcohol-free</span></div></div>
        {s.next && <span className="pill c-sage !py-1.5">Next: {plural(s.next, 'day')} · {s.next - s.streak} to go</span>}
      </div>
      <div className="mt-4 flex gap-2 flex-wrap">
        {s.today === 'af' ? <button className="btn !h-[44px] c-sage !border-transparent" onClick={() => setDay(h, d, null)} aria-pressed="true"><Icon n="check" s={16} />Alcohol-free today</button>
          : <button className="btn pri !h-[44px]" onClick={() => setDay(h, d, 'af')}><Icon n="check" s={16} />Alcohol-free today</button>}
        {hasToday ? <button className="btn !h-[44px]" onClick={() => setOpen(d)}><Icon n="image" s={16} />Today's photo</button>
          : <>{mob && <button className="btn !h-[44px]" onClick={pick.camera}><Icon n="image" s={16} />Take photo</button>}<button className="btn !h-[44px]" onClick={pick.upload}><Icon n="upload" s={16} />{mob ? 'Upload photo' : 'Upload today’s photo'}</button></>}
        {s.today !== 'drank' && <button className="btn ghost !h-[44px] muted ml-auto max-md:ml-0" onClick={() => confirmDo({ title: 'Log a drink today?', body: 'Today is marked as a drink day and the run restarts. Every alcohol-free day you have marked still counts in your year.', ok: 'Log it', fn: () => setDay(h, d, 'drank') })}>I drank today</button>}
      </div>
      {s.today === 'drank' && <div className="mt-3 px-3 py-2 rounded-lg c-pink flex items-center gap-2 flex-wrap"><span className="flex-1">Today is logged as a drink day. {plural(s.afYear, 'alcohol-free day')} this year still stand.</span><button className="btn sm" onClick={() => setDay(h, d, null)}>Undo</button></div>}
      <div className="grid grid-cols-3 mt-4 border-t border-bd2 pt-3 gap-3">
        <div><div className="lbl">This year</div><div className="text-[1.3rem] font-semibold num">{s.afYear}<span className="muted font-normal text-[.95rem]"> of {s.elapsedYear}</span></div><div className="faint text-[.8rem]">{s.drankYear ? `${plural(s.drankYear, 'drink day')}` : 'days so far'}{s.openYear ? ` · ${s.openYear} not marked` : ''}</div></div>
        <div><div className="lbl">Longest run</div><div className="text-[1.3rem] font-semibold num">{s.best}</div><div className="faint text-[.8rem]">{s.best === 1 ? 'day' : 'days'}</div></div>
        <div><div className="lbl">Photos</div><div className="text-[1.3rem] font-semibold num">{photos.length}</div><div className="faint text-[.8rem]">since {fmtDate(s.start, 'med')}</div></div>
      </div>
      <div className="mt-3"><Progress v={s.afYear / s.yearDays} hue="sage" /><div className="faint text-[.8rem] mt-1">{s.afYear} of {s.yearDays} days in {d.slice(0, 4)}</div></div>
    </div>
  );
  const calendar = (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3"><h3 className="mr-auto">{year}</h3>
        {startYear < +d.slice(0, 4) && <><button className="btn ghost icon sm" disabled={year <= startYear} onClick={() => setYear(year - 1)} aria-label="Previous year"><Icon n="left" /></button><button className="btn ghost icon sm" disabled={year >= +d.slice(0, 4)} onClick={() => setYear(year + 1)} aria-label="Next year"><Icon n="right" /></button></>}
        <span className="flex items-center gap-3 faint text-[.8rem]"><Key c="var(--sage-s)" l="Alcohol-free" /><Key c="var(--pink-s)" l="Drank" /><Key c="var(--bd)" l="Not marked" /></span>
      </div>
      <div className="grid gap-x-5 gap-y-4 grid-cols-2 sm:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 12 }, (_, m) => <Month key={m} h={h} y={year} m={m} d={d} photos={photos} onOpen={setOpen} />)}
      </div>
      <div className="faint text-[.8rem] mt-3">Tap any day to mark it, add a note or add its photo. A dot means that day has a photo.</div>
    </div>
  );
  const gallery = (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-1"><h3 className="mr-auto">Photos</h3>{photos.length > 1 && <span className="muted text-[.9rem]">{plural(photos.length, 'day')}</span>}</div>
      <div className="faint text-[.8rem] mb-3 flex items-center gap-1.5"><Icon n="lock" s={12} />{photoNote}</div>
      {photos.length === 0 ? <div className="rounded-lg border border-dashed border-bd p-6 text-center"><div className="font-medium">No photos yet</div><div className="muted mt-1 max-w-[46ch] mx-auto">One photo a day, same spot and light if you can. Skin, eyes and face change slowly, so the difference shows when you compare weeks apart.</div><div className="flex gap-2 justify-center flex-wrap mt-3">{mob && <button className="btn pri !h-[44px]" onClick={pick.camera}><Icon n="image" s={15} />Take a photo</button>}<button className={`btn !h-[44px] ${mob ? '' : 'pri'}`} onClick={pick.upload}><Icon n="upload" s={15} />Upload a photo</button></div></div>
        : <>
          {photos.length > 1 ? <Compare h={h} photos={photos} /> : <div className="max-w-[420px]"><div className="rounded-xl overflow-hidden bg-bg2 border border-bd" style={{ aspectRatio: '3 / 4' }}><Full date={photos[0].date} className="w-full h-full object-cover" /></div><div className="muted mt-2">Day {dayNo(h, photos[0].date)} · {fmtDate(photos[0].date, 'med')}. Add tomorrow's and you can compare.</div></div>}
          <div className="cap mt-5 mb-2">Every photo</div>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))' }}>
            {[...photos].reverse().map((p) => <button key={p.key} className="relative rounded-lg overflow-hidden border border-bd bg-bg2 p-0" style={{ aspectRatio: '3 / 4' }} onClick={() => setOpen(p.date)} aria-label={`Open ${fmtDate(p.date, 'med')}`}><img src={p.thumb} alt="" className="w-full h-full object-cover" loading="lazy" /><span className="absolute left-0 right-0 bottom-0 px-1.5 py-1 text-[.72rem] text-white text-left" style={{ background: 'linear-gradient(transparent, rgba(0,0,0,.6))' }}>Day {dayNo(h, p.date)}</span></button>)}
          </div>
        </>}
    </div>
  );
  return (
    <Page title="Sober" sub={`Day ${s.since} since you started on ${fmtDate(s.start, 'med')}.`} actions={actions}>
      {/* phone: check-in, photos, then the year. Wide: check-in and year on the left, photos down the right. */}
      <div className="grid gap-4 items-start xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-w-[1900px]">
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">{checkin}</div>
        <div className="min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-2">{gallery}</div>
        <div className="min-w-0 xl:col-start-1 xl:row-start-2">{calendar}</div>
      </div>
      {open && <DaySheet h={h} date={open} onClose={() => setOpen(null)} onGo={setOpen} photos={photos} />}
      {play && <Timelapse h={h} photos={photos} onClose={() => setPlay(false)} />}
    </Page>
  );
}
const Key = ({ c, l }: { c: string; l: string }) => <span className="inline-flex items-center gap-1.5 max-sm:hidden"><i className="w-2.5 h-2.5 rounded-[3px] inline-block" style={{ background: c }} />{l}</span>;

function Setup() {
  const d = today(), [start, setStart] = useState(d), [goal, setGoal] = useState(true);
  return (
    <Page title="Sober" sub="A daily check-in, your year at a glance, and one photo a day to see the change.">
      <div className="card p-5 max-w-[560px]">
        <h3>When is day one?</h3>
        <div className="muted mt-1">Pick today, or the day you actually stopped. You can mark earlier days afterwards.</div>
        <label className="block mt-4"><span className="lbl">Day one</span><input className="inp mt-1 max-w-[220px]" type="date" value={start} max={d} onChange={(e) => setStart(e.target.value || d)} /></label>
        <label className="flex items-start gap-2.5 mt-4 cursor-pointer"><input type="checkbox" className="mt-1" checked={goal} onChange={(e) => setGoal(e.target.checked)} /><span><span className="font-medium">Add it to Goals as “Alcohol-free in {start.slice(0, 4)}”</span><span className="block muted">Progress fills in from the days you mark, and it can sit under your vision on Today.</span></span></label>
        <button className="btn pri mt-5 !h-10" onClick={() => { startSober(start > d ? d : start, goal); toast('Tracker started'); }}>Start</button>
        <div className="faint text-[.82rem] mt-4">Only days you mark are counted. Nothing is assumed, and a drink day never erases the days before it.</div>
      </div>
    </Page>
  );
}

function Month({ h, y, m, d, photos, onOpen }: { h: Rec; y: number; m: number; d: string; photos: PhotoMeta[]; onOpen: (date: string) => void }) {
  const first = `${y}-${String(m + 1).padStart(2, '0')}-01`, off = dow(first), n = daysInMonth(y, m + 1), has = new Set(photos.map((p) => p.date));
  const bg: Record<DayStatus, string> = { af: 'var(--sage-s)', drank: 'var(--pink-s)', none: 'var(--bd)', before: 'transparent', future: 'transparent' };
  return (
    <div>
      <div className="lbl mb-1.5">{MONL[m]}</div>
      <div className="grid grid-cols-7 gap-[3px]">
        {Array.from({ length: off }, (_, i) => <span key={'o' + i} />)}
        {Array.from({ length: n }, (_, i) => { const date = addDays(first, i), st = statusOf(h, date, d), dead = st === 'future' || st === 'before';
          return <button key={date} disabled={dead} onClick={() => onOpen(date)} title={`${fmtDate(date, 'short')}: ${st === 'af' ? 'alcohol-free' : st === 'drank' ? 'drink day' : st === 'none' ? 'not marked' : st === 'future' ? 'to come' : 'before day one'}`} aria-label={`${fmtDate(date, 'long')}, ${st === 'af' ? 'alcohol-free' : st === 'drank' ? 'drink day' : st === 'none' ? 'not marked' : ''}`}
            className="relative rounded-[4px] p-0 border-0 flex items-center justify-center text-[.62rem] num" style={{ aspectRatio: '1', background: bg[st], color: st === 'af' || st === 'drank' ? '#fff' : 'var(--tx3)', outline: date === d ? '2px solid var(--tx)' : dead ? '1px solid var(--bd2)' : undefined, outlineOffset: date === d ? 1 : -1, cursor: dead ? 'default' : 'pointer', opacity: st === 'future' ? .55 : 1 }}>
            {i + 1}{has.has(date) && <i className="absolute right-[2px] top-[2px] w-[5px] h-[5px] rounded-full" style={{ background: st === 'none' ? 'var(--tx2)' : '#fff' }} />}
          </button>; })}
      </div>
    </div>
  );
}

function DaySheet({ h, date, onClose, onGo, photos }: { h: Rec; date: string; onClose: () => void; onGo: (d: string) => void; photos: PhotoMeta[] }) {
  const d = today(), mob = useMobile(), st = statusOf(h, date, d), p = photos.find((x) => x.date === date), pick = usePick((f) => savePhoto(date, f)), [note, setNoteText] = useState<string>(h.dayNotes?.[date] || '');
  useEffect(() => { setNoteText(h.dayNotes?.[date] || ''); }, [date]);
  const prev = addDays(date, -1), next = addDays(date, 1);
  const save = async () => { const b = await photoBlob(KIND, date); if (b) download(`alcohol-free-day-${dayNo(h, date)}-${date}.jpg`, b); else toast('The full photo is on your other device and could not be fetched right now.', { kind: 'err' }); };
  return (
    <Modal title={<span>{fmtDate(date, 'full')} <span className="muted font-normal">· Day {dayNo(h, date)}</span></span>} onClose={onClose} w={520} footer={<><button className="btn ghost" disabled={prev < h.startDate} onClick={() => onGo(prev)}><Icon n="left" s={14} />Day before</button><span className="flex-1" /><button className="btn ghost" disabled={next > d} onClick={() => onGo(next)}>Day after<Icon n="right" s={14} /></button></>}>
      <div className="p-4 flex flex-col gap-4 overflow-y-auto">
        {pick.inputs}
        <div><div className="lbl mb-1.5">This day</div><Seg value={st === 'af' || st === 'drank' ? st : 'none'} onChange={(v) => setDay(h, date, v === 'none' ? null : (v as 'af' | 'drank'))} opts={[['af', 'Alcohol-free'], ['drank', 'Drank'], ['none', 'Not marked']]} label="Mark this day" /></div>
        <div><div className="lbl mb-1.5">Photo</div>
          {p ? <div><div className="rounded-xl overflow-hidden bg-bg2 border border-bd mx-auto" style={{ aspectRatio: `${p.w || 3} / ${p.h || 4}`, maxHeight: '46vh', maxWidth: '100%' }}><Full date={date} className="w-full h-full object-contain" /></div>
            <div className="flex gap-2 mt-2 flex-wrap"><button className="btn sm" onClick={pick.upload}><Icon n="upload" s={12} />Replace</button><button className="btn sm" onClick={save}><Icon n="download" s={12} />Save a copy</button><button className="btn sm danger" onClick={() => confirmDo({ title: 'Delete this photo?', body: 'It is removed from this device and from your other devices. This cannot be undone.', ok: 'Delete photo', danger: true, fn: () => { removePhoto(KIND, date); } })}>Delete</button></div></div>
            : <div className="flex gap-2 flex-wrap">{mob && <button className="btn !h-[44px]" onClick={pick.camera}><Icon n="image" s={15} />Take a photo</button>}<button className="btn max-md:!h-[44px]" onClick={pick.upload}><Icon n="upload" s={15} />Upload a photo</button></div>}
        </div>
        <label><span className="lbl">Note</span><textarea className="inp mt-1.5" rows={3} placeholder="How you feel, what helped, what was hard" value={note} onChange={(e) => setNoteText(e.target.value)} onBlur={() => note !== (h.dayNotes?.[date] || '') && setNote(h, date, note)} /></label>
      </div>
    </Modal>
  );
}

function Compare({ h, photos }: { h: Rec; photos: PhotoMeta[] }) {
  const first = photos[0].date, last = photos[photos.length - 1].date;
  const [a, setA] = useState(first), [b, setB] = useState(last), [mode, setMode] = useState<'slide' | 'side'>('slide'), [pos, setPos] = useState(50), seen = useRef(last);
  useEffect(() => { if (!photos.some((p) => p.date === a)) setA(first); if (!photos.some((p) => p.date === b) || b === seen.current) setB(last); seen.current = last; }, [first, last, photos.length]);
  const label = (date: string) => `Day ${dayNo(h, date)} · ${fmtDate(date, 'med')}`, gap = daysFrom(a, b);
  const strip = (val: string, set: (d: string) => void, name: string) => (
    <div><div className="lbl mb-1">{name}: <span className="text-tx font-medium">{label(val)}</span></div>
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="listbox" aria-label={`${name} photo`}>{photos.map((p) => <button key={p.key} role="option" aria-selected={p.date === val} onClick={() => set(p.date)} className="flex-none w-11 h-[58px] rounded-md overflow-hidden p-0 bg-bg2" style={{ border: p.date === val ? '2px solid var(--tx)' : '1px solid var(--bd)' }} title={label(p.date)} aria-label={label(p.date)}><img src={p.thumb} alt="" className="w-full h-full object-cover" loading="lazy" /></button>)}</div></div>
  );
  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap"><Seg value={mode} onChange={setMode} opts={[['slide', 'Slider'], ['side', 'Side by side']]} label="Compare mode" /><span className="muted ml-auto">{gap > 0 ? `${plural(gap, 'day')} apart` : gap === 0 ? 'Same day chosen twice' : `${plural(-gap, 'day')} apart`}</span></div>
      {mode === 'slide' ? (
        <div className="relative rounded-xl overflow-hidden bg-bg2 border border-bd select-none mx-auto" style={{ aspectRatio: '3 / 4', maxHeight: '68vh', maxWidth: '100%' }}>
          <Full date={b} className="absolute inset-0 w-full h-full object-cover" />
          <Full date={a} className="absolute inset-0 w-full h-full object-cover" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
          <div className="absolute top-0 bottom-0 w-[2px] bg-white pointer-events-none" style={{ left: `${pos}%`, boxShadow: '0 0 0 1px rgba(0,0,0,.25)' }}><span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 left-1/2 w-9 h-9 rounded-full bg-white text-black flex items-center justify-center" style={{ boxShadow: '0 2px 8px rgba(0,0,0,.35)' }}><Icon n="left" s={12} /><Icon n="right" s={12} /></span></div>
          <span className="absolute left-2 top-2 pill !bg-black/60 !text-white">{label(a)}</span><span className="absolute right-2 top-2 pill !bg-black/60 !text-white">{label(b)}</span>
          <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} aria-label="Slide between the two photos" className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize m-0" style={{ touchAction: 'pan-y' }} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">{[a, b].map((x, i) => <div key={i}><div className="rounded-xl overflow-hidden bg-bg2 border border-bd" style={{ aspectRatio: '3 / 4' }}><Full date={x} className="w-full h-full object-cover" /></div><div className="muted mt-1.5 text-[.9rem]">{label(x)}</div></div>)}</div>
      )}
      <div className="grid gap-3 mt-3 sm:grid-cols-2">{strip(a, setA, 'Before')}{strip(b, setB, 'After')}</div>
    </div>
  );
}

function Timelapse({ h, photos, onClose }: { h: Rec; photos: PhotoMeta[]; onClose: () => void }) {
  const [i, setI] = useState(0), [on, setOn] = useState(true), p = photos[Math.min(i, photos.length - 1)];
  useEffect(() => { if (!on) return; const t = setInterval(() => setI((x) => (x + 1 >= photos.length ? (setOn(false), x) : x + 1)), 450); return () => clearInterval(t); }, [on, photos.length]);
  return (
    <Modal title="The change so far" onClose={onClose} w={460} footer={<><button className="btn" onClick={() => { if (!on && i >= photos.length - 1) setI(0); setOn(!on); }}><Icon n={on ? 'pause' : 'play'} s={14} />{on ? 'Pause' : i >= photos.length - 1 ? 'Play again' : 'Play'}</button><input type="range" className="flex-1" min={0} max={photos.length - 1} value={i} onChange={(e) => { setOn(false); setI(+e.target.value); }} aria-label="Move through the photos" /></>}>
      <div className="p-4"><div className="relative rounded-xl overflow-hidden bg-bg2 border border-bd mx-auto" style={{ aspectRatio: '3 / 4', maxHeight: '58vh' }}><Full date={p.date} className="w-full h-full object-cover" /><span className="absolute left-2 bottom-2 pill !bg-black/60 !text-white">Day {dayNo(h, p.date)} · {fmtDate(p.date, 'med')}</span></div></div>
    </Modal>
  );
}

// ── import from the Clearing app's own export file ──────────────────────────
/** Reads a Clearing "download my data" file: its marked days and its daily photos. Existing marks and photos here are kept. */
export async function importFromClearing(h: Rec, text: string): Promise<string> {
  let j: any; try { j = JSON.parse(text); } catch { throw new Error('That is not a Clearing data file.'); }
  if (!j || typeof j !== 'object' || (!j.status && !j.photosData && !j.photos)) throw new Error('That is not a Clearing data file.');
  const ok = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && x <= today();
  const log = new Set<string>(h.log || []), slips = new Set<string>(h.slips || []); let days = 0, earliest: string = h.startDate;
  for (const [date, v] of Object.entries(j.status || {})) { if (!ok(date) || log.has(date) || slips.has(date)) continue; if (v === 'af') { log.add(date); days++; } else if (v === 'drank') { slips.add(date); days++; } else continue; if (date < earliest) earliest = date; }
  let n = 0, skipped = 0;
  for (const p of Array.isArray(j.photosData) ? j.photosData : []) {
    if (!ok(p?.date) || typeof p.data !== 'string' || !p.data.startsWith('data:image/')) continue;
    if (photoOn(KIND, p.date)) { skipped++; continue; }
    try { await addPhoto(KIND, p.date, await (await fetch(p.data)).blob()); n++; if (p.date < earliest) earliest = p.date; } catch { skipped++; }
  }
  if (days || earliest !== h.startDate) update('habits', h.id, { log: [...log].sort(), slips: [...slips].sort(), startDate: earliest }, { label: 'Imported from Clearing' });
  void syncPhotos();
  if (!days && !n) return skipped ? 'Nothing new: those photos are already here.' : 'That file has no marked days or photos to bring in.';
  return `Imported ${plural(days, 'marked day')} and ${plural(n, 'photo')}${skipped ? `, ${skipped} already here` : ''}${earliest !== h.startDate ? `. Day one moved to ${fmtDate(earliest, 'med')}` : ''}.`;
}
