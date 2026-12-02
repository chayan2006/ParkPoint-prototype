import "server-only";

// Fixed-window limiter kept in process memory. Good enough for one server;
// a multi-instance deployment would need Redis or a Postgres table instead.
const g = globalThis as unknown as { __ppRate?: Map<string, { start: number; count: number }> };
const buckets = (g.__ppRate ??= new Map());

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterS: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.start >= windowMs) {
    buckets.set(key, { start: now, count: 1 });
    if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.start >= windowMs) buckets.delete(k);
    return { ok: true, retryAfterS: 0 };
  }
  b.count++;
  return { ok: b.count <= limit, retryAfterS: Math.ceil((b.start + windowMs - now) / 1000) };
}
