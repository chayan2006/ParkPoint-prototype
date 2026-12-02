"use client";

import { ChevronDown, Clock } from "lucide-react";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { timeAgo } from "@/lib/format";
import type { LotOccupancy, OccupancyLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

export const levelStyles: Record<OccupancyLevel, { bar: string; text: string; soft: string; label: string }> = {
  low: { bar: "bg-ok", text: "text-ok-fg", soft: "bg-ok-soft", label: "Space" },
  mid: { bar: "bg-warn", text: "text-warn-fg", soft: "bg-warn-soft", label: "Filling up" },
  high: { bar: "bg-bad", text: "text-bad-fg", soft: "bg-bad-soft", label: "Nearly full" },
};

export function levelLabel(level: OccupancyLevel, free: number) {
  return free <= 0 ? "Full" : levelStyles[level].label;
}

/** Bar plus the number, so colour is never the only signal. */
export function OccupancyBar({ pct, level, className, size = "md" }: { pct: number; level: OccupancyLevel; className?: string; size?: "sm" | "md" }) {
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={`${pct}% full`}
      className={cn("w-full overflow-hidden rounded-full bg-muted", size === "sm" ? "h-2" : "h-3", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-700", levelStyles[level].bar)} style={{ width: `${Math.max(pct, 2)}%` }} />
    </div>
  );
}

export function LevelPill({ level, pct, free, className }: { level: OccupancyLevel; pct: number; free: number; className?: string }) {
  const s = levelStyles[level];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold", s.soft, s.text, className)}>
      <span aria-hidden className={cn("size-2 rounded-full", s.bar)} />
      {pct}% full · {levelLabel(level, free)}
    </span>
  );
}

export function LotCard({ lot, compact = false, defaultOpen = false }: { lot: LotOccupancy; compact?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="gap-3 px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-tight font-bold">{lot.name}</h3>
          <p className="text-sm text-muted-foreground">{lot.description}</p>
        </div>
        <div className="text-right">
          <div className={cn("text-3xl leading-none font-black tabular-nums", levelStyles[lot.level].text)}>{lot.pct}%</div>
          <div className="text-xs font-semibold text-muted-foreground">full</div>
        </div>
      </div>
      <OccupancyBar pct={lot.pct} level={lot.level} />
      <div className="flex items-center justify-between text-sm">
        <span>
          <strong className="text-base tabular-nums">{lot.free}</strong> free of {lot.capacity}
        </span>
        <span className={cn("font-semibold", levelStyles[lot.level].text)}>{levelLabel(lot.level, lot.free)}</span>
      </div>
      {!compact && (
        <>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="-mx-1 flex min-h-12 items-center justify-between rounded-lg px-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            Zones
            <ChevronDown className={cn("size-5 transition-transform", open && "rotate-180")} />
          </button>
          {open && (
            <ul className="-mt-1 space-y-2.5">
              {lot.zones.map((z) => (
                <li key={z.zone_id} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="font-semibold">
                    {z.name}
                    {!z.is_official && <span className="block text-xs font-normal text-muted-foreground">temporary</span>}
                  </span>
                  <OccupancyBar pct={z.pct} level={z.level} size="sm" />
                  <span className="w-24 text-right tabular-nums">
                    <strong>{z.free}</strong> free · {z.pct}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {lot.last_updated && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="size-3.5" /> Updated {timeAgo(lot.last_updated)}
        </p>
      )}
    </Card>
  );
}

export function LotCardSkeleton() {
  return (
    <Card className="gap-3 px-4 py-4">
      <div className="flex justify-between">
        <div className="space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-28" />
        </div>
        <Skeleton className="h-8 w-14" />
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-4 w-32" />
    </Card>
  );
}

export function OccupancySourceNote({ className }: { className?: string }) {
  return <p className={cn("text-xs text-muted-foreground", className)}>Figures are based on QR check-ins, so they may differ a little from the real count.</p>;
}
