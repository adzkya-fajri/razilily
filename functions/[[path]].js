import worker from "../worker/index.js";

/**
 * Cloudflare Pages Functions catch-all adapter delegating every request
 * (API routes, D1 queries, and static asset fallback) to worker/index.js.
 */
export function onRequest(context) {
  return worker.fetch(context.request, context.env, context);
}
