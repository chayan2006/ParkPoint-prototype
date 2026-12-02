import "server-only";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { notFound } from "@/lib/errors";

/** /demo tools: open to anyone with demo data; admins only on Supabase. ENABLE_DEMO_TOOLS=false turns them off. */
export async function requireDemoAccess() {
  if (!env.demoTools) throw notFound("Page");
  if (env.mode === "supabase") await requireUser(["admin"]);
}
