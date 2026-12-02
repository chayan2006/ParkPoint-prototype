import type { Metadata } from "next";
import { QrAdmin } from "@/components/admin/qr-client";
import { requirePageUser } from "@/lib/auth";

export const metadata: Metadata = { title: "QR codes" };

export default async function AdminQrPage() {
  await requirePageUser("/admin/qr", ["admin"]);
  return <QrAdmin />;
}
