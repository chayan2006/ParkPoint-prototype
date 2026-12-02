import "server-only";
import { env } from "@/lib/env";
import { MemoryRepo } from "./memory-repo";
import type { Repo } from "./repo";
import { SupabaseRepo } from "./supabase-repo";

// Cached per module evaluation. Demo data itself lives on globalThis (see
// memory-repo.ts), so a hot reload gets a fresh repo object over the same data.
let repo: Repo | null = null;

/** The one place that decides which data layer is used. */
export function getRepo(): Repo {
  return (repo ??= env.mode === "supabase" ? new SupabaseRepo() : new MemoryRepo());
}

export function getMemoryRepo(): MemoryRepo | null {
  const r = getRepo();
  return r.kind === "memory" ? (r as MemoryRepo) : null;
}

export type { Repo } from "./repo";
