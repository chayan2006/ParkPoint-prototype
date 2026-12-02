import "server-only";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { notFound } from "@/lib/errors";

/** /demo tools: open to anyone in demo mode; admin-only (and opt-in) with Supabase. */
export async function requireDemoAccess() {
  if (!env.demoTools) throw notFound("Page");
  if (env.mode === "supabase") await requireUser(["admin"]);
}
