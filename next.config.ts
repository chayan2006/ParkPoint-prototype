import type { NextConfig } from "next";

// cacheComponents is off on purpose: almost every screen here is per-user and
// live (occupancy, my bike), so classic dynamic rendering is the simpler model.
const nextConfig: NextConfig = {
  // The dev badge sits on top of the bottom nav; errors still show without it.
  devIndicators: false,
  // /api/setup reads the SQL files at runtime.
  outputFileTracingIncludes: { "/api/setup": ["./supabase/*.sql"] },
  serverExternalPackages: ["pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
