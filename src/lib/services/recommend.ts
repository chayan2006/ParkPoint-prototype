// "Where should I park?" Pure functions so they can be unit-tested and reused
// on the client.
import type { LotOccupancy, Walk } from "@/lib/types";

/**
 * Extra "minutes" added for crowding, standing in for time spent circling:
 *  - up to 60% full: 0
 *  - 60-85% full: rises to 3 min
 *  - above 85% full: heavy, rises from 3 to 15 min at 100%
 *  - no free spot: the lot is ruled out
 */
export function occupancyPenalty(pct: number): number {
  if (pct <= 60) return 0;
  if (pct <= 85) return ((pct - 60) / 25) * 3;
  return 3 + ((Math.min(pct, 100) - 85) / 15) * 12;
}

export interface LotRecommendation {
  lot_id: string;
  code: string;
  name: string;
  walk_minutes: number | null;
  pct: number;
  free: number;
  capacity: number;
  level: LotOccupancy["level"];
  score: number | null;
  /** Zone in this lot with the most free spots. */
  best_zone: { code: string; name: string; free: number; lat: number; lng: number } | null;
  lat: number;
  lng: number;
}

export interface Recommendation {
  ranked: LotRecommendation[];
  top: LotRecommendation | null;
  reason: string;
}

const shortName = (name: string) => name.replace(/ Parking$/, "");

export function recommend(lots: LotOccupancy[], walks: Walk[], blockId: string): Recommendation {
  const ranked: LotRecommendation[] = lots.map((l) => {
    const walk = walks.find((w) => w.lot_id === l.lot_id && w.block_id === blockId)?.walk_minutes ?? null;
    const zones = l.zones.filter((z) => z.is_official && z.free > 0).sort((a, b) => b.free - a.free);
    const best = zones[0] ?? null;
    const score = walk == null || l.free <= 0 ? null : Math.round((walk + occupancyPenalty(l.pct)) * 10) / 10;
    return {
      lot_id: l.lot_id, code: l.code, name: l.name, walk_minutes: walk, pct: l.pct, free: l.free, capacity: l.capacity,
      level: l.level, score, lat: l.lat, lng: l.lng,
      best_zone: best ? { code: best.code, name: best.name, free: best.free, lat: best.lat, lng: best.lng } : null,
    };
  });
  ranked.sort((a, b) => {
    if (a.score == null && b.score == null) return (a.walk_minutes ?? 99) - (b.walk_minutes ?? 99);
    if (a.score == null) return 1;
    if (b.score == null) return -1;
    return a.score - b.score || (a.walk_minutes ?? 0) - (b.walk_minutes ?? 0);
  });
  const top = ranked[0]?.score != null ? ranked[0] : null;
  return { ranked, top, reason: explain(top, ranked) };
}

function explain(top: LotRecommendation | null, ranked: LotRecommendation[]): string {
  if (!top) return "All lots are full right now. Try again in a few minutes.";
  const freePct = 100 - top.pct;
  const withWalk = ranked.filter((r) => r.walk_minutes != null);
  const closest = withWalk.reduce<LotRecommendation | null>((best, r) => (!best || r.walk_minutes! < best.walk_minutes! ? r : best), null);
  if (!closest || closest.lot_id === top.lot_id || closest.walk_minutes === top.walk_minutes) {
    return `${shortName(top.name)}: shortest walk (${top.walk_minutes} min) and ${freePct}% free.`;
  }
  const extra = top.walk_minutes! - closest.walk_minutes!;
  const why = closest.free <= 0 ? `${shortName(closest.name)} is full` : `${shortName(closest.name)} is ${closest.pct}% full`;
  return `${shortName(top.name)}: ${extra} min longer walk, but ${freePct}% free. ${why}.`;
}
