import { Hono } from 'hono';
import { readRevision } from '../db.mjs';
import { check } from '../rules.mjs';
import { measure } from '../middleware/timing.mjs';

const health = new Hono();

health.get('/health', async c => {
  const rev = await measure(c, 'db', () => readRevision(c.env.DB));
  check(rev, 'Database unavailable.', 503);
  return c.json({ service: 'Vihar Hub', database: 'D1', ok: true }, 200, {
    'Cache-Control': 'private, no-store',
  });
});

export default health;
