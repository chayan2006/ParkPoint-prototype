"use client";

import { History } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatDuration, formatTime } from "@/lib/format";
import { formatPlate } from "@/lib/plate";
import type { SessionStatus, SessionView } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS: Record<SessionStatus, { label: string; cls: string }> = {
  active: { label: "Parked now", cls: "bg-ok-soft text-ok-fg" },
  completed: { label: "Done", cls: "bg-muted text-muted-foreground" },
  auto_closed: { label: "Auto-closed", cls: "bg-warn-soft text-warn-fg" },
  moved: { label: "Moved", cls: "bg-accent text-accent-foreground" },
};

export function HistoryClient() {
  const { data, error, isLoading, mutate } = useSWR<{ sessions: SessionView[] }>("/api/me/history");
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (error) return <ErrorState onRetry={() => mutate()} />;
  if (!data?.sessions.length) {
    return (
      <EmptyState icon={History} title="No parking yet" action={<Button asChild><Link href="/park">Scan a zone QR</Link></Button>}>
        Your check-ins will show up here.
      </EmptyState>
    );
  }

  // Group by day
  const groups = new Map<string, SessionView[]>();
  for (const s of data.sessions) {
    const d = formatDate(s.checked_in_at);
    groups.set(d, [...(groups.get(d) ?? []), s]);
  }
  return (
    <div className="space-y-5">
      {[...groups].map(([day, rows]) => (
        <section key={day} className="space-y-2">
          <h2 className="text-sm font-bold text-muted-foreground">{day}</h2>
          {rows.map((s) => (
            <Card key={s.id} className="flex-row items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {s.lot?.name}, {s.zone?.name}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatTime(s.checked_in_at)}
                  {s.checked_out_at ? ` to ${formatTime(s.checked_out_at)}` : ""} · {formatDuration(s.duration_min ?? 0)}
                  {s.vehicle && ` · ${s.vehicle.nickname || formatPlate(s.vehicle.plate_no)}`}
                </p>
              </div>
              <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", STATUS[s.status].cls)}>{STATUS[s.status].label}</span>
            </Card>
          ))}
        </section>
      ))}
    </div>
  );
}
