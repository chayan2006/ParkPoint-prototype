"use client";

import { Bike, Crosshair, Loader2, Navigation } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { ParkMap, type MapZone } from "@/components/map";
import { Button } from "@/components/ui/button";
import { CAMPUS_CENTER } from "@/config/campus";
import { useGeolocation, useMe, useOccupancy } from "@/lib/client/hooks";
import { googleMapsLink } from "@/lib/geo";
import type { SessionView } from "@/lib/types";

export function MapPageClient({ focusBike }: { focusBike: boolean }) {
  const { data } = useOccupancy();
  const { user } = useMe();
  const { data: parking } = useSWR<{ active: SessionView[] }>(user ? "/api/me/parking" : null);
  const geo = useGeolocation();
  const [focus, setFocus] = useState<"all" | "bike">(focusBike ? "bike" : "all");

  const bikeSession = parking?.active[0];
  const bike = useMemo(
    () => (bikeSession?.zone ? { lat: bikeSession.zone.lat, lng: bikeSession.zone.lng, label: `Your bike: ${bikeSession.lot?.name}, ${bikeSession.zone.name}` } : null),
    [bikeSession],
  );

  const zones: MapZone[] = useMemo(
    () =>
      data?.lots.flatMap((l) =>
        l.zones.map((z) => ({
          id: z.zone_id, lat: z.lat, lng: z.lng, label: `${l.code[0]}${l.code.slice(1).toLowerCase()} ${z.code.split("-").pop()}`,
          pct: z.pct, free: z.free, level: z.level,
          popup: (
            <div className="space-y-1 text-sm">
              <p className="font-bold">
                {l.name}, {z.name}
              </p>
              <p>
                {z.free} free of {z.capacity} · {z.pct}% full
              </p>
              <a className="font-semibold" href={googleMapsLink(z.lat, z.lng)} target="_blank" rel="noopener noreferrer">
                Navigate →
              </a>
            </div>
          ),
        })),
      ) ?? [],
    [data],
  );
  const lots = data?.lots.map((l) => ({ id: l.lot_id, lat: l.lat, lng: l.lng, name: l.name, pct: l.pct, level: l.level })) ?? [];

  const fit = useMemo(() => {
    if (focus === "bike" && bike) return geo.pos ? [bike, geo.pos] : [bike];
    const pts = zones.map((z) => ({ lat: z.lat, lng: z.lng }));
    return pts.length ? pts : undefined;
  }, [focus, bike, geo.pos, zones]);

  return (
    <div className="relative h-[calc(100dvh-3.5rem-4rem)]">
      <ParkMap className="h-full" center={CAMPUS_CENTER} zoom={16} zones={zones} lots={lots} bike={bike} user={geo.pos} fit={fit} />

      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[500] flex flex-col gap-2 px-3">
        <div className="pointer-events-auto flex gap-2 self-end">
          {bike && (
            <Button variant={focus === "bike" ? "default" : "outline"} className="bg-card shadow-md data-[variant=default]:bg-primary" onClick={() => setFocus(focus === "bike" ? "all" : "bike")}>
              <Bike /> My bike
            </Button>
          )}
          <Button variant="outline" size="icon" className="bg-card shadow-md" onClick={geo.request} aria-label="Show my position" disabled={geo.status === "asking"}>
            {geo.status === "asking" ? <Loader2 className="animate-spin" /> : <Crosshair className={geo.status === "on" ? "text-primary" : ""} />}
          </Button>
        </div>
        {bike && focus === "bike" && (
          <a
            href={googleMapsLink(bike.lat, bike.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto flex h-14 items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-semibold text-primary-foreground shadow-lg"
          >
            <Navigation className="size-6" /> Navigate to my bike
          </a>
        )}
        <div className="pointer-events-auto rounded-xl border bg-card/95 px-3 py-2 text-xs shadow-md backdrop-blur" aria-label="Legend">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
            <span className="flex items-center gap-1"><span className="size-3 rounded-full bg-ok" /> under 60%</span>
            <span className="flex items-center gap-1"><span className="size-3 rounded-full bg-warn" /> 60 to 85%</span>
            <span className="flex items-center gap-1"><span className="size-3 rounded-full bg-bad" /> over 85%</span>
          </div>
          <p className="mt-0.5 text-muted-foreground">Live, based on QR check-ins. Zoom in to see zones. Positions are placeholders.</p>
        </div>
      </div>
    </div>
  );
}
