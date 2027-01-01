// Vision board: photos (and short phrases) of what you want, laid out as a wall. Each tile is a note of kind 'vision';
// its picture lives in the private photo store under 'vision:<id>', so it syncs like the Sober photos. A tile can be
// linked to a goal, made large, reordered and marked achieved. No pictures or words ship with the app.
import { action, create, list, nowIso, raw, uid, update } from './store';
import { addPhoto, removePhoto } from './photos';
import { today, toDate } from './dates';
import type { Rec } from './schema';

export interface VisionItem { id: string; type: 'photo' | 'words'; text: string; goalId: string | null; span: 1 | 2; order: number; hue: string; w: number; h: number; achieved: boolean }
export const VISION_HUES = ['lav', 'peach', 'sage', 'blue', 'pink', 'teal', 'yel', 'grey'] as const;
const KIND = 'vision';
export const visionPhoto = (id: string): [string, string] => ['vision:' + id, '2000-01-01'];
const toItem = (n: Rec): VisionItem => ({ id: n.id, type: n.type === 'words' ? 'words' : 'photo', text: n.title || '', goalId: n.goalId || null, span: n.span === 2 ? 2 : 1, order: typeof n.order === 'number' ? n.order : 1e9, hue: VISION_HUES.includes(n.hue) ? n.hue : 'lav', w: +n.w || 4, h: +n.h || 3, achieved: !!n.achieved });
export const visionItems = (): VisionItem[] => list('notes').filter((n) => n.kind === KIND).map((n) => ({ it: toItem(n), at: n.createdAt || '' })).sort((a, b) => a.it.order - b.it.order || a.at.localeCompare(b.at)).map((x) => x.it);
const nextOrder = () => visionItems().reduce((m, x) => Math.max(m, x.order < 1e9 ? x.order : 0), 0) + 1;

/** Add a photo to the board. The picture is saved first, so a file that cannot be read adds nothing. */
export async function addVisionPhoto(file: Blob): Promise<VisionItem> {
  const id = uid(), [kind, date] = visionPhoto(id), meta = await addPhoto(kind, date, file);
  return toItem(create('notes', { id, kind: KIND, type: 'photo', title: '', w: meta.w, h: meta.h, span: 1, order: nextOrder(), date: today() }, { silent: true }));
}
export function addVisionWords(text: string, hue: string = 'lav'): VisionItem | null {
  const t = text.trim(); if (!t) return null;
  return toItem(create('notes', { kind: KIND, type: 'words', title: t.slice(0, 120), hue, span: 1, order: nextOrder(), date: today() }, { silent: true }));
}
export const updateVision = (id: string, patch: Partial<{ text: string; goalId: string | null; span: 1 | 2; hue: string; achieved: boolean }>, label = 'Changed the vision board') => {
  const { text, ...rest } = patch; update('notes', id, { ...rest, ...(text != null ? { title: text.slice(0, 160) } : {}) }, { label, silent: true });
};
/** Put a tile just before another one (or at the end). */
export function moveVision(id: string, beforeId: string | null) {
  const ids = visionItems().map((x) => x.id).filter((x) => x !== id), at = beforeId ? ids.indexOf(beforeId) : -1;
  if (at < 0) ids.push(id); else ids.splice(at, 0, id);
  action('Rearranged the vision board', () => ids.forEach((x, i) => { const n = raw().db.notes.find((r) => r.id === x); if (n && n.order !== i + 1) update('notes', x, { order: i + 1 }, { silent: true }); }));
}
export const nudgeVision = (id: string, by: -1 | 1) => { const ids = visionItems().map((x) => x.id), i = ids.indexOf(id), j = i + by; if (i < 0 || j < 0 || j >= ids.length) return; moveVision(id, by < 0 ? ids[j] : ids[j + 1] ?? null); };
/** Remove a tile. Its picture is erased from this device and from the owner's other devices. */
export function removeVision(id: string) { const [kind, date] = visionPhoto(id); update('notes', id, { deletedAt: nowIso() }, { label: 'Removed from the vision board', silent: true }); void removePhoto(kind, date); }
/** One picture for the day: it steps through the pictures still to be achieved, a new one each morning. */
export function visionOfDay(d = today()): VisionItem | null {
  const ps = visionItems().filter((x) => x.type === 'photo' && !x.achieved); if (!ps.length) return null;
  return ps[Math.floor(toDate(d).getTime() / 86400000) % ps.length];
}

// ── the wall layout (pure) ──────────────────────────────────────────────────
export interface Box { x: number; y: number; w: number; h: number }
export const wallCols = (width: number) => (width < 560 ? 2 : width < 900 ? 3 : width < 1300 ? 4 : width < 1900 ? 5 : width < 2600 ? 6 : 7);
/** Height over width for a tile. Photos keep their own shape within sensible limits; phrases are square, or wide when large. */
export const tileRatio = (it: Pick<VisionItem, 'type' | 'span' | 'w' | 'h'>) => (it.type === 'words' ? (it.span === 2 ? 0.5 : 1) : Math.max(0.5, Math.min(1.8, it.h / it.w)));
/** Masonry: each tile goes in the shortest place it fits, in order. Large tiles take two columns. */
export function layoutWall(items: Pick<VisionItem, 'id' | 'type' | 'span' | 'w' | 'h'>[], width: number, gap = 10, cols = wallCols(width)): { boxes: Record<string, Box>; height: number; cols: number; colW: number } {
  const colW = (width - gap * (cols - 1)) / cols, tops: number[] = Array(cols).fill(0), boxes: Record<string, Box> = {};
  for (const it of items) {
    const span = Math.min(it.span, cols); let best = 0, bestY = Infinity;
    for (let i = 0; i + span <= cols; i++) { const y = Math.max(...tops.slice(i, i + span)); if (y < bestY - 0.5) { bestY = y; best = i; } }
    const w = colW * span + gap * (span - 1), h = Math.round(w * tileRatio(it));
    boxes[it.id] = { x: Math.round(best * (colW + gap)), y: Math.round(bestY), w: Math.round(w), h };
    for (let i = best; i < best + span; i++) tops[i] = bestY + h + gap;
  }
  return { boxes, height: Math.max(0, Math.max(0, ...tops) - gap), cols, colW };
}
