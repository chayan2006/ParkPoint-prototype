"use client";

import { ArrowRight, Bike, Compass, Gauge, Radio, ScanLine, ShieldCheck, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { BikeCard } from "@/components/bike-card";
import { LotCard, LotCardSkeleton, OccupancySourceNote } from "@/components/occupancy";
import { EmptyState, ErrorState, StatCard } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cacheMyBike, clearCachedBike, readCachedBike, useOccupancy, type CachedParking } from "@/lib/client/hooks";
import type { PublicUser, SessionView } from "@/lib/types";

interface ParkingResponse {
  active: SessionView[];
  reminder_hours: number;
  auto_close_hours: number;
}

function MyBike() {
  const { data, error, isLoading, mutate } = useSWR<ParkingResponse>("/api/me/parking", { refreshInterval: 30_000 });
  // Only reached in the browser (SWR does not fetch on the server).
  const cached: CachedParking | null = useMemo(() => (error ? readCachedBike() : null), [error]);

  useEffect(() => {
    if (data) {
      if (data.active.length) cacheMyBike(data.active);
      else clearCachedBike();
    }
  }, [data]);

  if (isLoading && !data) {
    return (
      <Card className="gap-3 px-4 py-4">
        <div className="flex gap-3">
          <Skeleton className="size-12 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-full" />
          </div>
        </div>
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-14 w-full" />
      </Card>
    );
  }

  const active = data?.active ?? (error ? cached?.active : undefined);
  if (!active && error) return <ErrorState onRetry={() => mutate()} />;

  if (!active || active.length === 0) {
    return (
      <EmptyState
        icon={ScanLine}
        title="You haven't parked yet"
        action={
          <>
            <Button asChild size="lg">
              <Link href="/suggest">
                <Compass /> Where should I park?
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/park">
                <ScanLine /> Scan a zone QR
              </Link>
            </Button>
          </>
        }
      >
        When you arrive, scan the QR code at your parking zone. We&apos;ll remember where your bike is.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      {active.map((s) => (
        <BikeCard
          key={s.id}
          session={s}
          reminderHours={data?.reminder_hours ?? 8}
          fromCache={!data}
          onReleased={() => mutate()}
        />
      ))}
    </div>
  );
}

function LiveOccupancy() {
  const { data, error, isLoading, mutate } = useOccupancy();
  return (
    <section aria-labelledby="live-heading" className="space-y-3">
      <div className="flex items-end justify-between">
        <div>
          <h2 id="live-heading" className="flex items-center gap-2 text-xl font-black">
            Live parking
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-xs font-bold text-ok-fg">
              <span className="pp-pulse relative size-2 rounded-full bg-ok text-ok" aria-hidden /> LIVE
            </span>
          </h2>
          <OccupancySourceNote />
        </div>
        <Button asChild variant="ghost" size="sm" className="text-primary">
          <Link href="/map">Map</Link>
        </Button>
      </div>
      {isLoading && !data ? (
        <div className="space-y-3">
          <LotCardSkeleton />
          <LotCardSkeleton />
          <LotCardSkeleton />
        </div>
      ) : error && !data ? (
        <ErrorState onRetry={() => mutate()} />
      ) : (
        <div className="space-y-3">
          {data?.lots.map((lot) => <LotCard key={lot.lot_id} lot={lot} />)}
        </div>
      )}
    </section>
  );
}

/** Live numbers as stat cards (reference style: tinted icon tiles). */
function QuickStats({ parkedLabel }: { parkedLabel?: string }) {
  const { data } = useOccupancy();
  const lots = data?.lots ?? [];
  const free = lots.reduce((n, l) => n + l.free, 0);
  const cap = lots.reduce((n, l) => n + l.capacity, 0);
  const calm = [...lots].sort((a, b) => a.pct - b.pct)[0];
  const busy = [...lots].sort((a, b) => b.pct - a.pct)[0];
  const short = (n?: string) => n?.replace(/ Parking$/, "").replace(/ Gate$/, "") ?? "…";
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard icon={Gauge} tint="blue" label="Free now" value={data ? free : "…"} sub={data ? `of ${cap} spots` : undefined} />
      <StatCard icon={TrendingDown} tint="green" label="Most space" value={short(calm?.name)} sub={calm ? `${calm.pct}% full` : undefined} />
      <StatCard icon={TrendingUp} tint="red" label="Busiest" value={short(busy?.name)} sub={busy ? `${busy.pct}% full` : undefined} />
      <StatCard icon={Bike} tint="purple" label="Your bike" value={parkedLabel ?? "Log in"} sub={!parkedLabel ? "to save your spot" : parkedLabel === "…" ? "checking…" : parkedLabel === "None" ? "not parked yet" : "parked now"} />
    </div>
  );
}

function WelcomeBanner({ user }: { user: PublicUser }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl leading-tight font-extrabold lg:text-[1.75rem]">Hello, {user.full_name.split(" ")[0]} 👋</h1>
        <p className="text-sm text-muted-foreground">Find a free spot before class, and your bike after it.</p>
      </div>
      <div className={user.role !== "rider" ? "flex gap-2" : "hidden gap-2 sm:flex"}>
        {user.role !== "rider" && (
          <Button asChild variant="outline">
            <Link href={user.role === "admin" ? "/admin" : "/attendant"}>
              <ShieldCheck /> {user.role === "admin" ? "Admin" : "Attendant"}
            </Link>
          </Button>
        )}
        <Button asChild className="hidden sm:inline-flex">
          <Link href="/suggest">
            <Compass /> Where should I park?
          </Link>
        </Button>
      </div>
    </section>
  );
}

function ParkedLabel() {
  const { data } = useSWR<ParkingResponse>("/api/me/parking");
  const s = data?.active[0];
  return <QuickStats parkedLabel={data ? (s ? `${s.zone?.name ?? "Parked"}` : "None") : "…"} />;
}

export function HomeClient({ user, denied, deleted }: { user: PublicUser | null; denied?: boolean; deleted?: boolean }) {
  useEffect(() => {
    if (denied) toast.error("That page is for staff only.");
    if (deleted) toast.success("Your data has been deleted.");
  }, [denied, deleted]);

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 py-4 lg:max-w-6xl lg:px-6 lg:py-6">
      {user ? (
        <>
          <WelcomeBanner user={user} />
          <ParkedLabel />
          <div className="grid gap-5 lg:grid-cols-[3fr_2fr] lg:items-start">
            <MyBike />
            <LiveOccupancy />
          </div>
        </>
      ) : (
        <>
          <section className="pp-hero-bg overflow-hidden rounded-2xl p-6 text-white shadow-lift lg:p-10">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold tracking-[0.08em] text-sky-300 uppercase ring-1 ring-white/20">
              <Radio className="size-3.5" /> For two-wheeler riders
            </span>
            <h1 className="mt-3 text-4xl leading-[1.05] font-black text-white lg:text-6xl">
              Scan. Park. <span className="text-sky-400">Find it later.</span>
            </h1>
            <p className="mt-3 max-w-xl text-base text-slate-200 lg:text-lg">Scan the QR at your parking zone. We save where your bike is and show which lot has space.</p>
            <div className="mt-5 grid gap-2 sm:flex">
              <Button asChild size="lg" className="bg-white text-navy hover:bg-white/90">
                <Link href="/login">
                  Log in <ArrowRight />
                </Link>
              </Button>
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <Button asChild variant="outline" size="lg" className="border-white/30 bg-white/5 text-white hover:bg-white/15 hover:text-white">
                  <Link href="/signup">Sign up</Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="border-white/30 bg-white/5 text-white hover:bg-white/15 hover:text-white">
                  <Link href="/suggest">Where to park?</Link>
                </Button>
              </div>
            </div>
          </section>
          <QuickStats />
          <LiveOccupancy />
        </>
      )}
    </div>
  );
}
