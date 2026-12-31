import { useMemo, useState } from 'react';
import { action, create, get, list, nav, openRec, setApp, settings, setUI, toast, toastUndo, update, useApp, useDB, useUI } from '../lib/store';
import { addDays, fmtAgo, fmtDate, isoDay, monthStart, addMonths, monthEnd, today, weekStart, MON } from '../lib/dates';
import type { Rec } from '../lib/schema';
import { convertProspect, isOpenStage, money, num, scoreProspect, sum, by, measured, type ConvertOpts } from '../lib/logic';
import { PROSPECT_TEMPLATE, download, pickFile, readProspects } from '../lib/io';
import { CRM_APP_URL, crmLive, loadCRM, prospectIds, syncState, useSync } from '../lib/sync';
import { Bars, Check, Empty, Funnel, Icon, Menu, MenuItem, Modal, Pill, Seg, Stat, useMobile } from '../ui/kit';
import { Page, dragData, readDrag } from '../ui/parts';
import { extras } from '../ui/shell';

const HEAD = ['yel', 'peach', 'sage', 'blue', 'lav', 'teal', 'pink', 'grey'];
const PRI: Record<string, string> = { high: 'pink', medium: 'yel', low: 'grey' };
export const useStages = (pipe: string) => { const s = useSync(); return s.crm === 'live' && s.crmStages?.[pipe] ? s.crmStages[pipe] : settings().stages; };
function setFollowUp(p: Rec, days: number) { update('prospects', p.id, { nextFollowUp: addDays(today(), days) }, { label: 'Follow-up set' }); toastUndo(`Follow-up set for ${fmtDate(addDays(today(), days), 'short')}`); }
export function newProspect(name = '', extra: Partial<Rec> = {}) {
  const live = crmLive(), pipe = extra.pipeline || 'email';
  if (live && !name) { setApp({ capture: { type: 'prospect', text: '' } }); return null; } // the live CRM needs a name to build its id
  const p = create('prospects', { ...(live ? prospectIds(name, pipe) : {}), name, pipeline: pipe, source: 'Added in LIFE', ...extra, stage: extra.stage || (live ? syncState().crmStages?.[pipe]?.[0] : settings().stages[0]) }); openRec('prospects', p.id); return p;
}

extras.prospects = ({ rec }) => {
  const sync = useSync(), sc = scoreProspect(rec), [conv, setConv] = useState(false), [note, setNote] = useState(''), [showScore, setShowScore] = useState(false), comms: any[] = rec.comms || [];
  return (
    <div className="mb-2">
      <div className="flex flex-wrap gap-1.5 mb-2">
        {rec.email && <a className="btn sm" href={`mailto:${rec.email}`}><Icon n="mail" s={13} />Email</a>}{rec.phone && <a className="btn sm" href={`tel:${String(rec.phone).replace(/\s/g, '')}`}><Icon n="phone" s={13} />Call</a>}
        {rec.website && /^https?:\/\//.test(rec.website) && <a className="btn sm" href={rec.website} target="_blank" rel="noreferrer noopener"><Icon n="ext" s={13} />Site</a>}
        {rec.mockupUrl && /^https?:\/\//.test(rec.mockupUrl) && <a className="btn sm" href={rec.mockupUrl} target="_blank" rel="noreferrer noopener"><Icon n="image" s={13} />Mockup</a>}
        {sync.crm === 'live' && CRM_APP_URL && <a className="btn sm" href={CRM_APP_URL} target="_blank" rel="noreferrer noopener">Open TSE CRM</a>}
      </div>
      <div className="card p-3 mb-2">
        <div className="flex items-center gap-2"><span className="lbl">Follow up</span>{[['Tomorrow', 1], ['3 days', 3], ['1 week', 7], ['2 weeks', 14]].map(([l, n]) => <button key={l} className="btn sm" onClick={() => setFollowUp(rec, n as number)}>{l}</button>)}</div>
        <div className="flex items-center gap-2 mt-2.5"><button className="flex items-center gap-2 border-0 bg-transparent p-0" onClick={() => setShowScore(!showScore)} aria-expanded={showScore}><span className="lbl">Lead score</span><b className="num">{sc.score}</b><span className="muted num">/ {sc.max}</span><Icon n={showScore ? 'down' : 'right'} s={12} className="faint" /></button>{rec.lastContact && <span className="muted text-[.85rem] ml-auto">Last contact {fmtAgo(rec.lastContact.length > 10 ? rec.lastContact : rec.lastContact + 'T04:00:00Z')}</span>}</div>
        {showScore && <div className="mt-2 text-[.9rem]">{sc.parts.map((p) => <div key={p.id} className="flex items-center gap-2 py-0.5"><Icon n={p.hit ? 'check' : 'x'} s={13} className={p.hit ? 'text-green' : 'faint'} /><span className={`flex-1 ${p.hit ? '' : 'muted'}`}>{p.label}</span><span className="num muted">{p.hit ? '+' + p.points : 0}</span></div>)}<a className="faint underline text-[.82rem]" href="#/settings?tab=crm">Change the scoring rules</a></div>}
      </div>
      {isOpenStage(rec.stage) || /^won$/i.test(rec.stage || '') ? <button className="btn sm pri mb-2" onClick={() => setConv(true)}><Icon n="arrow" s={13} />Convert to client</button> : null}
      {sync.crm === 'live' ? <div className="faint text-[.82rem] mb-1">Live record. Edits save to the TSE CRM, where the full email history, tracking and documents live.</div>
        : <div className="mb-1"><div className="cap mb-1">Communication history</div>{comms.slice().reverse().map((c, i) => <div key={i} className="flex gap-2 py-1 text-[.92rem]"><span className="muted num w-14 flex-none">{fmtDate(c.at, 'dm')}</span><span>{c.note}</span></div>)}
          <div className="flex gap-1.5 mt-1"><input className="inp" placeholder="Log a call, email or note" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) { update('prospects', rec.id, { comms: [...comms, { at: today(), note: note.trim() }], lastContact: today() }, { label: 'Logged contact' }); setNote(''); } }} /></div></div>}
      {conv && <ConvertDialog p={rec} onClose={() => setConv(false)} />}
    </div>);
};

function ConvertDialog({ p, onClose }: { p: Rec; onClose: () => void }) {
  const [o, setO] = useState<ConvertOpts>({ client: true, onboarding: true, deliverables: true, invoices: true, retainer: num(p.mrr), billing: 'monthly', service: p.pipeline === 'web' ? 'website development' : 'email marketing', markWon: !/^won$/i.test(p.stage || '') });
  const existing = list('clients').find((c) => c.crmOppId === p.id), row = (k: keyof ConvertOpts, l: string, sub: string) => <label className="flex items-start gap-2.5 py-2 cursor-pointer"><span className="mt-0.5"><Check on={!!o[k]} onChange={(v) => setO({ ...o, [k]: v })} label={l} /></span><span><span className="font-medium">{l}</span><span className="block muted text-[.9rem]">{sub}</span></span></label>;
  return (
    <Modal title={`Convert ${p.name} to a client`} onClose={onClose} w={520} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" onClick={() => { const c = convertProspect(p, o); onClose(); toastUndo(existing ? 'Client updated' : 'Client created'); nav('/clients/' + c.id); }}>Convert</button></>}>
      <div className="p-4">
        <p className="muted mb-2">{existing ? 'A client record already exists for this prospect; it will be reused.' : 'Business and contact details carry across. Nothing is typed twice, and the prospect history stays in the CRM.'}</p>
        <div className="grid grid-cols-2 gap-2 mb-2"><label><span className="lbl">Service</span><select className="inp mt-1" value={o.service} onChange={(e) => setO({ ...o, service: e.target.value })}>{['email marketing', 'website development', 'social media management', 'marketing automation', 'CRM implementation'].map((s) => <option key={s}>{s}</option>)}</select></label>
          <label><span className="lbl">Retainer, ex GST</span><input className="inp mt-1" type="number" inputMode="decimal" value={o.retainer || ''} onChange={(e) => setO({ ...o, retainer: +e.target.value })} /></label>
          <label><span className="lbl">Billing</span><select className="inp mt-1" value={o.billing} onChange={(e) => setO({ ...o, billing: e.target.value })}>{['weekly', 'fortnightly', 'monthly', 'quarterly', 'annual', 'per project'].map((s) => <option key={s}>{s}</option>)}</select></label></div>
        <div className="divide-y divide-bd2">{row('onboarding', 'Create an onboarding project', 'Six-step checklist as tasks; the first lands on today.')}{row('deliverables', 'Set up a recurring deliverable', 'A monthly item in the client calendar that renews itself when completed.')}{row('invoices', 'Create a retainer record and invoice reminder', 'A draft invoice now and a new draft each billing period.')}{row('markWon', 'Mark as Won in the pipeline', crmLive() ? 'Writes the stage change to the TSE CRM.' : 'Moves the prospect to Won.')}</div>
      </div>
    </Modal>
  );
}
function Card({ p }: { p: Rec }) {
  const d = today(), late = p.nextFollowUp && p.nextFollowUp <= d && isOpenStage(p.stage);
  return <div draggable onDragStart={(e) => dragData(e, 'prospects', p.id)} onClick={() => openRec('prospects', p.id)} className="card p-2.5 cursor-pointer hover:border-[var(--tx3)] transition-colors">
    <div className="flex items-start gap-1.5"><span className="font-medium leading-snug flex-1 min-w-0 break-words">{p.name}</span>{p.hot && <span title="Engaging with your showcase" className="text-amber"><Icon n="bolt" s={13} fill /></span>}{p.demo && <span className="demo-dot mt-1.5" />}</div>
    {(p.contactName || p.location) && <div className="muted text-[.85rem] trunc">{[p.contactName, p.location].filter(Boolean).join(' · ')}</div>}
    <div className="flex items-center gap-1.5 flex-wrap mt-2">{p.priority && <Pill hue={PRI[p.priority]}><Icon n="flag" s={11} />{p.priority}</Pill>}{num(p.mrr) > 0 && <span className="pill" style={{ background: 'transparent', border: '1px solid var(--bd)' }}>{money(p.mrr)}/mo</span>}{p.nextFollowUp && isOpenStage(p.stage) && <span className={`pill ${late ? '!text-red' : ''}`} style={{ background: 'transparent', border: '1px solid var(--bd)' }}><Icon n="calendar" s={11} />{fmtDate(p.nextFollowUp, 'rel')}</span>}{p.onHold && <Pill>on hold</Pill>}</div></div>;
}

export default function CRM() {
  useDB(); const ui = useUI(), app = useApp(), mob = useMobile(), sync = useSync(), d = today();
  const view = app.path.split('/')[2] || (mob ? 'followups' : ui.crmView), pipe = sync.crm === 'live' ? ui.crmPipe : 'all', stages = useStages(ui.crmPipe);
  const [q, setQ] = useState(''), [more, setMore] = useState<Record<string, boolean>>({}), [sort, setSort] = useState<[string, 1 | -1]>(['nextFollowUp', 1]), [imp, setImp] = useState<ReturnType<typeof readProspects> | null>(null);
  const all = list('prospects'), pros = useMemo(() => all.filter((p) => (pipe === 'all' || (p.pipeline || 'email') === pipe) && (!q || `${p.name} ${p.contactName} ${p.location} ${p.industry} ${p.email}`.toLowerCase().includes(q.toLowerCase()))), [all, pipe, q]);
  const go = (v: string) => { setUI({ crmView: v }); nav('/crm/' + v); };
  const cols = useMemo(() => { const known = new Set(stages), extra = [...new Set(pros.map((p) => p.stage).filter((s) => s && !known.has(s)))]; return [...stages, ...extra]; }, [stages, pros]);
  const due = pros.filter((p) => p.nextFollowUp && isOpenStage(p.stage) && !p.onHold).sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp));
  const doImport = async () => { const f = await pickFile('.csv,.json,text/csv,application/json'); if (f) setImp(readProspects(f.text, f.name)); };

  const board = <div className="flex gap-3 h-full overflow-x-auto pb-3 px-6 max-md:px-4">{cols.map((s, i) => { const ps = pros.filter((p) => p.stage === s).sort((a, b) => (a.nextFollowUp || '9').localeCompare(b.nextFollowUp || '9')), shown = more[s] ? ps : ps.slice(0, 25); return (
    <div key={s} className="w-[272px] 2xl:w-[292px] flex-none flex flex-col rounded-[10px] bg-bg2 border border-bd min-h-0" onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drop-on'); }} onDragLeave={(e) => e.currentTarget.classList.remove('drop-on')} onDrop={(e) => { e.currentTarget.classList.remove('drop-on'); const x = readDrag(e); const p = x && get('prospects', x.id); if (p && p.stage !== s) { update('prospects', p.id, { stage: s, stageChangedAt: new Date().toISOString() }, { label: 'Moved to ' + s }); toastUndo(`${p.name} moved to ${s}`); } }}>
      <div className={`c-${/won/i.test(s) ? 'sage' : /lost/i.test(s) ? 'grey' : HEAD[i % 6]} px-3 h-8 flex items-center rounded-t-[9px] font-medium flex-none`}><span className="trunc">{s}</span><span className="ml-auto num opacity-70 pl-2">{ps.length}</span></div>
      <div className="scroll flex-1 p-2 flex flex-col gap-1.5">{shown.map((p) => <Card key={p.id} p={p} />)}{ps.length > shown.length && <button className="btn ghost sm" onClick={() => setMore({ ...more, [s]: true })}>Show all {ps.length}</button>}{!ps.length && <div className="faint text-center py-5 text-[.88rem]">Drop here</div>}
        {i === 0 && <button className="btn ghost sm justify-start" onClick={() => newProspect('', { stage: s, pipeline: ui.crmPipe })}><Icon n="plus" s={13} />Add prospect</button>}</div></div>); })}</div>;

  const TH = ({ k, l, r }: { k: string; l: string; r?: boolean }) => <th className={`cursor-pointer select-none ${r ? '!text-right' : ''}`} onClick={() => setSort([k, sort[0] === k ? (-sort[1] as 1 | -1) : 1])} aria-sort={sort[0] === k ? (sort[1] === 1 ? 'ascending' : 'descending') : undefined}>{l}{sort[0] === k && <Icon n={sort[1] === 1 ? 'up' : 'down'} s={11} className="inline ml-1" />}</th>;
  const sorted = useMemo(() => [...pros].sort((a, b) => { const k = sort[0], x = k === 'score' ? scoreProspect(a).score : a[k], y = k === 'score' ? scoreProspect(b).score : b[k]; if (x == null || x === '') return 1; if (y == null || y === '') return -1; return (typeof x === 'number' || typeof y === 'number' ? num(x) - num(y) : String(x).localeCompare(String(y))) * sort[1]; }), [pros, sort]);
  const table = <div className="scroll h-full px-6 max-md:px-4 pb-6"><table className="tbl min-w-[1000px]"><thead><tr><TH k="name" l="Business" /><TH k="stage" l="Stage" /><TH k="priority" l="Priority" /><TH k="mrr" l="Monthly" r /><TH k="value" l="One-off" r /><TH k="nextFollowUp" l="Follow-up" /><TH k="lastContact" l="Last contact" /><TH k="location" l="Location" /><TH k="source" l="Source" /><TH k="score" l="Score" r /></tr></thead>
    <tbody>{sorted.slice(0, 500).map((p) => <tr key={p.id} className="row-h" onClick={() => openRec('prospects', p.id)}><td className="font-medium max-w-[260px] trunc">{p.name}{p.demo && <span className="demo-dot ml-1.5" />}</td><td><Pill hue={/won/i.test(p.stage) ? 'sage' : /lost/i.test(p.stage) ? 'grey' : 'yel'}>{p.stage}</Pill></td><td>{p.priority && <Pill hue={PRI[p.priority]}>{p.priority}</Pill>}</td><td className="text-right num">{num(p.mrr) ? money(p.mrr) : ''}</td><td className="text-right num">{num(p.value) ? money(p.value) : ''}</td><td className={`num whitespace-nowrap ${p.nextFollowUp && p.nextFollowUp <= d && isOpenStage(p.stage) ? 'text-red font-medium' : ''}`}>{fmtDate(p.nextFollowUp, 'rel')}</td><td className="muted num whitespace-nowrap">{p.lastContact ? fmtDate(isoDay(p.lastContact), 'dm') : ''}</td><td className="muted max-w-[160px] trunc">{p.location}</td><td className="muted max-w-[140px] trunc">{p.source}</td><td className="text-right num">{scoreProspect(p).score}</td></tr>)}</tbody></table>{!sorted.length && <Empty icon="crm" title="No prospects match" />}</div>;

  const fu = (rows: Rec[], title: string) => rows.length > 0 && <div className="mb-6"><div className="flex items-center gap-2 mb-1"><h2>{title}</h2><span className="muted num">{rows.length}</span></div>{rows.map((p) => <div key={p.id} role="button" tabIndex={0} onClick={() => openRec('prospects', p.id)} className="flex items-center gap-2.5 min-h-[46px] border-b border-bd2 row-h cursor-pointer px-1">
    <div className="flex-1 min-w-0"><div className="font-medium trunc">{p.name}{p.hot && <Icon n="bolt" s={12} fill className="inline ml-1 text-amber" />}</div>{p.nextAction && <div className="muted text-[.88rem] trunc">{p.nextAction}</div>}</div>
    <Pill hue="yel">{p.stage}</Pill><span className={`num text-[.88rem] w-[5.5em] text-right whitespace-nowrap ${p.nextFollowUp < d ? 'text-red font-medium' : 'muted'}`}>{fmtDate(p.nextFollowUp, 'rel')}</span>
    <span className="flex gap-1 max-md:hidden" onClick={(e) => e.stopPropagation()}><button className="btn sm" onClick={() => setFollowUp(p, 3)}>+3d</button><button className="btn sm" onClick={() => setFollowUp(p, 7)}>+1w</button></span></div>)}</div>;
  const queue = <div className="scroll h-full px-6 max-md:px-4 pb-28 max-w-[1100px]">{due.length ? <>{fu(due.filter((p) => p.nextFollowUp < d), 'Overdue')}{fu(due.filter((p) => p.nextFollowUp === d), 'Due today')}{fu(due.filter((p) => p.nextFollowUp > d && p.nextFollowUp <= addDays(d, 14)), 'Next two weeks')}</> : <Empty icon="check" title="No follow-ups scheduled" body="Give a prospect a follow-up date and it appears here, on Today and in the planner automatically." />}</div>;

  const dash = (() => {
    const open = pros.filter((p) => isOpenStage(p.stage)), prob = settings().stageProb, ws = weekStart(d);
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(ws, (i - 7) * 7)), months = Array.from({ length: 6 }, (_, i) => monthStart(addMonths(d, i - 5)));
    const src = Object.entries(by(pros, (p) => p.source || 'Unknown')).map(([k, v]) => ({ k, n: v.length, won: v.filter((p) => /^won$/i.test(p.stage)).length })).sort((a, b) => b.n - a.n).slice(0, 8);
    const contacted = measured('outreach', ws, addDays(ws, 6));
    return <div className="scroll h-full px-6 max-md:px-4 pb-10"><div className="card grid grid-cols-2 lg:grid-cols-5 divide-x divide-bd2 mb-4">
      <Stat label="Open prospects" value={open.length} sub={`${pros.length} in total`} /><Stat label="Weighted monthly value" value={money(sum(open, (p) => num(p.mrr) * (prob[p.stage] || 0)))} sub={`${money(sum(open, (p) => num(p.mrr)))} unweighted`} /><Stat label="Contacted this week" value={`${contacted} / ${settings().outreachTarget}`} sub="by last-contact date" />
      <Stat label="Follow-ups due" value={due.filter((p) => p.nextFollowUp <= d).length} tone={due.some((p) => p.nextFollowUp < d) ? 'red' : undefined} sub={`${due.filter((p) => p.nextFollowUp < d).length} overdue`} onClick={() => go('followups')} /><Stat label="Won" value={pros.filter((p) => /^won$/i.test(p.stage)).length} sub={`${pros.filter((p) => /^lost$/i.test(p.stage)).length} lost`} /></div>
      <div className="grid gap-4 xl:grid-cols-2 2xl:grid-cols-3">
        <div className="card p-4"><h3 className="mb-3">Pipeline by stage</h3><Funnel rows={cols.filter((s) => !/lost/i.test(s)).map((s) => ({ label: s, n: pros.filter((p) => p.stage === s).length }))} /></div>
        <div className="card p-4"><h3 className="mb-1">Prospects by week of last contact</h3><div className="faint text-[.82rem] mb-3">Each prospect is counted once, in the week you last contacted them.</div><Bars h={130} hues={['yel-s']} data={weeks.map((w) => ({ label: fmtDate(w, 'dm'), v: [measured('outreach', w, addDays(w, 6))] }))} /></div>
        <div className="card p-4"><h3 className="mb-3">Won by month</h3><Bars h={130} hues={['sage-s']} data={months.map((m) => ({ label: MON[+m.slice(5, 7) - 1], v: [measured('won', m, monthEnd(m))] }))} /></div>
        <div className="card p-4"><h3 className="mb-2">Lead source</h3><table className="tbl"><thead><tr><th>Source</th><th className="!text-right">Leads</th><th className="!text-right">Won</th><th className="!text-right">Win rate</th></tr></thead><tbody>{src.map((s) => <tr key={s.k}><td className="max-w-[220px] trunc">{s.k}</td><td className="text-right num">{s.n}</td><td className="text-right num">{s.won}</td><td className="text-right num">{s.n ? Math.round((s.won / s.n) * 100) + '%' : ''}</td></tr>)}</tbody></table></div>
        <div className="card p-4"><h3 className="mb-1">Revenue forecast</h3><div className="faint text-[.82rem] mb-2">Open monthly value × the win probability set for each stage. Edit the probabilities in Settings.</div>{cols.filter((s) => isOpenStage(s) && pros.some((p) => p.stage === s && num(p.mrr))).map((s) => { const v = sum(pros.filter((p) => p.stage === s), (p) => num(p.mrr)); return <div key={s} className="flex items-center gap-2 py-1 border-b border-bd2 last:border-0"><span className="flex-1 trunc">{s}</span><span className="muted num text-[.88rem]">{money(v)} × {Math.round((prob[s] || 0) * 100)}%</span><span className="num w-20 text-right font-medium">{money(v * (prob[s] || 0))}</span></div>; })}</div>
      </div></div>;
  })();

  return (
    <Page pad={false} scroll={false} title="CRM" sub={sync.crm === 'live' ? <span className="inline-flex items-center gap-2 flex-wrap"><Pill hue="sage"><Icon n="cloud" s={12} />Live from the TSE CRM</Pill>{all.length} opportunities. Stage moves and follow-up dates save back to it.<button className="btn ghost sm" onClick={() => loadCRM().then(() => toast('CRM refreshed'))}><Icon n="refresh" s={13} />Refresh</button></span> : sync.crm === 'noaccess' ? 'Signed in, but this login is not the TSE CRM owner, so prospects are stored on this device only.' : 'Prospects on this device. Sign in as the TSE CRM owner to work from the live pipeline.'}
      actions={<>
        {sync.crm === 'live' && <Seg value={ui.crmPipe} onChange={(v) => setUI({ crmPipe: v })} opts={[['email', 'Email'], ['web', 'Web']]} label="Pipeline" />}
        <div className="relative"><Icon n="search" s={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 faint" /><input className="inp !pl-8 !w-48 max-md:!w-36" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search prospects" /></div>
        <Seg value={view} onChange={go} opts={mob ? [['followups', 'Follow-ups'], ['list', 'All'], ['dashboard', 'Stats']] : [['board', 'Board', 'board'], ['table', 'Table', 'table'], ['followups', 'Follow-ups', 'clock'], ['dashboard', 'Dashboard', 'trend']]} label="CRM view" />
        <Menu button={<button className="btn icon" aria-label="Import and export"><Icon n="upload" s={15} /></button>}>{(close) => <><MenuItem icon="upload" onClick={() => { close(); doImport(); }}>Import CSV or JSON</MenuItem><MenuItem icon="download" onClick={() => { close(); download('prospects-template.csv', PROSPECT_TEMPLATE, 'text/csv'); }}>Download import template</MenuItem></>}</Menu>
        <button className="btn pri max-md:hidden" onClick={() => newProspect('', { pipeline: ui.crmPipe })}><Icon n="plus" s={15} />Prospect</button></>}>
      {all.length === 0 ? <Empty icon="crm" title="No prospects yet" body="Add one, or import structured research from Claude or Fable as CSV or JSON."><button className="btn pri" onClick={() => newProspect()}>Add a prospect</button><button className="btn" onClick={doImport}>Import a file</button></Empty>
        : view === 'board' && !mob ? board : view === 'table' ? table : view === 'dashboard' ? dash : view === 'list' || (view === 'board' && mob) ? <div className="scroll h-full px-4 pb-28">{cols.map((s) => { const ps = pros.filter((p) => p.stage === s); if (!ps.length) return null; const openS = more[s] ?? isOpenStage(s); return <div key={s} className="mb-3"><button className="flex items-center gap-2 w-full border-0 bg-transparent py-1.5 text-left" onClick={() => setMore({ ...more, [s]: !openS })}><Icon n={openS ? 'down' : 'right'} s={13} /><span className="font-semibold">{s}</span><span className="muted num">{ps.length}</span></button>{openS && <div className="card divide-y divide-bd2">{ps.slice(0, 60).map((p) => <div key={p.id} className="flex items-center gap-2 px-3 min-h-[48px]" onClick={() => openRec('prospects', p.id)}><div className="flex-1 min-w-0"><div className="font-medium trunc">{p.name}</div><div className="muted text-[.85rem] trunc">{[p.contactName, p.location].filter(Boolean).join(' · ')}</div></div>{p.nextFollowUp && <span className={`num text-[.85rem] ${p.nextFollowUp <= d ? 'text-red' : 'muted'}`}>{fmtDate(p.nextFollowUp, 'rel')}</span>}</div>)}</div>}</div>; })}</div> : queue}
      {imp && <Modal title="Import prospects" onClose={() => setImp(null)} w={560} footer={<><button className="btn" onClick={() => setImp(null)}>Cancel</button><button className="btn pri" disabled={!imp.rows.length} onClick={() => { const live = crmLive(); action('Imported prospects', () => imp.rows.forEach((r) => create('prospects', { ...(live ? prospectIds(String(r.name), String(r.pipeline || 'email')) : {}), pipeline: 'email', source: 'Import', ...r, stage: r.stage || (live ? syncState().crmStages?.[String(r.pipeline || 'email')]?.[0] : settings().stages[0]) }, { silent: true }))); toastUndo(`${imp.rows.length} prospects imported`); setImp(null); }}>Import {imp.rows.length}</button></>}>
        <div className="p-4"><div className="text-[1.05rem] mb-2"><b>{imp.rows.length}</b> valid {imp.rows.length === 1 ? 'row' : 'rows'} ready{imp.errors.length ? <>, <b>{imp.errors.length}</b> with problems</> : ''}.</div>
          {imp.rows.slice(0, 6).map((r, i) => <div key={i} className="flex gap-2 py-1 border-b border-bd2"><span className="font-medium trunc flex-1">{r.name}</span><span className="muted trunc">{[r.contactName, r.location].filter(Boolean).join(' · ')}</span></div>)}{imp.rows.length > 6 && <div className="faint mt-1">and {imp.rows.length - 6} more</div>}
          {imp.errors.length > 0 && <div className="mt-3 p-2.5 rounded-lg c-pink text-[.9rem] max-h-40 scroll">{imp.errors.map((e, i) => <div key={i}>{e}</div>)}</div>}{crmLive() && <div className="faint text-[.85rem] mt-3">These will be created in the live TSE CRM as new companies and opportunities.</div>}</div></Modal>}
    </Page>
  );
}
