"use client";

import { Bike, Compass, FlaskConical, History, Home, LayoutDashboard, Map, Moon, ScanLine, ShieldCheck, Sun, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAppConfig } from "@/components/providers";
import { useTheme } from "@/components/theme";
import { useMe, useOnline } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";

// Phone: bottom nav (one-handed). Desktop: navy sidebar + white top bar.
const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/map", label: "Map", icon: Map },
  { href: "/park", label: "Park", icon: ScanLine },
  { href: "/profile", label: "Profile", icon: User },
];

const SIDEBAR = [
  { href: "/", label: "Home", icon: Home },
  { href: "/park", label: "Park (scan QR)", icon: ScanLine },
  { href: "/suggest", label: "Where to park", icon: Compass },
  { href: "/map", label: "Live map", icon: Map },
  { href: "/history", label: "History", icon: History },
  { href: "/vehicles", label: "My vehicles", icon: Bike },
  { href: "/profile", label: "Profile", icon: User },
];

const NO_SHELL = ["/login", "/signup"];

export function LogoMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative grid size-9 shrink-0 place-items-center rounded-[10px] bg-navy text-lg font-black text-white shadow-sm ring-1 ring-white/10", className)}>
      <span className="font-heading leading-none">P</span>
      <span className="absolute right-1.5 bottom-1.5 size-1.5 rounded-full bg-sky-400" />
    </span>
  );
}

export function Logo({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cn("font-heading text-xl font-black tracking-[0.06em]", light ? "text-white" : "text-heading")}>
        PARK<span className={light ? "text-sky-400" : "text-primary"}>POINT</span>
      </span>
    </span>
  );
}

function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn("grid size-12 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground", className)}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <Sun className="hidden size-5 dark:block" />
      <Moon className="size-5 dark:hidden" />
    </button>
  );
}

function DemoPill() {
  const cfg = useAppConfig();
  if (cfg.mode !== "demo") return null;
  return (
    <Link href="/demo" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/25 bg-accent px-3 text-xs font-bold tracking-wide text-accent-foreground uppercase">
      <span className="size-1.5 rounded-full bg-primary" /> Demo data
    </Link>
  );
}

function Sidebar({ isActive }: { isActive: (href: string) => boolean }) {
  const { user } = useMe();
  const cfg = useAppConfig();
  const staff = [
    ...(user && user.role !== "rider" ? [{ href: "/attendant", label: "Attendant", icon: ShieldCheck }] : []),
    ...(user?.role === "admin" ? [{ href: "/admin", label: "Admin", icon: LayoutDashboard }] : []),
    ...(cfg.demoTools && (cfg.mode === "demo" || user?.role === "admin") ? [{ href: "/demo", label: "Demo tools", icon: FlaskConical }] : []),
  ];
  const item = ({ href, label, icon: Icon }: (typeof SIDEBAR)[number]) => {
    const active = isActive(href);
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors",
            active ? "bg-primary text-white shadow-[0_4px_14px_rgba(37,99,235,0.45)]" : "text-slate-300 hover:bg-white/10 hover:text-white",
          )}
        >
          <Icon className="size-5" /> {label}
        </Link>
      </li>
    );
  };
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col overflow-hidden bg-navy-dark text-white shadow-[4px_0_24px_rgba(0,0,0,0.25)] lg:flex">
      <div className="pp-hero-bg absolute inset-0 opacity-70" aria-hidden />
      <div className="relative flex h-[70px] items-center border-b border-white/10 px-5">
        <Link href="/">
          <Logo light />
        </Link>
      </div>
      <p className="relative px-5 pt-4 pb-2 text-[11px] font-bold tracking-[0.12em] text-sky-400 uppercase">LPU campus parking</p>
      <nav aria-label="Sections" className="relative flex-1 overflow-y-auto px-3">
        <ul className="space-y-1">{SIDEBAR.map(item)}</ul>
        {staff.length > 0 && (
          <>
            <p className="px-2 pt-6 pb-2 text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase">Staff &amp; tools</p>
            <ul className="space-y-1">{staff.map(item)}</ul>
          </>
        )}
      </nav>
      <div className="relative border-t border-white/10 p-4 text-xs text-slate-400">Prototype · placeholder campus data</div>
    </aside>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const online = useOnline();
  const { user } = useMe();
  if (NO_SHELL.some((p) => pathname.startsWith(p))) return <>{children}</>;
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href) || (href === "/park" && pathname.startsWith("/s/")));
  const initials = user?.full_name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex min-h-dvh flex-col lg:pl-[260px]">
      <Sidebar isActive={isActive} />
      <header className="sticky top-0 z-30 border-b bg-card/95 shadow-[0_4px_20px_rgba(15,31,53,0.05)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-3 lg:h-[70px] lg:px-6">
          <Link href="/" className="rounded-lg py-1 lg:hidden">
            <Logo />
          </Link>
          <p className="hidden text-sm font-semibold text-muted-foreground lg:block">Lovely Professional University · Phagwara</p>
          <div className="flex items-center gap-1.5">
            <DemoPill />
            <ThemeToggle />
            {user && (
              <Link href="/profile" className="hidden h-11 items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm font-semibold lg:flex">
                <span className="grid size-9 place-items-center rounded-full bg-navy text-xs font-bold text-white">{initials}</span>
                {user.full_name.split(" ")[0]}
              </Link>
            )}
          </div>
        </div>
        {!online && (
          <div role="status" className="bg-warn-soft px-3 py-1.5 text-center text-sm font-medium text-warn-fg">
            You are offline. Showing saved info.
          </div>
        )}
      </header>

      <main className="flex-1 pb-24 lg:pb-8">{children}</main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-safe shadow-[0_-4px_20px_rgba(15,31,53,0.06)] backdrop-blur lg:hidden">
        <ul className="mx-auto grid h-[68px] max-w-md grid-cols-4 px-2">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <li key={href} className="flex">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold", active ? "text-primary" : "text-muted-foreground hover:text-foreground")}
                >
                  <span
                    className={cn(
                      "grid h-9 w-14 place-items-center rounded-full transition-colors",
                      active ? "bg-primary text-white shadow-[0_4px_12px_rgba(37,99,235,0.4)]" : href === "/park" ? "bg-accent text-accent-foreground" : "",
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
