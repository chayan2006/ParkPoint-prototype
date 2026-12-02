import type { Metadata } from "next";
import { AdminOverview } from "@/components/admin/overview-client";
import { requirePageUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  await requirePageUser("/admin", ["admin"]);
  return <AdminOverview />;
}
