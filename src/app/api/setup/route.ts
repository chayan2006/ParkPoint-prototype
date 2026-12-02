import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextRequest } from "next/server";
import pg from "pg";
import { DEMO_ACCOUNTS } from "@/config/demo-accounts";
import { generateSeed } from "@/lib/data/seed";
import { serviceClient } from "@/lib/data/supabase-repo";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// One-time Supabase setup that runs inside the deployment, where the database
// credentials are available (Vercel won't let them be downloaded).
//   curl -X POST https://<site>/api/setup -H "Authorization: Bearer <AUTH_SECRET>"
// Refuses if the tables already have data, unless ?force=1 (which reloads the seed).

function candidates(): string[] {
  const out: string[] = [];
  const add = (u?: string) => {
    if (!u || u === "[SENSITIVE]") return;
    try {
      const url = new URL(u);
      url.searchParams.delete("sslmode");
      url.searchParams.delete("supa");
      url.searchParams.delete("pgbouncer");
      // Prefer the pooler in session mode (IPv4, multi-statement friendly).
      if (url.hostname.includes("pooler.supabase.com") && url.port === "6543") {
        const session = new URL(url);
        session.port = "5432";
        out.push(session.toString());
      }
      out.push(url.toString());
    } catch {
      /* not a URL */
    }
  };
  add(process.env.POSTGRES_URL);
  add(process.env.POSTGRES_URL_NON_POOLING);
  add(process.env.DATABASE_URL);
  return [...new Set(out)];
}

async function connect() {
  const errors: string[] = [];
  for (const cs of candidates()) {
    const client = new pg.Client({ connectionString: cs, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10_000 });
    try {
      await client.connect();
      return client;
    } catch (e) {
      errors.push(`${new URL(cs).hostname}:${new URL(cs).port}: ${e instanceof Error ? e.message : e}`);
      await client.end().catch(() => {});
    }
  }
  throw new Error(`Could not connect to the database. ${errors.join(" | ") || "No connection string set."}`);
}

export async function POST(req: NextRequest) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (env.mode !== "supabase") return Response.json({ error: "Not in Supabase mode." }, { status: 400 });

  const force = req.nextUrl.searchParams.get("force") === "1";
  const log: string[] = [];
  let client: pg.Client | null = null;
  try {
    client = await connect();
    const exists = await client.query(`select to_regclass('public.lots') is not null as ok`);
    if (exists.rows[0].ok && !force) {
      const n = await client.query(`select count(*)::int as n from public.lots`);
      if (n.rows[0].n > 0) return Response.json({ ok: true, already: true, message: "Already set up. Use ?force=1 to reload the demo data." });
    }
    for (const file of ["schema.sql", "seed.sql"]) {
      await client.query(readFileSync(join(process.cwd(), "supabase", file), "utf8"));
      log.push(`${file} applied`);
    }
    // Make PostgREST pick up the new tables straight away.
    await client.query(`notify pgrst, 'reload schema'`);
    const occ = await client.query<{ code: string; pct: number }>(
      `select l.code, round(100.0 * sum(o.occupied) / nullif(sum(o.capacity), 0))::int as pct
         from public.zone_occupancy o join public.lots l on l.id = o.lot_id group by l.code order by l.code`,
    );
    log.push(`occupancy: ${occ.rows.map((r) => `${r.code} ${r.pct}%`).join(", ")}`);
  } catch (e) {
    return Response.json({ ok: false, log, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  } finally {
    await client?.end().catch(() => {});
  }

  // Demo logins with the same ids as the seeded profiles.
  const admin = serviceClient().auth.admin;
  const seed = generateSeed();
  for (const acct of DEMO_ACCOUNTS) {
    const profile = seed.profiles.find((p) => p.reg_no === acct.regNo)!;
    const email = `${acct.regNo.toLowerCase()}@${env.authEmailDomain}`;
    const { error } = await admin.createUser({
      id: profile.id, email, password: acct.password, email_confirm: true,
      user_metadata: { full_name: profile.full_name, reg_no: profile.reg_no, phone: profile.phone },
    });
    if (!error) log.push(`login created: ${acct.regNo}`);
    else if (/already|exists|registered/i.test(error.message)) {
      const { error: upd } = await admin.updateUserById(profile.id, { password: acct.password, email_confirm: true });
      log.push(upd ? `login ${acct.regNo}: ${upd.message}` : `login updated: ${acct.regNo}`);
    } else log.push(`login ${acct.regNo} failed: ${error.message}`);
  }
  return Response.json({ ok: true, log });
}
