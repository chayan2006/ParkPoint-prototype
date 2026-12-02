import { Compass, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { QrScanner } from "@/components/qr-scanner";
import { PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Park" };
export const dynamic = "force-dynamic";

export default function ParkPage() {
  return (
    <div className="mx-auto max-w-md space-y-5 px-4 py-4">
      <PageHeader title="Park" subtitle="Scan the QR at your zone to check in. Scan it again when you leave." />
      <QrScanner />
      <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-3 text-sm">
        <Smartphone className="mt-0.5 size-5 shrink-0" />
        <span>Your phone&apos;s own camera app works too. Point it at the QR and tap the link.</span>
      </p>
      <Button asChild size="lg" variant="outline" className="w-full">
        <Link href="/suggest">
          <Compass /> Not parked yet? Where should I park?
        </Link>
      </Button>
      {env.demoTools && env.mode === "demo" && (
        <p className="text-center text-sm text-muted-foreground">
          No printed QR?{" "}
          <Link href="/demo" className="font-semibold text-primary underline-offset-4 hover:underline">
            Simulate a scan
          </Link>
        </p>
      )}
    </div>
  );
}
