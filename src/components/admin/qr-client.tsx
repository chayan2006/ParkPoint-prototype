"use client";

import { Copy, Download, ExternalLink, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ErrorState } from "@/components/states";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/client/api";
import { useIsClient } from "@/lib/client/hooks";

export interface ZoneQr {
  zone_id: string;
  code: string;
  name: string;
  lot_name: string;
  lot_code: string;
  qr_version: number;
  path: string;
  is_official: boolean;
}

const BASE_KEY = "pp:qrBase";

async function qrDataUrl(url: string, width = 1024) {
  const QRCode = (await import("qrcode")).default;
  return QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 1, width, color: { dark: "#000000", light: "#ffffff" } });
}

/** One A4 page per zone: big QR, lot + zone name, and the scan instructions. */
async function buildPdf(zones: ZoneQr[], base: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (i > 0) doc.addPage();
    const url = base + z.path;

    doc.setDrawColor(0);
    doc.setLineWidth(1.2);
    doc.roundedRect(10, 10, W - 20, 277, 6, 6);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("ParkPoint", W / 2, 24, { align: "center" });
    doc.setFontSize(30);
    doc.text(z.lot_name, W / 2, 42, { align: "center" });
    doc.setFontSize(76);
    doc.text(z.name, W / 2, 72, { align: "center" });
    doc.setFont("courier", "bold");
    doc.setFontSize(16);
    doc.text(z.code, W / 2, 82, { align: "center" });

    // Vector QR: one filled square per dark module (sharp in print, tiny file).
    const QRCode = (await import("qrcode")).default;
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const quiet = 2;
    const size = 140;
    const cell = size / (n + quiet * 2);
    const x0 = (W - size) / 2 + quiet * cell;
    const y0 = 90 + quiet * cell;
    doc.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        // Slight overlap avoids hairline gaps between modules in some PDF viewers.
        if (qr.modules.get(r, c)) doc.rect(x0 + c * cell, y0 + r * cell, cell + 0.05, cell + 0.05, "F");
      }
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(25);
    doc.text("Scan to park. Scan again when leaving.", W / 2, 246, { align: "center", maxWidth: W - 30 });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(13);
    doc.text("Use your phone camera. No app to install.", W / 2, 257, { align: "center" });
    doc.setFontSize(8);
    doc.setTextColor(90);
    doc.text(url, W / 2, 270, { align: "center", maxWidth: W - 30 });
    doc.text(`QR version ${z.qr_version} · printed ${new Date().toLocaleDateString("en-IN")}`, W / 2, 276, { align: "center" });
    doc.setTextColor(0);
  }
  const name = zones.length === 1 ? `parkpoint-qr-${zones[0].code}.pdf` : "parkpoint-qr-all-zones.pdf";
  doc.save(name);
}

function QrPreview({ url }: { url: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void qrDataUrl(url, 360).then((d) => alive && setSrc(d));
    return () => {
      alive = false;
    };
  }, [url]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={`QR code for ${url}`} className="aspect-square w-full rounded-lg border bg-white p-1" />
  ) : (
    <Skeleton className="aspect-square w-full rounded-lg" />
  );
}

/** Reads localStorage and window.location, so it renders in the browser only. */
export function QrAdmin() {
  const isClient = useIsClient();
  return isClient ? <QrAdminInner /> : <Skeleton className="h-96 w-full rounded-xl" />;
}

function QrAdminInner() {
  const { data, error, isLoading, mutate } = useSWR<{ zones: ZoneQr[] }>("/api/admin/qr");
  const [base, setBase] = useState(() => localStorage.getItem(BASE_KEY) || window.location.origin);
  const [busy, setBusy] = useState<string | null>(null);
  const cleanBase = base.trim().replace(/\/+$/, "");
  const localOnly = useMemo(() => /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(cleanBase), [cleanBase]);

  async function pdf(zones: ZoneQr[], key: string) {
    setBusy(key);
    try {
      await buildPdf(zones, cleanBase);
    } catch {
      toast.error("Couldn't make the PDF.");
    } finally {
      setBusy(null);
    }
  }

  async function regenerate(z: ZoneQr) {
    setBusy(`re-${z.zone_id}`);
    try {
      await api(`/api/admin/qr/${z.zone_id}`, { method: "POST" });
      toast.success(`${z.code}: new QR made. Print it and replace the old poster.`);
      void mutate();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't regenerate.");
    } finally {
      setBusy(null);
    }
  }

  if (error) return <ErrorState onRetry={() => mutate()} />;

  return (
    <div className="space-y-5">
      <Card className="gap-3 px-4 py-4">
        <div className="space-y-1.5">
          <Label htmlFor="base">Address printed in the QR codes</Label>
          <Input
            id="base"
            value={base}
            onChange={(e) => {
              setBase(e.target.value);
              localStorage.setItem(BASE_KEY, e.target.value);
            }}
            placeholder="https://parkpoint.example.edu"
            inputMode="url"
          />
          <p className="text-xs text-muted-foreground">Use your deployed address. For a local test, use this computer&apos;s network address (shown by `npm run dev`), e.g. http://192.168.1.20:3000.</p>
        </div>
        {localOnly && (
          <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm font-medium text-warn-fg">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" /> Phones can&apos;t open localhost. Change the address before printing.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => data && pdf(data.zones, "all")} disabled={!data || busy === "all" || !cleanBase}>
            {busy === "all" ? <Loader2 className="animate-spin" /> : <Download />} All zones (A4 PDF)
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Each QR carries a signature checked by the server. &quot;Regenerate&quot; makes a new one and the old poster stops working (use it if a QR is copied or moved).
        </p>
      </Card>

      {isLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-96 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.zones.map((z) => {
            const url = cleanBase + z.path;
            return (
              <Card key={z.zone_id} className="gap-3 px-4 py-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{z.lot_name}</p>
                    <p className="text-lg font-bold">
                      {z.name} <span className="font-mono text-xs font-normal text-muted-foreground">{z.code}</span>
                    </p>
                  </div>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">v{z.qr_version}</span>
                </div>
                <QrPreview url={url} />
                <div className="flex items-center gap-1 rounded-lg bg-muted px-2 py-1">
                  <code className="min-w-0 flex-1 truncate text-xs">{url}</code>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Copy link"
                    onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Link copied"))}
                  >
                    <Copy />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Button variant="outline" size="sm" onClick={() => pdf([z], z.zone_id)} disabled={busy === z.zone_id}>
                    {busy === z.zone_id ? <Loader2 className="animate-spin" /> : <Download />} PDF
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={z.path} target="_blank">
                      <ExternalLink /> Test
                    </Link>
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm" disabled={busy === `re-${z.zone_id}`}>
                        <RefreshCw /> New
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Regenerate the QR for {z.code}?</AlertDialogTitle>
                        <AlertDialogDescription>The printed poster stops working straight away. Print the new one and replace it.</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction variant="destructive" onClick={() => regenerate(z)}>
                          Regenerate
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
