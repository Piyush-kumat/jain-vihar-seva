import { Hono } from 'hono';
import { authenticate, createAuth, updateProfile } from '../auth.mjs';
import { makeSql, snapshotResponse } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { jsonBody } from '../middleware/body.mjs';
import { measure } from '../middleware/timing.mjs';

const authRoutes = new Hono();

async function handleSignInOrUp(c, signup) {
  const db = c.env.DB;
  const sql = makeSql(db);
  const identity = createAuth(db, c.env.BETTER_AUTH_SECRET);
  const ip = c.req.header('CF-Connecting-IP') || 'local';
  const auth = await measure(c, 'auth', () =>
    authenticate(identity, db, sql, c.get('body'), signup, ip),
  );
  return snapshotResponse(c, auth, { token: auth.token });
}

authRoutes.post('/login', jsonBody(), c => handleSignInOrUp(c, false));
authRoutes.post('/signup', jsonBody(), c => handleSignInOrUp(c, true));

authRoutes.post('/logout', requireAuth, jsonBody(), async c => {
  const identity = createAuth(c.env.DB, c.env.BETTER_AUTH_SECRET);
  const headers = new Headers({ authorization: c.req.header('Authorization') || '' });
  await measure(c, 'auth', () => identity.api.signOut({ headers }));
  return c.json({}, 200, { 'Cache-Control': 'private, no-store' });
});

authRoutes.post('/profile', requireAuth, jsonBody(), async c => {
  const actor = c.get('actor');
  const db = c.env.DB;
  const sql = makeSql(db);
  const ip = c.req.header('CF-Connecting-IP') || 'local';
  await measure(c, 'db', () =>
    updateProfile(db, sql, actor.id, actor.sessionId, c.get('body'), ip),
  );
  return snapshotResponse(c, actor, { id: actor.id });
});

export default authRoutes;
