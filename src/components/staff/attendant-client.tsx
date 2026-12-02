"use client";

import { AlertTriangle, Check, Loader2, Minus, Plus, Search, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { OccupancyBar, levelStyles } from "@/components/occupancy";
import { PhotoInput } from "@/components/photo-input";
import { ErrorState } from "@/components/states";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/client/api";
import { useNow } from "@/lib/client/hooks";
import { formatDuration, formatTime, minutesBetween, timeAgo } from "@/lib/format";
import { formatPlate } from "@/lib/plate";
import type { AttendantSessionRow, LotOccupancy, ZoneOccupancy } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AttendantData {
  lots: { id: string; code: string; name: string }[];
  lot: { id: string; code: string; name: string };
  occupancy: LotOccupancy | null;
  sessions: AttendantSessionRow[];
  total_active: number;
  overstay_hours: number;
  reports: { id: string; plate_no: string; location_text: string; created_at: string; has_photo: boolean }[];
}

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

function ZoneCorrection({ zone, onChanged }: { zone: ZoneOccupancy; onChanged: () => void }) {
  const [counted, setCounted] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(body: Record<string, unknown>, msg: string) {
    setBusy(true);
    try {
      await api("/api/attendant/adjust", { body: { zoneId: zone.zone_id, ...body } });
      toast.success(msg);
      setCounted("");
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't save the correction.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="gap-3 px-4 py-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-bold">
            {zone.name} <span className="font-mono text-xs font-normal text-muted-foreground">{zone.code}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {zone.active} checked in {zone.manual_adjustment !== 0 && `· correction ${zone.manual_adjustment > 0 ? "+" : ""}${zone.manual_adjustment}`}
          </p>
        </div>
        <div className="text-right">
          <p className={cn("text-2xl leading-none font-black tabular-nums", levelStyles[zone.level].text)}>
            {zone.occupied}/{zone.capacity}
          </p>
          <p className="text-xs font-semibold text-muted-foreground">{zone.pct}% full</p>
        </div>
      </div>
      <OccupancyBar pct={zone.pct} level={zone.level} size="sm" />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label={`One fewer bike in ${zone.name}`} disabled={busy} onClick={() => send({ delta: -1 }, `${zone.name}: -1`)}>
          <Minus />
        </Button>
        <Button variant="outline" size="icon" aria-label={`One more bike in ${zone.name}`} disabled={busy} onClick={() => send({ delta: 1 }, `${zone.name}: +1`)}>
          <Plus />
        </Button>
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (counted !== "") void send({ counted: Number(counted) }, `${zone.name} set to ${counted} bikes`);
          }}
        >
          <Input inputMode="numeric" pattern="[0-9]*" value={counted} onChange={(e) => setCounted(e.target.value.replace(/\D/g, ""))} placeholder="Counted" aria-label={`Bikes counted in ${zone.name}`} className="min-w-0" />
          <Button type="submit" disabled={busy || counted === ""} aria-label="Save count">
            <Check />
          </Button>
        </form>
      </div>
      {zone.manual_adjustment !== 0 && (
        <Button variant="ghost" size="sm" className="self-start" disabled={busy} onClick={() => send({ reset: true }, `${zone.name}: correction cleared`)}>
          <X /> Clear correction
        </Button>
      )}
    </Card>
  );
}

function ReportForm({ lotId, onSent }: { lotId: string; onSent: () => void }) {
  const [plate, setPlate] = useState("");
  const [where, setWhere] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/attendant/reports", { body: { lotId, plate_no: plate, location_text: where, photo } });
      toast.success("Report saved");
      setPlate("");
      setWhere("");
      setPhoto(null);
      onSent();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't save the report.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="r-plate">Number plate</Label>
        <Input id="r-plate" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="PB08 AB 1234" autoCapitalize="characters" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="r-where">Where is it parked?</Label>
        <Textarea id="r-where" value={where} onChange={(e) => setWhere(e.target.value)} placeholder="e.g. Fire lane behind Block 28" maxLength={200} required />
      </div>
      <PhotoInput value={photo} onChange={setPhoto} label="Add a photo (optional)" />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Send />} Save report
      </Button>
      <p className="text-xs text-muted-foreground">Reports are for records and planning only. The app does not issue fines.</p>
    </form>
  );
}

export function AttendantClient() {
  const [lotId, setLotId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim());
  const key = `/api/attendant?${new URLSearchParams({ ...(lotId ? { lot: lotId } : {}), ...(dq ? { q: dq } : {}) })}`;
  const { data, error, isLoading, mutate } = useSWR<AttendantData>(key, { refreshInterval: 10_000, keepPreviousData: true });
  const now = useNow(30_000);

  async function checkout(row: AttendantSessionRow) {
    try {
      await api("/api/attendant/checkout", { body: { sessionId: row.id } });
      toast.success(`${formatPlate(row.plate_no)} checked out`);
      void mutate();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't check out.");
    }
  }

  if (error && !data) return <ErrorState message={error instanceof ApiError ? error.message : undefined} onRetry={() => mutate()} />;
  if (isLoading && !data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  if (!data) return null;
  const occ = data.occupancy;
  const overstays = data.sessions.filter((s) => s.overstay).length;

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight">Attendant</h1>
          {data.lots.length === 1 && <p className="text-sm font-semibold text-muted-foreground">{data.lot.name}</p>}
        </div>
        {data.lots.length > 1 && (
          <Select value={data.lot.id} onValueChange={setLotId}>
            <SelectTrigger className="w-52" aria-label="Lot">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.lots.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {occ && (
        <Card className="gap-2 px-4 py-4">
          <div className="flex items-end justify-between">
            <p className="text-base font-semibold">
              <strong className="text-2xl tabular-nums">{occ.free}</strong> free of {occ.capacity}
            </p>
            <p className={cn("text-2xl font-black tabular-nums", levelStyles[occ.level].text)}>{occ.pct}%</p>
          </div>
          <OccupancyBar pct={occ.pct} level={occ.level} />
          <div className="grid grid-cols-3 gap-2 pt-1 text-center text-sm">
            {occ.zones.map((z) => (
              <div key={z.zone_id} className="rounded-lg bg-muted px-2 py-1.5">
                <p className="font-bold">{z.name}</p>
                <p className={cn("font-semibold tabular-nums", levelStyles[z.level].text)}>{z.free} free</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Tabs defaultValue="parked">
        <TabsList className="w-full">
          <TabsTrigger value="parked">Parked ({data.total_active})</TabsTrigger>
          <TabsTrigger value="zones">Counts</TabsTrigger>
          <TabsTrigger value="report">Report</TabsTrigger>
        </TabsList>

        <TabsContent value="parked" className="space-y-3 pt-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number plate" className="pl-11" aria-label="Search by number plate" autoCapitalize="characters" />
          </div>
          {overstays > 0 && !dq && (
            <p className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-sm font-semibold text-warn-fg">
              <AlertTriangle className="size-4" /> {overstays} parked longer than {data.overstay_hours} h (shown first)
            </p>
          )}
          {data.sessions.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {dq ? `No bike with "${dq.toUpperCase()}" is checked in here.` : "No bikes checked in."}
            </p>
          ) : (
            <ul className="space-y-2">
              {data.sessions.map((s) => (
                <li key={s.id}>
                  <Card className={cn("flex-row items-center gap-3 px-3 py-3", s.overstay && "bg-warn-soft ring-warn")}>
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-base font-bold tracking-wide">{formatPlate(s.plate_no)}</p>
                      <p className="truncate text-sm">{s.rider_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.zone_name} · since {formatTime(s.checked_in_at)} · <span className={cn(s.overstay && "font-bold text-warn-fg")}>{formatDuration(minutesBetween(s.checked_in_at, now))}</span>
                        {s.overstay && " · overstay"}
                      </p>
                    </div>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="sm" className="h-12 shrink-0">
                          Check out
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Check out {formatPlate(s.plate_no)}?</AlertDialogTitle>
                          <AlertDialogDescription>Only do this if the bike has left {s.zone_name}. The rider&apos;s session will close.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => checkout(s)}>Check out</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="zones" className="space-y-3 pt-2">
          <p className="text-sm text-muted-foreground">
            Counts drift when riders forget to scan. Count the bikes in a zone and enter the number, or nudge it with + and -.
          </p>
          {occ?.zones.map((z) => <ZoneCorrection key={z.zone_id} zone={z} onChanged={() => mutate()} />)}
        </TabsContent>

        <TabsContent value="report" className="space-y-5 pt-2">
          <Card className="px-4 py-4">
            <h2 className="text-lg font-bold">Report unofficial parking</h2>
            <ReportForm lotId={data.lot.id} onSent={() => mutate()} />
          </Card>
          {data.reports.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-bold text-muted-foreground">Recent reports</h3>
              <ul className="space-y-2">
                {data.reports.map((r) => (
                  <li key={r.id} className="rounded-xl border bg-card px-3 py-2 text-sm">
                    <p className="font-mono font-bold">{formatPlate(r.plate_no)}</p>
                    <p>{r.location_text}</p>
                    <p className="text-xs text-muted-foreground">
                      {timeAgo(r.created_at, now)}
                      {r.has_photo && " · photo"}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
