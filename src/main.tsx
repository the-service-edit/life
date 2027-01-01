import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { loadStore } from './lib/store';
import { initSync } from './lib/sync';
import { dedupeHolidays } from './lib/seed';

async function boot() {
  await loadStore();
  dedupeHolidays();
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
  initSync();
  // Offline app shell. Skipped where service workers are unavailable (some embedded previews).
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local) { const [store, logic, dates, io, sober, photos, cycle] = await Promise.all([import('./lib/store'), import('./lib/logic'), import('./lib/dates'), import('./lib/io'), import('./lib/sober'), import('./lib/photos'), import('./lib/cycle')]); (window as any).__life = { ...store, ...logic, ...dates, ...io, ...sober, ...photos, ...cycle, ...(await import('./lib/wishlist')), ...(await import('./lib/incomeplan')), ...(await import('./lib/vision')), ...(await import('./lib/soberjournal')), toRow: (await import('./lib/sync')).toRow }; } // test hook, local builds only
  if ('serviceWorker' in navigator && import.meta.env.PROD && (location.protocol === 'https:' || local)) {
    try { const { registerSW } = await import('virtual:pwa-register'); registerSW({ immediate: true }); } catch { /* not available */ }
  }
}
boot();
