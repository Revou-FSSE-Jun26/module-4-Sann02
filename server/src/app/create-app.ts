import express, { type Express, type Router } from 'express';
import { consoleLogger, errorHandler, notFoundHandler, requestLogger, type Logger } from './middleware.js';

export interface AppOptions {
  logger?: Logger;
  /** Extra routers to mount (service routers are added by later tasks). */
  routers?: Array<{ path: string; router: Router }>;
  /** Hook for registering routes/middleware before the 404 and error handlers. */
  configure?: (app: Express) => void;
}

/** App factory: no listening, no DB access at construction, so tests can build isolated instances. */
export function createApp(options: AppOptions = {}): Express {
  const logger = options.logger ?? consoleLogger;
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '32kb' }));
  options.configure?.(app);
  for (const { path, router } of options.routers ?? []) app.use(path, router);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
