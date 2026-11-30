import { createHmac } from 'node:crypto';
import type { Pool } from 'pg';
import type { Request, RequestHandler } from 'express';
import { HttpError } from './http-error.js';
import { asyncHandler } from './middleware.js';
import { withTransaction } from './transaction.js';

export interface RateLimitStore {
  /** Atomically records a hit and returns allowed=true, or returns allowed=false (recording nothing) when `limit` hits exist in the window. */
  hit(key: Buffer, bucket: string, limit: number, windowMs: number): Promise<{ allowed: boolean; retryAfterSeconds: number }>;
}

/** Store backed by `rate_limit_events`; keys are HMAC hashes, never raw emails or IPs. */
export function pgRateLimitStore(pool: Pick<Pool, 'connect'>): RateLimitStore {
  return {
    hit: (key, bucket, limit, windowMs) =>
      withTransaction(pool, async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${bucket}:${key.toString('hex')}`]);
        const { rows } = await client.query<{ n: string; oldest: Date | null }>(
          `SELECT count(*) AS n, min(occurred_at) AS oldest FROM rate_limit_events
           WHERE hashed_key = $1 AND bucket_type = $2 AND occurred_at > now() - ($3 * interval '1 millisecond')`,
          [key, bucket, windowMs]
        );
        const count = Number(rows[0]?.n ?? 0);
        if (count >= limit) {
          const oldest = rows[0]?.oldest?.getTime() ?? Date.now();
          return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - Date.now()) / 1000)) };
        }
        await client.query('INSERT INTO rate_limit_events(hashed_key, bucket_type) VALUES ($1, $2)', [key, bucket]);
        return { allowed: true, retryAfterSeconds: 0 };
      })
  };
}

export interface RateLimitOptions {
  store: RateLimitStore;
  hashKey: string;
  bucket: string;
  limit: number;
  windowMs: number;
  /** Identity to limit on; defaults to the client IP. */
  key?: (req: Request) => string;
}

/** Rate-limit middleware: over the limit responds 429 RATE_LIMITED with Retry-After. */
export function rateLimit(options: RateLimitOptions): RequestHandler {
  return asyncHandler(async (req, res, next) => {
    const identity = options.key?.(req) ?? req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const hashed = createHmac('sha256', options.hashKey).update(`${options.bucket}|${identity}`).digest();
    const result = await options.store.hit(hashed, options.bucket, options.limit, options.windowMs);
    if (!result.allowed) {
      throw new HttpError('RATE_LIMITED', 'Too many requests', { retryAfterSeconds: result.retryAfterSeconds });
    }
    next();
  });
}
