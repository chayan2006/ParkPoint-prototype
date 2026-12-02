import { requireUser } from "@/lib/auth";
import { badRequest } from "@/lib/errors";
import { handle, readJson } from "@/lib/http";
import { saveWalks } from "@/lib/services/admin";

export const PUT = handle(async (req) => {
  await requireUser(["admin"]);
  const { items } = await readJson<{ items: { lot_id: string; block_id: string; walk_minutes: number | null | "" }[] }>(req);
  if (!Array.isArray(items)) throw badRequest("items must be a list.");
  return saveWalks(items);
});
