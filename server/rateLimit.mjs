/**
 * Simple in-memory sliding-window rate limiter keyed by client IP.
 */
export function createRateLimiter({ windowMs, maxRequests }) {
  const hits = new Map();

  return function isAllowed(key) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (hits.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= maxRequests) {
      hits.set(key, timestamps);
      return false;
    }

    timestamps.push(now);
    hits.set(key, timestamps);
    return true;
  };
}
