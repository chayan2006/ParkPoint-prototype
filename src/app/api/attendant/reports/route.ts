import { requireUser } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { fileReport } from "@/lib/services/staff";

export const POST = handle(async (req) => {
  const user = await requireUser(["attendant", "admin"]);
  const b = await readJson<{ lotId: string; plate_no: string; location_text: string; photo?: string | null }>(req);
  const r = await fileReport(user, { lotId: String(b.lotId ?? ""), plate_no: String(b.plate_no ?? ""), location_text: String(b.location_text ?? ""), photo: b.photo ?? null });
  return { report: { id: r.id } };
});
