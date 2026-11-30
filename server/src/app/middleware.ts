import { randomUUID } from 'node:crypto';
import { errorEnvelope } from '@revotask/shared';
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import { HttpError } from './http-error.js';

export interface Logger {
  info(entry: Record<string, unknown>): void;
  error(entry: Record<string, unknown>): void;
}

export const consoleLogger: Logger = {
  info: (entry) => process.stdout.write(`${JSON.stringify(entry)}\n`),
  error: (entry) => process.stderr.write(`${JSON.stringify(entry)}\n`)
};

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
  }
}

/**
 * Assigns a request id and logs one line per request. Only method, path without query string,
 * status, duration and request id are logged: never headers, cookies, bodies, or query values,
 * so credentials and tokens cannot reach logs.
 */
export function requestLogger(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.requestId = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      // Prefer the route pattern (e.g. /boards/:id) so ids and path-borne tokens are not logged.
      const route = req.route?.path ? `${req.baseUrl}${String(req.route.path)}` : '(unmatched)';
      logger.info({
        requestId: req.requestId,
        method: req.method,
        route,
        status: res.statusCode,
        durationMs: Number(process.hrtime.bigint() - started) / 1e6
      });
    });
    next();
  };
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

type Source = 'body' | 'query' | 'params';

/** Validates a request part with a Zod schema; replaces it with the parsed value or throws VALIDATION_ERROR with field details. */
export function validate(source: Source, schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.length ? issue.path.join('.') : source;
        fields[key] ??= issue.message;
      }
      return next(new HttpError('VALIDATION_ERROR', 'Invalid request', { fields }));
    }
    if (source === 'body') req.body = parsed.data;
    else Object.defineProperty(req, source, { value: parsed.data, configurable: true, writable: true });
    next();
  };
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(new HttpError('NOT_FOUND', 'Not found'));

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) {
      if (err.status === 429 && err.retryAfterSeconds) res.setHeader('Retry-After', String(err.retryAfterSeconds));
      return void res.status(err.status).json(errorEnvelope(err.code, err.message, err.fields));
    }
    const type = (err as { type?: string } | null)?.type;
    if (type === 'entity.parse.failed' || type === 'entity.too.large') {
      return void res.status(400).json(errorEnvelope('VALIDATION_ERROR', 'Invalid request body'));
    }
    // Log only the error class and request id; messages may contain user input.
    logger.error({ requestId: req.requestId, event: 'unhandled_error', errorName: err instanceof Error ? err.name : 'unknown' });
    res.status(500).json(errorEnvelope('PERSISTENCE_ERROR', 'Internal server error'));
  };
}
