import { signIn, toPublicUser } from "@/lib/auth";
import { clientIp, handle, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { AppError } from "@/lib/errors";

export const POST = handle(async (req) => {
  const rl = rateLimit(`login:${clientIp(req)}`, 20, 60_000);
  if (!rl.ok) throw new AppError(429, "rate_limited", `Too many attempts. Wait ${rl.retryAfterS} s.`);
  const { regNo, password } = await readJson<{ regNo: string; password: string }>(req);
  const user = await signIn(String(regNo ?? ""), String(password ?? ""));
  return { user: toPublicUser(user) };
});
