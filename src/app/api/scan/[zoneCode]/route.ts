import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { getScanContext } from "@/lib/services/parking";

type Ctx = { params: Promise<{ zoneCode: string }> };

export const GET = handle(async (req: NextRequest, ctx: Ctx) => {
  const user = await requireUser();
  const { zoneCode } = await ctx.params;
  return getScanContext(user, decodeURIComponent(zoneCode), req.nextUrl.searchParams.get("k"));
});
