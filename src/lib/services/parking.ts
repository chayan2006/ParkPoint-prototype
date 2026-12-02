import "server-only";
import { getRepo } from "@/lib/data";
import { ActiveSessionConflict, AppError, badRequest, forbidden, notFound } from "@/lib/errors";
import { distanceM } from "@/lib/geo";
import { formatPlate, isPlausiblePlate, normalizePlate } from "@/lib/plate";
import { verifyZoneSig } from "@/lib/qr";
import type { Profile, SessionView, Vehicle, VehicleType, Zone } from "@/lib/types";
import { closeStaleIfDue, getOccupancy, nearestWithSpace } from "./occupancy";
import { toSessionViews } from "./views";

const VEHICLE_TYPES: VehicleType[] = ["scooter", "motorcycle", "e-bike"];

async function zoneFromScan(zoneCode: string, sig: string | null | undefined): Promise<Zone> {
  const zone = await getRepo().getZoneByCode(zoneCode);
  if (!zone) throw notFound("Parking zone");
  if (!verifyZoneSig(zone.code, zone.qr_version, sig)) {
    throw new AppError(400, "invalid_qr", "This QR code is not valid any more. It may have been replaced. Please scan the poster at the zone.");
  }
  return zone;
}

/** Active sessions for the user (one per vehicle), newest first. */
export async function getMyActive(user: Profile): Promise<SessionView[]> {
  await closeStaleIfDue();
  return toSessionViews(await getRepo().listSessions({ userId: user.id, status: ["active"] }));
}

export async function getMyHistory(user: Profile, limit = 100): Promise<SessionView[]> {
  return toSessionViews(await getRepo().listSessions({ userId: user.id, limit }));
}

/** Everything the scan page needs: zone, live numbers, vehicles, and whether this is a check-out scan. */
export async function getScanContext(user: Profile, zoneCode: string, sig: string | null) {
  const zone = await zoneFromScan(zoneCode, sig);
  const repo = getRepo();
  const [lots, vehicles, active, settings, lastSessions] = await Promise.all([
    getOccupancy(),
    repo.listVehicles(user.id),
    getMyActive(user),
    repo.getSettings(),
    repo.listSessions({ userId: user.id, limit: 1 }),
  ]);
  const lot = lots.find((l) => l.lot_id === zone.lot_id)!;
  const zoneOcc = lot.zones.find((z) => z.zone_id === zone.id)!;
  const lastVehicleId = lastSessions[0]?.vehicle_id;
  const defaultVehicleId = vehicles.find((v) => v.id === lastVehicleId)?.id ?? vehicles[0]?.id ?? null;
  return {
    zone: { id: zone.id, code: zone.code, name: zone.name, lat: zone.lat, lng: zone.lng, is_official: zone.is_official },
    lot: { id: lot.lot_id, code: lot.code, name: lot.name },
    occupancy: { free: zoneOcc.free, capacity: zoneOcc.capacity, pct: zoneOcc.pct, level: zoneOcc.level },
    alternative: zoneOcc.free <= 0 ? nearestWithSpace(lots, zone.id) : null,
    vehicles,
    defaultVehicleId,
    active,
    geofence: { enabled: settings.geofence_enabled, radius_m: settings.geofence_radius_m },
  };
}

export interface CheckInInput {
  zoneCode: string;
  sig: string | null;
  vehicleId: string;
  note?: string | null;
  photo?: string | null;
  lat?: number | null;
  lng?: number | null;
  confirmMove?: boolean;
}

export type CheckInResult =
  | { status: "parked"; session: SessionView; moved_from: string | null; distance_m: number | null }
  | { status: "already_here"; session: SessionView }
  | { status: "needs_move"; existing: SessionView }
  | { status: "zone_full"; alternative: ReturnType<typeof nearestWithSpace> };

const MAX_PHOTO_CHARS = 400_000; // ~300 KB JPEG as a data URL

export async function checkIn(user: Profile, input: CheckInInput): Promise<CheckInResult> {
  const repo = getRepo();
  const zone = await zoneFromScan(input.zoneCode, input.sig);
  const vehicles = await repo.getVehicles([input.vehicleId]);
  const vehicle = vehicles[0];
  if (!vehicle || vehicle.owner_id !== user.id) throw badRequest("Pick one of your vehicles.");

  const note = input.note?.trim().slice(0, 140) || null;
  const photo = input.photo || null;
  if (photo && (!photo.startsWith("data:image/") || photo.length > MAX_PHOTO_CHARS)) throw badRequest("Photo is too large. Try again.");

  const [existing] = await repo.listSessions({ vehicleId: vehicle.id, status: ["active"] });
  if (existing && existing.zone_id === zone.id) {
    const [view] = await toSessionViews([existing]);
    return { status: "already_here", session: view };
  }
  if (existing && !input.confirmMove) {
    const [view] = await toSessionViews([existing]);
    return { status: "needs_move", existing: view };
  }

  const lots = await getOccupancy();
  const zoneOcc = lots.flatMap((l) => l.zones).find((z) => z.zone_id === zone.id);
  if (zoneOcc && zoneOcc.free <= 0) return { status: "zone_full", alternative: nearestWithSpace(lots, zone.id) };

  const now = new Date().toISOString();
  let movedFrom: string | null = null;
  if (existing) {
    await repo.updateSession(existing.id, { status: "moved", checked_out_at: now });
    movedFrom = existing.zone_id;
  }
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : null;
  const lng = typeof input.lng === "number" && Number.isFinite(input.lng) ? input.lng : null;
  try {
    const created = await repo.insertSession({
      user_id: user.id, vehicle_id: vehicle.id, zone_id: zone.id, note, photo_url: photo, status: "active",
      checked_in_at: now, checked_out_at: null, checkin_lat: lat, checkin_lng: lng,
    });
    const [view] = await toSessionViews([created]);
    const distance = lat != null && lng != null ? Math.round(distanceM({ lat, lng }, zone)) : null;
    return { status: "parked", session: view, moved_from: movedFrom, distance_m: distance };
  } catch (e) {
    if (e instanceof ActiveSessionConflict) throw new AppError(409, "already_active", "This vehicle was just checked in somewhere else. Refresh and try again.");
    throw e;
  }
}

/** Closes one of the user's active sessions (by id, or by scanning the zone QR again). */
export async function checkOut(user: Profile, opts: { sessionId?: string; zoneCode?: string; sig?: string | null }) {
  const repo = getRepo();
  let sessionId = opts.sessionId;
  if (!sessionId && opts.zoneCode) {
    const zone = await zoneFromScan(opts.zoneCode, opts.sig);
    const mine = await repo.listSessions({ userId: user.id, status: ["active"], zoneIds: [zone.id] });
    sessionId = mine[0]?.id;
  }
  if (!sessionId) throw notFound("Active parking");
  const s = await repo.getSession(sessionId);
  if (!s || s.status !== "active") throw new AppError(409, "not_active", "This parking is already closed.");
  if (s.user_id !== user.id) throw forbidden();
  const closed = await repo.updateSession(s.id, { status: "completed", checked_out_at: new Date().toISOString() });
  const [view] = await toSessionViews([closed]);
  return view;
}

// ---------- vehicles ----------
export interface VehicleInput {
  plate_no: string;
  nickname?: string | null;
  type: VehicleType;
  color?: string | null;
}

function cleanVehicle(input: VehicleInput) {
  if (!isPlausiblePlate(input.plate_no)) throw badRequest("Enter a number plate like PB08 AB 1234.");
  if (!VEHICLE_TYPES.includes(input.type)) throw badRequest("Pick scooter, motorcycle or e-bike.");
  return {
    plate_no: normalizePlate(input.plate_no),
    nickname: input.nickname?.trim().slice(0, 40) || null,
    type: input.type,
    color: input.color?.trim().slice(0, 30) || null,
  };
}

export async function addVehicle(user: Profile, input: VehicleInput): Promise<Vehicle> {
  const repo = getRepo();
  const v = cleanVehicle(input);
  const clash = await repo.findVehicleByPlate(v.plate_no);
  if (clash) throw new AppError(409, "plate_taken", `${formatPlate(v.plate_no)} is already registered. Ask an attendant if this is your vehicle.`);
  return repo.insertVehicle({ ...v, owner_id: user.id });
}

export async function updateVehicle(user: Profile, id: string, input: VehicleInput): Promise<Vehicle> {
  const repo = getRepo();
  const [current] = await repo.getVehicles([id]);
  if (!current || current.owner_id !== user.id) throw notFound("Vehicle");
  const v = cleanVehicle(input);
  const clash = await repo.findVehicleByPlate(v.plate_no);
  if (clash && clash.id !== id) throw new AppError(409, "plate_taken", `${formatPlate(v.plate_no)} is already registered.`);
  return repo.updateVehicle(id, v);
}

export async function removeVehicle(user: Profile, id: string) {
  const repo = getRepo();
  const [current] = await repo.getVehicles([id]);
  if (!current || current.owner_id !== user.id) throw notFound("Vehicle");
  const active = await repo.listSessions({ vehicleId: id, status: ["active"] });
  if (active.length) throw new AppError(409, "vehicle_parked", "Release this vehicle's spot before removing it.");
  await repo.deleteVehicle(id);
}
