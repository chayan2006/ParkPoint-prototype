import { signUp, toPublicUser } from "@/lib/auth";
import { clientIp, handle, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { AppError } from "@/lib/errors";

export const POST = handle(async (req) => {
  const rl = rateLimit(`signup:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) throw new AppError(429, "rate_limited", `Too many attempts. Wait ${rl.retryAfterS} s.`);
  const b = await readJson<{ fullName: string; regNo: string; phone: string; password: string }>(req);
  const user = await signUp({
    fullName: String(b.fullName ?? ""), regNo: String(b.regNo ?? ""), phone: String(b.phone ?? ""), password: String(b.password ?? ""),
  });
  return { user: toPublicUser(user) };
});
