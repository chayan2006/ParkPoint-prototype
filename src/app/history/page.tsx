import type { Metadata } from "next";
import { HistoryClient } from "@/components/rider/history-client";
import { PageHeader } from "@/components/states";
import { requirePageUser } from "@/lib/auth";

export const metadata: Metadata = { title: "History" };

export default async function HistoryPage() {
  await requirePageUser("/history");
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-4">
      <PageHeader title="History" subtitle="Your last 100 check-ins" />
      <HistoryClient />
    </div>
  );
}
