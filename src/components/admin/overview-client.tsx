"use client";

import { Loader2, Save } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { LotCard, LotCardSkeleton } from "@/components/occupancy";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { api, ApiError } from "@/lib/client/api";
import { useOccupancy } from "@/lib/client/hooks";
import { formatDateTime } from "@/lib/format";
import { formatPlate } from "@/lib/plate";
import type { Settings } from "@/lib/types";

interface Analytics7 {
  kpis: { checkins: number; reports: number; dwell: { avg_min: number } };
  daily: Record<string, number | string>[];
  lots: { code: string }[];
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <Card className="gap-1 px-4 py-3">
      <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="text-3xl leading-tight font-black tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}

function SettingsForm() {
  const { data, error, mutate } = useSWR<{ settings: Settings }>("/api/admin/settings", { revalidateOnFocus: false });
  if (error) return <ErrorState onRetry={() => mutate()} />;
  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />;
  return <SettingsFields initial={data.settings} onSaved={(s) => mutate({ settings: s }, { revalidate: false })} />;
}

function SettingsFields({ initial, onSaved }: { initial: Settings; onSaved: (s: Settings) => void }) {
  const [form, setForm] = useState<Settings>(initial);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm({ ...form, [k]: v });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ settings: Settings }>("/api/admin/settings", { method: "PATCH", body: form });
      setForm(res.settings);
      onSaved(res.settings);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't save settings.");
    } finally {
      setBusy(false);
    }
  }
  const numberField = (k: "geofence_radius_m" | "auto_close_hours" | "reminder_hours" | "overstay_hours", label: string, hint: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} type="number" inputMode="numeric" value={form[k]} onChange={(e) => set(k, Number(e.target.value))} />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex items-start justify-between gap-4 rounded-xl border p-3">
        <div>
          <Label htmlFor="geofence" className="text-base font-bold">
            Distance check at check-in
          </Label>
          <p className="text-sm text-muted-foreground">Warn riders whose phone is far from the zone (stops scans of a photographed QR). Reads GPS once, at check-in.</p>
        </div>
        <Switch id="geofence" checked={form.geofence_enabled} onCheckedChange={(v) => set("geofence_enabled", v)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {numberField("geofence_radius_m", "Warn beyond (metres)", "GPS on phones is often 20 to 50 m off.")}
        {numberField("auto_close_hours", "Auto-close after (hours)", "Forgotten sessions close themselves.")}
        {numberField("reminder_hours", "\"Still parked?\" after (hours)", "Shown to the rider in the app.")}
        {numberField("overstay_hours", "Overstay after (hours)", "Highlighted for attendants.")}
      </div>
      <Button type="submit" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Save />} Save settings
      </Button>
    </form>
  );
}

function Reports() {
  const { data, error, isLoading } = useSWR<{ reports: { id: string; plate_no: string; lot_name: string; location_text: string; created_at: string; photo_url: string | null }[] }>(
    "/api/admin/reports",
  );
  if (isLoading) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (error || !data) return <ErrorState />;
  if (!data.reports.length) return <p className="text-sm text-muted-foreground">No reports yet.</p>;
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {data.reports.slice(0, 8).map((r) => (
        <li key={r.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
          {r.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r.photo_url} alt="" className="size-12 rounded-lg object-cover" />
          ) : (
            <span className="grid size-12 place-items-center rounded-lg bg-muted text-xs text-muted-foreground">No photo</span>
          )}
          <div className="min-w-0 flex-1">
            <p className="font-mono font-bold">{formatPlate(r.plate_no)}</p>
            <p className="truncate">
              {r.location_text} · {r.lot_name}
            </p>
            <p className="text-xs text-muted-foreground">{formatDateTime(r.created_at)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AdminOverview() {
  const occ = useOccupancy();
  const a = useSWR<Analytics7>("/api/admin/analytics?days=7", { refreshInterval: 60_000 });
  const lots = occ.data?.lots ?? [];
  const occupied = lots.reduce((s, l) => s + l.occupied, 0);
  const capacity = lots.reduce((s, l) => s + l.capacity, 0);
  const today = a.data?.daily.at(-1);
  const todayCount = today && a.data ? a.data.lots.reduce((s, l) => s + Number(today[l.code] ?? 0), 0) : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Parked now" value={occ.data ? occupied : "…"} sub={capacity ? `of ${capacity} spots (${Math.round((occupied / capacity) * 100)}%)` : undefined} />
        <Stat label="Check-ins today" value={todayCount ?? "…"} sub="all lots" />
        <Stat label="Avg stay (7 days)" value={a.data ? `${(a.data.kpis.dwell.avg_min / 60).toFixed(1)} h` : "…"} sub="completed sessions" />
        <Stat label="Unofficial parking" value={a.data?.kpis.reports ?? "…"} sub="reports, last 7 days" />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Lots now</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {occ.data ? lots.map((l) => <LotCard key={l.lot_id} lot={l} />) : [0, 1, 2].map((i) => <LotCardSkeleton key={i} />)}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Settings</h2>
          <Card className="px-4 py-4">
            <SettingsForm />
          </Card>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Recent unofficial-parking reports</h2>
          <Reports />
        </section>
      </div>
    </div>
  );
}
