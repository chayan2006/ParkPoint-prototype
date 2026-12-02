import "server-only";
import { getRepo } from "@/lib/data";
import type { Lot, LotOccupancy, Zone, ZoneOccupancy } from "@/lib/types";

import { levelForPct } from "@/lib/levels";

/** Green below 60%, amber 60-85%, red above 85%. */
export const levelFor = levelForPct;

const g = globalThis as unknown as { __ppStaleCheck?: number };

/** Auto-closes forgotten sessions. Runs at most once a minute per server. */
export async function closeStaleIfDue() {
  const now = Date.now();
  if (g.__ppStaleCheck && now - g.__ppStaleCheck < 60_000) return;
  g.__ppStaleCheck = now;
  const repo = getRepo();
  const settings = await repo.getSettings();
  await repo.closeStaleSessions(settings.auto_close_hours);
}

export function buildZoneOccupancy(z: Zone, active: number): ZoneOccupancy {
  const occupied = Math.max(0, active + z.manual_adjustment);
  const free = Math.max(0, z.capacity - occupied);
  const pct = z.capacity > 0 ? Math.min(100, Math.round((occupied / z.capacity) * 100)) : 100;
  return {
    zone_id: z.id, code: z.code, name: z.name, lot_id: z.lot_id, capacity: z.capacity, active,
    manual_adjustment: z.manual_adjustment, occupied, free, pct, level: levelFor(pct), is_official: z.is_official,
    lat: z.lat, lng: z.lng,
  };
}

export function buildLotOccupancy(lot: Lot, zones: ZoneOccupancy[], lastUpdated: string | null): LotOccupancy {
  const capacity = zones.reduce((s, z) => s + z.capacity, 0);
  const occupied = zones.reduce((s, z) => s + Math.min(z.occupied, z.capacity), 0);
  const free = zones.reduce((s, z) => s + z.free, 0);
  const pct = capacity > 0 ? Math.min(100, Math.round((occupied / capacity) * 100)) : 100;
  return {
    lot_id: lot.id, code: lot.code, name: lot.name, description: lot.description, lat: lot.lat, lng: lot.lng,
    capacity, occupied, free, pct, level: levelFor(pct), zones, last_updated: lastUpdated,
  };
}

export async function getOccupancy(): Promise<LotOccupancy[]> {
  await closeStaleIfDue();
  const repo = getRepo();
  const [lots, zones, counts, ticks] = await Promise.all([repo.listLots(), repo.listZones(), repo.activeCountsByZone(), repo.lotTicks()]);
  return lots.map((lot) => {
    const zs = zones
      .filter((z) => z.lot_id === lot.id)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((z) => buildZoneOccupancy(z, counts[z.id] ?? 0));
    return buildLotOccupancy(lot, zs, ticks[lot.id] ?? null);
  });
}

/**
 * Nearest zone with space: same lot first (most free spots), then other lots by
 * straight-line distance. Used for the "Zone full" message.
 */
export function nearestWithSpace(lots: LotOccupancy[], fromZoneId: string) {
  const all = lots.flatMap((l) => l.zones.map((z) => ({ z, lot: l })));
  const from = all.find((x) => x.z.zone_id === fromZoneId);
  if (!from) return null;
  const candidates = all.filter((x) => x.z.zone_id !== fromZoneId && x.z.free > 0 && x.z.is_official);
  if (!candidates.length) return null;
  const d = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => (a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2;
  candidates.sort((a, b) => {
    const sameA = a.lot.lot_id === from.lot.lot_id ? 0 : 1;
    const sameB = b.lot.lot_id === from.lot.lot_id ? 0 : 1;
    if (sameA !== sameB) return sameA - sameB;
    if (sameA === 0) return b.z.free - a.z.free;
    return d(a.z, from.z) - d(b.z, from.z);
  });
  const best = candidates[0];
  return { zone_code: best.z.code, zone_name: best.z.name, lot_name: best.lot.name, free: best.z.free, lat: best.z.lat, lng: best.z.lng, same_lot: best.lot.lot_id === from.lot.lot_id };
}
