import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoClient } from "@/components/demo/demo-client";
import { PageHeader } from "@/components/states";
import { requirePageUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { listZoneQrs } from "@/lib/services/admin";

export const metadata: Metadata = { title: "Demo tools" };
export const dynamic = "force-dynamic";

export default async function DemoPage() {
  if (!env.demoTools) notFound();
  if (env.mode === "supabase") await requirePageUser("/demo", ["admin"]);
  const zones = (await listZoneQrs()).map((z) => ({ code: z.code, name: z.name, lot_name: z.lot_name, path: z.path }));
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-4">
      <PageHeader title="Demo tools" subtitle="Show the whole flow without printed QR codes. All data here is placeholder demo data." />
      <DemoClient zones={zones} />
    </div>
  );
}
