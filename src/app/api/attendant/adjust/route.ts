import { requireUser } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { adjustZone } from "@/lib/services/staff";

export const POST = handle(async (req) => {
  const user = await requireUser(["attendant", "admin"]);
  const b = await readJson<{ zoneId: string; delta?: number; counted?: number; reset?: boolean }>(req);
  return adjustZone(user, String(b.zoneId ?? ""), { delta: b.delta, counted: b.counted, reset: b.reset });
});
