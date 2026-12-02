import { requireDemoAccess } from "@/lib/services/demo-access";
import { handle } from "@/lib/http";

export const maxDuration = 60;
import { resetDemoData } from "@/lib/services/demo";

export const POST = handle(async () => {
  await requireDemoAccess();
  return resetDemoData();
});
