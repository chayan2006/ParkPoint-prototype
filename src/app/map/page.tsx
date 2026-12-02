import type { Metadata } from "next";
import { MapPageClient } from "@/components/map/map-page";

export const metadata: Metadata = { title: "Map" };

export default async function MapPage({ searchParams }: { searchParams: Promise<{ bike?: string }> }) {
  const { bike } = await searchParams;
  return <MapPageClient focusBike={bike === "1"} />;
}
