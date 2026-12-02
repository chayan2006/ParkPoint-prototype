import { handle, readJson } from "@/lib/http";
import { requireDemoAccess } from "@/lib/services/demo-access";
import { RUSH_STEPS, rushStep } from "@/lib/services/demo";

export const maxDuration = 30;

/** One step of the class-change rush. The /demo page calls steps 0..14, one every 2 s. */
export const POST = handle(async (req) => {
  await requireDemoAccess();
  const { step } = await readJson<{ step: number }>(req);
  return rushStep(Number(step));
});

export const GET = handle(async () => {
  await requireDemoAccess();
  return { total: RUSH_STEPS };
});
