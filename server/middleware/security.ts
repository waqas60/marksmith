import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  timestamps: number[];
}

interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
}

const buckets = new Map<string, Bucket>();
let lastPrune = Date.now();

function pruneOldBuckets(now: number, maxWindowMs: number) {
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  const cutoff = now - maxWindowMs;
  for (const [key, bucket] of buckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
    if (bucket.timestamps.length === 0) {
      buckets.delete(key);
    }
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  if (Array.isArray(fwd) && fwd[0]) {
    return fwd[0].split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

/**
 * Sliding-window per-IP rate limiter returning standard 429 headers.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, max, keyPrefix, message } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    pruneOldBuckets(now, Math.max(windowMs, 60_000));

    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const cutoff = now - windowMs;
    const current = buckets.get(key) || { timestamps: [] };
    current.timestamps = current.timestamps.filter((t) => t > cutoff);

    const remaining = Math.max(0, max - current.timestamps.length);
    const resetMs =
      current.timestamps.length > 0 ? Math.max(0, current.timestamps[0] + windowMs - now) : windowMs;
    const resetSec = Math.ceil(resetMs / 1000);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSec));

    if (current.timestamps.length >= max) {
      res.setHeader('Retry-After', String(Math.max(1, resetSec)));
      res.status(429).json({
        error: message || 'Too many requests. Please pause a moment and try again.',
        code: 'RATE_LIMITED',
        retryAfterSeconds: Math.max(1, resetSec),
      });
      return;
    }

    current.timestamps.push(now);
    buckets.set(key, current);
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - current.timestamps.length)));
    next();
  };
}

/**
 * Baseline production security headers for all API responses.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  next();
}
