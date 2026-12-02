import { requireUser } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { attendantCheckout } from "@/lib/services/staff";

export const POST = handle(async (req) => {
  const user = await requireUser(["attendant", "admin"]);
  const { sessionId } = await readJson<{ sessionId: string }>(req);
  return attendantCheckout(user, String(sessionId ?? ""));
});
