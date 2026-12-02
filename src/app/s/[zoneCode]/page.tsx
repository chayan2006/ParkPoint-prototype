import { QrCode } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ScanClient, type ScanContext } from "@/components/scan/scan-client";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { getScanContext } from "@/lib/services/parking";

export const metadata: Metadata = { title: "Park here" };

type Props = { params: Promise<{ zoneCode: string }>; searchParams: Promise<{ k?: string }> };

/** Opened by scanning a zone QR: /s/MAIN-A?k=<signature> */
export default async function ScanPage({ params, searchParams }: Props) {
  const { zoneCode: raw } = await params;
  const { k } = await searchParams;
  const zoneCode = decodeURIComponent(raw);
  const user = await requirePageUser(`/s/${encodeURIComponent(zoneCode)}${k ? `?k=${encodeURIComponent(k)}` : ""}`);

  let ctx: ScanContext;
  try {
    ctx = await getScanContext(user, zoneCode, k ?? null);
  } catch (e) {
    const message = e instanceof AppError ? e.message : "Something went wrong.";
    return (
      <div className="mx-auto max-w-md px-4 py-8">
        <EmptyState
          icon={QrCode}
          title={e instanceof AppError && e.code === "not_found" ? "Unknown parking zone" : "QR code not recognised"}
          action={
            <>
              <Button asChild size="lg">
                <Link href="/park">Scan again</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/suggest">Where should I park?</Link>
              </Button>
            </>
          }
        >
          {message}
        </EmptyState>
      </div>
    );
  }
  return <ScanClient initial={ctx} sig={k ?? ""} />;
}
