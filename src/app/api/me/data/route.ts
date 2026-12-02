import { deleteAccount, requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";

/** "Delete my data": sessions, vehicles, profile and login. */
export const DELETE = handle(async () => {
  const user = await requireUser();
  await deleteAccount(user.id);
  return { ok: true };
});
