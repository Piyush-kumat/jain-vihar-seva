import { day } from '../rules.mjs';

export function appendVary(headers, token) {
  const existing = headers.get('Vary');
  if (!existing) {
    headers.set('Vary', token);
    return;
  }
  const needle = token.toLowerCase();
  const parts = existing.split(',').map(s => s.trim().toLowerCase());
  if (!parts.includes(needle)) {
    headers.set('Vary', `${existing}, ${token}`);
  }
}

export async function measure(c, key, fn) {
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    const timings = c?.get?.('timings');
    if (timings) timings[key] = (timings[key] || 0) + (performance.now() - t0);
  }
}

export async function timingMiddleware(c, next) {
  const startedAt = performance.now();
  const timings = { auth: 0, db: 0 };
  c.set('timings', timings);
  c.set('today', day());

  await next();

  const total = performance.now() - startedAt;
  const serverTiming =
    `auth;dur=${timings.auth.toFixed(2)}, db;dur=${timings.db.toFixed(2)}, total;dur=${total.toFixed(2)}`;
  c.header('Server-Timing', serverTiming);
  c.header('X-Content-Type-Options', 'nosniff');
  if (c.get('varyAuth')) {
    appendVary(c.res.headers, 'Authorization');
  }
}
