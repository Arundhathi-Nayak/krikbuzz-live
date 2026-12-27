export function createSlidingRateLimiter({ max, windowMs }) {
  const buckets = new Map();

  return function rateLimit(req, res, next) {
    const key = req.user?.id || req.ip || 'anon';
    const now = Date.now();
    const list = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);

    if (list.length >= max) {
      const retryAfterSec = Math.ceil((windowMs - (now - list[0])) / 1000);
      res.set('Retry-After', String(Math.max(1, retryAfterSec)));
      return res.status(429).json({
        error: `Rate limit exceeded: max ${max} messages per ${windowMs / 1000} seconds.`,
        retryAfterSec: Math.max(1, retryAfterSec),
      });
    }

    list.push(now);
    buckets.set(key, list);
    next();
  };
}