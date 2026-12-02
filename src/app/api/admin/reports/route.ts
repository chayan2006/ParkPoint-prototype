import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { listAllReports } from "@/lib/services/admin";

export const GET = handle(async () => {
  await requireUser(["admin"]);
  return { reports: await listAllReports() };
});
