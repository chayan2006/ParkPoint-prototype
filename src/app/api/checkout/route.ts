import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { handle, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { checkOut } from "@/lib/services/parking";

export const POST = handle(async (req) => {
  const user = await requireUser();
  const rl = rateLimit(`checkout:u:${user.id}`, 20, 60_000);
  if (!rl.ok) throw new AppError(429, "rate_limited", `Too many requests. Please wait ${rl.retryAfterS} s.`);
  const b = await readJson<{ sessionId?: string; zoneCode?: string; sig?: string }>(req);
  return { session: await checkOut(user, { sessionId: b.sessionId, zoneCode: b.zoneCode, sig: b.sig ?? null }) };
});
