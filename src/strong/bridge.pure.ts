// Pure helpers for the calendar link (no storage, no UI) so they can be tested on their own.
export const garminType = (s: string) => { const t = (s || '').toLowerCase(); return /run|treadmill/.test(t) ? 'run' : /cycl|bik|ride/.test(t) ? 'ride' : /swim/.test(t) ? 'swim' : /strength|weight|hiit|cardio/.test(t) ? 'strength' : /walk|hik/.test(t) ? 'walk' : /yoga|pilates|stretch|mobility/.test(t) ? 'mobility' : 'other'; };
/** Stable UUID-shaped id from a string (not a security hash; it only has to be the same on every device). */
export function stableId(s: string): string {
  const h = [0x811c9dc5, 0x01000193, 0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h[0] = Math.imul(h[0] ^ c, 0x01000193); h[1] = Math.imul(h[1] ^ c, 0x85ebca6b); h[2] = Math.imul(h[2] ^ c, 0xc2b2ae35); h[3] = Math.imul(h[3] ^ c, 0x27d4eb2f); h[0] ^= h[3] >>> 13; h[2] ^= h[1] >>> 11; }
  const x = h.map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-a${x.slice(17, 20)}-${x.slice(20, 32)}`;
}

/** A lifting session "lasting" longer than this was almost certainly a timer left running, so its length is not used. */
export const LEFT_RUNNING_S = 6 * 3600;
/** Minutes to show for a logged session, or null when the timer was plainly left running (or there is no end time). */
export const sessionMinutes = (secs: number): number | null => (secs > 0 && secs <= LEFT_RUNNING_S ? Math.max(1, Math.round(secs / 60)) : null);
