import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';

interface BucketEntry {
  totalHits: number;
  resetTimeMs: number;
}

/**
 * Cloudflare Workers & Node.js compatible in-memory store for express-rate-limit.
 * Avoids global-scope setInterval timers (which Cloudflare Workers rejects at boot)
 * and lazily prunes expired buckets on write with a hard cardinality cap.
 */
export class LazyMemoryRateLimitStore implements Store {
  public localKeys = true;
  private windowMs = 60_000;
  private readonly maxKeys: number;
  private readonly hits = new Map<string, BucketEntry>();

  constructor(maxKeys = 5_000) {
    this.maxKeys = maxKeys;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private pruneIfNeeded(now: number): void {
    if (this.hits.size < this.maxKeys) return;
    for (const [k, v] of this.hits) {
      if (v.resetTimeMs <= now) {
        this.hits.delete(k);
      }
    }
    while (this.hits.size >= this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
  }

  get(key: string): ClientRateLimitInfo | undefined {
    const now = Date.now();
    const entry = this.hits.get(key);
    if (!entry) return undefined;
    if (entry.resetTimeMs <= now) {
      this.hits.delete(key);
      return undefined;
    }
    return {
      totalHits: entry.totalHits,
      resetTime: new Date(entry.resetTimeMs)
    };
  }

  increment(key: string): ClientRateLimitInfo {
    const now = Date.now();
    const existing = this.hits.get(key);
    if (!existing || existing.resetTimeMs <= now) {
      this.pruneIfNeeded(now);
      const next: BucketEntry = {
        totalHits: 1,
        resetTimeMs: now + this.windowMs
      };
      this.hits.set(key, next);
      return {
        totalHits: next.totalHits,
        resetTime: new Date(next.resetTimeMs)
      };
    }
    existing.totalHits += 1;
    return {
      totalHits: existing.totalHits,
      resetTime: new Date(existing.resetTimeMs)
    };
  }

  decrement(key: string): void {
    const entry = this.hits.get(key);
    if (entry && entry.totalHits > 0) {
      entry.totalHits -= 1;
    }
  }

  resetKey(key: string): void {
    this.hits.delete(key);
  }

  resetAll(): void {
    this.hits.clear();
  }
}

export function createWorkerSafeRateLimitStore(maxKeys = 5_000): Store {
  return new LazyMemoryRateLimitStore(maxKeys);
}
