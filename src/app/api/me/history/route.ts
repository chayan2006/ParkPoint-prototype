import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { getMyHistory } from "@/lib/services/parking";

export const GET = handle(async () => {
  const user = await requireUser();
  return { sessions: await getMyHistory(user) };
});
