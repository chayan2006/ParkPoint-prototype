import "server-only";
import { randomUUID } from "node:crypto";
import { lotOrder } from "@/config/campus";
import { hashPassword } from "@/lib/auth/password";
import { ActiveSessionConflict, notFound } from "@/lib/errors";
import type {
  Block, Lot, ParkingSession, Profile, Settings, Vehicle, ViolationReport, Walk, Zone,
} from "@/lib/types";
import type { Repo, SessionFilter } from "./repo";
import { generateSeed, resolveTime, type SeedData } from "./seed";

interface State {
  profiles: Profile[];
  passwords: Record<string, string>;
  vehicles: Vehicle[];
  lots: Lot[];
  zones: Zone[];
  blocks: Block[];
  walks: Walk[];
  sessions: ParkingSession[];
  reports: ViolationReport[];
  settings: Settings;
  ticks: Record<string, string>;
  seededAt: string;
}

const clone = <T,>(x: T): T => structuredClone(x);
const nowIso = () => new Date().toISOString();

function buildState(seed: SeedData): State {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const hashes = new Map<string, string>();
  const passwords: Record<string, string> = {};
  for (const p of seed.profiles) {
    if (!p.password) continue;
    if (!hashes.has(p.password)) hashes.set(p.password, hashPassword(p.password));
    passwords[p.id] = hashes.get(p.password)!;
  }
  const sessions: ParkingSession[] = seed.sessions.map((s) => ({
    id: s.id, user_id: s.user_id, vehicle_id: s.vehicle_id, zone_id: s.zone_id, note: s.note, photo_url: null,
    status: s.status, checked_in_at: resolveTime(s.in, now), checked_out_at: s.out ? resolveTime(s.out, now) : null,
    checkin_lat: null, checkin_lng: null,
  }));
  const ticks: Record<string, string> = {};
  for (const l of seed.lots) ticks[l.id] = iso;
  return {
    profiles: seed.profiles.map(({ password: _pw, ...p }) => ({ ...p, created_at: new Date(now - 30 * 86_400_000).toISOString() })),
    passwords,
    vehicles: seed.vehicles.map((v) => ({ ...v, created_at: new Date(now - 30 * 86_400_000).toISOString() })),
    lots: clone(seed.lots),
    zones: seed.zones.map((z) => ({ ...z, updated_at: iso })),
    blocks: clone(seed.blocks),
    walks: clone(seed.walks),
    sessions,
    reports: seed.reports.map((r) => ({
      id: r.id, reported_by: r.reported_by, plate_no: r.plate_no, lot_id: r.lot_id, location_text: r.location_text,
      photo_url: null, created_at: resolveTime(r.at, now),
    })),
    settings: { ...seed.settings },
    ticks,
    seededAt: iso,
  };
}

// Demo data lives in server memory (survives hot reloads, not restarts).
const g = globalThis as unknown as { __ppMemState?: State };

export class MemoryRepo implements Repo {
  readonly kind = "memory" as const;

  private get s(): State {
    return (g.__ppMemState ??= buildState(generateSeed()));
  }

  seededAt() {
    return this.s.seededAt;
  }

  // ---- credentials (demo auth only) ----
  getPasswordHash(userId: string): string | null {
    return this.s.passwords[userId] ?? null;
  }
  setPasswordHash(userId: string, hash: string) {
    this.s.passwords[userId] = hash;
  }

  private touchZone(zoneId: string) {
    const z = this.s.zones.find((x) => x.id === zoneId);
    if (z) this.s.ticks[z.lot_id] = nowIso();
  }

  // ---- profiles ----
  async getProfile(id: string) {
    const p = this.s.profiles.find((x) => x.id === id);
    return p ? clone(p) : null;
  }
  async getProfileByRegNo(regNo: string) {
    const r = regNo.trim().toUpperCase();
    const p = this.s.profiles.find((x) => x.reg_no.toUpperCase() === r);
    return p ? clone(p) : null;
  }
  async getProfiles(ids: string[]) {
    const set = new Set(ids);
    return clone(this.s.profiles.filter((p) => set.has(p.id)));
  }
  async insertProfile(p: Profile) {
    this.s.profiles.push(clone(p));
    return clone(p);
  }

  // ---- vehicles ----
  async listVehicles(ownerId: string) {
    return clone(this.s.vehicles.filter((v) => v.owner_id === ownerId));
  }
  async getVehicles(ids: string[]) {
    const set = new Set(ids);
    return clone(this.s.vehicles.filter((v) => set.has(v.id)));
  }
  async findVehicleByPlate(plateNo: string) {
    const v = this.s.vehicles.find((x) => x.plate_no === plateNo);
    return v ? clone(v) : null;
  }
  async searchVehiclesByPlate(fragment: string) {
    return clone(this.s.vehicles.filter((v) => v.plate_no.includes(fragment)).slice(0, 50));
  }
  async insertVehicle(v: Omit<Vehicle, "id" | "created_at">) {
    const row: Vehicle = { ...v, id: randomUUID(), created_at: nowIso() };
    this.s.vehicles.push(row);
    return clone(row);
  }
  async updateVehicle(id: string, patch: Partial<Vehicle>) {
    const v = this.s.vehicles.find((x) => x.id === id);
    if (!v) throw notFound("Vehicle");
    Object.assign(v, patch, { id });
    return clone(v);
  }
  async deleteVehicle(id: string) {
    this.s.vehicles = this.s.vehicles.filter((v) => v.id !== id);
    this.s.sessions = this.s.sessions.filter((x) => x.vehicle_id !== id);
  }

  // ---- campus ----
  async listLots() {
    return clone(this.s.lots).sort(lotOrder);
  }
  async insertLot(l: Omit<Lot, "id">) {
    const row = { ...l, id: randomUUID() };
    this.s.lots.push(row);
    return clone(row);
  }
  async updateLot(id: string, patch: Partial<Lot>) {
    const l = this.s.lots.find((x) => x.id === id);
    if (!l) throw notFound("Lot");
    Object.assign(l, patch, { id });
    return clone(l);
  }
  async deleteLot(id: string) {
    const zoneIds = new Set(this.s.zones.filter((z) => z.lot_id === id).map((z) => z.id));
    this.s.sessions = this.s.sessions.filter((x) => !zoneIds.has(x.zone_id));
    this.s.zones = this.s.zones.filter((z) => z.lot_id !== id);
    this.s.walks = this.s.walks.filter((w) => w.lot_id !== id);
    this.s.reports = this.s.reports.filter((r) => r.lot_id !== id);
    this.s.lots = this.s.lots.filter((l) => l.id !== id);
    for (const p of this.s.profiles) if (p.assigned_lot_id === id) p.assigned_lot_id = null;
  }
  async listZones() {
    return clone(this.s.zones);
  }
  async getZoneByCode(code: string) {
    const c = code.trim().toUpperCase();
    const z = this.s.zones.find((x) => x.code.toUpperCase() === c);
    return z ? clone(z) : null;
  }
  async insertZone(z: Omit<Zone, "id" | "updated_at" | "manual_adjustment" | "qr_version">) {
    const row: Zone = { ...z, id: randomUUID(), manual_adjustment: 0, qr_version: 1, updated_at: nowIso() };
    this.s.zones.push(row);
    this.touchZone(row.id);
    return clone(row);
  }
  async updateZone(id: string, patch: Partial<Zone>) {
    const z = this.s.zones.find((x) => x.id === id);
    if (!z) throw notFound("Zone");
    Object.assign(z, patch, { id, updated_at: nowIso() });
    this.touchZone(id);
    return clone(z);
  }
  async deleteZone(id: string) {
    const z = this.s.zones.find((x) => x.id === id);
    this.s.sessions = this.s.sessions.filter((x) => x.zone_id !== id);
    this.s.zones = this.s.zones.filter((x) => x.id !== id);
    if (z) this.s.ticks[z.lot_id] = nowIso();
  }
  async listBlocks() {
    return clone(this.s.blocks);
  }
  async insertBlock(b: Omit<Block, "id">) {
    const row = { ...b, id: randomUUID() };
    this.s.blocks.push(row);
    return clone(row);
  }
  async updateBlock(id: string, patch: Partial<Block>) {
    const b = this.s.blocks.find((x) => x.id === id);
    if (!b) throw notFound("Block");
    Object.assign(b, patch, { id });
    return clone(b);
  }
  async deleteBlock(id: string) {
    this.s.blocks = this.s.blocks.filter((b) => b.id !== id);
    this.s.walks = this.s.walks.filter((w) => w.block_id !== id);
  }
  async listWalks() {
    return clone(this.s.walks);
  }
  async upsertWalk(w: Walk) {
    const existing = this.s.walks.find((x) => x.lot_id === w.lot_id && x.block_id === w.block_id);
    if (existing) existing.walk_minutes = w.walk_minutes;
    else this.s.walks.push({ ...w });
  }
  async deleteWalk(lotId: string, blockId: string) {
    this.s.walks = this.s.walks.filter((w) => !(w.lot_id === lotId && w.block_id === blockId));
  }

  // ---- sessions ----
  async listSessions(f: SessionFilter) {
    const zoneSet = f.zoneIds ? new Set(f.zoneIds) : null;
    const vehSet = f.vehicleIds ? new Set(f.vehicleIds) : null;
    const since = f.since ? new Date(f.since).getTime() : null;
    let rows = this.s.sessions.filter(
      (x) =>
        (!f.userId || x.user_id === f.userId) &&
        (!f.vehicleId || x.vehicle_id === f.vehicleId) &&
        (!vehSet || vehSet.has(x.vehicle_id)) &&
        (!zoneSet || zoneSet.has(x.zone_id)) &&
        (!f.status || f.status.includes(x.status)) &&
        (since == null || new Date(x.checked_in_at).getTime() >= since),
    );
    rows = rows.sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at));
    if (f.limit) rows = rows.slice(0, f.limit);
    return clone(rows);
  }
  async getSession(id: string) {
    const x = this.s.sessions.find((r) => r.id === id);
    return x ? clone(x) : null;
  }
  async insertSession(row: Omit<ParkingSession, "id">) {
    if (row.status === "active" && this.s.sessions.some((x) => x.vehicle_id === row.vehicle_id && x.status === "active")) {
      throw new ActiveSessionConflict();
    }
    const full: ParkingSession = { ...row, id: randomUUID() };
    this.s.sessions.push(full);
    this.touchZone(full.zone_id);
    return clone(full);
  }
  async updateSession(id: string, patch: Partial<ParkingSession>) {
    const x = this.s.sessions.find((r) => r.id === id);
    if (!x) throw notFound("Session");
    Object.assign(x, patch, { id });
    this.touchZone(x.zone_id);
    return clone(x);
  }
  async closeStaleSessions(hours: number) {
    const cutoff = Date.now() - hours * 3_600_000;
    let n = 0;
    for (const x of this.s.sessions) {
      if (x.status === "active" && new Date(x.checked_in_at).getTime() < cutoff) {
        x.status = "auto_closed";
        x.checked_out_at = new Date(new Date(x.checked_in_at).getTime() + hours * 3_600_000).toISOString();
        this.touchZone(x.zone_id);
        n++;
      }
    }
    return n;
  }
  async activeCountsByZone() {
    const out: Record<string, number> = {};
    for (const x of this.s.sessions) if (x.status === "active") out[x.zone_id] = (out[x.zone_id] ?? 0) + 1;
    return out;
  }
  async lotTicks() {
    return { ...this.s.ticks };
  }

  // ---- reports ----
  async listReports(f: { lotId?: string; since?: string } = {}) {
    const since = f.since ? new Date(f.since).getTime() : null;
    return clone(
      this.s.reports
        .filter((r) => (!f.lotId || r.lot_id === f.lotId) && (since == null || new Date(r.created_at).getTime() >= since))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  }
  async insertReport(r: Omit<ViolationReport, "id" | "created_at">) {
    const row: ViolationReport = { ...r, id: randomUUID(), created_at: nowIso() };
    this.s.reports.push(row);
    return clone(row);
  }

  // ---- settings ----
  async getSettings() {
    return { ...this.s.settings };
  }
  async updateSettings(patch: Partial<Settings>) {
    Object.assign(this.s.settings, patch);
    return { ...this.s.settings };
  }

  // ---- privacy / demo ----
  async deleteUserData(userId: string) {
    const touched = new Set(this.s.sessions.filter((x) => x.user_id === userId && x.status === "active").map((x) => x.zone_id));
    this.s.sessions = this.s.sessions.filter((x) => x.user_id !== userId);
    this.s.vehicles = this.s.vehicles.filter((v) => v.owner_id !== userId);
    this.s.reports = this.s.reports.filter((r) => r.reported_by !== userId);
    this.s.profiles = this.s.profiles.filter((p) => p.id !== userId);
    delete this.s.passwords[userId];
    for (const z of touched) this.touchZone(z);
  }
  async resetDemo(seed: SeedData) {
    g.__ppMemState = buildState(seed);
  }
}
