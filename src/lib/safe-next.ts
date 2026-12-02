/** Only same-site relative paths, so ?next= can't send people to another site. */
export function safeNext(next: string | undefined | null, fallback = "/") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
