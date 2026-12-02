import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { listZoneQrs } from "@/lib/services/admin";

export const GET = handle(async () => {
  await requireUser(["admin"]);
  return { zones: await listZoneQrs() };
});
