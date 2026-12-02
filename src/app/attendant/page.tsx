import type { Metadata } from "next";
import { AttendantClient } from "@/components/staff/attendant-client";
import { requirePageUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Attendant" };

export default async function AttendantPage() {
  await requirePageUser("/attendant", ["attendant", "admin"]);
  return (
    <div className="mx-auto max-w-2xl px-4 py-4">
      <AttendantClient />
    </div>
  );
}
