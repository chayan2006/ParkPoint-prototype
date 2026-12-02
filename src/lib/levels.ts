import type { OccupancyLevel } from "@/lib/types";

/** Green below 60%, amber 60-85%, red above 85%. Shared by server and client. */
export function levelForPct(pct: number): OccupancyLevel {
  if (pct > 85) return "high";
  if (pct >= 60) return "mid";
  return "low";
}
