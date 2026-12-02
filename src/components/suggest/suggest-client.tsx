"use client";

import { ChevronDown, Footprints, MapPin, Navigation, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { OccupancyBar, OccupancySourceNote, levelLabel, levelStyles } from "@/components/occupancy";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useOccupancy } from "@/lib/client/hooks";
import { googleMapsLink } from "@/lib/geo";
import { recommend, type LotRecommendation } from "@/lib/services/recommend";
import type { Block, Lot, Walk } from "@/lib/types";
import { cn } from "@/lib/utils";

const LAST_BLOCK = "pp:lastBlock";

function LotRow({ r, top }: { r: LotRecommendation; top: boolean }) {
  const full = r.free <= 0;
  return (
    <Card className={cn("gap-2.5 px-4 py-3.5", top && "ring-2 ring-primary")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold">
            {r.name} {top && <span className="ml-1 rounded-full bg-primary px-2 py-0.5 align-middle text-xs font-bold text-primary-foreground">Best</span>}
          </p>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <Footprints className="size-4" /> {r.walk_minutes != null ? `${r.walk_minutes} min walk` : "Walk time unknown"}
          </p>
        </div>
        <div className="text-right">
          <p className={cn("text-xl leading-none font-black tabular-nums", levelStyles[r.level].text)}>{full ? "Full" : r.free}</p>
          {!full && <p className="text-xs font-semibold text-muted-foreground">free spots</p>}
        </div>
      </div>
      <OccupancyBar pct={r.pct} level={r.level} size="sm" />
      <p className="text-xs text-muted-foreground">
        {r.pct}% full · {levelLabel(r.level, r.free)}
      </p>
    </Card>
  );
}

export function SuggestClient({ initialBlock }: { initialBlock?: string }) {
  const campus = useSWR<{ lots: Lot[]; blocks: Block[]; walks: Walk[] }>("/api/campus");
  const occ = useOccupancy();
  const [pickedId, setBlockId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  // Until the rider taps a block: ?block=, then the last block this phone picked.
  // (campus.data only exists in the browser, so reading localStorage here is safe.)
  const restoredId = useMemo(() => {
    if (!campus.data) return null;
    const byName = initialBlock && campus.data.blocks.find((b) => b.name.toLowerCase() === initialBlock.toLowerCase() || b.id === initialBlock);
    const saved = localStorage.getItem(LAST_BLOCK);
    return (byName || campus.data.blocks.find((b) => b.id === saved))?.id ?? null;
  }, [campus.data, initialBlock]);
  const blockId = pickedId ?? restoredId;

  const choose = (id: string) => {
    setBlockId(id);
    try {
      localStorage.setItem(LAST_BLOCK, id);
    } catch {
      /* ignore */
    }
  };

  const result = useMemo(() => {
    if (!blockId || !campus.data || !occ.data) return null;
    return recommend(occ.data.lots, campus.data.walks, blockId);
  }, [blockId, campus.data, occ.data]);

  if (campus.error || occ.error) return <ErrorState onRetry={() => { void campus.mutate(); void occ.mutate(); }} />;
  if (!campus.data) {
    return (
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-12 rounded-xl" />
        ))}
      </div>
    );
  }

  const blocks = campus.data.blocks;
  const popular = ["Block 1", "Block 28", "Block 55", "Block 56", "Block 57", "Block 58"];
  const visible = showAll ? blocks : blocks.filter((b) => popular.includes(b.name) || b.id === blockId);
  const blockName = blocks.find((b) => b.id === blockId)?.name;

  return (
    <div className="space-y-5">
      <section aria-labelledby="pick-block" className="space-y-2">
        <h2 id="pick-block" className="text-base font-bold">
          Where is your next class?
        </h2>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Next class block">
          {visible.map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={b.id === blockId}
              onClick={() => choose(b.id)}
              className={cn(
                "min-h-12 rounded-xl border-2 px-2 text-base font-bold",
                b.id === blockId ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-foreground/30",
              )}
            >
              {b.name.replace("Block ", "Blk ")}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" className="w-full text-primary" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
          {showAll ? "Fewer blocks" : `All ${blocks.length} blocks`} <ChevronDown className={cn("transition-transform", showAll && "rotate-180")} />
        </Button>
      </section>

      {!blockId ? (
        <p className="rounded-xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">Pick a block to see the best lot right now.</p>
      ) : !result ? (
        <Skeleton className="h-48 w-full rounded-2xl" />
      ) : (
        <>
          {result.top ? (
            <Card className="gap-3 border-0 bg-primary px-4 py-4 text-primary-foreground ring-0">
              <p className="flex items-center gap-1.5 text-sm font-bold opacity-90">
                <Sparkles className="size-4" /> Best for {blockName} right now
              </p>
              <h2 className="text-2xl leading-tight font-black">{result.top.name}</h2>
              <p className="text-base font-semibold" aria-live="polite">
                {result.reason}
              </p>
              {result.top.best_zone && (
                <p className="flex items-center gap-1.5 text-sm">
                  <MapPin className="size-4" /> Head to {result.top.best_zone.name} ({result.top.best_zone.free} free)
                </p>
              )}
              <Button asChild size="lg" variant="secondary" className="bg-primary-foreground text-primary hover:bg-primary-foreground/90">
                <a href={googleMapsLink(result.top.best_zone?.lat ?? result.top.lat, result.top.best_zone?.lng ?? result.top.lng)} target="_blank" rel="noopener noreferrer">
                  <Navigation /> Navigate there
                </a>
              </Button>
            </Card>
          ) : (
            <Card className="px-4 py-4">
              <p className="font-bold">{result.reason}</p>
            </Card>
          )}

          <section aria-labelledby="all-lots" className="space-y-2">
            <h2 id="all-lots" className="text-base font-bold">
              All lots
            </h2>
            {result.ranked.map((r) => (
              <LotRow key={r.lot_id} r={r} top={r.lot_id === result.top?.lot_id} />
            ))}
            <OccupancySourceNote />
          </section>

          <details className="rounded-xl border bg-card px-4 py-3 text-sm">
            <summary className="min-h-8 cursor-pointer font-semibold">How we pick</summary>
            <p className="mt-2 text-muted-foreground">
              Score = walking minutes + a crowding penalty. No penalty up to 60% full, a small one up to 85%, and a heavy one above 85% (about the time
              you would spend circling). Full lots are skipped. Lowest score wins. Walking times are placeholders until measured on campus.
            </p>
          </details>
        </>
      )}
    </div>
  );
}
