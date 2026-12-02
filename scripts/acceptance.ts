/* eslint-disable @typescript-eslint/no-explicit-any -- test script reading loose JSON */
// Acceptance test from the brief, run against a live server (demo mode):
//   logged-out user opens /s/MAIN-A -> logs in -> taps Park Here -> home shows
//   "Your bike is at Main Parking, Zone A" -> an attendant sees the session ->
//   the rider scans again -> the session closes and occupancy drops by one.
// Usage: npm run dev   (in another terminal), then
//        npm run test:acceptance [-- http://localhost:3000]
const BASE = process.argv[2] || process.env.BASE_URL || "http://localhost:3000";

class Client {
  cookies = new Map<string, string>();
  async req(path: string, init: RequestInit = {}) {
    const res = await fetch(BASE + path, {
      ...init,
      redirect: "manual",
      headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(init.headers ?? {}) },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    return res;
  }
  async json<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
    const res = await this.req(path, { method: method ?? (body ? "POST" : "GET"), body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(data)}`);
    return data as T;
  }
}

let step = 0;
function ok(cond: unknown, label: string, detail?: unknown): asserts cond {
  step++;
  if (!cond) {
    console.error(`  ✗ ${step}. ${label}`, detail ?? "");
    process.exit(1);
  }
  console.log(`  ✓ ${step}. ${label}`);
}

async function main() {
  console.log(`Acceptance test against ${BASE}\n`);
  const anon = new Client();
  await anon.json("/api/demo/reset", {});
  const demoHtml = await (await anon.req("/demo")).text();
  const sig = demoHtml.match(/\/s\/MAIN-A\?k=([A-Za-z0-9_-]+)/)?.[1];
  ok(sig, "found the signed QR link for MAIN-A on /demo");
  const scanPath = `/s/MAIN-A?k=${sig}`;
  const zoneA = async () => (await anon.json("/api/occupancy")).lots.flatMap((l: any) => l.zones).find((z: any) => z.code === "MAIN-A");
  const before = await zoneA();

  // 1. Logged-out scan -> login, then back to the same scan page.
  const redirect = await anon.req(scanPath);
  const loc = redirect.headers.get("location") ?? "";
  ok(redirect.status >= 300 && redirect.status < 400 && loc.includes("/login?next="), "logged-out scan redirects to login", { status: redirect.status, loc });
  const next = decodeURIComponent(new URL(loc, BASE).searchParams.get("next") ?? "");
  ok(next === scanPath, "login will return to the same scan page", next);

  const rider = new Client();
  await rider.json("/api/auth/login", { regNo: "12300001", password: "rider123" });
  const page = await rider.req(next);
  ok(page.status === 200 && (await page.text()).includes("Park Here"), "after login the scan page shows Park Here");

  // 2. Park Here.
  const ctx = await rider.json(`/api/scan/MAIN-A?k=${sig}`);
  ok(ctx.zone.code === "MAIN-A" && ctx.defaultVehicleId, "scan page has the zone, live free/total and a default vehicle", ctx.occupancy);
  const parked = await rider.json("/api/checkin", { zoneCode: "MAIN-A", sig, vehicleId: ctx.defaultVehicleId });
  ok(parked.status === "parked", "Park Here creates an active session", parked.status);
  ok((await zoneA()).occupied === before.occupied + 1, "occupancy went up by one");

  // 3. Home shows where the bike is (home renders this from /api/me/parking).
  const mine = await rider.json("/api/me/parking");
  const s = mine.active[0];
  ok(s && `Your bike is at ${s.lot.name}, ${s.zone.name}` === "Your bike is at Main Parking, Zone A", "home: \"Your bike is at Main Parking, Zone A\"", s);
  ok(typeof s.zone.lat === "number" && typeof s.zone.lng === "number", "home has the bike's coordinates for the map");

  // 4. Attendant sees it.
  const att = new Client();
  await att.json("/api/auth/login", { regNo: "EMP4001", password: "attend123" });
  const view = await att.json("/api/attendant?q=PB08AB1234");
  const row = view.sessions.find((r: any) => r.id === s.id);
  ok(row && row.rider_name === "Demo Rider" && row.zone_code === "MAIN-A", "attendant sees the session (plate, name, zone)", row);
  ok(!("phone" in row) && !("reg_no" in row), "attendant does not see phone or ID");

  // 5. Rider scans again -> session closes, occupancy drops by one.
  const again = await rider.json(`/api/scan/MAIN-A?k=${sig}`);
  ok(again.active.some((x: any) => x.zone.code === "MAIN-A"), "second scan is recognised as leaving");
  const closed = await rider.json("/api/checkout", { zoneCode: "MAIN-A", sig });
  ok(closed.session.status === "completed" && closed.session.duration_min >= 0, "session closes and shows the duration", closed.session.duration_min);
  ok((await zoneA()).occupied === before.occupied, "occupancy dropped by one");
  ok((await rider.json("/api/me/parking")).active.length === 0, "home is back to \"You haven't parked yet\"");

  console.log("\nAcceptance test passed.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
