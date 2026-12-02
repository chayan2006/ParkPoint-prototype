import type { NextRequest } from "next/server";
import { DEMO_ACCOUNTS } from "@/config/demo-accounts";
import { sqlFile, withPg } from "@/lib/data/pg-admin";
import { generateSeed } from "@/lib/data/seed";
import { serviceClient } from "@/lib/data/supabase-repo";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// First-time Supabase setup, run inside the deployment (Vercel won't let the
// database credentials be downloaded). It only works on an EMPTY database:
// once the tables exist it refuses, so it can't be used to wipe data.
// To reload the demo data later, use /demo → "Reset demo data" as admin.
//   curl -X POST https://<site>/api/setup -H "Authorization: Bearer <AUTH_SECRET>"

export async function POST(req: NextRequest) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret === "[SENSITIVE]" || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (env.mode !== "supabase") return Response.json({ error: "Not in Supabase mode." }, { status: 400 });

  const log: string[] = [];
  try {
    const done = await withPg(async (c) => {
      const exists = await c.query(`select to_regclass('public.lots') is not null as ok`);
      if (exists.rows[0].ok) return true;
      for (const file of ["schema.sql", "seed.sql"] as const) {
        await c.query(sqlFile(file));
        log.push(`${file} applied`);
      }
      await c.query(`notify pgrst, 'reload schema'`);
      return false;
    });
    if (done) return Response.json({ ok: true, already: true, message: "Already set up. To reload demo data, log in as admin and use /demo → Reset demo data." });
  } catch (e) {
    return Response.json({ ok: false, log, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  // Demo logins with the same ids as the seeded profiles.
  const admin = serviceClient().auth.admin;
  const seed = generateSeed();
  for (const acct of DEMO_ACCOUNTS) {
    const profile = seed.profiles.find((p) => p.reg_no === acct.regNo)!;
    const { error } = await admin.createUser({
      id: profile.id, email: `${acct.regNo.toLowerCase()}@${env.authEmailDomain}`, password: acct.password, email_confirm: true,
      user_metadata: { full_name: profile.full_name, reg_no: profile.reg_no, phone: profile.phone },
    });
    log.push(error ? `login ${acct.regNo}: ${error.message}` : `login created: ${acct.regNo}`);
  }
  return Response.json({ ok: true, log });
}
