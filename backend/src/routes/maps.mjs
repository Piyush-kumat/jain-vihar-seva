import { Hono } from 'hono';
import { makeSql } from '../db.mjs';
import {
  computeRoute,
  enforceRateLimit,
  isValidCoord,
  isValidPoint,
  parseStrictNumber,
  resolveGoogleMapsUrl,
  reverseGeocode,
  searchPlaces,
} from '../maps.mjs';
import { check } from '../rules.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { jsonBody } from '../middleware/body.mjs';
import { measure } from '../middleware/timing.mjs';

const mapsRoutes = new Hono();
const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function runRateLimit(c) {
  const db = c.env.DB;
  const sql = makeSql(db);
  const ip = c.req.header('CF-Connecting-IP') || 'local';
  await measure(c, 'db', () => enforceRateLimit(db, sql, c.get('actor').id, ip));
  return { db, sql };
}

mapsRoutes.get('/maps/search', requireAuth, async c => {
  const { db, sql } = await runRateLimit(c);
  const q = (c.req.query('q') || '').trim();
  if (q.length < 2) return c.json({ places: [] }, 200, NO_STORE);
  const lat = parseStrictNumber(c.req.query('lat'));
  const lon = parseStrictNumber(c.req.query('lon'));
  const places = await searchPlaces(db, sql, c.env, q, lat, lon);
  return c.json({ places }, 200, NO_STORE);
});

mapsRoutes.get('/maps/reverse', requireAuth, async c => {
  const { db, sql } = await runRateLimit(c);
  const lat = parseStrictNumber(c.req.query('lat'));
  const lon = parseStrictNumber(c.req.query('lon'));
  check(isValidCoord(lat, lon), 'Enter valid coordinates.', 400);
  const place = await reverseGeocode(db, sql, c.env, lat, lon);
  return c.json(place, 200, NO_STORE);
});

mapsRoutes.post('/maps/resolve-url', requireAuth, jsonBody(), async c => {
  const { db, sql } = await runRateLimit(c);
  const place = await resolveGoogleMapsUrl(db, sql, c.env, c.get('body')?.url);
  return c.json(place, 200, NO_STORE);
});

mapsRoutes.post('/maps/route', requireAuth, jsonBody(), async c => {
  const { db, sql } = await runRateLimit(c);
  const body = c.get('body');
  check(
    isValidPoint(body?.from) && isValidPoint(body?.to),
    'Choose valid start and end coordinates.',
    400,
  );
  const route = await computeRoute(db, sql, c.env, body.from, body.to);
  return c.json(route, 200, NO_STORE);
});

export default mapsRoutes;
