/** Best-effort fixed-window limiter. State is per serverless instance: it bounds bursts, it is not a global quota. */
export class RateLimiter {
  private hits = new Map<string, { windowStart: number; count: number }>();
  constructor(private limit: number, private windowMs = 60_000) {}
  allow(key: string, now = Date.now()): boolean {
    if (this.hits.size > 5000) this.hits.clear();
    const h = this.hits.get(key);
    if (!h || now - h.windowStart >= this.windowMs) { this.hits.set(key, { windowStart: now, count: 1 }); return true; }
    h.count++;
    return h.count <= this.limit;
  }
}
