"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { ThemeProvider } from "@/components/theme";
import { Toaster } from "@/components/ui/sonner";
import { fetcher } from "@/lib/client/api";

export interface AppConfig {
  mode: "demo" | "supabase";
  supabaseUrl: string;
  supabaseAnonKey: string;
  demoTools: boolean;
}

const ConfigContext = createContext<AppConfig>({ mode: "demo", supabaseUrl: "", supabaseAnonKey: "", demoTools: true });
export const useAppConfig = () => useContext(ConfigContext);

function ServiceWorker() {
  useEffect(() => {
    // Only in production builds: a service worker fights with hot reload in dev.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}

export function Providers({ config, children }: { config: AppConfig; children: ReactNode }) {
  return (
    <ConfigContext value={config}>
      <ThemeProvider>
        <SWRConfig value={{ fetcher, revalidateOnFocus: true, shouldRetryOnError: false }}>
          {children}
          <Toaster position="top-center" richColors closeButton />
          <ServiceWorker />
        </SWRConfig>
      </ThemeProvider>
    </ConfigContext>
  );
}
