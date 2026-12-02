import "server-only";
import { getRepo } from "@/lib/data";
import { generateSeed } from "@/lib/data/seed";
import { getOccupancy } from "./occupancy";

// "Simulate class-change rush": ~30 s of live changes so the dashboards can be
// shown moving. First a wave of riders leaving (class ends), then a bigger
// wave arriving that fills Main and spills into the other lots.

const TICK_MS = 2000;
const TOTAL = 15;
const LEAVE_STEPS = 4;

interface RushState {
  running: boolean;
  step: number;
  startedAt: string | null;
  timer: ReturnType<typeof setInterval> | null;
  log: string[];
}

const g = globalThis as unknown as { __ppRush?: RushState; __ppStaleCheck?: number };
const state = (): RushState => (g.__ppRush ??= { running: false, step: 0, startedAt: null, timer: null, log: [] });

export function rushStatus() {
  const s = state();
  return {
    running: s.running, step: s.step, total: TOTAL, started_at: s.startedAt,
    phase: !s.running && s.step >= TOTAL ? "done" : s.step < LEAVE_STEPS ? "leaving" : "arriving",
    log: s.log.slice(-6),
  };
}

function stopRush() {
  const s = state();
  if (s.timer) clearInterval(s.timer);
  s.timer = null;
  s.running = false;
}

async function tick() {
  const s = state();
  const repo = getRepo();
  const rnd = Math.random;
  if (s.step < LEAVE_STEPS) {
    // Class ends: ~7% of parked bikes leave each step (never the demo accounts' bikes).
    const active = await repo.listSessions({ status: ["active"] });
    const leaving = active.filter((x) => !isDemoAccount(x.user_id) && rnd() < 0.07);
    const now = new Date().toISOString();
    for (const x of leaving) await repo.updateSession(x.id, { status: "completed", checked_out_at: now });
    s.log.push(`Class ended: ${leaving.length} bikes left`);
  } else {
    // Next class: arrivals prefer Main, then spill over.
    const [lots, zones, sessions] = await Promise.all([getOccupancy(), repo.listZones(), repo.listSessions({ status: ["active"] })]);
    const busyVehicles = new Set(sessions.map((x) => x.vehicle_id));
    const free = new Map(lots.flatMap((l) => l.zones.map((z) => [z.zone_id, z.free] as const)));
    const lotOrder = (): string[] => {
      const r = rnd();
      const codes = r < 0.62 ? ["MAIN", "SOUTH", "EAST"] : r < 0.85 ? ["SOUTH", "MAIN", "EAST"] : ["EAST", "MAIN", "SOUTH"];
      return codes.map((c) => lots.find((l) => l.code === c)?.lot_id).filter(Boolean) as string[];
    };
    const idle = await idleVehicles(busyVehicles);
    let arrived = 0;
    const perLot: Record<string, number> = {};
    const arrivals = 6 + Math.floor(rnd() * 4);
    for (let i = 0; i < arrivals && idle.length; i++) {
      const order = [...lotOrder(), ...lots.map((l) => l.lot_id)];
      let zoneId: string | null = null;
      for (const lotId of order) {
        const candidates = zones.filter((z) => z.lot_id === lotId && z.is_official && (free.get(z.id) ?? 0) > 0);
        if (candidates.length) {
          zoneId = candidates.sort((a, b) => (free.get(b.id) ?? 0) - (free.get(a.id) ?? 0))[0].id;
          break;
        }
      }
      if (!zoneId) break;
      const v = idle.splice(Math.floor(rnd() * idle.length), 1)[0];
      await repo.insertSession({
        user_id: v.owner_id, vehicle_id: v.id, zone_id: zoneId, note: null, photo_url: null, status: "active",
        checked_in_at: new Date().toISOString(), checked_out_at: null, checkin_lat: null, checkin_lng: null,
      });
      free.set(zoneId, (free.get(zoneId) ?? 1) - 1);
      const code = lots.find((l) => l.zones.some((z) => z.zone_id === zoneId))?.code ?? "?";
      perLot[code] = (perLot[code] ?? 0) + 1;
      arrived++;
    }
    s.log.push(`Next class: ${arrived} arrived (${Object.entries(perLot).map(([k, n]) => `${k} ${n}`).join(", ") || "lots full"})`);
  }
  s.step++;
  if (s.step >= TOTAL) stopRush();
}

const DEMO_IDS = new Set(["40000000-0000-4000-8000-000000000001", "40000000-0000-4000-8000-000000000002", "40000000-0000-4000-8000-000000000003"]);
const isDemoAccount = (userId: string) => DEMO_IDS.has(userId);

/** Background riders' vehicles that are not parked right now. */
async function idleVehicles(busy: Set<string>) {
  const repo = getRepo();
  const seed = generateSeed();
  const candidates = seed.vehicles.filter((v) => !busy.has(v.id) && !isDemoAccount(v.owner_id));
  // Make sure they still exist (an admin may have deleted some).
  const existing = new Set((await repo.getVehicles(candidates.map((v) => v.id))).map((v) => v.id));
  return candidates.filter((v) => existing.has(v.id));
}

export function startRush() {
  const s = state();
  if (s.running) return rushStatus();
  s.running = true;
  s.step = 0;
  s.startedAt = new Date().toISOString();
  s.log = [];
  let busy = false;
  s.timer = setInterval(() => {
    if (busy) return;
    busy = true;
    tick()
      .catch((e) => {
        console.error("[demo rush]", e);
        stopRush();
      })
      .finally(() => {
        busy = false;
      });
  }, TICK_MS);
  return rushStatus();
}

export async function resetDemoData() {
  stopRush();
  const s = state();
  s.step = 0;
  s.log = [];
  await getRepo().resetDemo(generateSeed());
  g.__ppStaleCheck = 0;
  return { ok: true, reset_at: new Date().toISOString() };
}
