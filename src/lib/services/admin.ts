import "server-only";
import { CAMPUS_UTC_OFFSET_MIN, lotOrder } from "@/config/campus";
import { getRepo } from "@/lib/data";
import { campusMidnight } from "@/lib/data/seed";
import { AppError, badRequest, notFound } from "@/lib/errors";
import { formatPlate } from "@/lib/plate";
import { zonePath } from "@/lib/qr";
import type { Block, Lot, Settings, Walk, Zone } from "@/lib/types";
import { getOccupancy } from "./occupancy";

// ---------------------------------------------------------------- validation
const num = (v: unknown, label: string, min: number, max: number): number => {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) throw badRequest(`${label} must be a number from ${min} to ${max}.`);
  return n;
};
const text = (v: unknown, label: string, min: number, max: number): string => {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length < min || s.length > max) throw badRequest(min > 0 ? `${label} needs ${min} to ${max} characters.` : `${label} can be at most ${max} characters.`);
  return s;
};
const code = (v: unknown, label: string) => {
  const s = text(v, label, 2, 20).toUpperCase();
  if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(s)) throw badRequest(`${label} may only use letters, digits and dashes, e.g. MAIN-A.`);
  return s;
};

type Body = Record<string, unknown>;

// ---------------------------------------------------------------- campus CRUD
export async function getCampusAdmin() {
  const repo = getRepo();
  const [lots, zones, blocks, walks] = await Promise.all([repo.listLots(), repo.listZones(), repo.listBlocks(), repo.listWalks()]);
  return { lots, zones, blocks, walks };
}

export async function createLot(b: Body): Promise<Lot> {
  const repo = getRepo();
  const lot = { code: code(b.code, "Lot code"), name: text(b.name, "Name", 2, 60), description: text(b.description ?? "", "Description", 0, 120), lat: num(b.lat, "Latitude", -90, 90), lng: num(b.lng, "Longitude", -180, 180) };
  if ((await repo.listLots()).some((l) => l.code === lot.code)) throw new AppError(409, "duplicate", `Lot code ${lot.code} is taken.`);
  return repo.insertLot(lot);
}

export async function updateLot(id: string, b: Body): Promise<Lot> {
  const repo = getRepo();
  const patch: Partial<Lot> = {};
  if (b.code !== undefined) patch.code = code(b.code, "Lot code");
  if (b.name !== undefined) patch.name = text(b.name, "Name", 2, 60);
  if (b.description !== undefined) patch.description = text(b.description, "Description", 0, 120);
  if (b.lat !== undefined) patch.lat = num(b.lat, "Latitude", -90, 90);
  if (b.lng !== undefined) patch.lng = num(b.lng, "Longitude", -180, 180);
  if (patch.code && (await repo.listLots()).some((l) => l.code === patch.code && l.id !== id)) throw new AppError(409, "duplicate", `Lot code ${patch.code} is taken.`);
  return repo.updateLot(id, patch);
}

export async function createZone(b: Body): Promise<Zone> {
  const repo = getRepo();
  const lots = await repo.listLots();
  if (!lots.some((l) => l.id === b.lot_id)) throw badRequest("Pick a lot for this zone.");
  const zone = {
    lot_id: String(b.lot_id), code: code(b.code, "Zone code"), name: text(b.name, "Name", 1, 40),
    capacity: Math.round(num(b.capacity, "Capacity", 0, 5000)), lat: num(b.lat, "Latitude", -90, 90), lng: num(b.lng, "Longitude", -180, 180),
    is_official: b.is_official === undefined ? true : !!b.is_official,
  };
  if (await repo.getZoneByCode(zone.code)) throw new AppError(409, "duplicate", `Zone code ${zone.code} is taken.`);
  return repo.insertZone(zone);
}

export async function updateZone(id: string, b: Body): Promise<Zone> {
  const repo = getRepo();
  const patch: Partial<Zone> = {};
  if (b.lot_id !== undefined) {
    if (!(await repo.listLots()).some((l) => l.id === b.lot_id)) throw badRequest("Unknown lot.");
    patch.lot_id = String(b.lot_id);
  }
  if (b.code !== undefined) patch.code = code(b.code, "Zone code");
  if (b.name !== undefined) patch.name = text(b.name, "Name", 1, 40);
  if (b.capacity !== undefined) patch.capacity = Math.round(num(b.capacity, "Capacity", 0, 5000));
  if (b.lat !== undefined) patch.lat = num(b.lat, "Latitude", -90, 90);
  if (b.lng !== undefined) patch.lng = num(b.lng, "Longitude", -180, 180);
  if (b.is_official !== undefined) patch.is_official = !!b.is_official;
  if (patch.code) {
    const clash = await repo.getZoneByCode(patch.code);
    if (clash && clash.id !== id) throw new AppError(409, "duplicate", `Zone code ${patch.code} is taken.`);
  }
  // Renaming the code changes the printed URL, so bump the QR version too.
  if (patch.code) {
    const current = (await repo.listZones()).find((z) => z.id === id);
    if (current && current.code !== patch.code) patch.qr_version = current.qr_version + 1;
  }
  return repo.updateZone(id, patch);
}

export async function createBlock(b: Body): Promise<Block> {
  const repo = getRepo();
  const block = { name: text(b.name, "Name", 1, 40), lat: num(b.lat, "Latitude", -90, 90), lng: num(b.lng, "Longitude", -180, 180) };
  if ((await repo.listBlocks()).some((x) => x.name.toLowerCase() === block.name.toLowerCase())) throw new AppError(409, "duplicate", `${block.name} already exists.`);
  return repo.insertBlock(block);
}

export async function updateBlock(id: string, b: Body): Promise<Block> {
  const patch: Partial<Block> = {};
  if (b.name !== undefined) patch.name = text(b.name, "Name", 1, 40);
  if (b.lat !== undefined) patch.lat = num(b.lat, "Latitude", -90, 90);
  if (b.lng !== undefined) patch.lng = num(b.lng, "Longitude", -180, 180);
  return getRepo().updateBlock(id, patch);
}

/** Saves a batch of walk times; an empty value removes the pair. */
export async function saveWalks(items: { lot_id: string; block_id: string; walk_minutes: number | null | "" }[]) {
  const repo = getRepo();
  for (const w of items) {
    if (w.walk_minutes === null || w.walk_minutes === "") await repo.deleteWalk(w.lot_id, w.block_id);
    else await repo.upsertWalk({ lot_id: w.lot_id, block_id: w.block_id, walk_minutes: Math.round(num(w.walk_minutes, "Walk time", 0, 120)) } satisfies Walk);
  }
  return { saved: items.length };
}

export async function deleteThing(kind: "lots" | "zones" | "blocks", id: string) {
  const repo = getRepo();
  if (kind === "zones") {
    const active = await repo.listSessions({ zoneIds: [id], status: ["active"] });
    if (active.length) throw new AppError(409, "in_use", `${active.length} bikes are checked in here. Check them out first.`);
    return repo.deleteZone(id);
  }
  if (kind === "lots") {
    const zoneIds = (await repo.listZones()).filter((z) => z.lot_id === id).map((z) => z.id);
    const active = zoneIds.length ? await repo.listSessions({ zoneIds, status: ["active"] }) : [];
    if (active.length) throw new AppError(409, "in_use", `${active.length} bikes are checked in at this lot. Check them out first.`);
    return repo.deleteLot(id);
  }
  return repo.deleteBlock(id);
}

// ---------------------------------------------------------------- settings
export async function updateSettings(b: Body): Promise<Settings> {
  const patch: Partial<Settings> = {};
  if (b.geofence_enabled !== undefined) patch.geofence_enabled = !!b.geofence_enabled;
  if (b.geofence_radius_m !== undefined) patch.geofence_radius_m = Math.round(num(b.geofence_radius_m, "Geofence distance", 20, 5000));
  if (b.auto_close_hours !== undefined) patch.auto_close_hours = Math.round(num(b.auto_close_hours, "Auto-close", 1, 72));
  if (b.reminder_hours !== undefined) patch.reminder_hours = Math.round(num(b.reminder_hours, "Reminder", 1, 72));
  if (b.overstay_hours !== undefined) patch.overstay_hours = Math.round(num(b.overstay_hours, "Overstay", 1, 72));
  const merged = { ...(await getRepo().getSettings()), ...patch };
  if (merged.reminder_hours >= merged.auto_close_hours) throw badRequest("The reminder must come before auto-close.");
  return getRepo().updateSettings(patch);
}

// ---------------------------------------------------------------- QR
export async function listZoneQrs() {
  const repo = getRepo();
  const [lots, zones] = await Promise.all([repo.listLots(), repo.listZones()]);
  const lotById = new Map(lots.map((l) => [l.id, l]));
  return zones
    .map((z) => ({
      zone_id: z.id, code: z.code, name: z.name, lot_name: lotById.get(z.lot_id)?.name ?? "", lot_code: lotById.get(z.lot_id)?.code ?? "",
      qr_version: z.qr_version, path: zonePath(z.code, z.qr_version), is_official: z.is_official,
    }))
    .sort((a, b) => lotOrder({ code: a.lot_code }, { code: b.lot_code }) || a.code.localeCompare(b.code));
}

export async function regenerateQr(zoneId: string) {
  const repo = getRepo();
  const zone = (await repo.listZones()).find((z) => z.id === zoneId);
  if (!zone) throw notFound("Zone");
  const updated = await repo.updateZone(zone.id, { qr_version: zone.qr_version + 1 });
  return { zone_id: updated.id, qr_version: updated.qr_version, path: zonePath(updated.code, updated.qr_version) };
}

// ---------------------------------------------------------------- analytics
const OFFSET_MS = CAMPUS_UTC_OFFSET_MIN * 60_000;
const HOURS = Array.from({ length: 16 }, (_, i) => i + 6); // 06:00 to 21:00
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const campusParts = (ms: number) => {
  const d = new Date(ms + OFFSET_MS);
  return { weekday: (d.getUTCDay() + 6) % 7, hour: d.getUTCHours() }; // weekday 0 = Monday
};

export async function getAnalytics(days = 21) {
  const repo = getRepo();
  const now = Date.now();
  const todayStart = campusMidnight(now, 0);
  const rangeStart = campusMidnight(now, days);
  const [lots, zones, sessions, reports, occupancyNow] = await Promise.all([
    repo.listLots(), repo.listZones(), repo.listSessions({ since: new Date(rangeStart - 86_400_000).toISOString() }),
    repo.listReports({ since: new Date(rangeStart).toISOString() }), getOccupancy(),
  ]);
  const lotOfZone = new Map(zones.map((z) => [z.id, z.lot_id]));
  const capacity = new Map(lots.map((l) => [l.id, zones.filter((z) => z.lot_id === l.id).reduce((s, z) => s + z.capacity, 0)]));

  // Occupancy at hh:30 for every past day in range, summed per lot/day/hour.
  const occ = new Map<string, number>();
  for (const s of sessions) {
    const lotId = lotOfZone.get(s.zone_id);
    if (!lotId) continue;
    const start = new Date(s.checked_in_at).getTime();
    const end = s.checked_out_at ? new Date(s.checked_out_at).getTime() : now;
    // First hh:30 mark (campus time) at or after check-in, back in UTC ms.
    const local = start + OFFSET_MS;
    let markLocal = Math.floor(local / 3_600_000) * 3_600_000 + 30 * 60_000;
    if (markLocal < local) markLocal += 3_600_000;
    for (let t = markLocal - OFFSET_MS; t < end && t < todayStart; t += 3_600_000) {
      if (t < rangeStart) continue;
      const day = Math.floor((t - rangeStart) / 86_400_000);
      const key = `${lotId}|${day}|${campusParts(t).hour}`;
      occ.set(key, (occ.get(key) ?? 0) + 1);
    }
  }
  const pastDays = Array.from({ length: days }, (_, i) => i).map((i) => ({ i, start: rangeStart + i * 86_400_000 }));
  const weekdayIdx = pastDays.filter((d) => campusParts(d.start + 12 * 3_600_000).weekday < 5).map((d) => d.i);

  const occupancyByHour = HOURS.map((hour) => {
    const row: Record<string, number | string> = { hour: `${String(hour).padStart(2, "0")}:00` };
    for (const l of lots) {
      const cap = capacity.get(l.id) || 1;
      const sum = weekdayIdx.reduce((s, d) => s + (occ.get(`${l.id}|${d}|${hour}`) ?? 0), 0);
      row[l.code] = weekdayIdx.length ? Math.min(100, Math.round((sum / weekdayIdx.length / cap) * 100)) : 0;
    }
    return row;
  });

  // Weekday x hour heatmap of check-ins (average per day of that weekday).
  const heatCounts = Array.from({ length: 7 }, () => new Array(24).fill(0) as number[]);
  const weekdayOccurrences = new Array(7).fill(0) as number[];
  for (const d of pastDays) weekdayOccurrences[campusParts(d.start + 12 * 3_600_000).weekday]++;
  for (const s of sessions) {
    const t = new Date(s.checked_in_at).getTime();
    if (t < rangeStart || t >= todayStart) continue;
    const p = campusParts(t);
    heatCounts[p.weekday][p.hour]++;
  }
  const heatmap = WEEKDAYS.map((name, w) => ({
    weekday: name,
    hours: HOURS.map((h) => ({ hour: h, avg: weekdayOccurrences[w] ? Math.round((heatCounts[w][h] / weekdayOccurrences[w]) * 10) / 10 : 0 })),
  }));

  // Dwell time (completed sessions only).
  const completed = sessions.filter((s) => s.status === "completed" && s.checked_out_at && new Date(s.checked_in_at).getTime() >= rangeStart);
  const dwell = (xs: typeof completed) => {
    if (!xs.length) return { avg_min: 0, median_min: 0, n: 0 };
    const mins = xs.map((s) => (new Date(s.checked_out_at!).getTime() - new Date(s.checked_in_at).getTime()) / 60000).sort((a, b) => a - b);
    return { avg_min: Math.round(mins.reduce((a, b) => a + b, 0) / mins.length), median_min: Math.round(mins[Math.floor(mins.length / 2)]), n: mins.length };
  };

  // Utilisation per lot (weekday 08:00 to 18:00 average, and the peak hour).
  const utilisation = lots.map((l) => {
    const busy = occupancyByHour.filter((r) => {
      const h = Number(String(r.hour).slice(0, 2));
      return h >= 8 && h < 18;
    });
    const avg = busy.length ? Math.round(busy.reduce((s, r) => s + Number(r[l.code]), 0) / busy.length) : 0;
    const peakRow = occupancyByHour.reduce((best, r) => (Number(r[l.code]) > Number(best[l.code]) ? r : best), occupancyByHour[0]);
    const nowOcc = occupancyNow.find((o) => o.lot_id === l.id);
    return {
      lot_id: l.id, code: l.code, name: l.name, capacity: capacity.get(l.id) ?? 0, avg_pct: avg,
      peak_pct: Number(peakRow?.[l.code] ?? 0), peak_hour: String(peakRow?.hour ?? ""), now_pct: nowOcc?.pct ?? 0, dwell: dwell(completed.filter((s) => lotOfZone.get(s.zone_id) === l.id)),
    };
  });

  // Daily check-ins per lot (including today).
  const daily = Array.from({ length: days + 1 }, (_, i) => {
    const start = rangeStart + i * 86_400_000;
    const d = new Date(start + OFFSET_MS);
    const row: Record<string, number | string> = { date: `${d.getUTCDate()} ${d.toLocaleString("en", { month: "short", timeZone: "UTC" })}`, weekday: WEEKDAYS[campusParts(start + 12 * 3_600_000).weekday] };
    for (const l of lots) row[l.code] = 0;
    return row;
  });
  for (const s of sessions) {
    const t = new Date(s.checked_in_at).getTime();
    if (t < rangeStart) continue;
    const i = Math.floor((t - rangeStart) / 86_400_000);
    const lot = lots.find((l) => l.id === lotOfZone.get(s.zone_id));
    if (daily[i] && lot) daily[i][lot.code] = Number(daily[i][lot.code]) + 1;
  }

  const reportsByLot = lots.map((l) => ({ code: l.code, name: l.name, count: reports.filter((r) => r.lot_id === l.id).length }));
  const inRange = sessions.filter((s) => new Date(s.checked_in_at).getTime() >= rangeStart);

  return {
    days,
    generated_at: new Date(now).toISOString(),
    lots: lots.map((l) => ({ code: l.code, name: l.name, capacity: capacity.get(l.id) ?? 0 })),
    kpis: {
      checkins: inRange.length,
      checkins_per_weekday: weekdayIdx.length
        ? Math.round(inRange.filter((s) => campusParts(new Date(s.checked_in_at).getTime()).weekday < 5 && new Date(s.checked_in_at).getTime() < todayStart).length / weekdayIdx.length)
        : 0,
      dwell: dwell(completed),
      reports: reports.length,
      auto_closed: inRange.filter((s) => s.status === "auto_closed").length,
    },
    occupancyByHour,
    heatmap,
    utilisation,
    daily,
    reportsByLot,
  };
}

// ---------------------------------------------------------------- CSV export
const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Quote, and neutralise spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (header: string[], rows: unknown[][]) => [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

export async function exportCsv(kind: string, days = 21): Promise<{ filename: string; body: string }> {
  const repo = getRepo();
  const since = new Date(campusMidnight(Date.now(), days)).toISOString();
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === "sessions") {
    const [lots, zones, sessions] = await Promise.all([repo.listLots(), repo.listZones(), repo.listSessions({ since })]);
    const zoneById = new Map(zones.map((z) => [z.id, z]));
    const lotById = new Map(lots.map((l) => [l.id, l]));
    // No names, phones or plates: analytics doesn't need them.
    const rows = sessions.map((s) => {
      const z = zoneById.get(s.zone_id);
      const end = s.checked_out_at ? new Date(s.checked_out_at).getTime() : null;
      return [s.id, z ? lotById.get(z.lot_id)?.code : "", z?.code ?? "", s.status, s.checked_in_at, s.checked_out_at ?? "", end ? Math.round((end - new Date(s.checked_in_at).getTime()) / 60000) : ""];
    });
    return { filename: `parkpoint-sessions-${stamp}.csv`, body: toCsv(["session_id", "lot", "zone", "status", "checked_in_at", "checked_out_at", "duration_min"], rows) };
  }
  if (kind === "hourly") {
    const a = await getAnalytics(days);
    const rows = a.occupancyByHour.flatMap((r) => a.lots.map((l) => [r.hour, l.code, r[l.code], l.capacity]));
    return { filename: `parkpoint-hourly-occupancy-${stamp}.csv`, body: toCsv(["hour", "lot", "avg_weekday_pct", "capacity"], rows) };
  }
  if (kind === "reports") {
    const [lots, reports] = await Promise.all([repo.listLots(), repo.listReports({ since })]);
    const lotById = new Map(lots.map((l) => [l.id, l]));
    const rows = reports.map((r) => [r.created_at, lotById.get(r.lot_id)?.code ?? "", formatPlate(r.plate_no), r.location_text, r.photo_url ? "yes" : "no"]);
    return { filename: `parkpoint-unofficial-parking-${stamp}.csv`, body: toCsv(["created_at", "lot", "plate_no", "location", "photo"], rows) };
  }
  throw badRequest("Unknown export.");
}

export async function listAllReports() {
  const repo = getRepo();
  const [lots, reports] = await Promise.all([repo.listLots(), repo.listReports()]);
  const lotById = new Map(lots.map((l) => [l.id, l]));
  return reports.slice(0, 50).map((r) => ({
    id: r.id, plate_no: r.plate_no, lot_name: lotById.get(r.lot_id)?.name ?? "", location_text: r.location_text, created_at: r.created_at, photo_url: r.photo_url,
  }));
}
