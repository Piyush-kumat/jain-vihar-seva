// Contract tests for the public read-only Worker: GET /api/public.
//
// Scope: approved vihars only, is_public = 1 notifications only, a strict
// privacy allowlist (no routes, schedules, creators, sanghs or mobile numbers),
// and method rejection. The Worker runs against a real migrated SQLite schema
// through the node:sqlite D1 adapter in ./helpers.
//
// Run from jain-vihar-seva/:
//   node --test backend/test/*.test.mjs

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PUBLIC_PATH,
  callWorker,
  countRows,
  createTestContext,
  insertRow,
  publicFeed,
  seedNotification,
  seedUser,
  seedVihar,
} from './helpers/context.mjs';

// The exact public surface. Anything added or removed here is a privacy and
// API-contract decision, not an implementation detail.
const VIHAR_PUBLIC_KEYS = [
  'approvalStatus',
  'destination',
  'distanceKm',
  'endDate',
  'id',
  'startCity',
  'startDate',
  'status',
  'title',
];

const NOTIFICATION_PUBLIC_KEYS = ['body', 'createdAt', 'id', 'title'];

/** Ordered ids are an implementation detail; compare the sets instead. */
function sortedIds(items) {
  return items.map((item) => item.id).sort();
}

/** Fresh migrated DB per test, always closed afterwards. */
function context(t) {
  const ctx = createTestContext();
  t.after(() => ctx.close());
  return ctx;
}

test('GET /api/public returns an empty, CORS-readable JSON feed', async (t) => {
  const ctx = context(t);

  const res = await publicFeed(ctx.env);

  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(res.json, { vihars: [], notifications: [] });
});

test('returns only approved vihars and hides pending and rejected ones', async (t) => {
  const ctx = context(t);

  seedVihar(ctx.sqlite, { id: 'VIHAR-APPROVED-ACTIVE', approval_status: 'approved', status: 'active' });
  seedVihar(ctx.sqlite, {
    id: 'VIHAR-APPROVED-PLANNED',
    approval_status: 'approved',
    status: 'planned',
    start_date: '2027-01-05',
    end_date: '2027-01-12',
  });
  seedVihar(ctx.sqlite, { id: 'VIHAR-PENDING', approval_status: 'pending', status: 'planned' });
  seedVihar(ctx.sqlite, { id: 'VIHAR-REJECTED', approval_status: 'rejected', status: 'planned' });

  const res = await publicFeed(ctx.env);

  assert.equal(res.status, 200);
  assert.deepEqual(
    sortedIds(res.json.vihars),
    ['VIHAR-APPROVED-ACTIVE', 'VIHAR-APPROVED-PLANNED'],
    'approved vihars appear regardless of planned/active status; pending and rejected never do',
  );
  for (const vihar of res.json.vihars) {
    assert.equal(vihar.approvalStatus, 'approved');
    assert.equal(res.text.includes('VIHAR-PENDING'), false);
    assert.equal(res.text.includes('VIHAR-REJECTED'), false);
  }
});

test('returns only published notifications and keeps unpublished ones private', async (t) => {
  const ctx = context(t);

  seedNotification(ctx.sqlite, {
    id: 'NOTICE-PUBLIC',
    title: 'Public announcement',
    body: 'PUBLIC-BODY-SENTINEL',
    is_public: 1,
  });
  seedNotification(ctx.sqlite, {
    id: 'NOTICE-UNPUBLISHED',
    title: 'Draft announcement',
    body: 'UNPUBLISHED-BODY-SENTINEL',
    is_public: 0,
  });
  // No is_public value at all: the schema default must keep it private.
  insertRow(ctx.sqlite, 'notifications', {
    id: 'NOTICE-SCHEMA-DEFAULT',
    title: 'Schema default announcement',
    body: 'SCHEMA-DEFAULT-BODY-SENTINEL',
  });

  const res = await publicFeed(ctx.env);

  assert.equal(res.status, 200);
  assert.deepEqual(sortedIds(res.json.notifications), ['NOTICE-PUBLIC']);
  assert.equal(res.json.notifications[0].body, 'PUBLIC-BODY-SENTINEL');

  for (const sentinel of [
    'UNPUBLISHED-BODY-SENTINEL',
    'SCHEMA-DEFAULT-BODY-SENTINEL',
    'NOTICE-UNPUBLISHED',
    'NOTICE-SCHEMA-DEFAULT',
  ]) {
    assert.equal(res.text.includes(sentinel), false, `${sentinel} must never reach the public feed`);
  }
});

test('returns the same feed, in the same order, for identical requests', async (t) => {
  const ctx = context(t);

  seedVihar(ctx.sqlite, { id: 'V-ONE', start_date: '2027-02-01', end_date: '2027-02-05' });
  seedVihar(ctx.sqlite, { id: 'V-TWO', start_date: '2026-12-01', end_date: '2026-12-05' });
  seedVihar(ctx.sqlite, { id: 'V-THREE', start_date: '2027-01-01', end_date: '2027-01-03' });

  seedNotification(ctx.sqlite, { id: 'N-OLD', created_at: '2026-12-01T00:00:00.000Z' });
  seedNotification(ctx.sqlite, { id: 'N-NEW', created_at: '2026-12-15T00:00:00.000Z' });
  seedNotification(ctx.sqlite, { id: 'N-MID', created_at: '2026-12-10T00:00:00.000Z' });

  const first = await publicFeed(ctx.env);
  const second = await publicFeed(ctx.env);

  assert.deepEqual(first.json, second.json, 'repeated reads must be stable');
  assert.deepEqual(sortedIds(first.json.vihars), ['V-ONE', 'V-THREE', 'V-TWO']);
  assert.deepEqual(sortedIds(first.json.notifications), ['N-MID', 'N-NEW', 'N-OLD']);
});

test('upcoming Vihars remain visible beyond 100 historical records', async (t) => {
  const ctx = context(t);
  for (let i = 0; i < 101; i++) {
    seedVihar(ctx.sqlite, { id: 'old-' + i, start_date: '2000-01-01', end_date: '2000-01-02' });
  }
  seedVihar(ctx.sqlite, { id: 'upcoming', start_date: '2099-01-01', end_date: '2099-01-02' });
  const { json } = await publicFeed(ctx.env);
  assert.equal(json.vihars.length, 100);
  assert.equal(json.vihars[0].id, 'upcoming');
});

test('caps each collection at 100 rows', async (t) => {
  const ctx = context(t);

  for (let index = 0; index < 105; index += 1) {
    seedVihar(ctx.sqlite, {
      id: `VIHAR-${String(index).padStart(3, '0')}`,
      start_date: '2026-12-15',
      end_date: '2026-12-20',
    });
  }
  for (let index = 0; index < 105; index += 1) {
    seedNotification(ctx.sqlite, {
      id: `NOTICE-${String(index).padStart(3, '0')}`,
      created_at: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(),
    });
  }

  const res = await publicFeed(ctx.env);

  assert.equal(res.status, 200);
  assert.equal(res.json.vihars.length, 100, 'vihars are capped at 100 rows');
  const viharIds = res.json.vihars.map((vihar) => vihar.id);
  assert.equal(new Set(viharIds).size, 100, 'no duplicate vihars');
  for (const id of viharIds) assert.match(id, /^VIHAR-\d{3}$/);

  assert.equal(res.json.notifications.length, 100, 'notifications are capped at 100 rows');
  const notificationIds = res.json.notifications.map((notification) => notification.id);
  assert.equal(new Set(notificationIds).size, 100, 'no duplicate notifications');
  for (const id of notificationIds) assert.match(id, /^NOTICE-\d{3}$/);
});

test('exposes only the public vihar fields and never private route data', async (t) => {
  const ctx = context(t);

  seedUser(ctx.sqlite, { id: 'USER-PRIVATE', mobile: '9000000009', name: 'Private Coordinator' });
  seedVihar(ctx.sqlite, {
    id: 'VIHAR-PRIVACY',
    created_by: 'USER-PRIVATE',
    schedule: 'PRIVATE-SCHEDULE-SENTINEL daily 6:00 AM',
    route_note: 'PRIVATE-ROUTE-NOTE-SENTINEL exact live movement',
  });

  const res = await publicFeed(ctx.env);
  const [vihar] = res.json.vihars;

  assert.deepEqual(Object.keys(vihar).sort(), VIHAR_PUBLIC_KEYS);

  for (const sentinel of [
    'PRIVATE-SCHEDULE-SENTINEL',
    'PRIVATE-ROUTE-NOTE-SENTINEL',
    'USER-PRIVATE',
    '9000000009',
    'SANGH-TEST',
  ]) {
    assert.equal(res.text.includes(sentinel), false, `${sentinel} must never reach the public feed`);
  }

  // Types the Expo client (src/services/publicFeed.js) relies on.
  assert.equal(vihar.id, 'VIHAR-PRIVACY');
  assert.equal(vihar.startCity, 'Shrirampur');
  assert.equal(vihar.destination, 'Rahata');
  assert.equal(typeof vihar.startDate, 'string');
  assert.equal(typeof vihar.endDate, 'string');
  assert.equal(typeof vihar.distanceKm, 'number');
  assert.equal(vihar.distanceKm, 18);
});

test('exposes only the public notification fields', async (t) => {
  const ctx = context(t);

  seedUser(ctx.sqlite, { id: 'USER-AUTHOR', mobile: '9000000008' });
  seedNotification(ctx.sqlite, {
    id: 'NOTICE-PRIVACY',
    title: 'Approved announcement',
    body: 'Approved announcement body',
    created_by: 'USER-AUTHOR',
    audience: 'Admins only',
    is_public: 1,
  });

  const res = await publicFeed(ctx.env);
  const [notification] = res.json.notifications;

  assert.deepEqual(Object.keys(notification).sort(), NOTIFICATION_PUBLIC_KEYS);
  assert.equal(notification.title, 'Approved announcement');
  assert.equal(notification.body, 'Approved announcement body');
  assert.match(notification.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

  assert.equal(res.text.includes('USER-AUTHOR'), false);
  assert.equal(res.text.includes('9000000008'), false);
  assert.equal(res.text.includes('Admins only'), false);
});

test('ignores query parameters that try to widen the filter', async (t) => {
  const ctx = context(t);

  seedVihar(ctx.sqlite, { id: 'V-APPROVED-1' });
  seedVihar(ctx.sqlite, { id: 'V-APPROVED-2', start_date: '2027-01-01', end_date: '2027-01-02' });
  seedVihar(ctx.sqlite, { id: 'V-PENDING', approval_status: 'pending', status: 'planned' });
  seedNotification(ctx.sqlite, { id: 'N-PRIVATE', is_public: 0 });

  const res = await publicFeed(ctx.env, {
    path: `${PUBLIC_PATH}?approval_status=pending&is_public=0&status=all&limit=1`,
  });

  assert.equal(res.status, 200);
  assert.deepEqual(sortedIds(res.json.vihars), ['V-APPROVED-1', 'V-APPROVED-2']);
  assert.deepEqual(res.json.notifications, []);
});

test('rejects write methods with 405 and an Allow header, without touching data', async (t) => {
  const ctx = context(t);
  seedVihar(ctx.sqlite, { id: 'V-CANARY' });
  seedNotification(ctx.sqlite, { id: 'N-CANARY' });

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await callWorker(ctx.env, { method });

    assert.equal(res.status, 405, `${method} must be rejected`);
    assert.deepEqual(res.json, { error: 'method_not_allowed' });
    assert.match(res.headers.get('allow') ?? '', /GET/, `${method} response must advertise GET`);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  }

  assert.equal(countRows(ctx.sqlite, 'vihars'), 1);
  assert.equal(countRows(ctx.sqlite, 'notifications'), 1);
});

test('answers the CORS preflight with 204 and no body', async (t) => {
  const ctx = context(t);

  const res = await callWorker(ctx.env, { method: 'OPTIONS' });

  assert.equal(res.status, 204);
  assert.equal(res.text, '');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('access-control-allow-methods') ?? '', /GET/);
  assert.match(res.headers.get('access-control-allow-methods') ?? '', /OPTIONS/);
  assert.match(res.headers.get('allow') ?? '', /GET/);
});

test('returns 404 JSON for unknown paths', async (t) => {
  const ctx = context(t);
  seedVihar(ctx.sqlite, { id: 'V-HIDDEN' });

  for (const path of ['/', '/api', '/api/private', '/api/public/vihars', '/api/vihars', '/health']) {
    const res = await callWorker(ctx.env, { path });

    assert.equal(res.status, 404, `${path} should be a 404`);
    assert.deepEqual(res.json, { error: 'not_found' });
    assert.equal(res.text.includes('V-HIDDEN'), false);
  }
});

test('accepts a trailing slash and ordinary queries on /api/public', async (t) => {
  const ctx = context(t);
  seedVihar(ctx.sqlite, { id: 'V-SLASH' });

  for (const path of ['/api/public/', '/api/public/?city=Shrirampur', '/api/public//']) {
    const res = await callWorker(ctx.env, { path });

    assert.equal(res.status, 200, `${path} should resolve to the public feed`);
    assert.deepEqual(res.json.vihars.map((vihar) => vihar.id), ['V-SLASH']);
  }
});

test('fails closed with 500 when the DB binding is missing', async (t) => {
  for (const env of [{}, { DB: null }, { DB: {} }]) {
    const res = await publicFeed(env);

    assert.equal(res.status, 500);
    assert.deepEqual(res.json, { error: 'internal_error' });
  }
});

test('fails closed with 500 and hides SQL errors when D1 throws', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => logged.push(args));

  const env = {
    DB: {
      prepare() {
        throw new Error('D1_ERROR: no such table: vihars at SELECT id, title');
      },
    },
  };

  const res = await publicFeed(env);

  assert.equal(res.status, 500);
  assert.deepEqual(res.json, { error: 'internal_error' });
  assert.equal(res.text.includes('no such table'), false);
  assert.equal(res.text.includes('D1_ERROR'), false);
  assert.equal(res.text.includes('SELECT'), false);
  assert.ok(logged.length >= 1, 'the Worker should log the failure server-side');
});

test('is public: no auth is required and no cookies are set', async (t) => {
  const ctx = context(t);
  seedVihar(ctx.sqlite, { id: 'V-PUBLIC' });

  const res = await callWorker(ctx.env, {
    headers: { authorization: 'Bearer not-a-real-token', cookie: 'session=abc' },
  });

  assert.equal(res.status, 200);
  assert.deepEqual(res.json.vihars.map((vihar) => vihar.id), ['V-PUBLIC']);
  assert.equal(res.headers.get('set-cookie'), null);
  assert.equal(res.headers.get('access-control-allow-credentials'), null);
});

test('returns UTF-8 titles and JSON-escaped text without mangling', async (t) => {
  const ctx = context(t);
  const title = '॥ विहार सेवा ॥ "quoted" <script>alert(1)</script>';

  seedVihar(ctx.sqlite, { id: 'V-UTF8', title });

  const res = await publicFeed(ctx.env);

  assert.equal(res.status, 200);
  assert.equal(res.json.vihars[0].title, title);
  assert.match(res.headers.get('content-type') ?? '', /charset=utf-8/i);
});
