"use client";

import { Bike, Clock, Crosshair, Loader2, MapPin, Navigation, StickyNote } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ParkMap } from "@/components/map";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/client/api";
import { useGeolocation, useNow } from "@/lib/client/hooks";
import { formatDuration, formatTime, minutesBetween } from "@/lib/format";
import { formatDistance, googleMapsLink, walkEstimate } from "@/lib/geo";
import { formatPlate } from "@/lib/plate";
import type { SessionView } from "@/lib/types";

function StillParkedBanner({ session, hours, onRelease }: { session: SessionView; hours: number; onRelease: () => void }) {
  const key = `pp:still:${session.id}`;
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(key) === "1");
  if (dismissed) return null;
  return (
    <div role="status" className="rounded-xl border border-warn bg-warn-soft p-3">
      <p className="font-bold text-warn-fg">Still parked? It has been {hours} hours.</p>
      <p className="mb-3 text-sm">Spots free up for others when you release them.</p>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          onClick={() => {
            localStorage.setItem(key, "1");
            setDismissed(true);
          }}
        >
          Yes, still here
        </Button>
        <Button onClick={onRelease}>I&apos;ve left</Button>
      </div>
    </div>
  );
}

export function BikeCard({
  session, reminderHours = 8, fromCache = false, onReleased,
}: { session: SessionView; reminderHours?: number; fromCache?: boolean; onReleased?: (s: SessionView) => void }) {
  const now = useNow(30_000);
  const geo = useGeolocation();
  const [releasing, setReleasing] = useState(false);
  const zone = session.zone;
  const lot = session.lot;
  const parkedMin = minutesBetween(session.checked_in_at, now);
  const walk = geo.pos && zone ? walkEstimate(geo.pos, zone) : null;
  const vehicleLabel = session.vehicle ? session.vehicle.nickname || formatPlate(session.vehicle.plate_no) : "Your vehicle";

  async function release() {
    setReleasing(true);
    try {
      const { session: closed } = await api<{ session: SessionView }>("/api/checkout", { body: { sessionId: session.id } });
      toast.success(`Spot released. Parked for ${formatDuration(closed.duration_min ?? 0)}.`);
      onReleased?.(closed);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't release the spot.");
      setReleasing(false);
    }
  }

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Bike className="size-6" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{vehicleLabel}{fromCache && " · saved offline"}</p>
            <h2 className="text-xl leading-tight font-black">
              Your bike is at {lot?.name ?? "a lot"}, {zone?.name ?? "a zone"}
            </h2>
          </div>
        </div>
        <p className="flex items-center gap-2 text-base">
          <Clock className="size-5 text-muted-foreground" />
          <span>
            Parked {formatTime(session.checked_in_at)} · <strong>{formatDuration(parkedMin)}</strong> ago
          </span>
        </p>
        {session.note && (
          <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-base">
            <StickyNote className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <span className="font-semibold">{session.note}</span>
          </p>
        )}
        {session.photo_url && (
          <Dialog>
            <DialogTrigger asChild>
              <button type="button" className="block overflow-hidden rounded-xl border" aria-label="View parking photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={session.photo_url} alt="Where you parked" className="h-24 w-full object-cover" />
              </button>
            </DialogTrigger>
            <DialogContent className="p-2">
              <DialogTitle className="sr-only">Parking photo</DialogTitle>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={session.photo_url} alt="Where you parked" className="w-full rounded-lg" />
            </DialogContent>
          </Dialog>
        )}
        {parkedMin >= reminderHours * 60 && <StillParkedBanner session={session} hours={Math.floor(parkedMin / 60)} onRelease={release} />}
      </div>

      {zone && (
        <div className="relative h-48 border-y">
          <ParkMap
            className="h-48"
            center={zone}
            zoom={17}
            bike={{ lat: zone.lat, lng: zone.lng, label: `Your bike: ${lot?.name}, ${zone.name}` }}
            user={geo.pos}
            fit={geo.pos ? [zone, geo.pos] : [zone]}
          />
        </div>
      )}

      <div className="space-y-3 p-4">
        <div className="flex min-h-12 items-center justify-between gap-2">
          {walk ? (
            <p className="text-base">
              <MapPin className="mr-1 inline size-5 text-primary" />
              <strong>{formatDistance(walk.metres)}</strong> · about {walk.minutes} min walk
            </p>
          ) : geo.status === "denied" ? (
            <p className="text-sm text-muted-foreground">Location is off. Navigation still works.</p>
          ) : (
            <Button variant="ghost" className="-ml-2 text-primary" onClick={geo.request} disabled={geo.status === "asking"}>
              {geo.status === "asking" ? <Loader2 className="animate-spin" /> : <Crosshair />} Show my distance
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {zone && (
            <Button asChild size="lg">
              <a href={googleMapsLink(zone.lat, zone.lng)} target="_blank" rel="noopener noreferrer">
                <Navigation /> Navigate
              </a>
            </Button>
          )}
          {!fromCache && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="lg" variant="outline" disabled={releasing}>
                  {releasing && <Loader2 className="animate-spin" />} Release spot
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Release your spot?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Do this when you have taken your bike out of {zone?.name}. You can also scan the zone QR again.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Not yet</AlertDialogCancel>
                  <AlertDialogAction onClick={release}>Release spot</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
    </Card>
  );
}
