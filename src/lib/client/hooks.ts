"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { useAppConfig } from "@/components/providers";
import type { LotOccupancy, PublicUser, SessionView } from "@/lib/types";

export function useMe() {
  const { data, isLoading, mutate } = useSWR<{ user: PublicUser | null }>("/api/auth/me");
  return { user: data?.user ?? null, loading: isLoading, mutate };
}

let browserClient: SupabaseClient | null = null;
let ticksChannel: ReturnType<SupabaseClient["channel"]> | null = null;
const tickListeners = new Set<() => void>();

/**
 * One shared Realtime subscription for the whole page. Several components use
 * useOccupancy at once; Supabase allows only one subscribe() per channel topic.
 */
function subscribeTicks(url: string, key: string, onTick: () => void) {
  tickListeners.add(onTick);
  if (!ticksChannel) {
    browserClient ??= createClient(url, key, { auth: { persistSession: false } });
    ticksChannel = browserClient
      .channel("occupancy-ticks")
      .on("postgres_changes", { event: "*", schema: "public", table: "occupancy_ticks" }, () => tickListeners.forEach((l) => l()))
      .subscribe();
  }
  return () => {
    tickListeners.delete(onTick);
    if (tickListeners.size === 0 && ticksChannel && browserClient) {
      void browserClient.removeChannel(ticksChannel);
      ticksChannel = null;
    }
  };
}

/**
 * Live occupancy. Supabase mode: Realtime pushes a tick whenever a lot changes
 * and we refetch. Demo mode (or Realtime unavailable): poll every 3 s.
 */
export function useOccupancy() {
  const cfg = useAppConfig();
  const realtime = cfg.mode === "supabase" && !!cfg.supabaseUrl && !!cfg.supabaseAnonKey;
  const swr = useSWR<{ lots: LotOccupancy[]; generated_at: string; mode: string }>("/api/occupancy", {
    refreshInterval: realtime ? 30_000 : 3_000,
    revalidateOnFocus: true,
  });
  const { mutate } = swr;
  useEffect(() => {
    if (!realtime) return;
    return subscribeTicks(cfg.supabaseUrl, cfg.supabaseAnonKey, () => void mutate());
  }, [realtime, cfg.supabaseUrl, cfg.supabaseAnonKey, mutate]);
  return swr;
}

const BIKE_KEY = "pp:mybike";

export interface CachedParking {
  active: SessionView[];
  savedAt: string;
}

/** "My bike" is cached locally so it still shows on a weak network. */
export function cacheMyBike(active: SessionView[]) {
  try {
    // Photos are large; the cache keeps the location, not the picture.
    const slim = active.map((s) => ({ ...s, photo_url: null }));
    localStorage.setItem(BIKE_KEY, JSON.stringify({ active: slim, savedAt: new Date().toISOString() } satisfies CachedParking));
  } catch {
    /* storage full or blocked */
  }
}

export function readCachedBike(): CachedParking | null {
  try {
    const raw = localStorage.getItem(BIKE_KEY);
    return raw ? (JSON.parse(raw) as CachedParking) : null;
  } catch {
    return null;
  }
}

export function clearCachedBike() {
  try {
    localStorage.removeItem(BIKE_KEY);
  } catch {
    /* ignore */
  }
}

/** Re-renders every `ms` so "time since parking" stays current. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

const noopSubscribe = () => () => {};
/** true in the browser after hydration, false during server render (no effect needed). */
export function useIsClient() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/**
 * The phone's position, only while the component using it is mounted (the map
 * is open). Starts automatically only if permission was already granted;
 * otherwise waits for `request()`.
 */
export function useGeolocation() {
  const [pos, setPos] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [status, setStatus] = useState<"idle" | "asking" | "on" | "denied" | "unavailable">("idle");
  const [wanted, setWanted] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    let cancelled = false;
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((p) => {
        if (!cancelled && p.state === "granted") {
          setStatus("asking");
          setWanted(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!wanted || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        setStatus("on");
      },
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [wanted]);

  const request = () => {
    if (!navigator.geolocation) return setStatus("unavailable");
    setStatus("asking");
    setWanted(true);
  };
  return { pos, status, request };
}

/** One-off position read (used at check-in when the geofence is on). */
export function getPositionOnce(timeoutMs = 8000): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}
