"use client";

import { Bike, ChevronRight, Compass, FlaskConical, History, Loader2, LogOut, Monitor, Moon, ShieldCheck, Sun, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useAppConfig } from "@/components/providers";
import { useTheme } from "@/components/theme";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, ApiError } from "@/lib/client/api";
import { clearCachedBike } from "@/lib/client/hooks";
import type { PublicUser } from "@/lib/types";
import { cn } from "@/lib/utils";

function Row({ href, icon: Icon, children }: { href: string; icon: typeof Bike; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 px-4 font-semibold hover:bg-muted">
      <Icon className="size-5 text-muted-foreground" />
      <span className="flex-1">{children}</span>
      <ChevronRight className="size-5 text-muted-foreground" />
    </Link>
  );
}

const ROLE_LABEL = { rider: "Rider", attendant: "Attendant", admin: "Admin" } as const;

export function ProfileClient({ user }: { user: PublicUser }) {
  const { theme, setTheme } = useTheme();
  const cfg = useAppConfig();
  const [busy, setBusy] = useState<"logout" | "delete" | null>(null);

  async function logout() {
    setBusy("logout");
    try {
      await api("/api/auth/logout", { method: "POST" });
    } finally {
      clearCachedBike();
      window.location.replace("/");
    }
  }

  async function deleteData() {
    setBusy("delete");
    try {
      await api("/api/me/data", { method: "DELETE" });
      clearCachedBike();
      localStorage.clear();
      window.location.replace("/?deleted=1");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't delete your data.");
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="gap-1 px-4 py-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-black">{user.full_name}</h1>
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{ROLE_LABEL[user.role]}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          ID <span className="font-mono">{user.reg_no}</span> · Phone <span className="font-mono">{user.phone}</span>
        </p>
      </Card>

      <Card className="gap-0 divide-y overflow-hidden py-0">
        <Row href="/vehicles" icon={Bike}>My vehicles</Row>
        <Row href="/history" icon={History}>Parking history</Row>
        <Row href="/suggest" icon={Compass}>Where should I park?</Row>
        {user.role !== "rider" && <Row href="/attendant" icon={ShieldCheck}>Attendant view</Row>}
        {user.role === "admin" && <Row href="/admin" icon={ShieldCheck}>Admin dashboard</Row>}
        {cfg.demoTools && (cfg.mode === "demo" || user.role === "admin") && <Row href="/demo" icon={FlaskConical}>Demo tools</Row>}
      </Card>

      <section className="space-y-2">
        <h2 className="text-sm font-bold text-muted-foreground">Appearance</h2>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
          {([["light", "Light", Sun], ["dark", "Dark", Moon], ["system", "Auto", Monitor]] as const).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={theme === value}
              onClick={() => setTheme(value)}
              className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl border bg-card text-sm font-semibold", theme === value && "border-primary text-primary")}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
      </section>

      <Card className="gap-2 px-4 py-4 text-sm">
        <h2 className="text-base font-bold">Your privacy</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>We store your name, ID, phone, number plates and check-ins. Nothing else.</li>
          <li>Location is read only at check-in (when the distance check is on) and while a map is open. Never in the background.</li>
          <li>Attendants see only your plate, name and zone.</li>
        </ul>
      </Card>

      <Button size="lg" variant="outline" className="w-full" onClick={logout} disabled={!!busy}>
        {busy === "logout" ? <Loader2 className="animate-spin" /> : <LogOut />} Log out
      </Button>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" className="w-full" disabled={!!busy}>
            <Trash2 /> Delete my data
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete all your data?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your account, vehicles and full parking history, and logs you out. It can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={deleteData}>
              {busy === "delete" && <Loader2 className="animate-spin" />} Delete everything
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
