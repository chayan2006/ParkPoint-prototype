import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ParkPoint: campus two-wheeler parking",
    short_name: "ParkPoint",
    description: "Scan to park, find your bike, and see which campus lot has space.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f3f5f9",
    theme_color: "#1d4ed8",
    categories: ["navigation", "utilities"],
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512?maskable=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Park (scan QR)", url: "/park" },
      { name: "Where should I park?", url: "/suggest" },
      { name: "Map", url: "/map" },
    ],
  };
}
