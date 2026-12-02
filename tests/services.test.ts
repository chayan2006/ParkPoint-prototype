import { beforeEach, describe, expect, it } from "vitest";
import { getRepo } from "@/lib/data";
import { generateSeed } from "@/lib/data/seed";
import { signZone } from "@/lib/qr";
import { getAnalytics } from "@/lib/services/admin";
import { getOccupancy } from "@/lib/services/occupancy";
import { checkIn, checkOut, getMyActive, getScanContext } from "@/lib/services/parking";
import { adjustZone, attendantCheckout, getAttendantView } from "@/lib/services/staff";
import type { Profile } from "@/lib/types";

const RIDER = "40000000-0000-4000-8000-000000000001";
const ATTENDANT = "40000000-0000-4000-8000-000000000002";
const BIKE = "50000000-0000-4000-8000-000000000001";
const profile = async (id: string) => (await getRepo().getProfile(id)) as Profile;
const k = (code: string) => signZone(code, 1);
const zoneOcc = async (code: string) => (await getOccupancy()).flatMap((l) => l.zones).find((z) => z.code === code)!;

beforeEach(async () => {
  await getRepo().resetDemo(generateSeed());
});

describe("scan and check-in", () => {
  it("rejects a QR with a bad signature", async () => {
    await expect(getScanContext(await profile(RIDER), "MAIN-A", "forged")).rejects.toMatchObject({ code: "invalid_qr" });
  });

  it("parks, then the same scan is a check-out, and occupancy follows", async () => {
    const rider = await profile(RIDER);
    const before = await zoneOcc("MAIN-A");
    const res = await checkIn(rider, { zoneCode: "MAIN-A", sig: k("MAIN-A"), vehicleId: BIKE, note: "near pillar 12" });
    expect(res.status).toBe("parked");
    if (res.status !== "parked") return;
    expect(res.session.lot?.name).toBe("Main Parking");
    expect(res.session.zone?.name).toBe("Zone A");
    expect((await zoneOcc("MAIN-A")).occupied).toBe(before.occupied + 1);

    const ctx = await getScanContext(rider, "MAIN-A", k("MAIN-A"));
    expect(ctx.active.some((s) => s.zone?.code === "MAIN-A")).toBe(true);
    expect((await checkIn(rider, { zoneCode: "MAIN-A", sig: k("MAIN-A"), vehicleId: BIKE })).status).toBe("already_here");

    const closed = await checkOut(rider, { zoneCode: "MAIN-A", sig: k("MAIN-A") });
    expect(closed.status).toBe("completed");
    expect((await zoneOcc("MAIN-A")).occupied).toBe(before.occupied);
    expect(await getMyActive(rider)).toHaveLength(0);
  });

  it("asks before moving a bike that is checked in elsewhere, then moves it", async () => {
    const rider = await profile(RIDER);
    await checkIn(rider, { zoneCode: "MAIN-A", sig: k("MAIN-A"), vehicleId: BIKE });
    const ask = await checkIn(rider, { zoneCode: "SOUTH-B", sig: k("SOUTH-B"), vehicleId: BIKE });
    expect(ask.status).toBe("needs_move");
    const moved = await checkIn(rider, { zoneCode: "SOUTH-B", sig: k("SOUTH-B"), vehicleId: BIKE, confirmMove: true });
    expect(moved.status).toBe("parked");
    const active = await getMyActive(rider);
    expect(active.map((s) => s.zone?.code)).toEqual(["SOUTH-B"]);
    const history = await getRepo().listSessions({ userId: RIDER, limit: 2 });
    expect(history.map((s) => s.status).sort()).toEqual(["active", "moved"]);
  });

  it("says 'Zone full' and points to the nearest zone with space", async () => {
    const rider = await profile(RIDER);
    const zone = (await getRepo().getZoneByCode("MAIN-C"))!;
    const occ = await zoneOcc("MAIN-C");
    await getRepo().updateZone(zone.id, { manual_adjustment: occ.free });
    const res = await checkIn(rider, { zoneCode: "MAIN-C", sig: k("MAIN-C"), vehicleId: BIKE });
    expect(res.status).toBe("zone_full");
    if (res.status === "zone_full") {
      expect(res.alternative?.same_lot).toBe(true);
      expect(res.alternative?.free).toBeGreaterThan(0);
    }
  });

  it("won't park someone else's vehicle", async () => {
    const rider = await profile(RIDER);
    await expect(checkIn(rider, { zoneCode: "MAIN-A", sig: k("MAIN-A"), vehicleId: "50000000-0000-4000-8000-000000000005" })).rejects.toMatchObject({ status: 400 });
  });
});

describe("attendant", () => {
  it("sees plate, name and zone only, for their own lot, and can check out", async () => {
    const att = await profile(ATTENDANT);
    await checkIn(await profile(RIDER), { zoneCode: "MAIN-A", sig: k("MAIN-A"), vehicleId: BIKE });
    const view = await getAttendantView(att, "10000000-0000-4000-8000-000000000002", "PB08AB");
    expect(view.lot.code).toBe("MAIN"); // locked to the assigned lot
    const row = view.sessions.find((s) => s.plate_no === "PB08AB1234")!;
    expect(row.rider_name).toBe("Demo Rider");
    expect(Object.keys(row).sort()).toEqual(["checked_in_at", "id", "overstay", "plate_no", "rider_name", "zone_code", "zone_name"]);
    await attendantCheckout(att, row.id);
    expect(await getMyActive(await profile(RIDER))).toHaveLength(0);
  });

  it("corrects drift from a physical count", async () => {
    const att = await profile(ATTENDANT);
    const zone = (await getRepo().getZoneByCode("MAIN-B"))!;
    const res = await adjustZone(att, zone.id, { counted: 39 });
    expect(res.occupied).toBe(39);
    const south = (await getRepo().getZoneByCode("SOUTH-A"))!;
    await expect(adjustZone(att, south.id, { delta: 1 })).rejects.toMatchObject({ status: 403 });
  });
});

describe("analytics", () => {
  it("shows Main filling at class time while other lots keep space", async () => {
    const a = await getAnalytics(21);
    const util = Object.fromEntries(a.utilisation.map((u) => [u.code, u]));
    expect(util.MAIN.peak_pct).toBeGreaterThanOrEqual(90);
    expect(util.SOUTH.peak_pct).toBeLessThan(util.MAIN.peak_pct);
    expect(a.kpis.checkins).toBeGreaterThan(1000);
    expect(a.heatmap).toHaveLength(7);
  });
});
