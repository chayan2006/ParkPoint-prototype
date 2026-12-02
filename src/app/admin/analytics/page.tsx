import type { Metadata } from "next";
import { AnalyticsClient } from "@/components/admin/analytics-client";
import { requirePageUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Analytics" };

export default async function AdminAnalyticsPage() {
  await requirePageUser("/admin/analytics", ["admin"]);
  return <AnalyticsClient />;
}
