// Server-side configuration. Supabase mode needs all three Supabase values;
// otherwise the app runs on the in-memory demo data layer.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

export const env = {
  supabaseUrl: url ?? "",
  supabaseAnonKey: anonKey ?? "",
  supabaseServiceKey: serviceKey ?? "",
  mode: (url && anonKey && serviceKey ? "supabase" : "demo") as "supabase" | "demo",
  /** Signs zone QR codes. Change it in production; changing it invalidates printed QRs. */
  qrSecret: process.env.QR_SECRET || "parkpoint-dev-qr-secret-change-me",
  /** Signs demo-mode session cookies. */
  authSecret: process.env.AUTH_SECRET || "parkpoint-dev-auth-secret-change-me",
  /** Synthetic email domain for Supabase Auth (riders log in with reg no). */
  authEmailDomain: process.env.AUTH_EMAIL_DOMAIN || "riders.parkpoint.test",
  /** /demo tools: always on in demo mode; opt-in (admin only) with Supabase. */
  demoTools: !(url && anonKey && serviceKey) || process.env.ENABLE_DEMO_TOOLS === "true",
};

if (url && (!anonKey || !serviceKey) && process.env.NODE_ENV !== "test") {
  console.warn("[parkpoint] Supabase URL is set but a key is missing. Falling back to demo data.");
}
