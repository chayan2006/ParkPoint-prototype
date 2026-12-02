import "server-only";
import { getRepo } from "@/lib/data";
import { AppError, badRequest, forbidden, notFound } from "@/lib/errors";
import { isPlausiblePlate, normalizePlate } from "@/lib/plate";
import type { AttendantSessionRow, Lot, Profile } from "@/lib/types";
import { getOccupancy } from "./occupancy";

/** Attendants with an assigned lot see only that lot; admins (and unassigned attendants) pick any. */
export async function allowedLots(user: Profile): Promise<Lot[]> {
  const lots = await getRepo().listLots();
  if (user.role === "attendant" && user.assigned_lot_id) return lots.filter((l) => l.id === user.assigned_lot_id);
  if (user.role === "attendant" || user.role === "admin") return lots;
  return [];
}

async function assertLot(user: Profile, lotId: string): Promise<Lot> {
  const lot = (await allowedLots(user)).find((l) => l.id === lotId);
  if (!lot) throw forbidden();
  return lot;
}

export async function getAttendantView(user: Profile, lotId: string | null, q: string | null) {
  const repo = getRepo();
  const lots = await allowedLots(user);
  if (!lots.length) throw forbidden();
  const lot = lots.find((l) => l.id === lotId) ?? lots[0];
  const [occupancy, zones, settings] = await Promise.all([getOccupancy(), repo.listZones(), repo.getSettings()]);
  const lotZones = zones.filter((z) => z.lot_id === lot.id);
  const sessions = await repo.listSessions({ zoneIds: lotZones.map((z) => z.id), status: ["active"] });
  const [vehicles, profiles] = await Promise.all([
    repo.getVehicles([...new Set(sessions.map((s) => s.vehicle_id))]),
    repo.getProfiles([...new Set(sessions.map((s) => s.user_id))]),
  ]);
  const vehById = new Map(vehicles.map((v) => [v.id, v]));
  const nameById = new Map(profiles.map((p) => [p.id, p.full_name]));
  const zoneById = new Map(lotZones.map((z) => [z.id, z]));
  const overstayMs = settings.overstay_hours * 3_600_000;
  const now = Date.now();
  const needle = q ? normalizePlate(q) : "";

  // Minimum data: plate, rider name, zone and time. No phone or reg no.
  let rows: AttendantSessionRow[] = sessions.map((s) => ({
    id: s.id,
    plate_no: vehById.get(s.vehicle_id)?.plate_no ?? "UNKNOWN",
    rider_name: nameById.get(s.user_id) ?? "Rider",
    zone_code: zoneById.get(s.zone_id)?.code ?? "",
    zone_name: zoneById.get(s.zone_id)?.name ?? "",
    checked_in_at: s.checked_in_at,
    overstay: now - new Date(s.checked_in_at).getTime() > overstayMs,
  }));
  const total = rows.length;
  if (needle) rows = rows.filter((r) => r.plate_no.includes(needle));
  rows.sort((a, b) => Number(b.overstay) - Number(a.overstay) || a.checked_in_at.localeCompare(b.checked_in_at));

  const reports = (await repo.listReports({ lotId: lot.id })).slice(0, 10);
  return {
    lots: lots.map((l) => ({ id: l.id, code: l.code, name: l.name })),
    lot: { id: lot.id, code: lot.code, name: lot.name },
    occupancy: occupancy.find((o) => o.lot_id === lot.id) ?? null,
    sessions: rows,
    total_active: total,
    overstay_hours: settings.overstay_hours,
    reports: reports.map((r) => ({ id: r.id, plate_no: r.plate_no, location_text: r.location_text, created_at: r.created_at, has_photo: !!r.photo_url })),
  };
}

export async function attendantCheckout(user: Profile, sessionId: string) {
  const repo = getRepo();
  const s = await repo.getSession(sessionId);
  if (!s) throw notFound("Session");
  if (s.status !== "active") throw new AppError(409, "not_active", "This session is already closed.");
  const zone = (await repo.listZones()).find((z) => z.id === s.zone_id);
  if (!zone) throw notFound("Zone");
  await assertLot(user, zone.lot_id);
  await repo.updateSession(s.id, { status: "completed", checked_out_at: new Date().toISOString() });
  return { ok: true };
}

/**
 * Fixes check-in drift. Either nudge the adjustment (+1 / -1) or enter the
 * number of bikes counted on the ground and let the server work out the offset.
 */
export async function adjustZone(user: Profile, zoneId: string, input: { delta?: number; counted?: number; reset?: boolean }) {
  const repo = getRepo();
  const zone = (await repo.listZones()).find((z) => z.id === zoneId);
  if (!zone) throw notFound("Zone");
  await assertLot(user, zone.lot_id);
  const active = (await repo.activeCountsByZone())[zone.id] ?? 0;
  let next = zone.manual_adjustment;
  if (input.reset) next = 0;
  else if (typeof input.counted === "number" && Number.isFinite(input.counted)) {
    if (input.counted < 0 || input.counted > zone.capacity * 2) throw badRequest(`Enter a count between 0 and ${zone.capacity * 2}.`);
    next = Math.round(input.counted) - active;
  } else if (typeof input.delta === "number" && Number.isFinite(input.delta)) {
    next = zone.manual_adjustment + Math.round(input.delta);
  } else throw badRequest("Nothing to change.");
  next = Math.max(-active, Math.min(zone.capacity * 2, next));
  const updated = await repo.updateZone(zone.id, { manual_adjustment: next });
  return { zone_id: updated.id, manual_adjustment: updated.manual_adjustment, occupied: Math.max(0, active + updated.manual_adjustment) };
}

export async function fileReport(user: Profile, input: { lotId: string; plate_no: string; location_text: string; photo?: string | null }) {
  await assertLot(user, input.lotId);
  if (!isPlausiblePlate(input.plate_no)) throw badRequest("Enter the number plate, e.g. PB08 AB 1234.");
  const location = input.location_text?.trim();
  if (!location || location.length < 3) throw badRequest("Say where the vehicle is parked.");
  const photo = input.photo || null;
  if (photo && (!photo.startsWith("data:image/") || photo.length > 400_000)) throw badRequest("Photo is too large.");
  return getRepo().insertReport({
    reported_by: user.id, plate_no: normalizePlate(input.plate_no), lot_id: input.lotId, location_text: location.slice(0, 200), photo_url: photo,
  });
}
