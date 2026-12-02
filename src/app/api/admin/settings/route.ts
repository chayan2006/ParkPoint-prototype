import { requireUser } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { handle, readJson } from "@/lib/http";
import { updateSettings } from "@/lib/services/admin";

export const GET = handle(async () => {
  await requireUser(["admin"]);
  return { settings: await getRepo().getSettings() };
});

export const PATCH = handle(async (req) => {
  await requireUser(["admin"]);
  return { settings: await updateSettings(await readJson<Record<string, unknown>>(req)) };
});
