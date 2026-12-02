import "server-only";
import { createClient, type PostgrestError, type SupabaseClient } from "@supabase/supabase-js";
import { lotOrder } from "@/config/campus";
import { env } from "@/lib/env";
import { ActiveSessionConflict, AppError, notFound } from "@/lib/errors";
import type {
  Block, Lot, ParkingSession, Profile, Settings, Vehicle, ViolationReport, Walk, Zone,
} from "@/lib/types";
import type { Repo, SessionFilter } from "./repo";
import { resolveTime, type SeedData } from "./seed";

// The server talks to Postgres with the service-role key after it has checked
// who the user is (src/lib/auth). Authorisation rules live in src/lib/services;
// the RLS policies in supabase/schema.sql are a second line of defence for any
// direct client access (the browser only uses the anon key for Realtime).

const g = globalThis as unknown as { __ppSupabase?: SupabaseClient };

export function serviceClient(): SupabaseClient {
  return (g.__ppSupabase ??= createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }));
}

function check(error: PostgrestError | null) {
  if (!error) return;
  if (error.code === "23505" && error.message.includes("one_active_per_vehicle")) throw new ActiveSessionConflict();
  if (error.code === "23505") throw new AppError(409, "duplicate", "That already exists.");
  if (error.code === "23503") throw new AppError(409, "in_use", "It is still in use elsewhere.");
  throw new AppError(500, "db_error", `Database error: ${error.message}`);
}

function rows<T>(res: { data: unknown; error: PostgrestError | null }): T[] {
  check(res.error);
  return (res.data ?? []) as T[];
}

function row<T>(res: { data: unknown; error: PostgrestError | null }, what = "Item"): T {
  check(res.error);
  if (!res.data) throw notFound(what);
  return res.data as T;
}

function maybe<T>(res: { data: unknown; error: PostgrestError | null }): T | null {
  check(res.error);
  return (res.data ?? null) as T | null;
}

// Short per-instance cache for data that rarely changes (lots, zones, blocks,
// walk times, settings). Saves several database round trips per request.
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return structuredClone(hit.value) as T;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return structuredClone(value);
}
export function clearRepoCache(...keys: string[]) {
  if (!keys.length) cache.clear();
  for (const k of keys) cache.delete(k);
}

const chunk = <T,>(xs: T[], n = 500) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export class SupabaseRepo implements Repo {
  readonly kind = "supabase" as const;
  private get db() {
    return serviceClient();
  }

  // ---- profiles ----
  async getProfile(id: string) {
    return maybe<Profile>(await this.db.from("profiles").select("*").eq("id", id).maybeSingle());
  }
  async getProfileByRegNo(regNo: string) {
    return maybe<Profile>(await this.db.from("profiles").select("*").ilike("reg_no", regNo.trim()).maybeSingle());
  }
  async getProfiles(ids: string[]) {
    if (!ids.length) return [];
    const out: Profile[] = [];
    for (const part of chunk(ids, 200)) out.push(...rows<Profile>(await this.db.from("profiles").select("*").in("id", part)));
    return out;
  }
  async insertProfile(p: Profile) {
    return row<Profile>(await this.db.from("profiles").upsert(p).select().single());
  }

  // ---- vehicles ----
  async listVehicles(ownerId: string) {
    return rows<Vehicle>(await this.db.from("vehicles").select("*").eq("owner_id", ownerId).order("created_at"));
  }
  async getVehicles(ids: string[]) {
    if (!ids.length) return [];
    const out: Vehicle[] = [];
    for (const part of chunk(ids, 200)) out.push(...rows<Vehicle>(await this.db.from("vehicles").select("*").in("id", part)));
    return out;
  }
  async findVehicleByPlate(plateNo: string) {
    return maybe<Vehicle>(await this.db.from("vehicles").select("*").eq("plate_no", plateNo).maybeSingle());
  }
  async searchVehiclesByPlate(fragment: string) {
    return rows<Vehicle>(await this.db.from("vehicles").select("*").ilike("plate_no", `%${fragment}%`).limit(50));
  }
  async insertVehicle(v: Omit<Vehicle, "id" | "created_at">) {
    return row<Vehicle>(await this.db.from("vehicles").insert(v).select().single());
  }
  async updateVehicle(id: string, patch: Partial<Vehicle>) {
    return row<Vehicle>(await this.db.from("vehicles").update(patch).eq("id", id).select().single(), "Vehicle");
  }
  async deleteVehicle(id: string) {
    check((await this.db.from("vehicles").delete().eq("id", id)).error);
  }

  // ---- campus ----
  async listLots() {
    return cached("lots", 60_000, async () => rows<Lot>(await this.db.from("lots").select("*")).sort(lotOrder));
  }
  async insertLot(l: Omit<Lot, "id">) {
    clearRepoCache("lots");
    return row<Lot>(await this.db.from("lots").insert(l).select().single());
  }
  async updateLot(id: string, patch: Partial<Lot>) {
    clearRepoCache("lots");
    return row<Lot>(await this.db.from("lots").update(patch).eq("id", id).select().single(), "Lot");
  }
  async deleteLot(id: string) {
    clearRepoCache();
    check((await this.db.from("lots").delete().eq("id", id)).error);
  }
  async listZones() {
    return cached("zones", 5_000, async () => rows<Zone>(await this.db.from("zones").select("*").order("code")));
  }
  async getZoneByCode(code: string) {
    const c = code.trim().toUpperCase();
    return (await this.listZones()).find((z) => z.code === c) ?? null;
  }
  async insertZone(z: Omit<Zone, "id" | "updated_at" | "manual_adjustment" | "qr_version">) {
    clearRepoCache("zones");
    return row<Zone>(await this.db.from("zones").insert(z).select().single());
  }
  async updateZone(id: string, patch: Partial<Zone>) {
    clearRepoCache("zones");
    return row<Zone>(
      await this.db.from("zones").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select().single(),
      "Zone",
    );
  }
  async deleteZone(id: string) {
    clearRepoCache("zones");
    check((await this.db.from("zones").delete().eq("id", id)).error);
  }
  async listBlocks() {
    return cached("blocks", 60_000, async () => rows<Block>(await this.db.from("blocks").select("*").order("name")));
  }
  async insertBlock(b: Omit<Block, "id">) {
    clearRepoCache("blocks");
    return row<Block>(await this.db.from("blocks").insert(b).select().single());
  }
  async updateBlock(id: string, patch: Partial<Block>) {
    clearRepoCache("blocks");
    return row<Block>(await this.db.from("blocks").update(patch).eq("id", id).select().single(), "Block");
  }
  async deleteBlock(id: string) {
    clearRepoCache("blocks", "walks");
    check((await this.db.from("blocks").delete().eq("id", id)).error);
  }
  async listWalks() {
    return cached("walks", 60_000, async () => rows<Walk>(await this.db.from("lot_block_walk").select("*")));
  }
  async upsertWalk(w: Walk) {
    clearRepoCache("walks");
    check((await this.db.from("lot_block_walk").upsert(w, { onConflict: "lot_id,block_id" })).error);
  }
  async deleteWalk(lotId: string, blockId: string) {
    clearRepoCache("walks");
    check((await this.db.from("lot_block_walk").delete().eq("lot_id", lotId).eq("block_id", blockId)).error);
  }

  // ---- sessions ----
  async listSessions(f: SessionFilter) {
    // PostgREST caps a response at 1000 rows by default, so page through.
    const pageSize = 1000;
    const out: ParkingSession[] = [];
    for (let from = 0; ; from += pageSize) {
      let q = this.db.from("parking_sessions").select("*").order("checked_in_at", { ascending: false });
      if (f.userId) q = q.eq("user_id", f.userId);
      if (f.vehicleId) q = q.eq("vehicle_id", f.vehicleId);
      if (f.vehicleIds) q = q.in("vehicle_id", f.vehicleIds.length ? f.vehicleIds : ["00000000-0000-0000-0000-000000000000"]);
      if (f.zoneIds) q = q.in("zone_id", f.zoneIds.length ? f.zoneIds : ["00000000-0000-0000-0000-000000000000"]);
      if (f.status) q = q.in("status", f.status);
      if (f.since) q = q.gte("checked_in_at", f.since);
      const end = f.limit ? Math.min(from + pageSize, f.limit) - 1 : from + pageSize - 1;
      const page = rows<ParkingSession>(await q.range(from, end));
      out.push(...page);
      if (page.length < end - from + 1 || (f.limit && out.length >= f.limit)) break;
    }
    return out;
  }
  async getSession(id: string) {
    return maybe<ParkingSession>(await this.db.from("parking_sessions").select("*").eq("id", id).maybeSingle());
  }
  async insertSession(s: Omit<ParkingSession, "id">) {
    return row<ParkingSession>(await this.db.from("parking_sessions").insert(s).select().single());
  }
  async updateSession(id: string, patch: Partial<ParkingSession>) {
    return row<ParkingSession>(await this.db.from("parking_sessions").update(patch).eq("id", id).select().single(), "Session");
  }
  async closeStaleSessions(hours: number) {
    const res = await this.db.rpc("close_stale_sessions", { p_hours: hours });
    check(res.error);
    return Number(res.data ?? 0);
  }
  async activeCountsByZone() {
    const data = rows<{ zone_id: string; active_count: number }>(await this.db.from("zone_occupancy").select("zone_id, active_count"));
    return Object.fromEntries(data.map((r) => [r.zone_id, Number(r.active_count)]));
  }
  async lotTicks() {
    const data = rows<{ lot_id: string; updated_at: string }>(await this.db.from("occupancy_ticks").select("lot_id, updated_at"));
    return Object.fromEntries(data.map((r) => [r.lot_id, r.updated_at]));
  }

  // ---- reports ----
  async listReports(f: { lotId?: string; since?: string } = {}) {
    let q = this.db.from("violation_reports").select("*").order("created_at", { ascending: false }).limit(1000);
    if (f.lotId) q = q.eq("lot_id", f.lotId);
    if (f.since) q = q.gte("created_at", f.since);
    return rows<ViolationReport>(await q);
  }
  async insertReport(r: Omit<ViolationReport, "id" | "created_at">) {
    return row<ViolationReport>(await this.db.from("violation_reports").insert(r).select().single());
  }

  // ---- settings ----
  async getSettings() {
    return cached("settings", 30_000, () => this.loadSettings());
  }
  private async loadSettings() {
    const r = maybe<Settings & { id: number }>(await this.db.from("app_settings").select("*").eq("id", 1).maybeSingle());
    if (!r) throw new AppError(500, "no_settings", "app_settings row missing. Run supabase/seed.sql.");
    const { id: _id, ...rest } = r;
    return rest as Settings;
  }
  async updateSettings(patch: Partial<Settings>) {
    clearRepoCache("settings");
    const r = row<Settings & { id: number }>(await this.db.from("app_settings").update(patch).eq("id", 1).select().single());
    const { id: _id, ...rest } = r;
    return rest as Settings;
  }

  // ---- privacy / demo ----
  async deleteUserData(userId: string) {
    check((await this.db.from("parking_sessions").delete().eq("user_id", userId)).error);
    check((await this.db.from("violation_reports").delete().eq("reported_by", userId)).error);
    check((await this.db.from("vehicles").delete().eq("owner_id", userId)).error);
    check((await this.db.from("profiles").delete().eq("id", userId)).error);
  }

  async resetDemo(seed: SeedData) {
    clearRepoCache();
    const db = this.db;
    const all = "00000000-0000-0000-0000-000000000000";
    const now = Date.now();
    // Clear in dependency order. Accounts that signed up for real keep their
    // profile (they just lose vehicles and history); seed profiles are replaced.
    check((await db.from("parking_sessions").delete().neq("id", all)).error);
    check((await db.from("violation_reports").delete().neq("id", all)).error);
    check((await db.from("vehicles").delete().neq("id", all)).error);
    check((await db.from("profiles").update({ assigned_lot_id: null }).neq("id", all)).error);
    check((await db.from("lot_block_walk").delete().neq("walk_minutes", -1)).error);
    check((await db.from("zones").delete().neq("id", all)).error);
    check((await db.from("blocks").delete().neq("id", all)).error);
    check((await db.from("lots").delete().neq("id", all)).error);

    const createdAt = new Date(now - 30 * 86_400_000).toISOString();
    check((await db.from("lots").insert(seed.lots)).error);
    check((await db.from("zones").insert(seed.zones.map((z) => ({ ...z, updated_at: new Date(now).toISOString() })))).error);
    check((await db.from("blocks").insert(seed.blocks)).error);
    check((await db.from("lot_block_walk").insert(seed.walks)).error);
    for (const part of chunk(seed.profiles.map(({ password: _pw, ...p }) => ({ ...p, created_at: createdAt })))) {
      check((await db.from("profiles").upsert(part)).error);
    }
    for (const part of chunk(seed.vehicles.map((v) => ({ ...v, created_at: createdAt })))) {
      check((await db.from("vehicles").insert(part)).error);
    }
    const sessions = seed.sessions.map((s) => ({
      id: s.id, user_id: s.user_id, vehicle_id: s.vehicle_id, zone_id: s.zone_id, note: s.note, status: s.status,
      checked_in_at: resolveTime(s.in, now), checked_out_at: s.out ? resolveTime(s.out, now) : null,
    }));
    for (const part of chunk(sessions)) check((await db.from("parking_sessions").insert(part)).error);
    check((await db.from("violation_reports").insert(seed.reports.map((r) => ({
      id: r.id, reported_by: r.reported_by, plate_no: r.plate_no, lot_id: r.lot_id, location_text: r.location_text,
      created_at: resolveTime(r.at, now),
    })))).error);
    check((await db.from("app_settings").upsert({ id: 1, ...seed.settings })).error);
  }
}
