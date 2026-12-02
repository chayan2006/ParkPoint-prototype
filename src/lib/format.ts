import { CAMPUS_TZ } from "@/config/campus";

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: CAMPUS_TZ }).toUpperCase();
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: CAMPUS_TZ });
}

export function formatDateTime(iso: string): string {
  return `${formatDate(iso)}, ${formatTime(iso)}`;
}

/** 95 -> "1 h 35 min" */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function minutesBetween(fromIso: string, to: string | number = Date.now()): number {
  const end = typeof to === "number" ? to : new Date(to).getTime();
  return (end - new Date(fromIso).getTime()) / 60000;
}

/** "just now", "3 min ago", "2 h ago" */
export function timeAgo(iso: string, now = Date.now()): string {
  const m = minutesBetween(iso, now);
  if (m < 1) return "just now";
  if (m < 60) return `${Math.floor(m)} min ago`;
  return `${formatDuration(m)} ago`;
}
