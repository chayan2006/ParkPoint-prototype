"use client";

import { Loader2, Play, QrCode, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { LotCard, LotCardSkeleton } from "@/components/occupancy";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { DEMO_ACCOUNTS } from "@/config/demo-accounts";
import { api, ApiError } from "@/lib/client/api";
import { clearCachedBike, useOccupancy } from "@/lib/client/hooks";

interface ZoneLink {
  code: string;
  name: string;
  lot_name: string;
  path: string;
}

interface RushLog {
  step: number;
  total: number;
  phase: "leaving" | "arriving";
  message: string;
}

const STEPS = 15;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function DemoClient({ zones }: { zones: ZoneLink[] }) {
  const occ = useOccupancy();
  const [busy, setBusy] = useState<"rush" | "reset" | null>(null);
  const [rush, setRush] = useState<{ step: number; log: string[]; phase: string } | null>(null);
  const running = busy === "rush";

  // The page drives the rush: one server step every 2 s (works on serverless hosting too).
  async function startRush() {
    setBusy("rush");
    setRush({ step: 0, log: [], phase: "leaving" });
    toast.success("Class-change rush started (about 30 seconds)");
    try {
      for (let step = 0; step < STEPS; step++) {
        const t0 = Date.now();
        const r = await api<RushLog>("/api/demo/rush", { body: { step } });
        setRush((cur) => ({ step: step + 1, phase: r.phase, log: [...(cur?.log ?? []), r.message].slice(-6) }));
        void occ.mutate();
        await wait(Math.max(0, 2000 - (Date.now() - t0)));
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "The rush stopped early.");
    } finally {
      setBusy(null);
    }
  }

  async function reset() {
    setBusy("reset");
    try {
      await api("/api/demo/reset", { method: "POST" });
      clearCachedBike();
      setRush(null);
      await occ.mutate();
      toast.success("Demo data reset");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't reset.");
    } finally {
      setBusy(null);
    }
  }

  const byLot = zones.reduce<Record<string, ZoneLink[]>>((acc, z) => ({ ...acc, [z.lot_name]: [...(acc[z.lot_name] ?? []), z] }), {});

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <QrCode className="size-5" /> Simulate a scan
        </h2>
        <p className="text-sm text-muted-foreground">
          Each button opens the same signed link the printed QR holds. Logged out? You will log in first and come straight back.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {Object.entries(byLot).map(([lot, zs]) => (
            <Card key={lot} className="gap-2 px-4 py-3">
              <p className="font-bold">{lot}</p>
              <div className="grid grid-cols-3 gap-2">
                {zs.map((z) => (
                  <Button key={z.code} asChild variant="outline">
                    <Link href={z.path} aria-label={`Simulate scan at ${lot}, ${z.name}`}>
                      {z.code.split("-").pop()}
                    </Link>
                  </Button>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Live demo controls</h2>
        <Card className="gap-3 px-4 py-4">
          <div className="flex flex-wrap gap-2">
            <Button onClick={startRush} disabled={running || !!busy}>
              {running ? <Loader2 className="animate-spin" /> : <Play />} Simulate class-change rush
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" disabled={!!busy}>
                  {busy === "reset" ? <Loader2 className="animate-spin" /> : <RotateCcw />} Reset demo data
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset all demo data?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Puts every lot, session, vehicle and report back to the seed (Main about 90% full). Check-ins made during testing are cleared.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={reset}>Reset</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          {rush && (
            <div className="space-y-2" aria-live="polite">
              <p className="text-sm font-semibold">
                {running ? (rush.phase === "leaving" ? "Class ended: riders leaving…" : "Next class: riders arriving…") : "Rush finished."} Step {rush.step} of {STEPS}
              </p>
              <Progress value={(rush.step / STEPS) * 100} />
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {rush.log.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-muted-foreground">Tip: open the home page or the map on a second screen and watch the numbers move.</p>
        </Card>
        <div className="grid gap-3 md:grid-cols-3">
          {occ.data ? occ.data.lots.map((l) => <LotCard key={l.lot_id} lot={l} compact />) : [0, 1, 2].map((i) => <LotCardSkeleton key={i} />)}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold">Demo logins</h2>
        <ul className="grid gap-2 text-sm sm:grid-cols-3">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.regNo} className="rounded-xl border bg-card px-3 py-2">
              <p className="font-semibold">{a.label}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {a.regNo} / {a.password}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
