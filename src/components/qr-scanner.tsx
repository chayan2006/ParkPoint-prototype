"use client";

import { Camera, CameraOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Html5QrcodeT = import("html5-qrcode").Html5Qrcode;

/** Turns a scanned URL into an in-app path if it is a ParkPoint zone code. */
export function zonePathFromScan(text: string): string | null {
  try {
    const url = new URL(text, window.location.origin);
    // Accept codes printed with another host (e.g. the production URL) too.
    return /^\/s\/[^/]+$/.test(url.pathname) ? url.pathname + url.search : null;
  } catch {
    return null;
  }
}

export function QrScanner() {
  const router = useRouter();
  const id = useId().replace(/:/g, "");
  const elementId = `qr-${id}`;
  const scannerRef = useRef<Html5QrcodeT | null>(null);
  const handled = useRef(false);
  const [state, setState] = useState<"idle" | "starting" | "on" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function stop() {
    const s = scannerRef.current;
    scannerRef.current = null;
    if (s) {
      try {
        await s.stop();
        s.clear();
      } catch {
        /* already stopped */
      }
    }
  }

  async function start() {
    setState("starting");
    setError(null);
    handled.current = false;
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode(elementId, { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: (w, h) => {
          const side = Math.floor(Math.min(w, h) * 0.75);
          return { width: side, height: side };
        } },
        (text) => {
          if (handled.current) return;
          const path = zonePathFromScan(text);
          if (!path) {
            toast.error("That QR isn't a ParkPoint zone code.");
            return;
          }
          handled.current = true;
          navigator.vibrate?.(60);
          void stop().then(() => router.push(path));
        },
        () => {},
      );
      setState("on");
    } catch (e) {
      await stop();
      setState("error");
      const msg = String(e);
      setError(
        /NotAllowed|Permission/i.test(msg)
          ? "Camera permission was blocked. Allow camera access in your browser settings, or use your phone's camera app."
          : /secure|https/i.test(msg)
            ? "The camera needs a secure (https) connection."
            : "Couldn't start the camera. Use your phone's camera app instead.",
      );
    }
  }

  useEffect(() => {
    return () => {
      void stop();
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border-2 border-dashed bg-muted">
        <div id={elementId} className="absolute inset-0 [&_video]:h-full! [&_video]:w-full! [&_video]:object-cover" />
        {state !== "on" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            {state === "starting" ? (
              <Loader2 className="size-10 animate-spin text-muted-foreground" />
            ) : state === "error" ? (
              <div className="space-y-2">
                <CameraOff className="mx-auto size-10 text-muted-foreground" />
                <p className="text-sm">{error}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <Camera className="mx-auto size-12 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Point the camera at the QR poster at your zone.</p>
              </div>
            )}
          </div>
        )}
      </div>
      {state === "on" ? (
        <Button size="lg" variant="outline" className="w-full" onClick={() => void stop().then(() => setState("idle"))}>
          Stop camera
        </Button>
      ) : (
        <Button size="lg" className="h-16 w-full text-xl" onClick={start} disabled={state === "starting"}>
          <Camera className="size-7" /> {state === "error" ? "Try again" : "Scan zone QR"}
        </Button>
      )}
    </div>
  );
}
