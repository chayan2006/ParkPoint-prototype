"use client";

import { ArrowRight, Bike, CheckCircle2, Loader2, LogOut, MapPin, Navigation, ParkingSquare, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { OccupancyBar, levelStyles } from "@/components/occupancy";
import { PhotoInput } from "@/components/photo-input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/client/api";
import { cacheMyBike, getPositionOnce, readCachedBike, useOccupancy } from "@/lib/client/hooks";
import { formatDuration, formatTime } from "@/lib/format";
import { distanceM, formatDistance, googleMapsLink } from "@/lib/geo";
import { formatPlate } from "@/lib/plate";
import type { OccupancyLevel, SessionView, Vehicle, VehicleType } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ScanContext {
  zone: { id: string; code: string; name: string; lat: number; lng: number; is_official: boolean };
  lot: { id: string; code: string; name: string };
  occupancy: { free: number; capacity: number; pct: number; level: OccupancyLevel };
  alternative: Alternative | null;
  vehicles: Vehicle[];
  defaultVehicleId: string | null;
  active: SessionView[];
  geofence: { enabled: boolean; radius_m: number };
}

interface Alternative {
  zone_code: string;
  zone_name: string;
  lot_name: string;
  free: number;
  lat: number;
  lng: number;
  same_lot: boolean;
}

type CheckInResponse =
  | { status: "parked"; session: SessionView; moved_from: string | null }
  | { status: "already_here"; session: SessionView }
  | { status: "needs_move"; existing: SessionView }
  | { status: "zone_full"; alternative: Alternative | null };

const vehicleName = (v: { nickname: string | null; plate_no: string }) => v.nickname || formatPlate(v.plate_no);

function ZoneFull({ alternative }: { alternative: Alternative | null }) {
  return (
    <div role="alert" className="space-y-3 rounded-2xl border-2 border-bad bg-bad-soft p-4">
      <p className="flex items-center gap-2 text-lg font-black text-bad-fg">
        <TriangleAlert className="size-6" /> Zone full
      </p>
      {alternative ? (
        <>
          <p className="text-base">
            Nearest space: <strong>{alternative.same_lot ? alternative.zone_name : `${alternative.lot_name}, ${alternative.zone_name}`}</strong> with{" "}
            <strong>{alternative.free}</strong> free.
          </p>
          <Button asChild className="w-full">
            <a href={googleMapsLink(alternative.lat, alternative.lng)} target="_blank" rel="noopener noreferrer">
              <Navigation /> Go to {alternative.zone_name}
            </a>
          </Button>
        </>
      ) : (
        <p>All zones are full right now. Ask the attendant.</p>
      )}
    </div>
  );
}

function AddVehicleInline({ onAdded }: { onAdded: (v: Vehicle) => void }) {
  const [plate, setPlate] = useState("");
  const [type, setType] = useState<VehicleType>("scooter");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { vehicle } = await api<{ vehicle: Vehicle }>("/api/me/vehicles", { body: { plate_no: plate, type } });
      onAdded(vehicle);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't add the vehicle.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border bg-card p-4">
      <p className="font-bold">Add your vehicle first</p>
      <div className="space-y-2">
        <Label htmlFor="plate">Number plate</Label>
        <Input id="plate" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="PB08 AB 1234" autoCapitalize="characters" required />
      </div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Vehicle type">
        {(["scooter", "motorcycle", "e-bike"] as VehicleType[]).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            onClick={() => setType(t)}
            className={cn("min-h-12 rounded-xl border text-sm font-semibold capitalize", type === t ? "border-primary bg-primary/10 text-primary" : "hover:border-foreground/40")}
          >
            {t}
          </button>
        ))}
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Plus />} Save vehicle
      </Button>
    </form>
  );
}

export function ScanClient({ initial, sig }: { initial: ScanContext; sig: string }) {
  const { zone, lot } = initial;
  const [vehicles, setVehicles] = useState(initial.vehicles);
  const [vehicleId, setVehicleId] = useState<string | null>(initial.defaultVehicleId);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(initial.active);
  const [movePrompt, setMovePrompt] = useState<SessionView | null>(null);
  const [farPrompt, setFarPrompt] = useState<{ metres: number; confirmMove: boolean } | null>(null);
  // Position read once per visit (only when the geofence is on); undefined = not read yet.
  const coordsRef = useRef<{ lat: number; lng: number } | null | undefined>(undefined);
  const [fullAlt, setFullAlt] = useState<{ alt: Alternative | null } | null>(initial.occupancy.free <= 0 ? { alt: initial.alternative } : null);
  const [done, setDone] = useState<{ kind: "parked" | "released"; session: SessionView } | null>(null);
  const [checkoutMode, setCheckoutMode] = useState(true);

  // Live numbers for this zone (Realtime or polling).
  const { data } = useOccupancy();
  const live = useMemo(() => {
    const z = data?.lots.flatMap((l) => l.zones).find((x) => x.zone_id === zone.id);
    return z ? { free: z.free, capacity: z.capacity, pct: z.pct, level: z.level } : initial.occupancy;
  }, [data, zone.id, initial.occupancy]);
  const isFull = live.free <= 0;

  // Scanning the zone you're parked in = checking out.
  const parkedHere = active.filter((s) => s.zone?.id === zone.id);
  const showCheckout = checkoutMode && parkedHere.length > 0 && !done;

  async function submit(opts: { confirmMove?: boolean; skipGeofence?: boolean } = {}) {
    if (!vehicleId) return;
    setBusy(true);
    try {
      if (initial.geofence.enabled && coordsRef.current === undefined) coordsRef.current = await getPositionOnce();
      const coords = coordsRef.current ?? null;
      if (initial.geofence.enabled && coords && !opts.skipGeofence) {
        const metres = distanceM(coords, zone);
        if (metres > initial.geofence.radius_m) {
          setFarPrompt({ metres, confirmMove: !!opts.confirmMove });
          setBusy(false);
          return;
        }
      }
      const res = await api<CheckInResponse>("/api/checkin", {
        body: { zoneCode: zone.code, sig, vehicleId, note: note || null, photo, lat: coords?.lat ?? null, lng: coords?.lng ?? null, confirmMove: !!opts.confirmMove },
      });
      if (res.status === "needs_move") {
        setMovePrompt(res.existing);
      } else if (res.status === "zone_full") {
        setFullAlt({ alt: res.alternative });
      } else {
        const others = (readCachedBike()?.active ?? active).filter((s) => s.vehicle?.id !== res.session.vehicle?.id);
        cacheMyBike([res.session, ...others]);
        setActive([res.session, ...others]);
        setDone({ kind: "parked", session: res.session });
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't check in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function release(sessionId: string) {
    setBusy(true);
    try {
      const { session } = await api<{ session: SessionView }>("/api/checkout", { body: { sessionId } });
      const rest = active.filter((s) => s.id !== sessionId);
      setActive(rest);
      cacheMyBike(rest);
      setDone({ kind: "released", session });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't release the spot.");
    } finally {
      setBusy(false);
    }
  }

  // ---------- success screens ----------
  if (done) {
    const s = done.session;
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-5 px-4 py-10 text-center">
        <span className={cn("grid size-20 place-items-center rounded-full", done.kind === "parked" ? "bg-ok-soft text-ok-fg" : "bg-primary/10 text-primary")}>
          {done.kind === "parked" ? <CheckCircle2 className="size-12" /> : <LogOut className="size-10" />}
        </span>
        {done.kind === "parked" ? (
          <>
            <div>
              <h1 className="text-2xl font-black">
                Parked: {s.lot?.name}, {s.zone?.name}, {formatTime(s.checked_in_at)}
              </h1>
              <p className="mt-1 text-muted-foreground">
                {s.vehicle && vehicleName(s.vehicle)}
                {s.note && ` · ${s.note}`}
              </p>
            </div>
            <p className="text-sm text-muted-foreground">Scan this QR again when you leave, or tap Release spot in the app.</p>
            <div className="flex w-full flex-col gap-2">
              <Button asChild size="lg">
                <Link href="/map?bike=1">
                  <MapPin /> View on map
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/">Done</Link>
              </Button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-black">Spot released</h1>
              <p className="mt-1 text-lg">
                You parked for <strong>{formatDuration(s.duration_min ?? 0)}</strong>.
              </p>
              <p className="text-muted-foreground">
                {s.lot?.name}, {s.zone?.name} · {formatTime(s.checked_in_at)} to {s.checked_out_at && formatTime(s.checked_out_at)}
              </p>
            </div>
            <Button asChild size="lg" className="w-full">
              <Link href="/">Done</Link>
            </Button>
          </>
        )}
      </div>
    );
  }

  const header = (
    <Card className="gap-3 px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-muted-foreground">{lot.name}</p>
          <h1 className="text-3xl leading-tight font-black">{zone.name}</h1>
          <p className="font-mono text-xs text-muted-foreground">{zone.code}</p>
        </div>
        <div className="text-right" aria-live="polite">
          <div className={cn("text-3xl leading-none font-black tabular-nums", levelStyles[live.level].text)}>{live.free}</div>
          <div className="text-sm font-semibold text-muted-foreground">free of {live.capacity}</div>
        </div>
      </div>
      <OccupancyBar pct={live.pct} level={live.level} />
      <p className="text-xs text-muted-foreground">{live.pct}% full · live, based on QR check-ins</p>
    </Card>
  );

  // ---------- check-out view ----------
  if (showCheckout) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-4">
        {header}
        {parkedHere.map((s) => (
          <Card key={s.id} className="gap-3 px-4 py-4">
            <p className="text-lg font-bold">Leaving?</p>
            <p className="text-base">
              {s.vehicle ? vehicleName(s.vehicle) : "Your vehicle"} has been here since <strong>{formatTime(s.checked_in_at)}</strong> ({formatDuration(s.duration_min ?? 0)}).
            </p>
            <Button size="lg" className="w-full" disabled={busy} onClick={() => release(s.id)}>
              {busy ? <Loader2 className="animate-spin" /> : <LogOut />} Release spot
            </Button>
          </Card>
        ))}
        {vehicles.length > parkedHere.length && (
          <Button variant="ghost" className="w-full" onClick={() => setCheckoutMode(false)}>
            Park another vehicle here <ArrowRight />
          </Button>
        )}
      </div>
    );
  }

  // ---------- park view ----------
  const parkedElsewhere = active.find((s) => s.vehicle?.id === vehicleId && s.zone?.id !== zone.id);
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-4">
      {header}
      {!zone.is_official && (
        <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm font-medium text-warn-fg">This is a temporary zone. Follow the attendant&apos;s directions.</p>
      )}
      {(fullAlt || isFull) && <ZoneFull alternative={fullAlt?.alt ?? initial.alternative} />}

      {vehicles.length === 0 ? (
        <AddVehicleInline
          onAdded={(v) => {
            setVehicles([v]);
            setVehicleId(v.id);
          }}
        />
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Vehicle</legend>
            <div className="grid gap-2">
              {vehicles.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={vehicleId === v.id}
                  onClick={() => setVehicleId(v.id)}
                  className={cn(
                    "flex min-h-14 items-center gap-3 rounded-xl border-2 px-3 text-left",
                    vehicleId === v.id ? "border-primary bg-primary/5" : "border-border bg-card hover:border-foreground/30",
                  )}
                >
                  <Bike className={cn("size-6", vehicleId === v.id ? "text-primary" : "text-muted-foreground")} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{vehicleName(v)}</span>
                    {v.nickname && <span className="block font-mono text-xs text-muted-foreground">{formatPlate(v.plate_no)}</span>}
                  </span>
                  <span aria-hidden className={cn("size-5 rounded-full border-2", vehicleId === v.id ? "border-primary bg-primary shadow-[inset_0_0_0_3px_var(--card)]" : "border-muted-foreground/40")} />
                </button>
              ))}
            </div>
            {parkedElsewhere && (
              <p className="text-sm text-muted-foreground">
                This vehicle is checked in at {parkedElsewhere.lot?.name}, {parkedElsewhere.zone?.name}. Parking here will move it.
              </p>
            )}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="note">Note (optional)</Label>
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder="e.g. near pillar 12" />
          </div>
          <PhotoInput value={photo} onChange={setPhoto} />

          <div className="sticky bottom-20 z-10 -mx-4 bg-gradient-to-t from-background via-background to-transparent px-4 pt-4 pb-2">
            <Button size="lg" className="h-16 w-full text-xl" disabled={busy || !vehicleId || isFull} onClick={() => submit()}>
              {busy ? <Loader2 className="animate-spin" /> : <ParkingSquare className="size-7" />} Park Here
            </Button>
          </div>
        </>
      )}

      <AlertDialog open={!!movePrompt} onOpenChange={(o) => !o && setMovePrompt(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move your bike here?</AlertDialogTitle>
            <AlertDialogDescription>
              {movePrompt?.vehicle ? vehicleName(movePrompt.vehicle) : "This vehicle"} is checked in at {movePrompt?.lot?.name}, {movePrompt?.zone?.name} since{" "}
              {movePrompt && formatTime(movePrompt.checked_in_at)}. We will close that and park it in {zone.name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setMovePrompt(null);
                void submit({ confirmMove: true, skipGeofence: true });
              }}
            >
              Move here
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!farPrompt} onOpenChange={(o) => !o && setFarPrompt(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You seem far from {zone.name}</AlertDialogTitle>
            <AlertDialogDescription>
              Your phone is about {farPrompt && formatDistance(farPrompt.metres)} away. Only park here if you are at this zone right now.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const confirmMove = !!farPrompt?.confirmMove;
                setFarPrompt(null);
                void submit({ confirmMove, skipGeofence: true });
              }}
            >
              Park anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
