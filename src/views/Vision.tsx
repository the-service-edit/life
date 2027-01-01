// Vision board: a wall of your own photos and phrases. The pictures are the design; everything else stays quiet.
// Photos keep their natural shape, fill whatever width the screen has, and reflow when you resize or rearrange them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { confirmDo, get, list, nav, openRec, setSettings, settings, toast, toastUndo, useDB } from '../lib/store';
import { goalProgress } from '../lib/logic';
import { fullUrl, photoOn, usePhotos } from '../lib/photos';
import { VISION_HUES, addVisionPhoto, addVisionWords, layoutWall, moveVision, nudgeVision, removeVision, updateVision, visionItems, visionOfDay, visionPhoto, type VisionItem } from '../lib/vision';
import { Icon, Modal, Seg, useMobile } from '../ui/kit';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function useWidth(): [(el: HTMLDivElement | null) => void, number] {
  const [w, setW] = useState(0), ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => { ro.current?.disconnect(); if (!el) return; setW(el.clientWidth); ro.current = new ResizeObserver(() => setW(el.clientWidth)); ro.current.observe(el); }, []);
  return [ref, w];
}
/** The sharp picture once it is ready; the small one (softened) until then, or if the full image is on another device and offline. */
function usePicture(id: string) {
  const [kind, date] = visionPhoto(id), meta = photoOn(kind, date), [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let live = true; setSrc(null); if (meta) fullUrl(kind, date).then((u) => { if (live) setSrc(u); }).catch(() => {}); return () => { live = false; }; }, [kind, date, meta?.updatedAt]);
  return { src: src || meta?.thumb || '', sharp: !!src, has: !!meta };
}
const goalOf = (it: VisionItem) => (it.goalId ? get('goals', it.goalId) : undefined);

function Tile({ it, box, onOpen, bare, drag }: { it: VisionItem; box: { x: number; y: number; w: number; h: number }; onOpen?: () => void; bare?: boolean; drag?: { onStart: () => void; onDrop: () => void; over: boolean; setOver: (v: boolean) => void } }) {
  const pic = usePicture(it.id), g = goalOf(it), p = g ? goalProgress(g) : null, big = box.w > 420;
  const label = it.type === 'words' ? it.text : it.text || (g ? g.title : 'Photo');
  return (
    <div role={onOpen ? 'button' : undefined} tabIndex={onOpen ? 0 : undefined} aria-label={onOpen ? `${label}${it.achieved ? ', achieved' : ''}. Open` : label} data-vision={it.type} data-vision-id={it.id}
      draggable={!!drag} onDragStart={drag ? (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-vision', it.id); drag.onStart(); } : undefined}
      onDragOver={drag ? (e) => { if (e.dataTransfer.types.includes('text/x-vision')) { e.preventDefault(); drag.setOver(true); } } : undefined} onDragLeave={drag ? () => drag.setOver(false) : undefined}
      onDrop={drag ? (e) => { if (e.dataTransfer.types.includes('text/x-vision')) { e.preventDefault(); e.stopPropagation(); drag.setOver(false); drag.onDrop(); } } : undefined}
      onClick={onOpen} onKeyDown={onOpen ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } } : undefined}
      className={`vision-tile absolute left-0 top-0 overflow-hidden ${it.type === 'words' ? `c-${it.hue}` : 'bg-bg2'} ${onOpen ? 'cursor-pointer' : ''}`}
      style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)`, borderRadius: bare ? 6 : 12, outline: drag?.over ? '2px solid var(--tx)' : undefined, outlineOffset: 2 }}>
      {it.type === 'photo'
        ? pic.src ? <img src={pic.src} alt={it.text || (g ? g.title : '')} draggable={false} className="w-full h-full object-cover block" style={{ filter: pic.sharp ? undefined : 'blur(14px)', transform: pic.sharp ? undefined : 'scale(1.08)', transition: reduced() ? undefined : 'filter .4s ease' }} /> : <div className="w-full h-full flex items-center justify-center faint text-[.85rem] px-3 text-center">{pic.has ? '' : 'This picture is on your other device and has not arrived yet.'}</div>
        : <div className="w-full h-full flex items-end p-[7%]"><span className="font-semibold leading-[1.08] tracking-[-0.02em] break-words" style={{ fontSize: `${Math.max(16, Math.min(box.w / (it.text.length > 28 ? 11 : it.text.length > 14 ? 8 : 5.5), box.h / 3.2))}px` }}>{it.text}</span></div>}
      {it.type === 'photo' && (it.text || g) && <div className="absolute left-0 right-0 bottom-0 px-3 pb-2.5 pt-8 text-white pointer-events-none" style={{ background: 'linear-gradient(transparent, rgba(0,0,0,.62))' }}>
        {it.text && <div className={`font-medium leading-snug ${big ? 'text-[1.1rem]' : 'text-[.92rem]'}`} style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{it.text}</div>}
        {g && <div className="text-[.78rem] opacity-80 trunc mt-0.5">{g.title}{p?.ratio != null ? ` · ${Math.round(p.ratio * 100)}%` : ''}</div>}
      </div>}
      {g && p?.ratio != null && <i className="absolute left-0 bottom-0 h-[3px] block" data-vision-progress style={{ width: `${Math.round(p.ratio * 100)}%`, background: it.type === 'photo' ? '#fff' : 'currentColor', opacity: .9 }} />}
      {it.achieved && <span className="absolute right-2 top-2 w-6 h-6 rounded-full flex items-center justify-center" style={{ background: '#fff', color: '#1b1b1d' }} title="Achieved"><Icon n="check" s={14} /></span>}
    </div>
  );
}

function Wall({ items, onOpen, bare, gap = 10 }: { items: VisionItem[]; onOpen?: (id: string) => void; bare?: boolean; gap?: number }) {
  const [ref, width] = useWidth(), [dragId, setDragId] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);
  const lay = width ? layoutWall(items, width, gap) : null, canDrag = !!onOpen && !bare;
  return (
    <div ref={ref} className={`relative w-full ${reduced() ? '' : 'vision-wall'}`} style={{ height: lay ? lay.height : 0 }} data-vision-wall data-cols={lay?.cols}>
      {lay && items.map((it) => <Tile key={it.id} it={it} box={lay.boxes[it.id]} bare={bare} onOpen={onOpen ? () => onOpen(it.id) : undefined}
        drag={canDrag ? { onStart: () => setDragId(it.id), over: over === it.id && dragId !== it.id, setOver: (v) => setOver(v ? it.id : null), onDrop: () => { if (dragId && dragId !== it.id) moveVision(dragId, it.id); setDragId(null); } } : undefined} />)}
    </div>
  );
}

/** Goals → Vision board. */
export function VisionBoard() {
  useDB(); usePhotos('vision'); const items = visionItems(), mob = useMobile(), S = settings(), file = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<string | null>(null), [words, setWords] = useState(false), [show, setShow] = useState(false), [busy, setBusy] = useState(0), [hot, setHot] = useState(false);
  const addFiles = async (fs: FileList | File[] | null) => {
    const all = Array.from(fs || []).filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name)); if (!all.length) return;
    setBusy(all.length); let done = 0, failed = 0;
    for (const f of all) { try { await addVisionPhoto(f); done++; } catch { failed++; } setBusy(all.length - done - failed); }
    setBusy(0); toast(failed ? `${done} added. ${failed} could not be read as a photo.` : done === 1 ? 'Photo added' : `${done} photos added`, failed ? { kind: 'err' } : {});
  };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => { const fs = e.target.files ? Array.from(e.target.files) : []; e.target.value = ''; void addFiles(fs); };
  const cur = open ? items.find((x) => x.id === open) : null;
  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setHot(true); } }} onDragLeave={() => setHot(false)} onDrop={(e) => { if (e.dataTransfer.files?.length) { e.preventDefault(); setHot(false); void addFiles(e.dataTransfer.files); } }}>
      <input ref={file} type="file" accept="image/*,.heic,.heif" multiple className="hidden" onChange={onFile} aria-label="Add photos to the vision board" />
      <div className="flex items-end gap-3 flex-wrap mb-4">
        <input className="inp bare !pl-0 flex-1 min-w-[16rem] !text-[1.45rem] max-md:!text-[1.2rem] font-semibold tracking-tight !h-auto" placeholder="What is this year for? One line." defaultValue={S.visionLine || ''} key={S.visionLine || ''} aria-label="What this year is for" onBlur={(e) => e.target.value !== (S.visionLine || '') && setSettings({ visionLine: e.target.value })} />
        <div className="flex gap-2 flex-wrap">
          <button className="btn pri max-md:!h-[44px]" disabled={busy > 0} onClick={() => file.current?.click()}><Icon n="image" s={15} />{busy ? `Adding ${busy}…` : 'Add photos'}</button>
          <button className="btn max-md:!h-[44px]" onClick={() => setWords(true)}><Icon n="plus" s={14} />Add words</button>
          {items.length > 0 && <button className="btn max-md:!h-[44px]" onClick={() => setShow(true)}><Icon n="focus" s={15} />Full screen</button>}
        </div>
      </div>
      {!items.length
        ? <button className="w-full rounded-2xl border border-dashed p-10 max-md:p-7 text-center bg-transparent" style={{ borderColor: hot ? 'var(--tx)' : 'var(--bd)' }} onClick={() => file.current?.click()} data-vision-empty>
          <div className="text-[1.3rem] font-semibold tracking-tight">Start with one picture</div>
          <div className="muted mt-1.5 max-w-[52ch] mx-auto">Add photos of what you want this year to look like: a place, a finish line, a room, a number. {mob ? 'Tap to choose from your library.' : 'Drop them here or click to choose. You can add several at once.'}</div>
        </button>
        : <div style={{ outline: hot ? '2px dashed var(--tx)' : undefined, outlineOffset: 8, borderRadius: 12 }}><Wall items={items} onOpen={setOpen} /></div>}
      {items.length > 0 && <div className="faint text-[.82rem] mt-3">{mob ? 'Tap a picture to caption it, link it to a goal, make it large or move it.' : 'Click a picture to caption it, link it to a goal or make it large. Drag one onto another to rearrange.'}</div>}
      {cur && <TileSheet it={cur} first={items[0].id === cur.id} last={items[items.length - 1].id === cur.id} onClose={() => setOpen(null)} />}
      {words && <WordsSheet onClose={() => setWords(false)} />}
      {show && <FullScreen items={items} line={S.visionLine || ''} onClose={() => setShow(false)} />}
    </div>
  );
}

function TileSheet({ it, first, last, onClose }: { it: VisionItem; first: boolean; last: boolean; onClose: () => void }) {
  const pic = usePicture(it.id), [text, setText] = useState(it.text), goals = list('goals').filter((g) => !['achieved', 'dropped'].includes(g.status) || g.id === it.goalId).sort((a, b) => String(a.title).localeCompare(String(b.title)));
  useEffect(() => { setText(it.text); }, [it.id]);
  const save = () => { if (text.trim() !== it.text) updateVision(it.id, { text: text.trim() }); };
  return (
    <Modal title={it.type === 'photo' ? 'Picture' : 'Words'} onClose={() => { save(); onClose(); }} w={560} footer={<><button className="btn ghost danger" onClick={() => confirmDo({ title: it.type === 'photo' ? 'Remove this picture?' : 'Remove these words?', body: it.type === 'photo' ? 'It is taken off the board and erased from this device and your other devices. This cannot be undone.' : 'They are taken off the board.', ok: 'Remove', danger: true, fn: () => { removeVision(it.id); onClose(); } })}><Icon n="trash" s={13} />Remove</button><span className="flex-1" /><button className="btn pri" onClick={() => { save(); onClose(); }}>Done</button></>}>
      <div className="p-4 flex flex-col gap-4">
        {it.type === 'photo' && pic.src && <div className="rounded-xl overflow-hidden bg-bg2 mx-auto" style={{ aspectRatio: `${it.w} / ${it.h}`, maxHeight: '42vh', maxWidth: '100%' }}><img src={pic.src} alt="" className="w-full h-full object-contain" /></div>}
        <label className="flex flex-col"><span className="lbl">{it.type === 'photo' ? 'Caption' : 'Words'}</span><input className="inp mt-1.5" value={text} maxLength={it.type === 'photo' ? 160 : 120} placeholder={it.type === 'photo' ? 'What this picture stands for' : ''} onChange={(e) => setText(e.target.value)} onBlur={save} aria-label={it.type === 'photo' ? 'Caption' : 'Words'} /></label>
        <label className="flex flex-col"><span className="lbl">Goal it belongs to</span><select className="inp mt-1.5" value={it.goalId || ''} onChange={(e) => updateVision(it.id, { goalId: e.target.value || null })} aria-label="Goal it belongs to"><option value="">None</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.title || 'Goal with no name'}</option>)}</select><span className="faint text-[.8rem] mt-1">A linked picture shows that goal's progress along its bottom edge.{it.goalId && <button className="border-0 bg-transparent p-0 underline faint ml-1.5" onClick={() => { onClose(); openRec('goals', it.goalId as string); }}>Open the goal</button>}</span></label>
        <div className="flex items-center gap-x-4 gap-y-3 flex-wrap">
          <div><div className="lbl mb-1.5">Size</div><Seg value={it.span === 2 ? 'large' : 'regular'} onChange={(v) => updateVision(it.id, { span: v === 'large' ? 2 : 1 })} opts={[['regular', 'Regular'], ['large', 'Large']]} label="Size" /></div>
          <div><div className="lbl mb-1.5">Position</div><div className="flex gap-1.5"><button className="btn sm max-md:!h-9" disabled={first} onClick={() => nudgeVision(it.id, -1)}><Icon n="left" s={13} />Earlier</button><button className="btn sm max-md:!h-9" disabled={last} onClick={() => nudgeVision(it.id, 1)}>Later<Icon n="right" s={13} /></button></div></div>
          {it.type === 'words' && <div><div className="lbl mb-1.5">Colour</div><div className="flex gap-1.5">{VISION_HUES.map((h) => <button key={h} className={`w-7 h-7 rounded-full p-0 c-${h}`} style={{ border: it.hue === h ? '2px solid var(--tx)' : '1px solid var(--bd)' }} onClick={() => updateVision(it.id, { hue: h })} aria-label={`Colour ${h}`} aria-pressed={it.hue === h} />)}</div></div>}
        </div>
        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={it.achieved} onChange={(e) => { updateVision(it.id, { achieved: e.target.checked }); if (e.target.checked) toastUndo('Marked as achieved'); }} aria-label="Achieved" /><span>Achieved <span className="faint">(it stays on the board with a tick)</span></span></label>
      </div>
    </Modal>
  );
}
function WordsSheet({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState(''), [hue, setHue] = useState<string>('lav');
  const add = () => { if (addVisionWords(t, hue)) onClose(); };
  return (
    <Modal title="Add words" onClose={onClose} w={460} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!t.trim()} onClick={add}>Add to the board</button></>}>
      <div className="p-4 flex flex-col gap-3.5">
        <label className="flex flex-col"><span className="lbl">A word, a number or a short line</span><input className="inp mt-1.5" value={t} maxLength={120} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} aria-label="Words for the board" /></label>
        <div><div className="lbl mb-1.5">Colour</div><div className="flex gap-1.5">{VISION_HUES.map((h) => <button key={h} className={`w-8 h-8 rounded-full p-0 c-${h}`} style={{ border: hue === h ? '2px solid var(--tx)' : '1px solid var(--bd)' }} onClick={() => setHue(h)} aria-label={`Colour ${h}`} aria-pressed={hue === h} />)}</div></div>
      </div>
    </Modal>
  );
}

/** The wall on its own, edge to edge on black. Escape or the close button leaves. */
function FullScreen({ items, line, onClose }: { items: VisionItem[]; line: string; onClose: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', k, true);
    const node = el.current; try { void node?.requestFullscreen?.().catch(() => {}); } catch { /* not available: the overlay still covers the app */ }
    const fs = () => { if (!document.fullscreenElement && node && node.dataset.was === '1') onClose(); else if (document.fullscreenElement && node) node.dataset.was = '1'; }; document.addEventListener('fullscreenchange', fs);
    return () => { window.removeEventListener('keydown', k, true); document.removeEventListener('fullscreenchange', fs); try { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); } catch { /* ignore */ } };
  }, [onClose]);
  return createPortal(
    <div ref={el} className="fixed inset-0 z-[80] overflow-y-auto no-print" style={{ background: '#000', color: '#fff' }} role="dialog" aria-label="Vision board, full screen" data-vision-full>
      <div className="flex items-start gap-4 px-[2.2vw] pt-[2.2vw] pb-[1.4vw]">
        <div className="flex-1 min-w-0 text-[clamp(1.3rem,2.2vw,2.6rem)] font-semibold tracking-tight leading-tight">{line}</div>
        <button onClick={onClose} aria-label="Close full screen" className="w-10 h-10 rounded-full border-0 flex items-center justify-center flex-none" style={{ background: 'rgba(255,255,255,.14)', color: '#fff' }}><Icon n="x" s={18} /></button>
      </div>
      <div className="px-[2.2vw] pb-[2.2vw]"><Wall items={items} bare gap={8} /></div>
    </div>, document.body);
}

/** Today: one picture from the board, a different one each day. */
export function VisionToday() {
  useDB(); usePhotos('vision'); const it = visionOfDay();
  if (!it) return null;
  return <VisionTodayTile it={it} />;
}
function VisionTodayTile({ it }: { it: VisionItem }) {
  const pic = usePicture(it.id), g = goalOf(it), p = g ? goalProgress(g) : null;
  return (
    <button className="relative block w-full p-0 border-0 overflow-hidden rounded-xl bg-bg2 text-left" style={{ aspectRatio: '16 / 10' }} onClick={() => nav('/goals/vision')} aria-label="Open the vision board" data-vision-today>
      {pic.src && <img src={pic.src} alt={it.text || ''} className="w-full h-full object-cover block" style={{ filter: pic.sharp ? undefined : 'blur(12px)' }} />}
      {(it.text || g) && <span className="absolute left-0 right-0 bottom-0 px-3.5 pb-3 pt-9 text-white block" style={{ background: 'linear-gradient(transparent, rgba(0,0,0,.62))' }}>{it.text && <span className="font-medium block leading-snug">{it.text}</span>}{g && <span className="text-[.8rem] opacity-80 block trunc">{g.title}{p?.ratio != null ? ` · ${Math.round(p.ratio * 100)}%` : ''}</span>}</span>}
    </button>
  );
}
