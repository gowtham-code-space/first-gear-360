import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Create a configurable in-memory rate limiter.
 * Emits a standardized 429 JSON error envelope when limits are exceeded.
 */
export function createRateLimiter({
  windowMs = env.RATE_LIMIT_WINDOW_MS,
  max = env.RATE_LIMIT_MAX,
  message = 'Too many requests, please try again later',
  skip,
  keyGenerator,
} = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip,
    ...(keyGenerator && { keyGenerator }),
    handler: (_req, res) => {
      return res.status(429).json({
        success: false,
        message,
      });
    },
  });
}
