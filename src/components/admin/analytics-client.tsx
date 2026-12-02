"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { ChartCard, DataTable, Heatmap, Legend, LineChart, StackedColumns, type Series } from "@/components/charts/charts";
import { levelStyles } from "@/components/occupancy";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDuration } from "@/lib/format";
import { levelForPct } from "@/lib/levels";
import { cn } from "@/lib/utils";

interface Analytics {
  days: number;
  generated_at: string;
  lots: { code: string; name: string; capacity: number }[];
  kpis: { checkins: number; checkins_per_weekday: number; dwell: { avg_min: number; median_min: number; n: number }; reports: number; auto_closed: number };
  occupancyByHour: Record<string, number | string>[];
  heatmap: { weekday: string; hours: { hour: number; avg: number }[] }[];
  utilisation: { lot_id: string; code: string; name: string; capacity: number; avg_pct: number; peak_pct: number; peak_hour: string; now_pct: number; dwell: { avg_min: number } }[];
  daily: Record<string, number | string>[];
  reportsByLot: { code: string; name: string; count: number }[];
}

const RANGES = [7, 14, 21, 28];
const short = (name: string) => name.replace(/ Parking$/, "").replace(" Gate", "");

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="gap-1 px-4 py-3">
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <p className="text-3xl leading-tight font-black">{value}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </Card>
  );
}

export function AnalyticsClient() {
  const [days, setDays] = useState(21);
  const { data, error, isValidating, mutate } = useSWR<Analytics>(`/api/admin/analytics?days=${days}`, { keepPreviousData: true });

  if (error && !data) return <ErrorState onRetry={() => mutate()} />;

  // Lot identity colour follows the lot (config order), never its rank.
  const series: Series[] = (data?.lots ?? []).map((l, i) => ({ key: l.code, label: short(l.name), color: `var(--series-${(i % 6) + 1})` }));
  const colorOf = Object.fromEntries(series.map((s) => [s.key, s.color]));
  const hours = data?.heatmap[0]?.hours.map((h) => `${String(h.hour).padStart(2, "0")}`) ?? [];

  return (
    <div className="space-y-5">
      {/* One filter row, above everything it scopes. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label="Date range">
          {RANGES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={days === d}
              onClick={() => setDays(d)}
              className={cn("h-10 rounded-lg px-3 text-sm font-semibold", days === d ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              Last {d} days
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            ["sessions", "Sessions CSV"],
            ["hourly", "Hourly CSV"],
            ["reports", "Reports CSV"],
          ].map(([kind, label]) => (
            <Button key={kind} variant="outline" size="sm" asChild>
              <a href={`/api/admin/export?kind=${kind}&days=${days}`} download>
                <Download /> {label}
              </a>
            </Button>
          ))}
        </div>
      </div>

      {!data ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      ) : (
        // Refetch keeps the frame: previous render stays, dimmed.
        <div className={cn("space-y-5 transition-opacity", isValidating && "opacity-60")}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Check-ins" value={data.kpis.checkins.toLocaleString("en-IN")} sub={`last ${data.days} days · ${data.kpis.checkins_per_weekday} per weekday`} />
            <Stat label="Average stay" value={formatDuration(data.kpis.dwell.avg_min)} sub={`median ${formatDuration(data.kpis.dwell.median_min)}, completed sessions`} />
            <Stat label="Unofficial-parking reports" value={String(data.kpis.reports)} sub={`last ${data.days} days, all lots`} />
            <Stat label="Auto-closed" value={String(data.kpis.auto_closed)} sub="riders who forgot to check out" />
          </div>

          <ChartCard
            title="Occupancy by hour, typical weekday"
            subtitle={`Average share of spots taken at half past each hour, weekdays in the last ${data.days} days`}
            legend={<Legend kind="line" items={series.map((s) => ({ label: s.label, color: s.color }))} />}
            table={
              <DataTable
                head={["Hour", ...series.map((s) => s.label)]}
                rows={data.occupancyByHour.map((r) => [String(r.hour), ...series.map((s) => `${r[s.key]}%`)])}
              />
            }
          >
            <LineChart
              rows={data.occupancyByHour}
              xKey="hour"
              series={series}
              reference={{ value: 85, label: "Nearly full (85%)" }}
              ariaLabel={`Line chart of average weekday occupancy by hour for ${series.map((s) => s.label).join(", ")}. Use the table for exact values.`}
            />
          </ChartCard>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              title="When riders check in"
              subtitle="Average check-ins per hour, by weekday. Peaks show class changes."
              table={
                <DataTable
                  head={["Day", ...hours.map((h) => `${h}:00`)]}
                  rows={data.heatmap.map((r) => [r.weekday, ...r.hours.map((h) => h.avg)])}
                />
              }
            >
              <Heatmap
                rows={data.heatmap.map((r) => ({ label: r.weekday, values: r.hours.map((h) => h.avg) }))}
                colLabels={hours}
                format={(v) => (Math.round(v * 10) / 10).toString()}
                describe={(row, col) => `check-ins on an average ${row}, ${col}:00 to ${col}:59`}
                ariaLabel="Heatmap of average check-ins per hour for each weekday. Use the table for exact values."
              />
            </ChartCard>

            <ChartCard
              title="Lot use compared"
              subtitle="Average weekday occupancy, 8 am to 6 pm. The tick marks the busiest hour."
              table={
                <DataTable
                  head={["Lot", "Average", "Busiest hour", "Peak", "Now", "Average stay"]}
                  rows={data.utilisation.map((u) => [u.name, `${u.avg_pct}%`, u.peak_hour, `${u.peak_pct}%`, `${u.now_pct}%`, formatDuration(u.dwell.avg_min)])}
                />
              }
            >
              <ul className="space-y-4">
                {data.utilisation.map((u) => {
                  const level = levelForPct(u.avg_pct);
                  return (
                    <li key={u.lot_id} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <span aria-hidden className="size-3 rounded-[3px]" style={{ background: colorOf[u.code] }} />
                          {u.name}
                        </span>
                        <span className="text-sm">
                          <strong>{u.avg_pct}%</strong> <span className="text-muted-foreground">avg · peak {u.peak_pct}% at {u.peak_hour}</span>
                        </span>
                      </div>
                      <div className="relative h-3 rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.avg_pct} aria-label={`${u.name}: ${u.avg_pct}% average, peak ${u.peak_pct}%`}>
                        <div className={cn("h-full rounded-full", levelStyles[level].bar)} style={{ width: `${Math.max(2, u.avg_pct)}%` }} />
                        <span aria-hidden className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-foreground" style={{ left: `calc(${Math.min(99.5, u.peak_pct)}% - 1px)` }} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {levelStyles[level].label} on average · now {u.now_pct}% · average stay {formatDuration(u.dwell.avg_min)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </ChartCard>
          </div>

          <ChartCard
            title="Daily check-ins"
            subtitle={`Check-ins per day, split by lot, last ${data.days} days (today so far at the right)`}
            legend={<Legend kind="rect" items={series.map((s) => ({ label: s.label, color: s.color }))} />}
            table={
              <DataTable
                head={["Date", ...series.map((s) => s.label), "Total"]}
                rows={data.daily.map((r) => [`${r.weekday} ${r.date}`, ...series.map((s) => Number(r[s.key])), series.reduce((t, s) => t + Number(r[s.key]), 0)])}
              />
            }
          >
            <StackedColumns
              rows={data.daily}
              xKey="date"
              series={series}
              titleFor={(r) => `${r.weekday} ${r.date}`}
              ariaLabel="Stacked column chart of daily check-ins per lot. Use the table for exact values."
            />
          </ChartCard>

          <ChartCard
            title="Unofficial-parking reports by lot"
            subtitle={`Filed by attendants, last ${data.days} days`}
            table={<DataTable head={["Lot", "Reports"]} rows={data.reportsByLot.map((r) => [r.name, r.count])} />}
          >
            <ul className="space-y-2.5">
              {[...data.reportsByLot]
                .sort((a, b) => b.count - a.count)
                .map((r) => {
                  const max = Math.max(1, ...data.reportsByLot.map((x) => x.count));
                  return (
                    <li key={r.code} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                      <span className="truncate font-semibold">{short(r.name)}</span>
                      <span className="h-4">
                        <span className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(1, (r.count / max) * 100)}%`, background: colorOf[r.code], maxWidth: "100%" }} />
                      </span>
                      <span className="text-right font-bold tabular-nums">{r.count}</span>
                    </li>
                  );
                })}
            </ul>
          </ChartCard>
          <p className="text-xs text-muted-foreground">Based on QR check-ins and placeholder demo data. Exports leave out names, phone numbers and plates, except the reports file.</p>
        </div>
      )}
    </div>
  );
}
