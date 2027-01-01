// Budget: the "one new thing a month" rule. Things you want go on the wish list and wait; near the end of the month
// you choose one (or nothing). Whatever you pass on, or find second-hand, is kept so the year shows what the waiting did.
import { useEffect, useRef, useState } from 'react';
import { confirmDo, nav, remove, toast, toastUndo, useDB } from '../lib/store';
import { diffDays, fmtDate, today, MON, MONL } from '../lib/dates';
import { money } from '../lib/logic';
import { addPhoto, fullUrl, photoOn, removePhoto, usePhotos } from '../lib/photos';
import { GRACE_DAYS, wishPhoto, addWish, decidingMonth, editWish, logPurchase, monthState, pickWish, reopenWish, resolveWish, setMonthNone, setWishRule, wishRule, wishTotals, wishes, type MonthState, type Wish, type WishRule } from '../lib/wishlist';
import { Icon, Menu, MenuItem, Modal, useMobile } from '../ui/kit';
import { Page } from '../ui/parts';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const monthName = (m: string) => MONL[+m.slice(5, 7) - 1];
const things = (n: number) => (n === 1 ? 'one new thing' : `${n} new things`);
const waited = (w: Wish, d: string) => { const n = diffDays(d, w.added); return n <= 0 ? 'added today' : `on the list ${plural(n, 'day')}`; };
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : '');

/** Today: shown only while a month is waiting for its decision and there is something to choose from. */
export function WishCard() {
  useDB(); const ws = wishes(), rule = wishRule(), d = today(), m = decidingMonth(ws, rule, d), n = ws.filter((w) => w.status === 'wanted').length;
  if (!m || !n) return null;
  return (
    <button className="card p-3 flex items-center gap-3 w-full text-left" onClick={() => nav('/budget')}>
      <span className="w-10 h-10 rounded-full flex items-center justify-center flex-none c-peach"><Icon n="star" s={18} /></span>
      <span className="min-w-0 flex-1"><span className="cap block">One new thing</span><span className="font-semibold block trunc">Time to choose {monthName(m)}'s</span><span className="faint text-[.82rem] block trunc">{plural(n, 'thing')} on your wish list. Pick one, or nothing.</span></span>
      <Icon n="right" s={16} className="faint" />
    </button>
  );
}

export default function Budget() {
  useDB(); usePhotos('wish'); const ws = wishes(), rule = wishRule(), d = today(), mob = useMobile(), cur = d.slice(0, 7), deciding = decidingMonth(ws, rule, d), ms = monthState(ws, rule, cur, d), t = wishTotals(ws, rule, d);
  const [title, setTitle] = useState(''), [price, setPrice] = useState(''), [edit, setEdit] = useState<Wish | 'new-purchase' | null>(null), [prefs, setPrefs] = useState(false), [showDone, setShowDone] = useState(false);
  const add = () => { if (!title.trim()) return; addWish(title, { price }); setTitle(''); setPrice(''); };
  const pick = (w: Wish) => { if (!deciding) return; confirmDo({ title: `Make this ${monthName(deciding)}'s new thing?`, body: `${w.title}${w.price != null ? ` (${money(w.price)})` : ''} becomes the ${rule.perMonth === 1 ? 'one thing' : 'thing'} you buy new for ${monthName(deciding)}. Everything else stays on the list for next month.`, ok: 'Choose it', fn: () => { if (pickWish(w.id, deciding)) toastUndo(`${w.title} is ${monthName(deciding)}'s new thing`); } }); };
  const done = ws.filter((w) => w.status !== 'wanted').sort((a, b) => (b.decided || b.added).localeCompare(a.decided || a.added));
  const actions = <>
    <button className="btn" onClick={() => setEdit('new-purchase')}><Icon n="plus" s={14} />Log a new purchase</button>
    <Menu button={<button className="btn ghost icon" aria-label="Rule options"><Icon n="more" /></button>}>{(close) => <MenuItem icon="settings" onClick={() => { close(); setPrefs(true); }}>Change the rule</MenuItem>}</Menu>
  </>;

  const headline = ms.used > 0 ? (ms.over ? `${plural(ms.used, 'new thing')} bought, ${ms.over} over` : ms.used === 1 ? ms.picks[0].title : `${ms.used} of ${ms.allowed} chosen`) : ms.closedNone ? 'Nothing new this month' : 'Nothing new bought yet';
  const status = (
    <div className="card p-4">
      <div className="cap">{monthName(cur)} {cur.slice(0, 4)}</div>
      <div className={`text-[1.9rem] max-md:text-[1.5rem] font-semibold tracking-tight leading-tight mt-0.5 ${ms.over ? 'text-red' : ''}`} data-budget="headline">{headline}</div>
      <div className="muted mt-1.5" data-budget="line">
        {deciding === cur ? (t.wanted.length ? `Time to decide. Choose ${ms.left === 1 ? 'one' : `up to ${ms.left}`} from your wish list, or close the month with nothing.` : 'Decision time, and your wish list is empty.')
          : deciding ? `${monthName(deciding)} is still open until ${fmtDate(`${cur}-${String(GRACE_DAYS).padStart(2, '0')}`, 'dm')}. Choose for it below, or leave it at nothing.`
            : ms.used >= ms.allowed && ms.allowed > 0 ? `That is ${monthName(cur)}'s ${things(ms.allowed)}. Anything else goes on the list for next month.`
              : ms.closedNone ? 'You closed this month with nothing new.'
                : ms.allowed === 0 ? 'Your rule is nothing new at all. Everything waits on the list.'
                  : `Add what you want to the list and let it wait. You choose from ${fmtDate(ms.opens, 'long')}${ms.daysToOpen ? `, in ${plural(ms.daysToOpen, 'day')}` : ''}.`}
      </div>
      {deciding && !monthState(ws, rule, deciding, d).closedNone && <div className="mt-3"><button className="btn max-md:!h-[44px]" onClick={() => confirmDo({ title: `Close ${monthName(deciding)} with nothing new?`, body: 'The month is marked as nothing new. Your wish list is kept for next month. You can reopen it from the year strip.', ok: 'Nothing new this month', fn: () => { setMonthNone(deciding, true); toastUndo(`${monthName(deciding)} closed with nothing new`); } })}>Nothing new for {monthName(deciding)}</button></div>}
      <div className="grid grid-cols-3 mt-4 border-t border-bd2 pt-3 gap-3">
        <div><div className="lbl">On the list</div><div className="text-[1.3rem] font-semibold num">{t.wanted.length}</div><div className="faint text-[.8rem]">{t.wantedValue ? `${money(t.wantedValue)} in total` : 'no prices yet'}</div></div>
        <div><div className="lbl">Months with something new</div><div className="text-[1.3rem] font-semibold num">{t.monthsUsed}<span className="muted font-normal text-[.95rem]"> of {t.monthsSoFar}</span></div><div className={`text-[.8rem] ${t.extra ? 'text-red' : 'faint'}`}>{t.extra ? `${plural(t.extra, 'extra purchase')} this year` : 'no extras this year'}</div></div>
        <div><div className="lbl">Passed on this year</div><div className="text-[1.3rem] font-semibold num">{t.passed.length}</div><div className="faint text-[.8rem]">{t.passedValue ? `${money(t.passedValue)} not spent` : t.secondhand.length ? `${t.secondhand.length} found second-hand` : 'from your list'}</div></div>
      </div>
    </div>
  );

  const list = (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-2"><h3 className="mr-auto">Wish list</h3>{t.wanted.length > 0 && <span className="muted text-[.9rem]">{plural(t.wanted.length, 'thing')}</span>}</div>
      <div className="flex gap-2 flex-wrap">
        <input className="inp flex-1 min-w-[12rem]" placeholder="Something you want, or paste a link" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} aria-label="Something you want" />
        <input className="inp !w-28" placeholder="Price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} aria-label="Price (optional)" />
        <button className="btn pri" disabled={!title.trim()} onClick={add}>Add</button>
      </div>
      {!t.wanted.length ? <div className="rounded-lg border border-dashed border-bd p-5 text-center mt-3"><div className="font-medium">Nothing on the list</div><div className="muted mt-1 max-w-[48ch] mx-auto">When you want something new, put it here instead of buying it. At the end of the month you choose {things(Math.max(1, rule.perMonth))}, and the rest can wait, go, or turn up second-hand.</div></div>
        : <div className="flex flex-col mt-2"><div className="faint text-[.82rem] mb-1">Tap a wish to add a photo, a link or why you want it.</div>{t.wanted.map((w) => (
          <div key={w.id} className="flex items-center gap-2.5 py-2 border-b border-bd2 min-h-[52px]" data-wish={w.title}>
            {photoOn(...wishPhoto(w.id)) && <button className="w-11 h-11 rounded-lg overflow-hidden flex-none border border-bd bg-bg2 p-0" onClick={() => setEdit(w)} aria-label={`Open the photo of ${w.title}`}><img src={photoOn(...wishPhoto(w.id))!.thumb} alt="" className="w-full h-full object-cover" /></button>}
            <button className="min-w-0 flex-1 text-left bg-transparent border-0 p-0" onClick={() => setEdit(w)} aria-label={`Edit ${w.title}`}>
              <span className="font-medium block trunc">{w.title}</span>
              <span className="faint text-[.82rem] block trunc">{waited(w, d)}{w.why ? ` · ${w.why}` : ''}</span>
            </button>
            {w.price != null && <span className="num flex-none">{money(w.price)}</span>}
            {safeUrl(w.url) && <a className="btn ghost icon sm flex-none" href={safeUrl(w.url)} target="_blank" rel="noreferrer noopener" aria-label={`Open the link for ${w.title}`}><Icon n="ext" s={14} /></a>}
            {deciding && <button className="btn pri sm flex-none max-md:!h-9" onClick={() => pick(w)}>Choose</button>}
            <Menu button={<button className="btn ghost icon sm flex-none" aria-label={`Options for ${w.title}`}><Icon n="more" /></button>}>{(close) => <>
              <MenuItem icon="repeat" onClick={() => { close(); resolveWish(w.id, 'secondhand'); toastUndo('Marked as found second-hand'); }}>Got it second-hand</MenuItem>
              <MenuItem icon="x" onClick={() => { close(); resolveWish(w.id, 'dropped'); toastUndo(w.price != null ? `Passed on it. ${money(w.price)} not spent.` : 'Passed on it'); }}>Don't want it any more</MenuItem>
              <MenuItem icon="image" onClick={() => { close(); setEdit(w); }}>Add a photo or link</MenuItem>
              <MenuItem icon="trash" danger onClick={() => { close(); remove('notes', w.id); toastUndo('Removed from the list'); }}>Delete</MenuItem>
            </>}</Menu>
          </div>))}
          {!deciding && ms.left > 0 && !ms.closedNone && <div className="faint text-[.82rem] mt-2">Choosing opens on {fmtDate(ms.opens, 'long')}. Until then the list only grows, shrinks or waits.</div>}
        </div>}
    </div>
  );

  const y = d.slice(0, 4), months = Array.from({ length: 12 }, (_, i) => monthState(ws, rule, `${y}-${String(i + 1).padStart(2, '0')}`, d));
  const year = (
    <div className="card p-4">
      <h3 className="mb-3">{y}</h3>
      <div className="grid gap-2 grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-3 2xl:grid-cols-4">
        {months.map((m, i) => <YearTile key={m.month} m={m} i={i} cur={cur} />)}
      </div>
      <div className="faint text-[.8rem] mt-3">A month you do not use does not carry over. {rule.perMonth === 1 ? 'One new thing a month' : `${rule.perMonth} new things a month`}, decided in the last {plural(rule.windowDays, 'day')}.</div>
    </div>
  );
  const archive = done.length > 0 && (
    <div className="card p-4">
      <button className="flex items-center gap-2 w-full bg-transparent border-0 p-0 text-left" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}><h3 className="mr-auto">Decided</h3><span className="muted text-[.9rem]">{done.length}</span><Icon n={showDone ? 'up' : 'down'} s={14} /></button>
      {showDone && <div className="flex flex-col mt-2">{done.map((w) => (
        <div key={w.id} className="flex items-center gap-2.5 py-2 border-b border-bd2 min-h-[44px]">
          <span className={`pill flex-none ${w.status === 'picked' ? (w.unplanned ? 'c-yel' : 'c-peach') : w.status === 'secondhand' ? 'c-sage' : ''}`}>{w.status === 'picked' ? (w.unplanned ? 'Bought, unplanned' : w.month ? `${MON[+w.month.slice(5, 7) - 1]}'s pick` : 'Bought') : w.status === 'secondhand' ? 'Second-hand' : 'Passed on'}</span>
          <span className="flex-1 min-w-0 trunc">{w.title}</span>
          {w.price != null && <span className="num muted flex-none">{money(w.price)}</span>}
          <button className="btn ghost sm flex-none" onClick={() => { reopenWish(w.id); toastUndo('Back on the wish list'); }} aria-label={`Put ${w.title} back on the wish list`}>Undo</button>
        </div>))}</div>}
    </div>
  );

  return (
    <Page title="Budget" sub={rule.perMonth === 1 ? 'One brand-new thing a month. Everything else waits on the list.' : rule.perMonth === 0 ? 'Nothing brand new. Everything waits on the list.' : `${rule.perMonth} brand-new things a month. Everything else waits on the list.`} actions={actions}>
      <div className="grid gap-4 items-start xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] max-w-[1700px]">
        <div className="min-w-0 flex flex-col gap-4">{status}{list}{mob ? null : archive}</div>
        <div className="min-w-0 flex flex-col gap-4">{year}{mob ? archive : null}</div>
      </div>
      {edit === 'new-purchase' ? <PurchaseSheet onClose={() => setEdit(null)} over={ms.used >= ms.allowed} month={cur} /> : edit ? <WishSheet w={edit} onClose={() => setEdit(null)} /> : null}
      {prefs && <RuleSheet rule={rule} onClose={() => setPrefs(false)} />}
    </Page>
  );
}

function YearTile({ m, i, cur }: { m: MonthState; i: number; cur: string }) {
  const future = m.month > cur, isCur = m.month === cur, first = m.picks[0];
  const label = m.used ? (m.used > 1 ? `${first.title} +${m.used - 1}` : first.title) : !m.started ? '' : m.closedNone || m.past ? 'Nothing new' : isCur ? (m.open ? 'Deciding' : 'Waiting') : '';
  return (
    <div className={`rounded-lg border p-2.5 min-h-[68px] flex flex-col gap-1 ${isCur ? 'border-[var(--tx)]' : 'border-bd'} ${m.over ? 'c-pink' : m.used ? 'c-peach' : ''}`} data-month={m.month} title={m.picks.map((p) => p.title).join(', ') || undefined}>
      <div className="flex items-center gap-1"><span className="cap mr-auto">{MON[i]}</span>{m.over > 0 && <span className="text-[.72rem] font-semibold">{m.over} over</span>}{m.closedNone && !m.used && <button className="border-0 bg-transparent p-0 underline faint text-[.72rem]" onClick={() => setMonthNone(m.month, false)}>reopen</button>}</div>
      <div className={`text-[.88rem] leading-snug ${m.used ? 'font-medium' : future ? '' : 'faint'}`} style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{label}</div>
    </div>
  );
}

function WishSheet({ w, onClose }: { w: Wish; onClose: () => void }) {
  usePhotos('wish'); const mob = useMobile(), [kind, date] = wishPhoto(w.id), ph = photoOn(kind, date), [src, setSrc] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [v, setV] = useState({ title: w.title, price: w.price != null ? String(w.price) : '', url: w.url, why: w.why }), cam = useRef<HTMLInputElement>(null), lib = useRef<HTMLInputElement>(null);
  useEffect(() => { let live = true; setSrc(null); if (ph) fullUrl(kind, date).then((u) => { if (live) setSrc(u); }).catch(() => {}); return () => { live = false; }; }, [kind, date, ph?.updatedAt]);
  const save = () => { if (!v.title.trim()) return; editWish(w.id, v); toast('Saved'); onClose(); };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { await addPhoto(kind, date, f); toast('Photo saved'); } catch (err: any) { toast(err?.message || 'The photo could not be saved.', { kind: 'err' }); } setBusy(false); };
  return (
    <Modal title="Wish" onClose={onClose} w={480} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!v.title.trim()} onClick={save}>Save</button></>}>
      <div className="p-4 flex flex-col gap-3.5">
        <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} aria-label="Take a photo of it" /><input ref={lib} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={onFile} aria-label="Upload a photo of it" />
        <div><div className="lbl mb-1.5">Photo</div>
          {ph ? <div><div className="rounded-xl overflow-hidden bg-bg2 border border-bd" style={{ aspectRatio: `${ph.w || 4} / ${ph.h || 3}`, maxHeight: '38vh', maxWidth: '100%' }}><img src={src || ph.thumb} alt={`Photo of ${w.title}`} className="w-full h-full object-contain" /></div>
            <div className="flex gap-2 mt-2 flex-wrap"><button className="btn sm" disabled={busy} onClick={() => lib.current?.click()}><Icon n="upload" s={12} />Replace</button><button className="btn sm danger" onClick={() => confirmDo({ title: 'Remove this photo?', body: 'It is removed from this device and your other devices. This cannot be undone.', ok: 'Remove photo', danger: true, fn: () => { void removePhoto(kind, date); } })}><Icon n="trash" s={12} />Remove</button></div></div>
            : <div className="flex gap-2 flex-wrap">{mob && <button className="btn !h-[44px]" disabled={busy} onClick={() => cam.current?.click()}><Icon n="image" s={15} />Take a photo</button>}<button className="btn max-md:!h-[44px]" disabled={busy} onClick={() => lib.current?.click()}><Icon n="upload" s={15} />{busy ? 'Saving…' : 'Upload a photo'}</button></div>}
        </div>
        <label><span className="lbl">What it is</span><input className="inp mt-1.5" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} aria-label="What it is" /></label>
        <label><span className="lbl">Price</span><input className="inp mt-1.5" inputMode="decimal" placeholder="Optional" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} aria-label="Price" /></label>
        <label><span className="lbl">Link</span><input className="inp mt-1.5" type="url" placeholder="https://" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} aria-label="Link" /></label>
        <label><span className="lbl">Why you want it</span><textarea className="inp mt-1.5" rows={2} placeholder="Worth rereading at the end of the month" value={v.why} onChange={(e) => setV({ ...v, why: e.target.value })} aria-label="Why you want it" /></label>
      </div>
    </Modal>
  );
}
function PurchaseSheet({ onClose, over, month }: { onClose: () => void; over: boolean; month: string }) {
  const [title, setTitle] = useState(''), [price, setPrice] = useState('');
  const save = () => { if (!logPurchase(title, price)) return; toastUndo('Logged against ' + monthName(month)); onClose(); };
  return (
    <Modal title="Log a new purchase" onClose={onClose} w={460} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!title.trim()} onClick={save}>Log it</button></>}>
      <div className="p-4 flex flex-col gap-3.5">
        <div className="muted">For something you bought brand new without choosing it from the list. It counts against {monthName(month)}{over ? ', which puts the month over' : ''}. Second-hand things and everyday essentials do not belong here.</div>
        <label><span className="lbl">What you bought</span><input className="inp mt-1.5" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="What you bought" /></label>
        <label><span className="lbl">Price</span><input className="inp mt-1.5" inputMode="decimal" placeholder="Optional" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Price paid" /></label>
      </div>
    </Modal>
  );
}
function RuleSheet({ rule, onClose }: { rule: WishRule; onClose: () => void }) {
  const [per, setPer] = useState(String(rule.perMonth)), [win, setWin] = useState(String(rule.windowDays));
  const p = Math.round(Number(per)), w = Math.round(Number(win)), ok = per.trim() !== '' && p >= 0 && p <= 10 && win.trim() !== '' && w >= 1 && w <= 31;
  return (
    <Modal title="The rule" onClose={onClose} w={460} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!ok} onClick={() => { setWishRule({ perMonth: p, windowDays: w }); toast('Rule saved'); onClose(); }}>Save</button></>}>
      <div className="p-4 flex flex-col gap-3.5">
        <label><span className="lbl">Brand-new things allowed each month</span><input className="inp mt-1.5 max-w-[120px]" type="number" inputMode="numeric" min={0} max={10} value={per} onChange={(e) => setPer(e.target.value)} aria-label="New things each month" /></label>
        <label><span className="lbl">Choose in the last how many days of the month</span><input className="inp mt-1.5 max-w-[120px]" type="number" inputMode="numeric" min={1} max={31} value={win} onChange={(e) => setWin(e.target.value)} aria-label="Days at the end of the month" /></label>
        <div className="faint text-[.82rem]">31 lets you choose at any time. The first {GRACE_DAYS} days of a new month can still settle the month before.</div>
      </div>
    </Modal>
  );
}
