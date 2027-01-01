import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { fmtDur } from '../lib/dates';

// ── icons (24px outline set, drawn for this app) ────────────────────────────
const I: Record<string, string> = {
  today: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', tasks: 'M4 4h16v16H4zM8 12l3 3 5-6', inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
  goals: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01', crm: 'M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-1a4 4 0 0 0-3-3.8M15.5 4.2a3.5 3.5 0 0 1 0 6.6',
  clients: 'M3 8h18v12H3zM8 8V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3M3 13h18', projects: 'M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', finance: 'M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.300-4.500 3 2 3 4.500 3 4.500 1.500 4.500 3.500-2 3-4.500 3-4.500-1.300-4.500-3',
  ai: 'M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 15l.8 2.200L22 18l-2.200.8L19 21l-.8-2.200L16 18l2.200-.8z', fitness: 'M3 12h4l3-8 4 16 3-8h4', notes: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5', personal: 'M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z',
  reviews: 'M8 4h8v3H8zM6 5H5v16h14V5h-1M9 12h6M9 16h4', settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-2-3.500-2 .7-1.700-1V5h-4v2.200l-1.700 1-2-.7L5.600 11l2 1v0l-2 1 2 3.500 2-.7 1.700 1V19h4v-2.200l1.700-1 2 .7 2-3.500z', plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7',
  panelL: 'M3 4h18v16H3zM9 4v16', panelR: 'M3 4h18v16H3zM15 4v16', more: 'M5 12h.01M12 12h.01M19 12h.01', star: 'M12 3l2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8z', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  drop: 'M12 3.500c3.200 3.700 5.500 6.700 5.500 9.800a5.500 5.500 0 0 1-11 0c0-3.100 2.300-6.100 5.500-9.800z', play: 'M7 4l13 8-13 8z', pause: 'M7 4v16M17 4v16', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', link: 'M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', download: 'M12 4v12M7 11l5 5 5-5M4 20h16', upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  flag: 'M5 21V4h11l-2 4 2 4H5', filter: 'M3 5h18l-7 8v6l-4-2v-4z', grip: 'M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01', check: 'M5 12l5 5 9-10', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  cloud: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.500 4.300 4.300 0 0 1 17.500 18z', cloudOff: 'M3 3l18 18M7 18a4 4 0 0 1-1-7.800M9.500 5.600A6 6 0 0 1 18 9.500a4.300 4.300 0 0 1 2.300 7.400', refresh: 'M20 11a8 8 0 0 0-14.500-4M4 5v3h3M4 13a8 8 0 0 0 14.500 4M20 19v-3h-3',
  arrow: 'M5 12h14M13 6l6 6-6 6', undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12h-2', ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  board: 'M4 4h5v16H4zM10.500 4h5v10h-5zM17 4h3v7h-3z', table: 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0', pin: 'M9 3h6l-1 6 3 3H7l3-3zM12 12v9', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  repeat: 'M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4', timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4M9 2h6', phone: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z', mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  map: 'M12 21s-6-5.500-6-10a6 6 0 0 1 12 0c0 4.500-6 10-6 10zM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', trend: 'M3 17l6-6 4 4 8-8M15 7h6v6', focus: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', menu: 'M4 7h16M4 12h16M4 17h16', image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M8.500 9.500h.01',
  cycle: 'M12 5a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zM12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', moonStar: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z', wand: 'M4 20L15 9M13 7l2 2M17 3v3M21 7h-3M19 12v2M9 3v2', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.500h.01', lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
};
export function Icon({ n, s = 16, className = '', fill }: { n: string; s?: number; className?: string; fill?: boolean }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={'flex-none ' + className} aria-hidden="true"><path d={I[n] || I.info} /></svg>;
}

// ── hooks ───────────────────────────────────────────────────────────────────
export function useMedia(q: string) {
  const [m, set] = useState(() => (typeof matchMedia === 'undefined' ? false : matchMedia(q).matches));
  useEffect(() => { const mq = matchMedia(q), f = () => set(mq.matches); f(); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, [q]);
  return m;
}
export const useMobile = () => useMedia('(max-width: 767px)');
export function useTick(ms = 30000) { const [, s] = useState(0); useEffect(() => { const t = setInterval(() => s((x) => x + 1), ms); return () => clearInterval(t); }, [ms]); }
/** Editable text that commits on blur / Enter rather than every keystroke (keeps undo and sync tidy). */
export function useDraft<T>(value: T, commit: (v: T) => void) {
  const [v, setV] = useState(value), dirty = useRef(false), latest = useRef(v), cm = useRef(commit); cm.current = commit; latest.current = v;
  useEffect(() => { if (!dirty.current) setV(value); }, [value]);
  useEffect(() => () => { if (dirty.current) cm.current(latest.current); }, []);
  return { value: v, onChange: (x: T) => { dirty.current = true; setV(x); }, flush: () => { if (dirty.current) { dirty.current = false; cm.current(latest.current); } } };
}
export function useOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void, on = true) {
  useEffect(() => { if (!on) return; const h = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) fn(); }; document.addEventListener('pointerdown', h, true); return () => document.removeEventListener('pointerdown', h, true); }, [on]);
}

// ── primitives ──────────────────────────────────────────────────────────────
export const Check = ({ on, onChange, round, label }: { on: boolean; onChange: (v: boolean) => void; round?: boolean; label?: string }) => (
  <button type="button" role="checkbox" aria-checked={on} aria-label={label || (on ? 'Mark not done' : 'Mark done')} className={`chk ${round ? 'round' : ''} ${on ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); onChange(!on); }}>{on && <Icon n="check" s={12} />}</button>
);
export const Pill = ({ hue, children, title }: { hue?: string; children: ReactNode; title?: string }) => <span className={`pill c-${hue || 'grey'}`} title={title}>{children}</span>;
export function Seg<T extends string>({ value, onChange, opts, label }: { value: T; onChange: (v: T) => void; opts: (readonly [T, string, string?] | T)[]; label?: string }) {
  return <div className="seg" role="tablist" aria-label={label}>{opts.map((o) => { const [v, l, ic] = typeof o === 'string' ? [o, o[0].toUpperCase() + o.slice(1), undefined] : o; return <button key={v} role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v as T)}>{ic && <Icon n={ic} s={14} />}{l}</button>; })}</div>;
}
export const Progress = ({ v, hue }: { v: number | null; hue?: string }) => <div className="bar" role="progressbar" aria-valuenow={Math.round((v || 0) * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.round(Math.max(0, Math.min(1, v || 0)) * 100)}%`, background: hue ? `var(--${hue}-s)` : undefined }} /></div>;
export const Empty = ({ icon = 'inbox', title, body, children }: { icon?: string; title: string; body?: string; children?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center text-center py-10 px-6 gap-2"><div className="w-10 h-10 rounded-[10px] bg-bg2 border border-bd flex items-center justify-center text-tx2"><Icon n={icon} s={18} /></div><div className="font-medium mt-1">{title}</div>{body && <div className="muted max-w-[42ch]">{body}</div>}{children && <div className="mt-2 flex gap-2 flex-wrap justify-center">{children}</div>}</div>
);
export const Stat = ({ label, value, sub, onClick, tone }: { label: string; value: ReactNode; sub?: ReactNode; onClick?: () => void; tone?: 'red' | 'green' }) => (
  <button type="button" disabled={!onClick} onClick={onClick} className={`text-left px-4 py-3 min-w-0 ${onClick ? 'row-h' : 'cursor-default'}`}><div className="lbl trunc">{label}</div><div className={`text-[1.4rem] font-semibold tracking-tight num leading-tight mt-0.5 ${tone === 'red' ? 'text-red' : ''}`}>{value}</div>{sub != null && <div className="muted text-[.85rem] trunc">{sub}</div>}</button>
);
export function Menu({ button, children, align = 'right' }: { button: ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null); useOutside(ref, () => setOpen(false), open);
  return <div className="relative inline-flex" ref={ref}><span onClick={() => setOpen((o) => !o)}>{button}</span>{open && <div className={`absolute z-40 top-full mt-1 ${align === 'right' ? 'right-0' : 'left-0'} min-w-[190px] card p-1 fade-in`} style={{ boxShadow: 'var(--shadow)' }} role="menu">{children(() => setOpen(false))}</div>}</div>;
}
export const MenuItem = ({ icon, children, onClick, danger }: { icon?: string; children: ReactNode; onClick: () => void; danger?: boolean }) => <button role="menuitem" className={`w-full flex items-center gap-2 px-2.5 h-8 rounded-md row-h text-left border-0 bg-transparent ${danger ? 'text-red' : ''}`} onClick={onClick}>{icon && <Icon n={icon} s={15} />}<span className="trunc">{children}</span></button>;

/** Dialog on desktop, bottom sheet on phones. Closes on Escape and backdrop. */
export function Modal({ title, onClose, children, footer, w = 520, full }: { title?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; w?: number; full?: boolean }) {
  const mob = useMobile(), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onClose]);
  useLayoutEffect(() => { const el = ref.current?.querySelector<HTMLElement>('[autofocus],input,textarea,select,button.pri'); el?.focus(); }, []);
  // Drawn at the top of the page, outside whatever scrolling area opened it, so nothing (the phone nav bar included) can sit on top of it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex no-print" style={{ background: 'rgba(15,15,20,.32)', alignItems: mob ? 'flex-end' : 'flex-start', justifyContent: 'center', paddingTop: mob ? 0 : '10vh' }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" className={`bg-bg flex flex-col ${mob ? 'w-full rounded-t-2xl sheet-in' : 'rounded-xl fade-in border border-bd'}`} style={{ width: mob ? '100%' : w, maxWidth: '100vw', maxHeight: mob ? (full ? '100dvh' : '88dvh') : '80vh', height: mob && full ? '100dvh' : undefined, boxShadow: 'var(--shadow)', paddingBottom: mob ? 'var(--sab)' : 0, paddingTop: mob && full ? 'var(--sat)' : 0 }}>
        {title != null && <div className="flex items-center gap-2 px-4 h-12 border-b border-bd flex-none"><div className="font-semibold trunc flex-1">{title}</div><button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><Icon n="x" /></button></div>}
        <div className="scroll flex-1 min-h-0">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-bd flex-none">{footer}</div>}
      </div>
    </div>, document.body);
}

// ── small charts (SVG; no chart library) ────────────────────────────────────
export function Bars({ data, h = 120, fmt = (n: number) => String(Math.round(n)), hues = ['lav-s', 'grey-s'], stacked }: { data: { label: string; v: number[]; title?: string }[]; h?: number; fmt?: (n: number) => string; hues?: string[]; stacked?: boolean }) {
  const max = Math.max(1, ...data.map((d) => (stacked ? d.v.reduce((a, b) => a + b, 0) : Math.max(...d.v)))), n = data.length, series = data[0]?.v.length || 1;
  return (
    <div className="w-full"><div className="flex items-end gap-[3%] w-full" style={{ height: h }} role="img" aria-label="Bar chart">
      {data.map((d, i) => <div key={i} className="flex-1 flex items-end justify-center gap-[2px] h-full min-w-0 relative group" title={d.title || `${d.label}: ${d.v.map(fmt).join(' / ')}`}>
        {stacked ? <div className="w-full max-w-[34px] flex flex-col-reverse rounded-[3px] overflow-hidden" style={{ height: `${(d.v.reduce((a, b) => a + b, 0) / max) * 100}%`, minHeight: d.v.some(Boolean) ? 2 : 0 }}>{d.v.map((x, j) => <div key={j} style={{ flex: x, background: `var(--${hues[j % hues.length]})` }} />)}</div>
          : d.v.map((x, j) => <div key={j} className="rounded-t-[3px]" style={{ width: `${Math.min(34, 80 / series)}%`, maxWidth: 34, height: `${(x / max) * 100}%`, minHeight: x ? 2 : 0, background: `var(--${hues[j % hues.length]})` }} />)}
      </div>)}
    </div><div className="flex gap-[3%] mt-1.5">{data.map((d, i) => <div key={i} className="flex-1 text-center text-[.74rem] muted trunc">{n > 16 && i % 2 ? '' : d.label}</div>)}</div></div>
  );
}
export const Legend = ({ items }: { items: [string, string][] }) => <div className="flex gap-3 flex-wrap">{items.map(([l, hue]) => <span key={l} className="inline-flex items-center gap-1.5 text-[.85rem] muted"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: `var(--${hue})` }} />{l}</span>)}</div>;
export function Funnel({ rows }: { rows: { label: string; n: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return <div className="flex flex-col gap-1">{rows.map((r) => <div key={r.label} className="flex items-center gap-2"><div className="w-[38%] trunc text-[.9rem]">{r.label}</div><div className="flex-1 h-5 bg-bg2 rounded-[4px] overflow-hidden"><div className="h-full rounded-[4px]" style={{ width: `${(r.n / max) * 100}%`, background: 'var(--yel-s)', minWidth: r.n ? 3 : 0 }} /></div><div className="w-16 text-right num text-[.9rem]">{r.n}{r.sub && <span className="muted"> {r.sub}</span>}</div></div>)}</div>;
}

// ── duration input: accepts "90", "1h 30m", "1.5h", "45m" ───────────────────
export function parseDur(s: string): number | null {
  const t = s.trim().toLowerCase(); if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(+t);
  const h = /(\d+(?:\.\d+)?)\s*h/.exec(t), m = /(\d+)\s*m/.exec(t);
  if (!h && !m) return null;
  return Math.round((h ? +h[1] * 60 : 0) + (m ? +m[1] : 0));
}
export function DurInput({ value, onChange, className = 'inp', placeholder = 'e.g. 45m or 1h 30m' }: { value?: number | null; onChange: (v: number | null) => void; className?: string; placeholder?: string }) {
  const d = useDraft(value ? fmtDur(value) : '', (s) => onChange(parseDur(s)));
  return <input className={className} value={d.value} placeholder={placeholder} inputMode="text" onChange={(e) => d.onChange(e.target.value)} onBlur={d.flush} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}
export const Section = ({ title, right, children, className = '' }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={className}><div className="flex items-center gap-2 mb-2 min-h-[28px]"><h2 className="trunc">{title}</h2><div className="ml-auto flex items-center gap-1.5">{right}</div></div>{children}</section>
);
