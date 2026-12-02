import type { Metadata } from "next";
import { VehiclesClient } from "@/components/rider/vehicles-client";
import { PageHeader } from "@/components/states";
import { requirePageUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "My vehicles" };

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<{ first?: string; next?: string }> }) {
  const { first, next } = await searchParams;
  await requirePageUser("/vehicles");
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-4">
      <PageHeader title="My vehicles" />
      <VehiclesClient first={first === "1"} next={next ? safeNext(next) : undefined} />
    </div>
  );
}
