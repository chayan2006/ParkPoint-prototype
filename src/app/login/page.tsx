import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/auth-forms";
import { safeNext } from "@/lib/safe-next";
import { getCurrentProfile } from "@/lib/auth";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getCurrentProfile()) redirect(safeNext(next));
  return <LoginForm next={next} fromScan={!!next?.startsWith("/s/")} />;
}
