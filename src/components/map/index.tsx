"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// Leaflet touches `window`, so it only loads in the browser.
export const ParkMap = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-48 w-full rounded-none" />,
});

export type { LeafletMapProps, MapLot, MapZone } from "./leaflet-map";
