import { getCurrentProfile, toPublicUser } from "@/lib/auth";
import { handle } from "@/lib/http";

export const GET = handle(async () => {
  const p = await getCurrentProfile();
  return { user: p ? toPublicUser(p) : null };
});
