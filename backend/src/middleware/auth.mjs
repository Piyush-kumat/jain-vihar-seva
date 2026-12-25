import { verifyBearerToken } from '../auth.mjs';
import { isAdmin } from '../db.mjs';
import { check } from '../rules.mjs';
import { measure } from './timing.mjs';

export async function requireAuth(c, next) {
  c.set('varyAuth', true);
  const t0 = performance.now();
  let actor;
  try {
    const token = await verifyBearerToken(c.req.header('Authorization'), c.env?.BETTER_AUTH_SECRET);
    check(token, 'Please sign in again.', 401);
    const nowIso = new Date().toISOString();
    actor = await measure(c, 'db', () =>
      c.env.DB.prepare(
        `SELECT s.id AS sessionId, u.id, u.role, u.city, r.version
         FROM ba_session s
         JOIN users u ON u.id = s.userId
         CROSS JOIN app_revision r
         WHERE s.token = ? AND s.expiresAt > ? AND u.status = 'approved' AND r.id = 1`,
      )
        .bind(token, nowIso)
        .first(),
    );
    check(actor, 'Please sign in again.', 401);
  } finally {
    const timings = c.get('timings');
    if (timings) timings.auth += performance.now() - t0;
  }
  c.set('actor', actor);
  return next();
}

export const requireAdmin = msg => async (c, next) => {
  const actor = c.get('actor');
  check(actor && isAdmin(actor.role), msg, 403);
  return next();
};

export const requireSuperAdmin = msg => async (c, next) => {
  const actor = c.get('actor');
  check(actor && actor.role === 'super_admin', msg, 403);
  return next();
};
