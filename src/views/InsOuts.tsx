// Ins and outs: two plain lists for a year. What is coming in, what is going out.
// Each line is a small record (a note of kind 'in-out'), so lines sync, undo and survive like everything else.
import { useState } from 'react';
import { action, create, list, remove, toast, toastUndo, update, useDB } from '../lib/store';
import { today } from '../lib/dates';
import type { Rec } from '../lib/schema';
import { Icon, Menu, MenuItem } from '../ui/kit';

type Side = 'in' | 'out';
const KIND = 'in-out';
export const insOuts = (year: number, side: Side): Rec[] => list('notes').filter((n) => n.kind === KIND && n.year === year && n.side === side).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));
const other = (s: Side): Side => (s === 'in' ? 'out' : 'in');
/** Put a line at a position in a list (same or other side) and renumber that list. */
function place(id: string, year: number, side: Side, index: number) {
  action('Moved', () => { const rows = insOuts(year, side).filter((r) => r.id !== id).map((r) => r.id); rows.splice(Math.max(0, Math.min(index, rows.length)), 0, id); rows.forEach((rid, i) => update('notes', rid, rid === id ? { side, order: i } : { order: i }, { silent: true })); });
}
export function addLines(year: number, side: Side, text: string): number {
  const lines = text.split(/\n+/).map((l) => l.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, '').trim()).filter(Boolean); if (!lines.length) return 0;
  action(lines.length === 1 ? 'Added' : `Added ${lines.length} lines`, () => { let n = insOuts(year, side).length; for (const title of lines) create('notes', { title: title.slice(0, 160), kind: KIND, side, year, order: n++ }, { silent: true }); });
  return lines.length;
}

export function InsOuts() {
  useDB(); const thisYear = +today().slice(0, 4), [year, setYear] = useState(thisYear), [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);
  const ins = insOuts(year, 'in'), outs = insOuts(year, 'out');
  const years = [...new Set<number>([thisYear, ...list('notes').filter((n) => n.kind === KIND && typeof n.year === 'number').map((n) => n.year as number)])].sort();
  const copy = async () => { const t = `IN ${year}\n${ins.map((r) => '• ' + r.title).join('\n')}\n\nOUT ${year}\n${outs.map((r) => '• ' + r.title).join('\n')}`; try { await navigator.clipboard.writeText(t); toast('Copied both lists'); } catch { toast('Could not copy on this device', { kind: 'err' }); } };
  const drop = (side: Side, index: number) => { if (drag) place(drag, year, side, index); setDrag(null); setOver(null); };

  const column = (side: Side, rows: Rec[]) => {
    const hue = side === 'in' ? 'sage' : 'pink';
    return (
      <div className={`card flex flex-col ${over === side ? 'outline outline-2 outline-[var(--lav-s)]' : ''}`} onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(side); } }} onDragLeave={() => setOver((o) => (o === side ? null : o))} onDrop={(e) => { e.preventDefault(); drop(side, rows.length); }}>
        <div className="px-5 pt-5 pb-3 flex items-baseline gap-3 rounded-t-[9px]" style={{ background: `var(--${hue})` }}>
          <h2 className="!text-[2.1rem] !font-semibold tracking-tight leading-none" style={{ color: `var(--${hue}-t)` }}>{side === 'in' ? 'In' : 'Out'}</h2>
          <span className="num" style={{ color: `var(--${hue}-t)`, opacity: .75 }}>{rows.length || ''}</span>
        </div>
        <ol className="list-none m-0 p-0 flex-1" aria-label={side === 'in' ? `In for ${year}` : `Out for ${year}`}>
          {rows.map((r, i) => (
            <li key={r.id} draggable onDragStart={(e) => { setDrag(r.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.title || ''); }} onDragEnd={() => { setDrag(null); setOver(null); }}
              onDragOver={(e) => { if (drag && drag !== r.id) { e.preventDefault(); e.stopPropagation(); setOver(r.id); } }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); drop(side, i); }}
              className={`group flex items-center gap-2 pl-5 pr-2 min-h-[46px] border-t border-bd2 ${over === r.id ? 'shadow-[inset_0_2px_0_var(--lav-s)]' : ''} ${drag === r.id ? 'opacity-40' : ''}`}>
              <span className="w-1.5 h-1.5 rounded-full flex-none" style={{ background: `var(--${hue}-s)` }} />
              <input className="inp bare flex-1 !text-[1.05rem] !h-9 font-medium" defaultValue={r.title} key={r.id + r.title} aria-label={`${side === 'in' ? 'In' : 'Out'}: ${r.title}`}
                onBlur={(e) => { const v = e.target.value.trim(); if (!v) { e.target.value = r.title; return; } if (v !== r.title) update('notes', r.id, { title: v.slice(0, 160) }, { label: 'Edited' }); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <Menu button={<button className="btn ghost icon sm max-md:!w-11 max-md:!h-11" aria-label={`Options for ${r.title}`}><Icon n="more" /></button>}>{(close) => <>
                <MenuItem icon="up" onClick={() => { close(); place(r.id, year, side, i - 1); }}>Move up</MenuItem>
                <MenuItem icon="down" onClick={() => { close(); place(r.id, year, side, i + 1); }}>Move down</MenuItem>
                <MenuItem icon="arrow" onClick={() => { close(); place(r.id, year, other(side), insOuts(year, other(side)).length); }}>Move to {side === 'in' ? 'Out' : 'In'}</MenuItem>
                <MenuItem icon="trash" danger onClick={() => { close(); remove('notes', r.id); toastUndo('Removed'); }}>Remove</MenuItem>
              </>}</Menu>
            </li>
          ))}
        </ol>
        <Adder side={side} year={year} empty={rows.length === 0} />
      </div>
    );
  };
  return (
    <div className="max-w-[1200px]">
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <button className="btn ghost icon sm" onClick={() => setYear(year - 1)} disabled={year <= Math.min(...years)} aria-label="Previous year"><Icon n="left" /></button>
        <div className="font-semibold text-[1.15rem] num">{year}</div>
        <button className="btn ghost icon sm" onClick={() => setYear(year + 1)} disabled={year >= thisYear + 1} aria-label="Next year"><Icon n="right" /></button>
        <span className="muted max-sm:hidden">What you are bringing in, and what you are leaving behind.</span>
        {(ins.length > 0 || outs.length > 0) && <button className="btn sm ml-auto" onClick={copy}><Icon n="copy" s={13} />Copy both lists</button>}
      </div>
      <div className="grid gap-4 md:grid-cols-2 items-start">{column('in', ins)}{column('out', outs)}</div>
      <div className="faint text-[.82rem] mt-3">Press Enter to add a line. Paste several lines to add them all. Drag a line to reorder it or to move it across; on a phone use the ⋯ menu.</div>
    </div>
  );
}
function Adder({ side, year, empty }: { side: Side; year: number; empty: boolean }) {
  const [v, setV] = useState('');
  const add = (text: string) => { if (addLines(year, side, text)) setV(''); };
  return (
    <div className="flex items-center gap-2 pl-5 pr-3 h-[52px] border-t border-bd2 bg-bg2 rounded-b-[9px]">
      <Icon n="plus" s={15} className="faint flex-none" />
      <input className="flex-1 bg-transparent outline-none h-9 min-w-0" value={v} onChange={(e) => setV(e.target.value)} placeholder={side === 'in' ? (empty ? 'What is in for ' + year + '?' : 'Add another in') : empty ? 'What is out for ' + year + '?' : 'Add another out'} aria-label={side === 'in' ? 'Add to In' : 'Add to Out'}
        onKeyDown={(e) => { if (e.key === 'Enter') add(v); }} onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/\n/.test(t)) { e.preventDefault(); add(t); } }} />
    </div>
  );
}
