import type { Metadata } from "next";
import { LotsAdmin } from "@/components/admin/lots-client";
import { requirePageUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Lots & zones" };

export default async function AdminLotsPage() {
  await requirePageUser("/admin/lots", ["admin"]);
  return <LotsAdmin />;
}
