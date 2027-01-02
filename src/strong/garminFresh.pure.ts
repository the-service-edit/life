// LIFE: how fresh the Garmin sync file is. Pure, so the rules can be tested without a browser.
//
// Two different times matter and they are easy to confuse:
//   changedAt  when the sync file last gained anything new (its generated_at; the job rewrites the file only on a change)
//   checkedAt  when this device last looked at the file
// A recent check of an old file is still old data, so staleness is judged on changedAt alone.

export const STALE_HOURS = 24;

export type Freshness =
  | { state: 'off' }                                                    // auto-sync is not set up on this device
  | { state: 'waiting'; checkedAt: Date | null }                        // set up, but no file has been read yet
  | { state: 'fresh' | 'stale'; changedAt: Date; checkedAt: Date | null; hours: number };

function parse(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function garminFreshness(o: { configured: boolean; generatedAt?: string | null; checkedAt?: string | null; now: number }): Freshness {
  if (!o.configured) return { state: 'off' };
  const changedAt = parse(o.generatedAt), checkedAt = parse(o.checkedAt);
  if (!changedAt) return { state: 'waiting', checkedAt };
  const hours = Math.max(0, (o.now - changedAt.getTime()) / 3_600_000);
  return { state: hours >= STALE_HOURS ? 'stale' : 'fresh', changedAt, checkedAt, hours };
}

/** "26 hours", "2 days", "9 days". Whole units, rounded down, so it never overstates. */
export function gapText(hours: number): string {
  if (hours < 48) { const h = Math.max(1, Math.floor(hours)); return `${h} hour${h === 1 ? '' : 's'}`; }
  const d = Math.floor(hours / 24);
  return `${d} days`;
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
// weekday and date formatted separately: some locales (en-AU) put a comma between them, which reads badly before a time
const dateText = (d: Date, locale?: string) => `${d.toLocaleDateString(locale, { weekday: 'short' })} ${d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`;

/** "today 6:47 am", "yesterday 6:47 am", "Fri 1 Jan, 6:47 am" in the device's own time zone. */
export function whenText(d: Date, now: number, locale?: string): string {
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((dayStart(new Date(now)) - dayStart(d)) / 86_400_000);
  if (days === 0) return `today ${time}`;
  if (days === 1) return `yesterday ${time}`;
  return `${dateText(d, locale)}, ${time}`;
}

/** "today", "yesterday", "Thu 24 Dec" for a date with no useful time of day. */
export function dayText(d: Date, now: number, locale?: string): string {
  const days = Math.round((dayStart(new Date(now)) - dayStart(d)) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return dateText(d, locale);
}
