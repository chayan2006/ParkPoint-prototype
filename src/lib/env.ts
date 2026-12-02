// Server-side configuration. Supabase mode needs all three Supabase values;
// otherwise the app runs on the in-memory demo data layer.

// `vercel env pull` writes "[SENSITIVE]" instead of secret values; treat that as unset.
const val = (v?: string) => (v && v !== "[SENSITIVE]" ? v : undefined);
const url = val(process.env.NEXT_PUBLIC_SUPABASE_URL);
const anonKey = val(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ?? val(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const serviceKey = val(process.env.SUPABASE_SERVICE_ROLE_KEY) ?? val(process.env.SUPABASE_SECRET_KEY);

export const env = {
  supabaseUrl: url ?? "",
  supabaseAnonKey: anonKey ?? "",
  supabaseServiceKey: serviceKey ?? "",
  mode: (url && anonKey && serviceKey ? "supabase" : "demo") as "supabase" | "demo",
  /** Signs zone QR codes. Change it in production; changing it invalidates printed QRs. */
  qrSecret: val(process.env.QR_SECRET) || "parkpoint-dev-qr-secret-change-me",
  /** Signs demo-mode session cookies. */
  authSecret: val(process.env.AUTH_SECRET) || "parkpoint-dev-auth-secret-change-me",
  /** Synthetic email domain for Supabase Auth (riders log in with reg no). */
  authEmailDomain: process.env.AUTH_EMAIL_DOMAIN || "riders.parkpoint.test",
  /** /demo tools: on unless ENABLE_DEMO_TOOLS=false (admins only when on Supabase). */
  demoTools: process.env.ENABLE_DEMO_TOOLS !== "false",
};

if (url && (!anonKey || !serviceKey) && process.env.NODE_ENV !== "test") {
  console.warn("[parkpoint] Supabase URL is set but a key is missing. Falling back to demo data.");
}
