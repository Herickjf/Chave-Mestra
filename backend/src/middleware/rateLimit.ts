import { rateLimit } from 'express-rate-limit';

export function createAuthLimiter(limit = 20) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'rate_limited' },
  });
}
