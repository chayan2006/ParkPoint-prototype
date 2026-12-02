// One-step Supabase setup: creates the tables (schema.sql), loads the demo data
// (seed.sql), creates the demo logins, and checks the result.
//
//   npm run db:setup
//
// Reads .env.local. Needs the database connection string (POSTGRES_URL_NON_POOLING,
// POSTGRES_URL or DATABASE_URL, which the Vercel Supabase integration provides)
// plus NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the logins.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const conn = process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!conn) {
  console.error("No database connection string found in .env.local (POSTGRES_URL_NON_POOLING, DATABASE_URL or POSTGRES_URL).");
  console.error("Run:  npx vercel link   then   npx vercel env pull .env.local");
  process.exit(1);
}

async function main() {
  // Supabase uses its own certificate chain; strip sslmode from the URL and pass ssl explicitly.
  const url = new URL(conn!);
  url.searchParams.delete("sslmode");
  url.searchParams.delete("supa");
  const client = new pg.Client({ connectionString: url.toString(), ssl: { rejectUnauthorized: false } });
  await client.connect();
  console.log("Connected to the database.");

  for (const file of ["schema.sql", "seed.sql"]) {
    process.stdout.write(`Running supabase/${file} ... `);
    await client.query(readFileSync(join(process.cwd(), "supabase", file), "utf8"));
    console.log("done");
  }

  const { rows } = await client.query<{ code: string; pct: number }>(
    `select l.code, round(100.0 * sum(o.occupied) / nullif(sum(o.capacity), 0))::int as pct
       from public.zone_occupancy o join public.lots l on l.id = o.lot_id group by l.code order by l.code`,
  );
  console.log("Occupancy now:", rows.map((r) => `${r.code} ${r.pct}%`).join(", "));
  await client.end();

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)) {
    console.log("Creating demo logins ...");
    await import("./supabase-demo-users");
  } else {
    console.log("Skipped demo logins: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not in .env.local.");
  }
}

main().catch((e) => {
  console.error("\nSetup failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
