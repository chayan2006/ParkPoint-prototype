import type {
  Block, Lot, ParkingSession, Profile, SessionStatus, Settings, Vehicle, ViolationReport, Walk, Zone,
} from "@/lib/types";
import type { SeedData } from "./seed";

export interface SessionFilter {
  userId?: string;
  vehicleId?: string;
  vehicleIds?: string[];
  zoneIds?: string[];
  status?: SessionStatus[];
  /** checked_in_at >= since */
  since?: string;
  limit?: number;
}

/**
 * The single data-access interface. Two implementations:
 *  - MemoryRepo (demo mode, no setup needed)
 *  - SupabaseRepo (Postgres via Supabase, used when the env vars are set)
 * Business rules live in src/lib/services and only talk to this interface.
 */
export interface Repo {
  readonly kind: "memory" | "supabase";

  // profiles
  getProfile(id: string): Promise<Profile | null>;
  getProfileByRegNo(regNo: string): Promise<Profile | null>;
  getProfiles(ids: string[]): Promise<Profile[]>;
  insertProfile(p: Profile): Promise<Profile>;

  // vehicles
  listVehicles(ownerId: string): Promise<Vehicle[]>;
  getVehicles(ids: string[]): Promise<Vehicle[]>;
  findVehicleByPlate(plateNo: string): Promise<Vehicle | null>;
  searchVehiclesByPlate(fragment: string): Promise<Vehicle[]>;
  insertVehicle(v: Omit<Vehicle, "id" | "created_at">): Promise<Vehicle>;
  updateVehicle(id: string, patch: Partial<Omit<Vehicle, "id" | "owner_id">>): Promise<Vehicle>;
  deleteVehicle(id: string): Promise<void>;

  // campus
  listLots(): Promise<Lot[]>;
  insertLot(l: Omit<Lot, "id">): Promise<Lot>;
  updateLot(id: string, patch: Partial<Omit<Lot, "id">>): Promise<Lot>;
  deleteLot(id: string): Promise<void>;
  listZones(): Promise<Zone[]>;
  getZoneByCode(code: string): Promise<Zone | null>;
  insertZone(z: Omit<Zone, "id" | "updated_at" | "manual_adjustment" | "qr_version">): Promise<Zone>;
  updateZone(id: string, patch: Partial<Omit<Zone, "id" | "updated_at">>): Promise<Zone>;
  deleteZone(id: string): Promise<void>;
  listBlocks(): Promise<Block[]>;
  insertBlock(b: Omit<Block, "id">): Promise<Block>;
  updateBlock(id: string, patch: Partial<Omit<Block, "id">>): Promise<Block>;
  deleteBlock(id: string): Promise<void>;
  listWalks(): Promise<Walk[]>;
  upsertWalk(w: Walk): Promise<void>;
  deleteWalk(lotId: string, blockId: string): Promise<void>;

  // sessions
  listSessions(f: SessionFilter): Promise<ParkingSession[]>;
  getSession(id: string): Promise<ParkingSession | null>;
  /** Throws ActiveSessionConflict if the vehicle already has an active session. */
  insertSession(s: Omit<ParkingSession, "id">): Promise<ParkingSession>;
  updateSession(id: string, patch: Partial<Omit<ParkingSession, "id">>): Promise<ParkingSession>;
  /** Auto-closes active sessions older than `hours`. Returns how many were closed. */
  closeStaleSessions(hours: number): Promise<number>;
  /** zone_id -> number of active sessions (the zone_occupancy view). */
  activeCountsByZone(): Promise<Record<string, number>>;
  /** lot_id -> ISO time of the last change that affected its occupancy. */
  lotTicks(): Promise<Record<string, string>>;

  // reports
  listReports(f?: { lotId?: string; since?: string }): Promise<ViolationReport[]>;
  insertReport(r: Omit<ViolationReport, "id" | "created_at">): Promise<ViolationReport>;

  // settings
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;

  // privacy + demo
  /** Deletes the user's sessions, vehicles, reports and profile. */
  deleteUserData(userId: string): Promise<void>;
  /** Replaces all data with a freshly generated seed. */
  resetDemo(seed: SeedData): Promise<void>;
}
