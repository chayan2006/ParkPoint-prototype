import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { clientIp, handle, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { checkIn, type CheckInInput } from "@/lib/services/parking";

export const POST = handle(async (req) => {
  const user = await requireUser();
  // Rate limits: per user and per IP, to stop scripted or repeated scans.
  for (const [key, limit] of [[`checkin:u:${user.id}`, 10], [`checkin:ip:${clientIp(req)}`, 60]] as const) {
    const rl = rateLimit(key, limit, 60_000);
    if (!rl.ok) throw new AppError(429, "rate_limited", `Too many scans. Please wait ${rl.retryAfterS} s.`);
  }
  const b = await readJson<CheckInInput>(req);
  return checkIn(user, {
    zoneCode: String(b.zoneCode ?? ""), sig: b.sig ?? null, vehicleId: String(b.vehicleId ?? ""),
    note: b.note ?? null, photo: b.photo ?? null, lat: b.lat ?? null, lng: b.lng ?? null, confirmMove: !!b.confirmMove,
  });
});
