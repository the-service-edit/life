import { useEffect, type ReactNode } from 'react';
import { closeRec, getApp, nav, setApp, setUI, settings, toast, undo, useApp, useDB, useUI, version, getUI } from './lib/store';
import { scheduleSync } from './lib/sync';
import { useMedia, useMobile } from './ui/kit';
import { ConfirmHost, FocusMode, HubPage, Inspector, MobileNav, Palette, QuickCapture, Sidebar, Toasts, Topbar, Welcome } from './ui/shell';
import Today from './views/Today';
import Planner from './views/Planner';
import Tasks from './views/Tasks';
import Goals from './views/Goals';
import CRM from './views/CRM';
import Clients, { Projects } from './views/Clients';
import Finance from './views/Finance';
import Fitness from './views/Fitness';
import Sober from './views/Sober';
import Cycle from './views/Cycle';
import Budget from './views/Budget';
import { AIWorkspace, Notes, Personal } from './views/More';
import { Integrations, Reviews, Settings } from './views/System';

const GO: Record<string, string> = { t: '/today', p: '/planner', k: '/tasks', i: '/inbox', o: '/goals', c: '/crm', l: '/clients', f: '/finance', w: '/fitness', n: '/notes', r: '/reviews', a: '/ai', s: '/settings' };
function route(path: string): ReactNode {
  const top = path.split('/')[1];
  switch (top) {
    case 'planner': return <Planner />; case 'tasks': return <Tasks />; case 'inbox': return <Tasks inbox />; case 'goals': return <Goals />; case 'crm': return <CRM />;
    case 'clients': return <Clients />; case 'projects': return <Projects />; case 'finance': return <Finance />; case 'ai': return <AIWorkspace />; case 'fitness': return <Fitness />; case 'sober': return <Sober />; case 'cycle': return <Cycle />; case 'budget': return <Budget />;
    case 'notes': return <Notes />; case 'personal': return <Personal />; case 'reviews': return <Reviews />; case 'settings': return <Settings />; case 'integrations': return <Integrations />;
    case 'business': return <HubPage kind="business" />; case 'more': return <HubPage kind="more" />; default: return <Today />;
  }
}
export default function App() {
  const v = useDB(), app = useApp(), ui = useUI(), mob = useMobile(), dark = useMedia('(prefers-color-scheme: dark)'), S = settings();
  useEffect(() => { scheduleSync(); }, [v]);
  useEffect(() => { const t = S.theme === 'system' ? (dark ? 'dark' : 'light') : S.theme; document.documentElement.dataset.theme = t; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#17181a' : '#ffffff'); }, [S.theme, dark]);
  useEffect(() => { if (app.query.capture) { setApp({ capture: {} }); nav(app.path); } }, [app.query.capture]);
  useEffect(() => {
    let g = 0;
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable, a = getApp(), mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setApp({ palette: !a.palette }); return; }
      if (e.key === 'Escape') { if (a.focus) setApp({ focus: null }); else if (a.sel && !a.palette && !a.capture && !a.confirm) closeRec(); return; }
      if (typing || a.palette || a.capture || a.confirm || a.focus) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); const l = undo(); toast(l ? `Undone: ${l}` : 'Nothing to undo'); return; }
      if (mod || e.altKey) return;
      if (Date.now() - g < 1200 && GO[e.key.toLowerCase()]) { g = 0; e.preventDefault(); nav(GO[e.key.toLowerCase()]); return; }
      if (e.key === 'g') { g = Date.now(); return; }
      if (e.key === 'c' || e.key === 'n') { e.preventDefault(); setApp({ capture: {} }); }
      else if (e.key === '/') { e.preventDefault(); setApp({ palette: true }); }
      else if (e.key === '[') setUI({ side: !getUI().side });
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);
  void version;
  // On a phone, Fitness is the STRONG app full screen (its own header and tab bar), with a button back to LIFE.
  const strongFull = mob && app.path.split('/')[1] === 'fitness';
  if (ui.mode === 'unset') return <><Welcome /><Toasts /></>;
  return (
    <div className="h-full flex" style={{ height: '100dvh' }}>
      {!mob && <Sidebar />}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {!strongFull && <Topbar />}
        <div className="flex-1 min-h-0 flex relative" style={mob ? undefined : { paddingLeft: 'var(--sal)', paddingRight: 'var(--sar)' }}>
          <main className="flex-1 min-w-0 min-h-0 h-full" key={app.path.split('/')[1] || 'today'}>{route(app.path)}</main>
          {!mob && <Inspector />}
        </div>
        {mob && !strongFull && <MobileNav />}
      </div>
      {mob && <Inspector />}
      {app.palette && <Palette />}{app.capture && <QuickCapture key={app.capture.type || 'cap'} />}{app.focus && <FocusMode key={app.focus} />}
      <ConfirmHost /><Toasts />
    </div>
  );
}
