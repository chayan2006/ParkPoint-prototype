import type { Metadata } from "next";
import { PageHeader } from "@/components/states";
import { SuggestClient } from "@/components/suggest/suggest-client";

export const metadata: Metadata = { title: "Where should I park?" };

export default async function SuggestPage({ searchParams }: { searchParams: Promise<{ block?: string }> }) {
  const { block } = await searchParams;
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-4">
      <PageHeader title="Where should I park?" subtitle="Live, based on walking time and how full each lot is." />
      <SuggestClient initialBlock={block} />
    </div>
  );
}
