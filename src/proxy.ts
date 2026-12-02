import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Supabase mode only: refreshes the auth session cookie on each request
// (Server Components can read cookies but not write them). In demo mode this
// is a no-op.
export async function proxy(request: NextRequest) {
  const val = (v?: string) => (v && v !== "[SENSITIVE]" ? v : undefined);
  const url = val(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = val(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ?? val(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const service = val(process.env.SUPABASE_SERVICE_ROLE_KEY) ?? val(process.env.SUPABASE_SECRET_KEY);
  if (!url || !key || !service) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|pwa-icon|sw.js|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
