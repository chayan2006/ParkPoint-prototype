import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { getAnalytics } from "@/lib/services/admin";

export const GET = handle(async (req: NextRequest) => {
  await requireUser(["admin"]);
  const days = Math.min(60, Math.max(7, Number(req.nextUrl.searchParams.get("days")) || 21));
  return getAnalytics(days);
});
