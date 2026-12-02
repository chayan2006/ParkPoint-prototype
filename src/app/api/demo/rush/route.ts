import { requireDemoAccess } from "@/lib/services/demo-access";
import { handle } from "@/lib/http";
import { rushStatus, startRush } from "@/lib/services/demo";

export const GET = handle(async () => {
  await requireDemoAccess();
  return rushStatus();
});

export const POST = handle(async () => {
  await requireDemoAccess();
  return startRush();
});
