"use client";

import { Camera, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** Downscales a photo to max 900 px JPEG so it stays small (about 100 KB). */
async function compress(file: File, maxSide = 900, quality = 0.7): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoInput({ value, onChange, label = "Add a photo (optional)" }: { value: string | null; onChange: (v: string | null) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      onChange(await compress(file));
    } catch {
      toast.error("Couldn't read that photo. Try another one.");
    } finally {
      setBusy(false);
    }
  }

  if (value) {
    return (
      <div className="relative w-fit">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value} alt="Photo of where you parked" className="h-28 w-28 rounded-xl border object-cover" />
        <button
          type="button"
          onClick={() => onChange(null)}
          className="absolute -top-3 -right-3 grid size-10 place-items-center rounded-full border bg-card shadow"
          aria-label="Remove photo"
        >
          <X className="size-5" />
        </button>
      </div>
    );
  }

  return (
    <>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="sr-only" onChange={onFile} tabIndex={-1} aria-hidden />
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={busy}
        className={cn("flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed px-4 text-sm font-semibold text-muted-foreground hover:border-primary hover:text-foreground")}
      >
        {busy ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
        {label}
      </button>
    </>
  );
}
