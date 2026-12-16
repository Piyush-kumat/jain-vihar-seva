// Public read-only Worker endpoint.
// GET /api/public returns approved vihars and public notifications from D1.
// No private routes, no scheduled handlers, and no writes are exposed here.

const PUBLIC_PATH = '/api/public';

// Explicit column lists only (never SELECT *), bounded by LIMIT 100.
// Vihars: only approved rows. Notifications: only is_public = 1 rows.
const VIHARS_QUERY = `
  SELECT id, title, start_city, destination, start_date, end_date, status, approval_status, distance_km
  FROM vihars
  WHERE approval_status = 'approved'
  -- Show ongoing and upcoming Vihars first, then the most recent history.
  ORDER BY
    CASE WHEN end_date >= date('now', '+5 hours', '+30 minutes')
              AND status IN ('active', 'planned') THEN start_date END ASC NULLS LAST,
    end_date DESC, id ASC
  LIMIT 100
`;

const NOTIFICATIONS_QUERY = `
  SELECT id, title, body, created_at
  FROM notifications
  WHERE is_public = 1
  ORDER BY created_at DESC, id DESC
  LIMIT 100
`;

// Public, unauthenticated GET data: a wildcard origin is safe here (no
// credentials are used) and lets the Expo web build call this from any
// dev or deployed origin.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Max-Age': '86400',
};

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function normalizePath(pathname) {
  if (pathname.length <= 1) return pathname;
  return pathname.replace(/\/+$/, '') || '/';
}

// Tolerates both real D1 (prepare(sql).all() -> { results }) and test
// doubles that expose all() only on the bound statement.
async function queryAll(db, sql) {
  let statement = db.prepare(sql);
  if (typeof statement?.all !== 'function' && typeof statement?.bind === 'function') {
    statement = statement.bind();
  }
  const result = await statement.all();
  const rows = Array.isArray(result) ? result : result?.results;
  return Array.isArray(rows) ? rows : [];
}

// Explicit public fields, snake_case -> camelCase. Any other column present
// on a row is dropped rather than forwarded.
function mapVihar(row) {
  const vihar = row ?? {};
  return {
    id: vihar.id ?? null,
    title: vihar.title ?? null,
    startCity: vihar.start_city ?? null,
    destination: vihar.destination ?? null,
    startDate: vihar.start_date ?? null,
    endDate: vihar.end_date ?? null,
    status: vihar.status ?? null,
    approvalStatus: vihar.approval_status ?? null,
    distanceKm: vihar.distance_km ?? null,
  };
}

function mapNotification(row) {
  const notification = row ?? {};
  return {
    id: notification.id ?? null,
    title: notification.title ?? null,
    body: notification.body ?? null,
    createdAt: notification.created_at ?? null,
  };
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (normalizePath(pathname) !== PUBLIC_PATH) {
      return jsonResponse({ error: 'not_found' }, 404);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...CORS_HEADERS, Allow: 'GET, OPTIONS' },
      });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'method_not_allowed' }, 405, {
        Allow: 'GET, OPTIONS',
      });
    }

    if (!env?.DB || typeof env.DB.prepare !== 'function') {
      return jsonResponse({ error: 'internal_error' }, 500);
    }

    try {
      const [viharRows, notificationRows] = await Promise.all([
        queryAll(env.DB, VIHARS_QUERY),
        queryAll(env.DB, NOTIFICATIONS_QUERY),
      ]);

      return jsonResponse(
        {
          vihars: viharRows.map(mapVihar),
          notifications: notificationRows.map(mapNotification),
        },
        200,
        { 'Cache-Control': 'public, max-age=60' },
      );
    } catch (error) {
      // Log details server-side only; never leak them to the client.
      console.error('GET /api/public failed', error);
      return jsonResponse({ error: 'internal_error' }, 500);
    }
  },
};
