import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { regenerateQr } from "@/lib/services/admin";

/** Regenerates a zone's QR: old printed codes stop working. */
export const POST = handle(async (_req: NextRequest, ctx: { params: Promise<{ zoneId: string }> }) => {
  await requireUser(["admin"]);
  const { zoneId } = await ctx.params;
  return regenerateQr(zoneId);
});
