import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/** Short HMAC over "<zoneCode>:<qrVersion>". Bumping qr_version invalidates old prints. */
export function signZone(code: string, version: number): string {
  return createHmac("sha256", env.qrSecret).update(`${code.toUpperCase()}:${version}`).digest("base64url").slice(0, 16);
}

export function verifyZoneSig(code: string, version: number, sig: string | null | undefined): boolean {
  if (!sig) return false;
  const expected = Buffer.from(signZone(code, version));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function zonePath(code: string, version: number): string {
  return `/s/${encodeURIComponent(code)}?k=${signZone(code, version)}`;
}
