import type { Context, MiddlewareHandler } from 'hono';
import { config } from '../config.js';

interface BucketEntry {
  timestamps: number[];
}

function normalizeIp(ip: string | undefined): string {
  return (ip || '').trim().replace(/^::ffff:/i, '').toLowerCase();
}

export function resolveClientIp(
  remoteAddress: string | undefined,
  forwardedFor: string | undefined,
  realIp: string | undefined,
  trustedProxyIps: readonly string[] = config.trustedProxyIps,
): string {
  const peerIp = normalizeIp(remoteAddress);
  const trustedPeers = new Set(trustedProxyIps.map(normalizeIp));
  if (peerIp && trustedPeers.has(peerIp)) {
    const forwardedIp = normalizeIp(forwardedFor?.split(',')[0]);
    const realIpAddress = normalizeIp(realIp);
    return forwardedIp || realIpAddress || peerIp;
  }
  return peerIp || 'unknown';
}

export function getClientIp(c: Context): string {
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)
    ?.incoming;
  return resolveClientIp(
    incoming?.socket?.remoteAddress,
    c.req.header('x-forwarded-for'),
    c.req.header('x-real-ip'),
  );
}

/**
 * Lightweight in-memory sliding-window rate limiter.
 * Protects public auth endpoints against brute-force attacks and automated bulk signups.
 */
export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
}): MiddlewareHandler {
  const buckets = new Map<string, BucketEntry>();
  let lastPrune = Date.now();

  const prune = (now: number) => {
    if (now - lastPrune < 60_000) return;
    lastPrune = now;
    const cutoff = now - options.windowMs;
    for (const [k, entry] of buckets.entries()) {
      const kept = entry.timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) buckets.delete(k);
      else entry.timestamps = kept;
    }
  };

  return async (c, next) => {
    const now = Date.now();
    prune(now);

    const ip = getClientIp(c);
    const key = `${options.keyPrefix}:${ip}`;
    const cutoff = now - options.windowMs;
    const entry = buckets.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

    if (entry.timestamps.length >= options.max) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      c.header('Retry-After', String(retryAfterSec));
      return c.json(
        {
          error:
            options.message ??
            `操作过于频繁，请 ${retryAfterSec} 秒后再试`,
          retryAfterSec,
        },
        429,
      );
    }

    entry.timestamps.push(now);
    buckets.set(key, entry);
    await next();
  };
}

/**
 * Tracks failed login attempts per (IP + username) to block credential stuffing / brute-force
 * without locking out other teachers sharing the same school NAT IP.
 */
export class LoginFailureGuard {
  private attempts = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxFailures: number;
  private lastPrune = 0;

  constructor(windowMs = 10 * 60_000, maxFailures = 8) {
    this.windowMs = windowMs;
    this.maxFailures = maxFailures;
  }

  private getKey(ip: string, username: string) {
    return `${ip}:${username.toLowerCase()}`;
  }

  private prune(now: number) {
    if (this.lastPrune === 0) {
      this.lastPrune = now;
      return;
    }
    if (now >= this.lastPrune && now - this.lastPrune < 60_000) return;
    this.lastPrune = now;
    const cutoff = now - this.windowMs;
    for (const [key, list] of this.attempts.entries()) {
      const kept = list.filter((t) => t > cutoff);
      if (kept.length === 0) this.attempts.delete(key);
      else this.attempts.set(key, kept);
    }
  }

  checkBlocked(ip: string, username: string, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
    this.prune(now);
    const key = this.getKey(ip, username);
    const list = (this.attempts.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (list.length === 0) {
      this.attempts.delete(key);
      return { blocked: false, retryAfterSec: 0 };
    }
    this.attempts.set(key, list);
    if (list.length >= this.maxFailures) {
      const retryAfterSec = Math.max(1, Math.ceil((list[0] + this.windowMs - now) / 1000));
      return { blocked: true, retryAfterSec };
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  recordFailure(ip: string, username: string, now = Date.now()) {
    this.prune(now);
    const key = this.getKey(ip, username);
    const list = (this.attempts.get(key) ?? []).filter((t) => t > now - this.windowMs);
    list.push(now);
    this.attempts.set(key, list);
  }

  clear(ip: string, username: string) {
    this.attempts.delete(this.getKey(ip, username));
  }

  get trackedCount(): number {
    return this.attempts.size;
  }
}
