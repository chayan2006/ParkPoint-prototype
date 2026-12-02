import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { Providers } from "@/components/providers";
import { THEME_SCRIPT } from "@/lib/theme-script";
import { env } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ParkPoint", template: "%s · ParkPoint" },
  description: "Scan to park, find your bike, and see which campus lot has space.",
  applicationName: "ParkPoint",
  appleWebApp: { capable: true, title: "ParkPoint", statusBarStyle: "default" },
  icons: { icon: "/pwa-icon/192", apple: "/pwa-icon/180" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f5f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1220" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const config = {
    mode: env.mode,
    supabaseUrl: env.mode === "supabase" ? env.supabaseUrl : "",
    supabaseAnonKey: env.mode === "supabase" ? env.supabaseAnonKey : "",
    demoTools: env.demoTools,
  };
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers config={config}>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
