const config = require('../config/config');

/**
 * Creates a lightweight in-memory sliding-window rate limiter middleware.
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 60, message = 'Too many requests, please try again later.' } = {}) {
  const hits = new Map();

  // Periodically prune expired windows so memory stays bounded
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, windowMs);
  if (cleanupInterval.unref) {
    cleanupInterval.unref();
  }

  return (req, res, next) => {
    const limit = config.nodeEnv === 'production' ? max : Math.max(max, 300);
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(key, entry);
      return next();
    }

    entry.count += 1;
    if (entry.count > limit) {
      const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ success: false, message });
    }

    return next();
  };
}

module.exports = { createRateLimiter };
