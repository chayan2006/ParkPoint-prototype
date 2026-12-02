// Runs supabase/schema.sql + supabase/seed.sql inside PGlite (Postgres in
// WASM) with small stand-ins for Supabase's auth schema and roles, then checks
// the occupancy view, RLS policies, the one-active-session index and triggers.
//   npm run db:check
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = process.cwd();
const schema = readFileSync(join(root, "supabase/schema.sql"), "utf8");
const seed = readFileSync(join(root, "supabase/seed.sql"), "utf8");

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
create publication supabase_realtime;
`;

// Supabase grants table access to these roles by default; RLS decides rows.
const DEFAULT_GRANTS = `
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
`;

let failures = 0;
function expect(cond: boolean, label: string, detail?: unknown) {
  if (cond) console.log(`  ok   ${label}`);
  else {
    failures++;
    console.log(`  FAIL ${label}`, detail ?? "");
  }
}

async function main() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  await db.exec(schema);
  await db.exec(DEFAULT_GRANTS);
  console.log("schema.sql applied");
  await db.exec(seed);
  console.log("seed.sql applied");

  const occ = await db.query<{ code: string; occupied: number; capacity: number }>(
    `select l.code, sum(o.occupied)::int as occupied, sum(o.capacity)::int as capacity
       from zone_occupancy o join lots l on l.id = o.lot_id group by l.code order by l.code`,
  );
  const pct = Object.fromEntries(occ.rows.map((r) => [r.code, Math.round((r.occupied / r.capacity) * 100)]));
  console.log("occupancy %:", pct);
  expect(pct.MAIN >= 88 && pct.MAIN <= 92, "Main about 90% full", pct.MAIN);
  expect(pct.SOUTH >= 43 && pct.SOUTH <= 47, "Southern about 45% full", pct.SOUTH);
  expect(pct.EAST >= 38 && pct.EAST <= 42, "Eastern about 40% full", pct.EAST);

  const hist = await db.query<{ n: number; future: number }>(
    `select count(*)::int as n, count(*) filter (where checked_in_at > now())::int as future from parking_sessions where status <> 'active'`,
  );
  expect(hist.rows[0].n > 1000, "history sessions loaded", hist.rows[0].n);
  expect(hist.rows[0].future === 0, "no history in the future", hist.rows[0].future);

  // One active session per vehicle.
  const v = await db.query<{ vehicle_id: string; zone_id: string; user_id: string }>(
    `select vehicle_id, zone_id, user_id from parking_sessions where status = 'active' limit 1`,
  );
  let dup = false;
  try {
    await db.query(`insert into parking_sessions (user_id, vehicle_id, zone_id) values ($1, $2, $3)`, [v.rows[0].user_id, v.rows[0].vehicle_id, v.rows[0].zone_id]);
  } catch (e) {
    dup = String(e).includes("one_active_per_vehicle");
  }
  expect(dup, "second active session for a vehicle is rejected");

  // Ticks trigger.
  const before = await db.query<{ t: string }>(`select max(updated_at)::text as t from occupancy_ticks`);
  await db.query(`update zones set manual_adjustment = 1 where code = 'EAST-A'`);
  const after = await db.query<{ n: number }>(`select count(*)::int as n from occupancy_ticks`);
  expect(after.rows[0].n === 3 && !!before.rows[0].t, "occupancy_ticks has a row per lot and updates");
  await db.query(`update zones set manual_adjustment = 0 where code = 'EAST-A'`);

  // close_stale_sessions
  await db.query(`update parking_sessions set checked_in_at = now() - interval '13 hours' where vehicle_id = $1 and status = 'active'`, [v.rows[0].vehicle_id]);
  const closed = await db.query<{ n: number }>(`select public.close_stale_sessions(12) as n`);
  expect(closed.rows[0].n === 1, "close_stale_sessions auto-closes sessions older than 12 h", closed.rows[0].n);

  // ---- RLS ----
  const rider = "40000000-0000-4000-8000-000000000001";
  const attendant = "40000000-0000-4000-8000-000000000002";
  const admin = "40000000-0000-4000-8000-000000000003";
  const as = async <T,>(role: "anon" | "authenticated", sub: string | null, sql: string, params: unknown[] = []) => {
    await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`);
    try {
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    }
  };

  const anonOcc = await as<{ n: number }>("anon", null, `select count(*)::int as n from zone_occupancy`);
  expect(anonOcc[0].n === 9, "anon can read zone_occupancy (counts only)", anonOcc);
  const anonSessions = await as<{ n: number }>("anon", null, `select count(*)::int as n from parking_sessions`);
  expect(anonSessions[0].n === 0, "anon sees no parking sessions", anonSessions);
  const anonProfiles = await as<{ n: number }>("anon", null, `select count(*)::int as n from profiles`);
  expect(anonProfiles[0].n === 0, "anon sees no profiles", anonProfiles);

  const otherUsers = await as<{ n: number }>("authenticated", rider, `select count(*)::int as n from parking_sessions where user_id <> $1`, [rider]);
  expect(otherUsers[0].n === 0, "rider sees only their own sessions", otherUsers);
  const ownRows = await as<{ n: number }>("authenticated", rider, `select count(*)::int as n from parking_sessions`);
  expect(ownRows[0].n > 0, "rider sees their own history", ownRows);
  let riderInsertBlocked = false;
  try {
    await as("authenticated", rider, `insert into parking_sessions (user_id, vehicle_id, zone_id) values ($1, '50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001')`, [rider]);
  } catch {
    riderInsertBlocked = true;
  }
  expect(riderInsertBlocked, "rider cannot insert sessions directly (must go through the server)");
  const riderProfiles = await as<{ n: number }>("authenticated", rider, `select count(*)::int as n from profiles`);
  expect(riderProfiles[0].n === 1, "rider sees only their own profile", riderProfiles);

  const attLots = await as<{ code: string }>("authenticated", attendant,
    `select distinct l.code from parking_sessions s join zones z on z.id = s.zone_id join lots l on l.id = z.lot_id`);
  expect(attLots.length === 1 && attLots[0].code === "MAIN", "attendant sees sessions in their lot only", attLots);
  const attView = await as<Record<string, unknown>>("authenticated", attendant, `select * from attendant_sessions limit 1`);
  expect(!!attView[0] && Object.keys(attView[0]).sort().join(",") === "checked_in_at,id,lot_id,plate_no,rider_name,zone_code,zone_name",
    "attendant view exposes plate, name and zone only", attView[0] && Object.keys(attView[0]));
  const attPhones = await as<{ n: number }>("authenticated", attendant, `select count(*)::int as n from profiles where id <> $1`, [attendant]);
  expect(attPhones[0].n === 0, "attendant cannot read other profiles (no phone numbers)", attPhones);
  let attCapacityBlocked = false;
  try {
    await as("authenticated", attendant, `update zones set capacity = 999 where code = 'MAIN-A'`);
  } catch {
    attCapacityBlocked = true;
  }
  expect(attCapacityBlocked, "attendant cannot change zone capacity");
  await as("authenticated", attendant, `update zones set manual_adjustment = 2 where code = 'MAIN-A'`);
  const adj = await db.query<{ m: number }>(`select manual_adjustment as m from zones where code = 'MAIN-A'`);
  expect(adj.rows[0].m === 2, "attendant can correct the count in their lot", adj.rows[0]);
  await as("authenticated", attendant, `update zones set manual_adjustment = 5 where code = 'SOUTH-A'`);
  const adjOther = await db.query<{ m: number }>(`select manual_adjustment as m from zones where code = 'SOUTH-A'`);
  expect(adjOther.rows[0].m === 0, "attendant cannot correct another lot", adjOther.rows[0]);

  const adminAll = await as<{ n: number }>("authenticated", admin, `select count(*)::int as n from parking_sessions`);
  const total = await db.query<{ n: number }>(`select count(*)::int as n from parking_sessions`);
  expect(adminAll[0].n === total.rows[0].n, "admin sees every session", { adminAll, total: total.rows });

  // handle_new_user trigger
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ('aaaaaaaa-0000-4000-8000-000000000001', 'x@y.test', '{"full_name":"New Person","reg_no":"12999999","phone":"0000012345"}')`);
  const np = await db.query<{ full_name: string }>(`select full_name from profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'`);
  expect(np.rows[0]?.full_name === "New Person", "auth sign-up creates a profile");

  // Re-running seed.sql works (idempotent reset).
  await db.exec(seed);
  const again = await db.query<{ n: number }>(`select count(*)::int as n from zones`);
  expect(again.rows[0].n === 9, "seed.sql can be re-run");

  await db.close();
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll SQL checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
