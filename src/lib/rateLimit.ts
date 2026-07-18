/**
 * Lightweight sliding-window rate limit (per serverless instance).
 * Soft protection against abuse — not a hard global quota.
 */

type Bucket = { times: number[] };

const buckets = new Map<string, Bucket>();

const MAX_BUCKETS = 5_000;

function prune(now: number, windowMs: number) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, b] of buckets) {
    b.times = b.times.filter((t) => now - t < windowMs);
    if (b.times.length === 0) buckets.delete(key);
  }
  // Still too big — drop oldest half
  if (buckets.size >= MAX_BUCKETS) {
    const keys = [...buckets.keys()].slice(0, Math.floor(MAX_BUCKETS / 2));
    for (const k of keys) buckets.delete(k);
  }
}

export function clientIp(request: Request): string {
  const xf = request.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]!.trim() || "unknown";
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const nf = request.headers.get("x-nf-client-connection-ip");
  if (nf) return nf.trim();
  return "unknown";
}

/** Returns null if allowed, or retry-after seconds if limited. */
export function checkRateLimit(
  key: string,
  { limit = 20, windowMs = 60_000 }: { limit?: number; windowMs?: number } = {},
): number | null {
  const now = Date.now();
  prune(now, windowMs);
  let b = buckets.get(key);
  if (!b) {
    b = { times: [] };
    buckets.set(key, b);
  }
  b.times = b.times.filter((t) => now - t < windowMs);
  if (b.times.length >= limit) {
    const oldest = b.times[0]!;
    return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
  }
  b.times.push(now);
  return null;
}
