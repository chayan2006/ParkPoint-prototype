import "server-only";
import { getRepo } from "@/lib/data";
import type { ParkingSession, SessionView } from "@/lib/types";

/** Joins sessions with vehicle, zone and lot names for display. */
export async function toSessionViews(sessions: ParkingSession[]): Promise<SessionView[]> {
  if (!sessions.length) return [];
  const repo = getRepo();
  const [zones, lots, vehicles] = await Promise.all([
    repo.listZones(),
    repo.listLots(),
    repo.getVehicles([...new Set(sessions.map((s) => s.vehicle_id))]),
  ]);
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const lotById = new Map(lots.map((l) => [l.id, l]));
  const vehById = new Map(vehicles.map((v) => [v.id, v]));
  const now = Date.now();
  return sessions.map((s) => {
    const z = zoneById.get(s.zone_id);
    const l = z ? lotById.get(z.lot_id) : undefined;
    const v = vehById.get(s.vehicle_id);
    const end = s.checked_out_at ? new Date(s.checked_out_at).getTime() : now;
    return {
      id: s.id, status: s.status, note: s.note, photo_url: s.photo_url, checked_in_at: s.checked_in_at,
      checked_out_at: s.checked_out_at, duration_min: Math.round((end - new Date(s.checked_in_at).getTime()) / 60000),
      vehicle: v ? { id: v.id, plate_no: v.plate_no, nickname: v.nickname, type: v.type } : null,
      zone: z ? { id: z.id, code: z.code, name: z.name, lat: z.lat, lng: z.lng } : null,
      lot: l ? { id: l.id, code: l.code, name: l.name } : null,
    };
  });
}
