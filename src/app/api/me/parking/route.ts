import { requireUser } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { handle } from "@/lib/http";
import { getMyActive } from "@/lib/services/parking";

export const GET = handle(async () => {
  const user = await requireUser();
  const [active, settings] = await Promise.all([getMyActive(user), getRepo().getSettings()]);
  return { active, reminder_hours: settings.reminder_hours, auto_close_hours: settings.auto_close_hours };
});
