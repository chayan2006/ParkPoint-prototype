// Deterministic demo-data generator. Pure TypeScript (no server imports) so it
// feeds both the in-memory store and scripts/gen-seed-sql.ts (supabase/seed.sql).
// Times are stored relative to "now" so the seed never goes stale.

import {
  BLOCKS, CAMPUS_UTC_OFFSET_MIN, DEFAULT_SETTINGS, LOTS, SEED_OCCUPANCY_TARGET, WALK_MINUTES,
} from "@/config/campus";
import type { Block, Lot, Profile, SessionStatus, Settings, Vehicle, VehicleType, Walk, Zone } from "@/lib/types";

/** `ago`: minutes before now. `day`/`hm`: N campus days ago at minute-of-day hm (campus time). */
export type TimeRef = { ago: number } | { day: number; hm: number };

export interface SeedSession {
  id: string;
  user_id: string;
  vehicle_id: string;
  zone_id: string;
  status: SessionStatus;
  in: TimeRef;
  out: TimeRef | null;
  note: string | null;
}

export interface SeedReport {
  id: string;
  reported_by: string;
  plate_no: string;
  lot_id: string;
  location_text: string;
  at: TimeRef;
}

export interface SeedProfile extends Omit<Profile, "created_at"> {
  /** Demo password. Only the accounts in DEMO_ACCOUNTS and the named riders get one. */
  password?: string;
}

export interface SeedData {
  lots: Lot[];
  zones: Omit<Zone, "updated_at">[];
  blocks: Block[];
  walks: Walk[];
  profiles: SeedProfile[];
  vehicles: Omit<Vehicle, "created_at">[];
  sessions: SeedSession[];
  reports: SeedReport[];
  settings: Settings;
}

export { DEMO_ACCOUNTS } from "@/config/demo-accounts";

const DAY_MS = 86_400_000;
/** Riders without logins who make up the crowd (see the comment where they are created). */
const BACKGROUND_RIDERS = 380;
const OFFSET_MS = CAMPUS_UTC_OFFSET_MIN * 60_000;

/** Midnight (campus time) `daysAgo` days before `now`, as epoch ms. */
export function campusMidnight(now: number, daysAgo = 0): number {
  return Math.floor((now + OFFSET_MS) / DAY_MS) * DAY_MS - OFFSET_MS - daysAgo * DAY_MS;
}

export function resolveTime(ref: TimeRef, now: number): string {
  const ms = "ago" in ref ? now - ref.ago * 60_000 : campusMidnight(now, ref.day) + ref.hm * 60_000;
  return new Date(ms).toISOString();
}

/** Deterministic ids that are valid UUIDs, e.g. 40000000-0000-4000-8000-000000000012. */
export function seedId(kind: number, n: number): string {
  return `${kind}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Aarav", "Diya", "Kabir", "Ishita", "Arjun", "Meera", "Rohan", "Ananya", "Vikram", "Sana", "Harleen", "Gurpreet", "Nikhil", "Pooja", "Aditya", "Simran", "Rahul", "Kavya", "Manav", "Tanvi", "Yash", "Riya", "Kunal", "Neha", "Jaspreet", "Om", "Priya", "Dev", "Aisha", "Varun"];
const LAST = ["Sharma", "Singh", "Verma", "Gill", "Mehta", "Kaur", "Gupta", "Bansal", "Reddy", "Nair", "Joshi", "Sandhu", "Thakur", "Das", "Malhotra", "Iyer", "Chopra", "Rana", "Saini", "Bhatia"];
const STATES = ["PB", "PB", "PB", "PB", "HR", "HP", "JK", "DL", "UP", "RJ", "BR", "CH"];
const COLORS = ["Black", "White", "Grey", "Red", "Blue", "Silver", "Matte green", "Yellow"];
const NOTES = ["Near pillar 12", "Next to the big tree", "Row 3, blue cover", "By the water cooler", "Last row, left side", "Behind the guard booth", "Near the exit ramp", "Under the shade net"];
const REPORT_PLACES = ["Footpath outside Block 27", "Fire lane behind Block 28", "In front of Block 34 entrance", "Grass strip near Block 56", "Gate 2 service road", "Corner near Block 1 canteen", "Ramp beside Block 38", "Bus bay near Southern Gate"];

export function generateSeed(seed = 20261202): SeedData {
  const rnd = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const weighted = <T,>(items: [T, number][]): T => {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = rnd() * total;
    for (const [v, w] of items) if ((r -= w) <= 0) return v;
    return items[items.length - 1][0];
  };
  const shuffle = <T,>(xs: T[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // ---- campus (from config) ----
  const lots: Lot[] = [];
  const zones: Omit<Zone, "updated_at">[] = [];
  LOTS.forEach((l, i) => {
    const lot: Lot = { id: seedId(1, i + 1), code: l.code, name: l.name, description: l.description, lat: l.lat, lng: l.lng };
    lots.push(lot);
    l.zones.forEach((z) => {
      zones.push({
        id: seedId(2, zones.length + 1), lot_id: lot.id, code: z.code, name: z.name, capacity: z.capacity,
        lat: z.lat, lng: z.lng, is_official: z.isOfficial ?? true, manual_adjustment: 0, qr_version: 1,
      });
    });
  });
  const blocks: Block[] = BLOCKS.map((b, i) => ({ id: seedId(3, i + 1), ...b }));
  const walks: Walk[] = [];
  for (const lot of lots) {
    for (const block of blocks) {
      const m = WALK_MINUTES[lot.code]?.[block.name];
      if (m != null) walks.push({ lot_id: lot.id, block_id: block.id, walk_minutes: m });
    }
  }
  const lotByCode = Object.fromEntries(lots.map((l) => [l.code, l]));
  const mainLot = lotByCode.MAIN ?? lots[0];

  // ---- people ----
  const profiles: SeedProfile[] = [];
  const vehicles: Omit<Vehicle, "created_at">[] = [];
  const usedPlates = new Set<string>();
  const plate = () => {
    for (;;) {
      const p = `${pick(STATES)}${String(int(1, 99)).padStart(2, "0")}${String.fromCharCode(65 + int(0, 25))}${String.fromCharCode(65 + int(0, 25))}${String(int(1, 9999)).padStart(4, "0")}`;
      if (!usedPlates.has(p)) {
        usedPlates.add(p);
        return p;
      }
    }
  };
  const vtype = (): VehicleType => weighted<VehicleType>([["scooter", 0.55], ["motorcycle", 0.35], ["e-bike", 0.1]]);
  const addVehicle = (owner: string, nickname: string | null, fixedPlate?: string, type?: VehicleType) => {
    const p = fixedPlate ?? plate();
    usedPlates.add(p);
    vehicles.push({ id: seedId(5, vehicles.length + 1), owner_id: owner, plate_no: p, nickname, type: type ?? vtype(), color: pick(COLORS) });
  };
  const phone = (n: number) => `00000${String(n).padStart(5, "0")}`; // obviously fake

  // Demo accounts (ids ...001, ...002, ...003)
  profiles.push({ id: seedId(4, 1), full_name: "Demo Rider", reg_no: "12300001", phone: phone(1), role: "rider", assigned_lot_id: null, password: "rider123" });
  profiles.push({ id: seedId(4, 2), full_name: "Demo Attendant", reg_no: "EMP4001", phone: phone(2), role: "attendant", assigned_lot_id: mainLot.id, password: "attend123" });
  profiles.push({ id: seedId(4, 3), full_name: "Demo Admin", reg_no: "ADM0001", phone: phone(3), role: "admin", assigned_lot_id: null, password: "admin123" });
  addVehicle(seedId(4, 1), "Blue scooter", "PB08AB1234", "scooter");
  vehicles[vehicles.length - 1].color = "Blue";

  // 19 more named demo riders (students and a few teachers) -> 20 demo riders in total.
  const usedNames = new Set<string>(["Demo Rider"]);
  const name = () => {
    for (;;) {
      const n = `${pick(FIRST)} ${pick(LAST)}`;
      if (!usedNames.has(n)) {
        usedNames.add(n);
        return n;
      }
    }
  };
  for (let i = 0; i < 19; i++) {
    const id = seedId(4, profiles.length + 1);
    const teacher = i % 6 === 5;
    profiles.push({
      id, full_name: name(), reg_no: teacher ? `EMP${3001 + i}` : `${12300002 + i}`, phone: phone(profiles.length + 1),
      role: "rider", assigned_lot_id: null, password: "demo1234",
    });
    addVehicle(id, null);
    if (i % 7 === 3) addVehicle(id, "Second bike");
  }

  // Background riders (no login). 20 riders cannot fill lots of a realistic
  // size, so these make up the crowd behind the occupancy numbers.
  for (let i = 0; i < BACKGROUND_RIDERS; i++) {
    const id = seedId(4, profiles.length + 1);
    profiles.push({ id, full_name: name(), reg_no: `${12310001 + i}`, phone: phone(profiles.length + 1), role: "rider", assigned_lot_id: null });
    addVehicle(id, null);
  }

  // ---- active sessions: hit the occupancy targets per lot ----
  const sessions: SeedSession[] = [];
  const newSession = (s: Omit<SeedSession, "id">) => sessions.push({ id: seedId(6, sessions.length + 1), ...s });
  const demoVehicleIds = new Set(vehicles.filter((v) => v.owner_id === seedId(4, 1)).map((v) => v.id));
  const pool = shuffle(vehicles.filter((v) => !demoVehicleIds.has(v.id) && v.nickname !== "Second bike"));
  let overstays = 0;
  for (const lot of lots) {
    const target = SEED_OCCUPANCY_TARGET[lot.code] ?? 0.4;
    const lotZones = zones.filter((z) => z.lot_id === lot.id);
    const lotCap = lotZones.reduce((s, z) => s + z.capacity, 0);
    const counts = lotZones.map((z) => Math.floor(z.capacity * target));
    let rem = Math.round(lotCap * target) - counts.reduce((a, b) => a + b, 0);
    for (let i = 0; rem > 0; i = (i + 1) % counts.length, rem--) counts[i]++;
    lotZones.forEach((z, zi) => {
      for (let k = 0; k < counts[zi]; k++) {
        const v = pool.pop();
        if (!v) return;
        const overstay = lot.id === mainLot.id && overstays < 3 && k === 0;
        if (overstay) overstays++;
        newSession({
          user_id: v.owner_id, vehicle_id: v.id, zone_id: z.id, status: "active",
          in: { ago: overstay ? int(500, 640) : int(8, 320) }, out: null,
          note: rnd() < 0.3 ? pick(NOTES) : null,
        });
      }
    });
  }

  // ---- history: 21 days, simulated in time order against real capacity ----
  // Every vehicle has a home lot (where it is parked right now, or a weighted
  // pick). When their lot is full, most riders park unofficially nearby (no
  // check-in) and the rest ride on to another lot: the problem this app is
  // meant to fix.
  const southId = lotByCode.SOUTH?.id ?? lots[1]?.id ?? mainLot.id;
  const eastId = lotByCode.EAST?.id ?? lots[2]?.id ?? mainLot.id;
  const lotWeights: [string, number][] = [[mainLot.id, 0.6], [southId, 0.24], [eastId, 0.16]];
  const zonesByLot = new Map<string, Omit<Zone, "updated_at">[]>();
  for (const z of zones) zonesByLot.set(z.lot_id, [...(zonesByLot.get(z.lot_id) ?? []), z]);
  const lotOfZone = new Map(zones.map((z) => [z.id, z.lot_id]));
  const homeLot = new Map<string, string>();
  for (const x of sessions) homeLot.set(x.vehicle_id, lotOfZone.get(x.zone_id)!);
  for (const v of vehicles) if (!homeLot.has(v.id)) homeLot.set(v.id, demoVehicleIds.has(v.id) ? mainLot.id : weighted(lotWeights));

  // First classes start on the hour; most riders arrive for 9:00 and stay most of the day.
  const slots: [number, number][] = [[540, 0.5], [600, 0.14], [660, 0.1], [720, 0.08], [780, 0.1], [840, 0.06], [900, 0.02]];
  const stayHours: [number, number][] = [[2, 0.06], [3, 0.1], [4, 0.16], [5, 0.22], [6, 0.24], [7, 0.16], [8, 0.06]];
  const now = Date.now();
  for (let day = 1; day <= 21; day++) {
    const weekday = new Date(campusMidnight(now, day) + OFFSET_MS).getUTCDay(); // 0 = Sunday
    const weekend = weekday === 0 || weekday === 6;
    const pCome = weekday === 0 ? 0.05 : weekday === 6 ? 0.15 : 0.85;
    const trips: { v: (typeof vehicles)[number]; inHm: number; outHm: number; status: SessionStatus; lot: string }[] = [];
    for (const v of vehicles) {
      const second = v.nickname === "Second bike";
      if (rnd() > (second ? pCome * 0.15 : pCome)) continue;
      let inHm: number;
      let outHm: number;
      if (weekend) {
        inHm = int(600, 900);
        outHm = inHm + int(60, 180);
      } else {
        const slot = weighted(slots);
        inHm = slot - int(3, 22);
        outHm = Math.min(slot + weighted(stayHours) * 60 + int(2, 14), 19 * 60);
      }
      const r = rnd();
      const status: SessionStatus = r < 0.015 ? "auto_closed" : r < 0.035 ? "moved" : "completed";
      if (status === "auto_closed") outHm = inHm + 12 * 60;
      if (status === "moved") outHm = inHm + int(4, 25);
      trips.push({ v, inHm, outHm, status, lot: rnd() < 0.9 ? homeLot.get(v.id)! : weighted(lotWeights) });
    }
    trips.sort((a, b) => a.inHm - b.inHm);
    const parked: { outHm: number; zoneId: string }[] = [];
    const used = new Map<string, number>();
    for (const t of trips) {
      for (let i = parked.length - 1; i >= 0; i--) {
        if (parked[i].outHm <= t.inHm) {
          used.set(parked[i].zoneId, (used.get(parked[i].zoneId) ?? 1) - 1);
          parked.splice(i, 1);
        }
      }
      const homeFull = (zonesByLot.get(t.lot) ?? []).every((z) => (used.get(z.id) ?? 0) >= z.capacity);
      if (homeFull && rnd() < 0.6) continue; // parked unofficially, no check-in
      const order = [t.lot, ...shuffle(lots.map((l) => l.id).filter((id) => id !== t.lot))];
      let zone: Omit<Zone, "updated_at"> | null = null;
      for (const lotId of order) {
        const open = (zonesByLot.get(lotId) ?? []).filter((z) => (used.get(z.id) ?? 0) < z.capacity);
        if (open.length) {
          zone = weighted(open.map((z) => [z, z.capacity - (used.get(z.id) ?? 0)] as [typeof z, number]));
          break;
        }
      }
      if (!zone) continue; // every lot full: parked unofficially, so no check-in
      used.set(zone.id, (used.get(zone.id) ?? 0) + 1);
      parked.push({ outHm: t.outHm, zoneId: zone.id });
      newSession({
        user_id: t.v.owner_id, vehicle_id: t.v.id, zone_id: zone.id, status: t.status,
        in: { day, hm: t.inHm }, out: { day, hm: t.outHm }, note: rnd() < 0.15 ? pick(NOTES) : null,
      });
    }
  }

  // ---- unofficial-parking reports ----
  const reports: SeedReport[] = [];
  const reportLots: [string, number][] = [[mainLot.id, 8], [lotByCode.SOUTH?.id ?? mainLot.id, 3], [lotByCode.EAST?.id ?? mainLot.id, 3]];
  for (let i = 0; i < 14; i++) {
    reports.push({
      id: seedId(7, i + 1), reported_by: seedId(4, 2), plate_no: plate(), lot_id: weighted(reportLots),
      location_text: pick(REPORT_PLACES), at: { day: int(1, 20), hm: int(540, 960) },
    });
  }

  return { lots, zones, blocks, walks, profiles, vehicles, sessions, reports, settings: { ...DEFAULT_SETTINGS } };
}
