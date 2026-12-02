import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { exportCsv } from "@/lib/services/admin";

export const GET = handle(async (req: NextRequest) => {
  await requireUser(["admin"]);
  const p = req.nextUrl.searchParams;
  const days = Math.min(60, Math.max(7, Number(p.get("days")) || 21));
  const { filename, body } = await exportCsv(p.get("kind") ?? "sessions", days);
  return new Response(body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" },
  });
});
