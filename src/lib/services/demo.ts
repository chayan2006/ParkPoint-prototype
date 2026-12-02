import "server-only";
import { getRepo } from "@/lib/data";
import { hasPgUrl, reseedViaPg } from "@/lib/data/pg-admin";
import { generateSeed } from "@/lib/data/seed";
import { clearRepoCache } from "@/lib/data/supabase-repo";
import { env } from "@/lib/env";
import { badRequest } from "@/lib/errors";
import { getOccupancy } from "./occupancy";

// "Simulate class-change rush": ~30 s of live changes so the dashboards can be
// shown moving. The browser calls one step every 2 s (stateless on the server,
// so it also works on serverless hosting): steps 0-3 = class ends, riders
// leave; steps 4-14 = next class, arrivals fill Main and spill over.

export const RUSH_STEPS = 15;
const LEAVE_STEPS = 4;
const DEMO_IDS = new Set(["40000000-0000-4000-8000-000000000001", "40000000-0000-4000-8000-000000000002", "40000000-0000-4000-8000-000000000003"]);
const isDemoAccount = (userId: string) => DEMO_IDS.has(userId);

/** Background riders' vehicles that are not parked right now. */
async function idleVehicles(busy: Set<string>) {
  const candidates = generateSeed().vehicles.filter((v) => !busy.has(v.id) && !isDemoAccount(v.owner_id));
  const existing = new Set((await getRepo().getVehicles(candidates.map((v) => v.id))).map((v) => v.id));
  return candidates.filter((v) => existing.has(v.id));
}

export async function rushStep(step: number): Promise<{ step: number; total: number; phase: "leaving" | "arriving"; message: string }> {
  if (!Number.isInteger(step) || step < 0 || step >= RUSH_STEPS) throw badRequest("Invalid step.");
  const repo = getRepo();
  const rnd = Math.random;

  if (step < LEAVE_STEPS) {
    const active = await repo.listSessions({ status: ["active"] });
    const leaving = active.filter((x) => !isDemoAccount(x.user_id) && rnd() < 0.07);
    const now = new Date().toISOString();
    await Promise.all(leaving.map((x) => repo.updateSession(x.id, { status: "completed", checked_out_at: now })));
    return { step, total: RUSH_STEPS, phase: "leaving", message: `Class ended: ${leaving.length} bikes left` };
  }

  const [lots, zones, sessions] = await Promise.all([getOccupancy(), repo.listZones(), repo.listSessions({ status: ["active"] })]);
  const free = new Map(lots.flatMap((l) => l.zones.map((z) => [z.zone_id, z.free] as const)));
  const idle = await idleVehicles(new Set(sessions.map((x) => x.vehicle_id)));
  const lotOrder = (): string[] => {
    const r = rnd();
    const codes = r < 0.62 ? ["MAIN", "SOUTH", "EAST"] : r < 0.85 ? ["SOUTH", "MAIN", "EAST"] : ["EAST", "MAIN", "SOUTH"];
    return [...(codes.map((c) => lots.find((l) => l.code === c)?.lot_id).filter(Boolean) as string[]), ...lots.map((l) => l.lot_id)];
  };
  const perLot: Record<string, number> = {};
  const inserts: Promise<unknown>[] = [];
  const arrivals = 6 + Math.floor(rnd() * 4);
  for (let i = 0; i < arrivals && idle.length; i++) {
    let zoneId: string | null = null;
    for (const lotId of lotOrder()) {
      const open = zones.filter((z) => z.lot_id === lotId && z.is_official && (free.get(z.id) ?? 0) > 0);
      if (open.length) {
        zoneId = open.sort((a, b) => (free.get(b.id) ?? 0) - (free.get(a.id) ?? 0))[0].id;
        break;
      }
    }
    if (!zoneId) break;
    const v = idle.splice(Math.floor(rnd() * idle.length), 1)[0];
    free.set(zoneId, (free.get(zoneId) ?? 1) - 1);
    const code = lots.find((l) => l.zones.some((z) => z.zone_id === zoneId))?.code ?? "?";
    perLot[code] = (perLot[code] ?? 0) + 1;
    inserts.push(
      repo
        .insertSession({
          user_id: v.owner_id, vehicle_id: v.id, zone_id: zoneId, note: null, photo_url: null, status: "active",
          checked_in_at: new Date().toISOString(), checked_out_at: null, checkin_lat: null, checkin_lng: null,
        })
        .catch(() => null), // another step may have parked it already
    );
  }
  await Promise.all(inserts);
  const n = Object.values(perLot).reduce((a, b) => a + b, 0);
  return { step, total: RUSH_STEPS, phase: "arriving", message: `Next class: ${n} arrived (${Object.entries(perLot).map(([k, c]) => `${k} ${c}`).join(", ") || "lots full"})` };
}

export async function resetDemoData() {
  // With a Postgres connection, reload seed.sql in one transaction (fast);
  // otherwise rebuild through the repository (demo memory or Supabase REST).
  if (env.mode === "supabase" && hasPgUrl()) {
    await reseedViaPg();
    clearRepoCache();
  }
  else await getRepo().resetDemo(generateSeed());
  (globalThis as unknown as { __ppStaleCheck?: number }).__ppStaleCheck = 0;
  return { ok: true, reset_at: new Date().toISOString() };
}
