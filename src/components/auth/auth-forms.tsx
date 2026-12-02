"use client";

import { ArrowRight, Eye, EyeOff, Gauge, IdCard, Loader2, Lock, MapPin, Phone, ScanLine, UserRound } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Logo, LogoMark } from "@/components/app-shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEMO_ACCOUNTS } from "@/config/demo-accounts";
import { api, ApiError } from "@/lib/client/api";
import { safeNext } from "@/lib/safe-next";
import { cn } from "@/lib/utils";

function IconInput({ icon: Icon, className, ...props }: React.ComponentProps<typeof Input> & { icon: typeof UserRound }) {
  return (
    <div className="relative">
      <Icon aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
      <Input {...props} className={cn("pl-11", className)} />
    </div>
  );
}

function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Lock aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
      <Input {...props} type={show ? "text" : "password"} className="pr-12 pl-11" />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted-foreground"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
      </button>
    </div>
  );
}

const FEATURES = [
  { icon: ScanLine, label: "Scan to park" },
  { icon: MapPin, label: "Find your bike" },
  { icon: Gauge, label: "Live free spots" },
];

/** Split hero: campus-style backdrop on the left, sign-in card on the right. */
function AuthFrame({ mode, next, notice, children }: { mode: "login" | "signup"; next?: string; notice?: string; children: ReactNode }) {
  const q = next ? `?next=${encodeURIComponent(safeNext(next))}` : "";
  return (
    <div className="pp-hero-bg min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-white/40 bg-white/95 shadow-[0_4px_20px_rgba(0,0,0,0.07)] backdrop-blur dark:bg-card/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 lg:h-[76px]">
          <Link href="/" aria-label="ParkPoint home">
            <Logo />
          </Link>
          <nav aria-label="Public" className="hidden items-center gap-1 rounded-full border bg-muted p-1 md:flex">
            {[
              ["/", "Live parking"],
              ["/suggest", "Where to park"],
              ["/map", "Map"],
            ].map(([href, label]) => (
              <Link key={href} href={href} className="rounded-full px-4 py-2 text-sm font-semibold text-muted-foreground hover:bg-card hover:text-foreground">
                {label}
              </Link>
            ))}
          </nav>
          <span className="hidden h-10 items-center gap-1.5 rounded-full border bg-card px-4 text-sm font-semibold text-heading sm:inline-flex">
            <MapPin className="size-4 text-primary" /> LPU Campus
          </span>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_460px] lg:items-center lg:gap-12 lg:py-16">
        <section className="text-white">
          <p className="border-l-4 border-sky-400 pl-3 text-sm font-semibold lg:text-base">Lovely Professional University</p>
          <h1 className="mt-3 font-heading text-5xl leading-none font-black tracking-tight text-white lg:text-7xl">
            PARK<span className="text-sky-400">POINT</span>
          </h1>
          <p className="mt-3 font-heading text-xl font-bold lg:text-3xl">Two-wheeler parking, sorted.</p>
          <p className="mt-3 hidden max-w-md text-base text-slate-200 sm:block lg:text-lg">
            Scan the QR at your zone to park, find your bike after class, and see which lot has space before you ride in.
          </p>
          <ul className="mt-6 hidden gap-4 sm:flex">
            {FEATURES.map(({ icon: Icon, label }) => (
              <li key={label} className="flex w-24 flex-col items-center gap-2 text-center text-sm font-semibold">
                <span className="grid size-14 place-items-center rounded-xl bg-white text-navy shadow-lg">
                  <Icon className="size-6" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </section>

        <div className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_20px_50px_rgba(5,12,25,0.35)]">
          <div className="border-b bg-muted/60 px-6 pt-5 pb-4 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-accent px-3 py-1 text-[11px] font-bold tracking-[0.08em] text-accent-foreground uppercase">
              <span className="size-1.5 rounded-full bg-primary" /> LPU campus · two-wheelers
            </span>
            <div className="mt-3 flex items-center justify-center gap-3">
              <LogoMark />
              <div className="text-left">
                <p className="font-heading text-xl leading-tight font-black tracking-[0.04em] text-heading">PARKPOINT</p>
                <p className="text-xs text-muted-foreground">Lovely Professional University · Punjab</p>
              </div>
            </div>
          </div>
          <div className="space-y-5 px-6 py-6">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Account">
              <Link
                href={`/login${q}`}
                role="tab"
                aria-selected={mode === "login"}
                className={cn("grid h-11 place-items-center rounded-lg text-sm font-bold", mode === "login" ? "bg-navy text-white shadow" : "text-muted-foreground hover:text-foreground")}
              >
                Log in
              </Link>
              <Link
                href={`/signup${q}`}
                role="tab"
                aria-selected={mode === "signup"}
                className={cn("grid h-11 place-items-center rounded-lg text-sm font-bold", mode === "signup" ? "bg-navy text-white shadow" : "text-muted-foreground hover:text-foreground")}
              >
                Create account
              </Link>
            </div>
            {notice && <p className="rounded-xl bg-accent px-3 py-2 text-sm font-medium text-accent-foreground">{notice}</p>}
            {children}
          </div>
          <div className="border-t bg-muted/40 px-6 py-3 text-center text-xs text-muted-foreground">Student prototype · not an official LPU app · not linked to UMS</div>
        </div>
      </div>
    </div>
  );
}

const ctaClass = "h-12 w-full bg-navy text-white hover:bg-navy/90 dark:bg-primary dark:text-primary-foreground";

export function LoginForm({ next, fromScan }: { next?: string; fromScan?: boolean }) {
  const [regNo, setRegNo] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dest = safeNext(next);

  async function login(r: string, p: string) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: { regNo: r, password: p } });
      window.location.replace(dest);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not log in.");
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void login(regNo, password);
  }

  return (
    <AuthFrame mode="login" next={next} notice={fromScan ? "Log in to park in this zone. We'll bring you straight back." : undefined}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="regNo">Registration / employee ID</Label>
          <IconInput icon={UserRound} id="regNo" autoComplete="username" autoCapitalize="characters" value={regNo} onChange={(e) => setRegNo(e.target.value)} placeholder="e.g. 12300001" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password" required />
        </div>
        <Button type="submit" className={ctaClass} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null} Log in <ArrowRight />
        </Button>
      </form>

      <section aria-labelledby="demo-logins" className="rounded-xl border border-dashed p-3">
        <p id="demo-logins" className="text-sm font-bold">
          Demo accounts
        </p>
        <p className="mb-2 text-xs text-muted-foreground">For testing the prototype. Tap one to log in.</p>
        <ul className="space-y-2">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.regNo}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRegNo(a.regNo);
                  setPassword(a.password);
                  void login(a.regNo, a.password);
                }}
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-left hover:border-primary disabled:opacity-60"
              >
                <span>
                  <span className="block text-sm font-semibold">{a.label}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {a.regNo} / {a.password}
                  </span>
                </span>
                <span className="text-sm font-bold text-primary">Use</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </AuthFrame>
  );
}

export function SignupForm({ next }: { next?: string }) {
  const [form, setForm] = useState({ fullName: "", regNo: "", phone: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/signup", { body: form });
      // A scan in progress continues straight away; otherwise add a vehicle first.
      window.location.replace(next ? safeNext(next) : "/vehicles?first=1");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the account.");
      setBusy(false);
    }
  }

  return (
    <AuthFrame mode="signup" next={next}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="fullName">Full name</Label>
          <IconInput icon={UserRound} id="fullName" autoComplete="name" value={form.fullName} onChange={set("fullName")} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="regNo">Registration / employee ID</Label>
          <IconInput icon={IdCard} id="regNo" autoComplete="username" autoCapitalize="characters" value={form.regNo} onChange={set("regNo")} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">Phone</Label>
          <IconInput icon={Phone} id="phone" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} placeholder="10-digit mobile" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" autoComplete="new-password" value={form.password} onChange={set("password")} minLength={6} required />
          <p className="text-xs text-muted-foreground">At least 6 characters. Your phone number is never shown to attendants.</p>
        </div>
        <Button type="submit" className={ctaClass} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null} Create account <ArrowRight />
        </Button>
      </form>
    </AuthFrame>
  );
}
