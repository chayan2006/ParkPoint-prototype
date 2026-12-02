import { describe, expect, it } from "vitest";
import { generateSeed } from "@/lib/data/seed";
import { levelForPct } from "@/lib/levels";
import { formatPlate, isPlausiblePlate, normalizePlate } from "@/lib/plate";
import { signZone, verifyZoneSig } from "@/lib/qr";
import { occupancyPenalty, recommend } from "@/lib/services/recommend";
import type { LotOccupancy } from "@/lib/types";

const lot = (lot_id: string, code: string, name: string, pct: number, free: number): LotOccupancy => ({
  lot_id, code, name, description: "", lat: 0, lng: 0, capacity: 100, occupied: 100 - free, free, pct, level: levelForPct(pct), last_updated: null,
  zones: [{ zone_id: `${code}-A`, code: `${code}-A`, name: "Zone A", lot_id, capacity: 100, active: 100 - free, manual_adjustment: 0, occupied: 100 - free, free, pct, level: levelForPct(pct), is_official: true, lat: 0, lng: 0 }],
});

describe("occupancy colours", () => {
  it("uses green below 60, amber 60-85, red above 85", () => {
    expect(levelForPct(59)).toBe("low");
    expect(levelForPct(60)).toBe("mid");
    expect(levelForPct(85)).toBe("mid");
    expect(levelForPct(86)).toBe("high");
  });
});

describe("recommendation", () => {
  const walks = [
    { lot_id: "m", block_id: "b28", walk_minutes: 2 },
    { lot_id: "s", block_id: "b28", walk_minutes: 7 },
    { lot_id: "e", block_id: "b28", walk_minutes: 10 },
  ];
  it("penalty is zero up to 60%, small to 85%, heavy above", () => {
    expect(occupancyPenalty(50)).toBe(0);
    expect(occupancyPenalty(85)).toBeCloseTo(3);
    expect(occupancyPenalty(100)).toBeCloseTo(15);
    expect(occupancyPenalty(95)).toBeGreaterThan(occupancyPenalty(90));
  });
  it("sends riders past a crowded lot to one with space, with a reason", () => {
    const r = recommend([lot("m", "MAIN", "Main Parking", 90, 12), lot("s", "SOUTH", "Southern Gate Parking", 45, 60), lot("e", "EAST", "Eastern Gate Parking", 40, 60)], walks, "b28");
    expect(r.top?.code).toBe("SOUTH");
    expect(r.reason).toBe("Southern Gate: 5 min longer walk, but 55% free. Main is 90% full.");
    expect(r.ranked.map((x) => x.code)).toEqual(["SOUTH", "MAIN", "EAST"]);
  });
  it("keeps the closest lot when it has room", () => {
    const r = recommend([lot("m", "MAIN", "Main Parking", 50, 50), lot("s", "SOUTH", "Southern Gate Parking", 45, 60)], walks, "b28");
    expect(r.top?.code).toBe("MAIN");
    expect(r.reason).toContain("shortest walk");
  });
  it("skips full lots", () => {
    const r = recommend([lot("m", "MAIN", "Main Parking", 100, 0), lot("s", "SOUTH", "Southern Gate Parking", 80, 20)], walks, "b28");
    expect(r.top?.code).toBe("SOUTH");
    expect(r.ranked[1].score).toBeNull();
  });
});

describe("number plates", () => {
  it("normalises and formats Indian plates", () => {
    expect(normalizePlate("pb 08-ab 1234")).toBe("PB08AB1234");
    expect(formatPlate("PB08AB1234")).toBe("PB08 AB 1234");
    expect(isPlausiblePlate("PB08AB1234")).toBe(true);
    expect(isPlausiblePlate("hello")).toBe(false);
  });
});

describe("signed zone QR", () => {
  it("verifies its own signature and rejects others", () => {
    const sig = signZone("MAIN-A", 1);
    expect(verifyZoneSig("MAIN-A", 1, sig)).toBe(true);
    expect(verifyZoneSig("MAIN-B", 1, sig)).toBe(false);
    expect(verifyZoneSig("MAIN-A", 1, "x")).toBe(false);
    expect(verifyZoneSig("MAIN-A", 1, null)).toBe(false);
  });
  it("regenerating (version bump) voids the old print", () => {
    expect(verifyZoneSig("MAIN-A", 2, signZone("MAIN-A", 1))).toBe(false);
  });
});

describe("seed", () => {
  const seed = generateSeed();
  it("is deterministic", () => {
    expect(generateSeed().sessions.length).toBe(seed.sessions.length);
  });
  it("has 3 lots with zones A-C and one demo account per role", () => {
    expect(seed.zones.map((z) => z.code)).toEqual(["MAIN-A", "MAIN-B", "MAIN-C", "SOUTH-A", "SOUTH-B", "SOUTH-C", "EAST-A", "EAST-B", "EAST-C"]);
    expect(new Set(seed.profiles.filter((p) => p.password).map((p) => p.role))).toEqual(new Set(["rider", "attendant", "admin"]));
  });
  it("hits the target occupancy: Main ~90%, Southern ~45%, Eastern ~40%", () => {
    for (const [code, target] of [["MAIN", 90], ["SOUTH", 45], ["EAST", 40]] as const) {
      const lotId = seed.lots.find((l) => l.code === code)!.id;
      const zones = seed.zones.filter((z) => z.lot_id === lotId);
      const cap = zones.reduce((s, z) => s + z.capacity, 0);
      const active = seed.sessions.filter((s) => s.status === "active" && zones.some((z) => z.id === s.zone_id)).length;
      expect(Math.abs(Math.round((active / cap) * 100) - target)).toBeLessThanOrEqual(1);
    }
  });
  it("never has two active sessions for one vehicle, and the demo rider starts unparked", () => {
    const active = seed.sessions.filter((s) => s.status === "active");
    expect(new Set(active.map((s) => s.vehicle_id)).size).toBe(active.length);
    expect(active.some((s) => s.user_id === seed.profiles[0].id)).toBe(false);
  });
});
