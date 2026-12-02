import type { LucideIcon } from "lucide-react";
import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function EmptyState({ icon: Icon, title, children, action, className }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-card px-6 py-8 text-center", className)}>
      <span className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-7" />
      </span>
      <h2 className="text-lg font-bold">{title}</h2>
      {children && <div className="max-w-xs text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-1 flex w-full flex-col gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-8 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-bad-soft text-bad-fg">
        <AlertTriangle className="size-6" />
      </span>
      <p className="font-semibold">{message ?? "Couldn't load this. Check your connection."}</p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

const TINTS = {
  blue: "bg-accent text-primary",
  green: "bg-ok-soft text-ok-fg",
  red: "bg-bad-soft text-bad-fg",
  amber: "bg-warn-soft text-warn-fg",
  purple: "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300",
} as const;

/** Stat card with a tinted icon tile (label, value, sub). */
export function StatCard({ icon: Icon, tint = "blue", label, value, sub, className }: { icon: LucideIcon; tint?: keyof typeof TINTS; label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5 rounded-xl border bg-card p-3 shadow-card sm:gap-3 sm:p-3.5", className)}>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg sm:size-12", TINTS[tint])}>
        <Icon className="size-5 sm:size-6" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className="truncate font-heading text-lg leading-tight font-extrabold text-heading sm:text-xl">{value}</p>
        {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <h1 className="text-[1.75rem] leading-tight font-extrabold">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
