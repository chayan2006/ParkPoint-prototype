import { env } from "@/lib/env";
import { handle } from "@/lib/http";
import { getOccupancy } from "@/lib/services/occupancy";

export const dynamic = "force-dynamic";

/** Public: live occupancy per lot (counts only, based on QR check-ins). */
export const GET = handle(async () => ({
  mode: env.mode,
  lots: await getOccupancy(),
  generated_at: new Date().toISOString(),
}));
