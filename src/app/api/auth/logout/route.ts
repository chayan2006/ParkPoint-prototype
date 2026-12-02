import { signOut } from "@/lib/auth";
import { handle } from "@/lib/http";

export const POST = handle(async () => {
  await signOut();
  return { ok: true };
});
