// Security headers for server-rendered routes; static pages get the same ones from public/_headers.
import { defineMiddleware } from 'astro:middleware';

const headers = {
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
};

export const onRequest = defineMiddleware(async (_ctx, next) => {
  const res = await next();
  try {
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  } catch {
    // some responses (e.g. Response.redirect) have immutable headers; they carry no page to protect
  }
  return res;
});
