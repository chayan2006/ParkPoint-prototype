import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { getAttendantView } from "@/lib/services/staff";

export const GET = handle(async (req: NextRequest) => {
  const user = await requireUser(["attendant", "admin"]);
  const p = req.nextUrl.searchParams;
  return getAttendantView(user, p.get("lot"), p.get("q"));
});
