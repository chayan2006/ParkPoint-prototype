import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

// Direct Postgres access for setup and demo reset (runs whole SQL files in one
// round trip). Uses the connection strings the Vercel Supabase integration sets.

const real = (v?: string) => (v && v !== "[SENSITIVE]" ? v : undefined);

export function hasPgUrl() {
  return !!(real(process.env.POSTGRES_URL) || real(process.env.POSTGRES_URL_NON_POOLING) || real(process.env.DATABASE_URL));
}

function candidates(): string[] {
  const out: string[] = [];
  for (const u of [real(process.env.POSTGRES_URL), real(process.env.POSTGRES_URL_NON_POOLING), real(process.env.DATABASE_URL)]) {
    if (!u) continue;
    try {
      const url = new URL(u);
      for (const k of ["sslmode", "supa", "pgbouncer"]) url.searchParams.delete(k);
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
  }
  return [...new Set(out)];
}

export async function withPg<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const errors: string[] = [];
  for (const cs of candidates()) {
    const client = new pg.Client({ connectionString: cs, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10_000 });
    try {
      await client.connect();
    } catch (e) {
      const u = new URL(cs);
      errors.push(`${u.hostname}:${u.port}: ${e instanceof Error ? e.message : e}`);
      await client.end().catch(() => {});
      continue;
    }
    try {
      return await fn(client);
    } finally {
      await client.end().catch(() => {});
    }
  }
  throw new Error(`Could not connect to the database. ${errors.join(" | ") || "No connection string set."}`);
}

export function sqlFile(name: "schema.sql" | "seed.sql") {
  return readFileSync(join(process.cwd(), "supabase", name), "utf8");
}

/** Reloads supabase/seed.sql (times are relative to now()). */
export async function reseedViaPg() {
  return withPg(async (c) => {
    await c.query(sqlFile("seed.sql"));
    await c.query(`notify pgrst, 'reload schema'`);
  });
}
