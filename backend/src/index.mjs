import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { timingMiddleware } from './middleware/timing.mjs';
import authRoutes from './routes/auth.mjs';
import communityRoutes from './routes/community.mjs';
import healthRoutes from './routes/health.mjs';
import mapsRoutes from './routes/maps.mjs';
import participationRoutes from './routes/participation.mjs';
import stateRoutes from './routes/state.mjs';
import viharRoutes from './routes/vihars.mjs';

const ROUTE_METHODS = new Map([
  ['/health', ['GET']],
  ['/state', ['GET']],
  ['/photo', ['GET']],
  ['/maps/search', ['GET']],
  ['/maps/reverse', ['GET']],
  ['/.well-known/assetlinks.json', ['GET']],
  ['/me/photo', ['GET', 'POST', 'PUT', 'DELETE']],
  ['/me/photo/remove', ['POST']],
  ['/login', ['POST']],
  ['/signup', ['POST']],
  ['/logout', ['POST']],
  ['/profile', ['POST']],
  ['/members/promote', ['POST']],
  ['/vihars', ['POST']],
  ['/vihars/edit', ['POST']],
  ['/vihars/delete', ['POST']],
  ['/vihars/complete', ['POST']],
  ['/vihars/photo', ['POST']],
  ['/vihars/photo/remove', ['POST']],
  ['/register', ['POST']],
  ['/register/withdraw', ['POST']],
  ['/register/remove', ['POST']],
  ['/attendance', ['POST']],
  ['/attendance/admin', ['POST']],
  ['/saints', ['POST']],
  ['/saints/edit', ['POST']],
  ['/saints/photo', ['POST']],
  ['/saints/photo/remove', ['POST']],
  ['/maps/resolve-url', ['POST']],
  ['/maps/route', ['POST']],
]);

const PARAM_ROUTE_METHODS = [
  [/^\/members\/[^/]+\/photo$/, ['GET']],
  [/^\/saints\/[^/]+\/photo$/, ['GET']],
  [/^\/vihars\/[^/]+\/complete$/, ['POST']],
  [/^\/v\/[^/]+$/, ['GET']],
];

function allowedMethodsForPath(path) {
  const exact = ROUTE_METHODS.get(path);
  if (exact) return exact;
  for (const [pattern, methods] of PARAM_ROUTE_METHODS) {
    if (pattern.test(path)) return methods;
  }
  return null;
}

const UNIQUE_CONFLICT_MESSAGES = {
  '/register': 'You are already registered.',
  '/attendance': 'Already checked in today.',
  '/signup': 'That number is already in use. Sign in instead.',
  '/profile': 'That mobile number is already used by another account.',
};

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const corsMiddleware = cors({
  origin: (origin, c) => {
    const raw = c.env?.CORS_ORIGINS;
    if (!raw || !origin) return null;
    const allowed = String(raw)
      .split(',')
      .map(s => s.trim())
      .filter(s => s && s !== '*');
    return allowed.includes(origin) ? origin : null;
  },
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Authorization', 'Content-Type', 'If-None-Match'],
  exposeHeaders: ['ETag', 'Server-Timing'],
});

const app = new Hono();

// 1. Server-Timing, global X-Content-Type-Options: nosniff, per-request today(), Vary: Authorization
app.use('*', timingMiddleware);

// 2. Optional allowlist-driven CORS (never emits wildcard "*")
app.use('*', async (c, next) => {
  if (!c.env?.CORS_ORIGINS) return next();
  return corsMiddleware(c, next);
});

// 3. Exact 405 Method Not Allowed + Allow header BEFORE auth/body parsing
app.use('*', async (c, next) => {
  const allowed = allowedMethodsForPath(c.req.path);
  if (allowed && !allowed.includes(c.req.method)) {
    c.header('Allow', allowed.join(', '));
    return c.json({ error: 'Method not allowed.' }, 405, NO_STORE);
  }
  return next();
});

// 4. Modular routes
app.route('/', healthRoutes);
app.route('/', authRoutes);
app.route('/', stateRoutes);
app.route('/', communityRoutes);
app.route('/', viharRoutes);
app.route('/', participationRoutes);
app.route('/', mapsRoutes);

// 5. Centralized 404 & Error handling
app.notFound(c => c.json({ error: 'Not found.' }, 404, NO_STORE));

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    if (err.res) return err.getResponse();
    return c.json({ error: err.message || 'Could not process this request.' }, err.status, NO_STORE);
  }
  if (Number.isInteger(err?.status)) {
    return c.json({ error: err.message }, err.status, NO_STORE);
  }
  if (typeof err?.message === 'string' && /UNIQUE constraint failed/.test(err.message)) {
    const msg = UNIQUE_CONFLICT_MESSAGES[c.req.path] || 'This Vihar already exists.';
    return c.json({ error: msg }, 409, NO_STORE);
  }
  return c.json({ error: 'Could not process this request.' }, 500, NO_STORE);
});

export default app;
