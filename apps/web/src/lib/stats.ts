import { TIER_RANK } from './format.ts';
import type { LocalCatch } from './catches.ts';

const DAY = 86_400_000;
const dayKey = (ms: number) => new Date(ms).toDateString();

/** Consecutive days with a catch, ending today (or yesterday, so a streak survives until tonight). */
export function currentStreak(catches: LocalCatch[], now = Date.now()) {
  const days = new Set(catches.map((c) => dayKey(c.caughtAt)));
  let streak = 0;
  let cursor = days.has(dayKey(now)) ? now : now - DAY;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor -= DAY;
  }
  return streak;
}

/** Longest run of consecutive catch days ever. */
export function longestStreak(catches: LocalCatch[]) {
  const days = [...new Set(catches.map((c) => new Date(new Date(c.caughtAt).toDateString()).getTime()))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    // Allow for daylight-saving days being 23 or 25 hours long.
    run = i > 0 && Math.round((days[i]! - days[i - 1]!) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** Total XP at the end of each of the last `days` days (for the progress chart). */
export function xpOverTime(catches: LocalCatch[], days = 30, now = Date.now()) {
  const end = new Date(new Date(now).toDateString()).getTime() + DAY;
  const start = end - days * DAY;
  let running = catches.filter((c) => c.caughtAt < start).reduce((s, c) => s + c.xp, 0);
  const sorted = [...catches].filter((c) => c.caughtAt >= start).sort((a, b) => a.caughtAt - b.caughtAt);
  const out: { ms: number; xp: number; gained: number }[] = [];
  let k = 0;
  for (let d = 0; d < days; d++) {
    const dayEnd = start + (d + 1) * DAY;
    let gained = 0;
    while (k < sorted.length && sorted[k]!.caughtAt < dayEnd) gained += sorted[k++]!.xp;
    running += gained;
    out.push({ ms: dayEnd - DAY, xp: running, gained });
  }
  return out;
}

/**
 * The last seven days, today last: XP and catches for each day, the week's totals, and its best
 * catch (rarest, then most XP, then latest).
 */
export function thisWeek(catches: LocalCatch[], now = Date.now()) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (6 - i));
    return { ms: d.getTime(), key: d.toDateString(), xp: 0, count: 0 };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));
  let best: LocalCatch | null = null;
  for (const c of catches) {
    const day = byKey.get(dayKey(c.caughtAt));
    if (!day) continue;
    day.xp += c.xp;
    day.count++;
    const cmp = best ? TIER_RANK[c.tier] - TIER_RANK[best.tier] || c.xp - best.xp || c.caughtAt - best.caughtAt : 1;
    if (cmp > 0) best = c;
  }
  return { days, xp: days.reduce((s, d) => s + d.xp, 0), count: days.reduce((s, d) => s + d.count, 0), best };
}

/** Personal bests worth showing off. */
export function records(catches: LocalCatch[]) {
  // Rarest: a known model (not "Unknown type"), rarest tier, preferring one with a photo.
  const known = catches.filter((c) => c.typeCode);
  const rarest =
    [...known].sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || Number(Boolean(b.photoUrl)) - Number(Boolean(a.photoUrl)) || a.caughtAt - b.caughtAt)[0] ??
    null;
  const oldest = catches.filter((c) => c.yearBuilt != null).sort((a, b) => a.yearBuilt! - b.yearBuilt!)[0] ?? null;
  const byDay = new Map<string, { xp: number; catches: number }>();
  for (const c of catches) {
    const d = byDay.get(dayKey(c.caughtAt)) ?? { xp: 0, catches: 0 };
    byDay.set(dayKey(c.caughtAt), { xp: d.xp + c.xp, catches: d.catches + 1 });
  }
  const bestDay = [...byDay.entries()].sort((a, b) => b[1].xp - a[1].xp)[0] ?? null;
  const byAirline = new Map<string, number>();
  for (const c of catches) {
    const name = c.airlineName ?? c.airlineIcao;
    byAirline.set(name, (byAirline.get(name) ?? 0) + 1);
  }
  const favorite = [...byAirline.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  const biggest = [...catches].sort((a, b) => b.xp - a.xp)[0] ?? null;
  const first = [...catches].sort((a, b) => a.caughtAt - b.caughtAt)[0] ?? null;
  return {
    rarest,
    oldest,
    bestDay: bestDay ? { day: bestDay[0], ...bestDay[1] } : null,
    favorite: favorite ? { name: favorite[0], count: favorite[1] } : null,
    biggest,
    first,
  };
}
