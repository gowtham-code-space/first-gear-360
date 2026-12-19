import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { httpLogger } from './config/logger.js';
import { configurePassport } from './config/passport.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimiter.js';
import { createApiRouter } from './routes/index.js';

export function createApp({ apiLimiter, authLimiter } = {}) {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY_HOPS || false);
  app.disable('x-powered-by');
  app.set('json replacer', (_key, value) => typeof value === 'bigint' ? value.toString() : value);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.CORS_ORIGIN_LIST.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(httpLogger);

  const passport = configurePassport();
  app.use(passport.initialize());

  const resolvedApiLimiter =
    apiLimiter ||
    createRateLimiter({
      skip: (req) => req.path === '/health' || req.path === '/health/ready',
    });

  app.use('/api', resolvedApiLimiter, createApiRouter({ authLimiter }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
