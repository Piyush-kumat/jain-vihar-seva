// Migration tests for backend/migrations/0001_initial.sql.
//
// These assert the database-level rules the backend relies on: fail-closed
// defaults (a new vihar is pending, a new notification is private), role and
// status domains, date/telephone formats, foreign keys, and the business rules
// that only approved vihars may be active and only registered Sevaks may check
// in.
//
// The migration is executed exactly as written, on a fresh in-memory SQLite
// database with foreign keys enabled, so the assertions fail if the schema
// drifts away from the contract.
//
// Run from jain-vihar-seva/:
//   node --test backend/test/*.test.mjs

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countRows,
  createTestContext,
  insertRow,
  seedSangh,
  seedUser,
  seedVihar,
  tableColumns,
} from './helpers/context.mjs';

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const CHECK = /CHECK constraint failed/;
const FOREIGN_KEY = /FOREIGN KEY constraint failed/;
const UNIQUE = /UNIQUE constraint failed/;
const NOT_NULL = /NOT NULL constraint failed/;

function context(t) {
  const ctx = createTestContext();
  t.after(() => ctx.close());
  return ctx;
}

function columnsOf(sqlite, table) {
  return Object.fromEntries(tableColumns(sqlite, table).map((column) => [column.name, column]));
}

test('0001_initial applies cleanly and creates the full schema with no seed rows', (t) => {
  const ctx = context(t);

  assert.deepEqual(ctx.migrations, ['0001_initial.sql']);

  const names = ctx.sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => row.name);

  assert.deepEqual(names, [
    'attendance',
    'audit_logs',
    'gallery',
    'notifications',
    'registrations',
    'routes',
    'saints',
    'sanghs',
    'users',
    'vihars',
  ]);

  for (const table of names) {
    assert.equal(countRows(ctx.sqlite, table), 0, `${table} must ship empty (no demo rows)`);
  }
});

test('vihars defines every column the public feed reads, with fail-closed defaults', (t) => {
  const ctx = context(t);
  const columns = columnsOf(ctx.sqlite, 'vihars');

  for (const required of [
    'id',
    'sangh_id',
    'title',
    'start_city',
    'destination',
    'start_date',
    'end_date',
    'status',
    'approval_status',
    'distance_km',
    'schedule',
    'route_note',
    'created_by',
    'created_at',
    'updated_at',
  ]) {
    assert.ok(columns[required], `vihars.${required} is missing`);
  }

  assert.equal(columns.id.pk, 1);
  assert.equal(columns.sangh_id.notnull, 1);
  assert.equal(columns.title.notnull, 1);
  assert.equal(columns.approval_status.notnull, 1);
  assert.equal(columns.approval_status.dflt_value, "'pending'");
  assert.equal(columns.status.dflt_value, "'planned'");
  assert.equal(columns.distance_km.dflt_value, '0');
});

test('a new vihar defaults to pending/planned so it cannot leak publicly', (t) => {
  const ctx = context(t);
  seedSangh(ctx.sqlite);

  insertRow(ctx.sqlite, 'vihars', {
    id: 'VIHAR-MINIMAL',
    sangh_id: 'SANGH-TEST',
    title: 'Minimal submission',
    start_city: 'Shrirampur',
    destination: 'Rahata',
    start_date: '2026-12-15',
    end_date: '2026-12-20',
  });

  const row = ctx.sqlite.prepare('SELECT * FROM vihars WHERE id = ?').get('VIHAR-MINIMAL');
  assert.equal(row.approval_status, 'pending');
  assert.equal(row.status, 'planned');
  assert.equal(row.distance_km, 0);
  assert.equal(row.schedule, '');
  assert.equal(row.route_note, '');
  assert.match(row.created_at, ISO_UTC);
});

test('only approved vihars may be active or completed', (t) => {
  const ctx = context(t);
  seedSangh(ctx.sqlite);

  const base = {
    sangh_id: 'SANGH-TEST',
    title: 'Status rule',
    start_city: 'Shrirampur',
    destination: 'Rahata',
    start_date: '2026-12-15',
    end_date: '2026-12-20',
  };

  assert.throws(
    () => seedVihar(ctx.sqlite, { ...base, id: 'V-PENDING-ACTIVE', approval_status: 'pending', status: 'active' }),
    CHECK,
    'pending vihars must stay planned or cancelled',
  );
  assert.throws(
    () =>
      seedVihar(ctx.sqlite, {
        ...base,
        id: 'V-REJECTED-COMPLETED',
        approval_status: 'rejected',
        status: 'completed',
      }),
    CHECK,
    'rejected vihars must stay planned or cancelled',
  );

  // The allowed pairings still work.
  seedVihar(ctx.sqlite, { ...base, id: 'V-APPROVED-ACTIVE', approval_status: 'approved', status: 'active' });
  seedVihar(ctx.sqlite, {
    ...base,
    id: 'V-APPROVED-DONE',
    approval_status: 'approved',
    status: 'completed',
  });
  seedVihar(ctx.sqlite, { ...base, id: 'V-PENDING-PLANNED', approval_status: 'pending', status: 'planned' });

  assert.equal(countRows(ctx.sqlite, 'vihars'), 3);
});

test('vihars rejects unknown statuses and blank required text', (t) => {
  const ctx = context(t);
  seedSangh(ctx.sqlite);

  assert.throws(
    () => seedVihar(ctx.sqlite, { id: 'V-BAD-APPROVAL', approval_status: 'published' }),
    CHECK,
  );
  assert.throws(
    () => seedVihar(ctx.sqlite, { id: 'V-BAD-STATUS', approval_status: 'approved', status: 'live' }),
    CHECK,
  );
  assert.throws(() => seedVihar(ctx.sqlite, { id: 'V-BLANK-TITLE', title: '   ' }), CHECK);
  assert.throws(() => seedVihar(ctx.sqlite, { id: 'V-BLANK-CITY', start_city: '' }), CHECK);
  assert.throws(() => seedVihar(ctx.sqlite, { id: 'V-BLANK-DEST', destination: '  ' }), CHECK);
});

test('vihars rejects malformed or inverted dates and negative distance', (t) => {
  const ctx = context(t);
  seedSangh(ctx.sqlite);

  assert.throws(
    () => seedVihar(ctx.sqlite, { id: 'V-BAD-DATE-FORMAT', start_date: '15-12-2026' }),
    CHECK,
    'dates must be YYYY-MM-DD',
  );
  assert.throws(
    () =>
      seedVihar(ctx.sqlite, {
        id: 'V-IMPOSSIBLE-DATE',
        start_date: '2026-02-31',
        end_date: '2026-03-05',
      }),
    CHECK,
    'dates must be real calendar dates',
  );
  assert.throws(
    () => seedVihar(ctx.sqlite, { id: 'V-INVERTED', start_date: '2026-12-20', end_date: '2026-12-15' }),
    CHECK,
    'end_date must not precede start_date',
  );
  assert.throws(() => seedVihar(ctx.sqlite, { id: 'V-NEGATIVE-KM', distance_km: -1 }), CHECK);
});

test('vihars requires an existing sangh and a unique id', (t) => {
  const ctx = context(t);
  seedSangh(ctx.sqlite);

  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'vihars', {
        id: 'V-ORPHAN',
        sangh_id: 'SANGH-MISSING',
        title: 'Orphan vihar',
        start_city: 'Shrirampur',
        destination: 'Rahata',
        start_date: '2026-12-15',
        end_date: '2026-12-20',
      }),
    FOREIGN_KEY,
    'D1 enforces foreign keys: vihars.sangh_id must reference sanghs.id',
  );

  seedVihar(ctx.sqlite, { id: 'V-DUPLICATE' });
  assert.throws(() => seedVihar(ctx.sqlite, { id: 'V-DUPLICATE' }), UNIQUE);
});

test('notifications default to private and reject invalid is_public or blank text', (t) => {
  const ctx = context(t);
  const columns = columnsOf(ctx.sqlite, 'notifications');

  assert.equal(columns.is_public.notnull, 1);
  assert.equal(columns.is_public.dflt_value, '0');

  insertRow(ctx.sqlite, 'notifications', {
    id: 'NOTICE-DEFAULT',
    title: 'Draft',
    body: 'Draft body',
  });
  const row = ctx.sqlite.prepare('SELECT * FROM notifications WHERE id = ?').get('NOTICE-DEFAULT');
  assert.equal(row.is_public, 0, 'unpublished notifications must default to private');
  assert.equal(row.audience, 'All Users');
  assert.match(row.created_at, ISO_UTC);

  for (const value of [2, -1, 'yes']) {
    assert.throws(
      () =>
        insertRow(ctx.sqlite, 'notifications', {
          id: `NOTICE-BAD-${String(value)}`,
          title: 'Invalid visibility',
          body: 'Invalid visibility body',
          is_public: value,
        }),
      CHECK,
      `is_public must be 0 or 1 (got ${String(value)})`,
    );
  }

  assert.throws(
    () => insertRow(ctx.sqlite, 'notifications', { id: 'NOTICE-NO-TITLE', title: ' ', body: 'Body' }),
    CHECK,
  );
  assert.throws(
    () => insertRow(ctx.sqlite, 'notifications', { id: 'NOTICE-NO-BODY', title: 'Title', body: '' }),
    CHECK,
  );
  assert.throws(
    () => insertRow(ctx.sqlite, 'notifications', { id: 'NOTICE-NULL-BODY', title: 'Title', body: null }),
    NOT_NULL,
  );
});

test('users default to pending and enforce mobile, role, status and sevak id domains', (t) => {
  const ctx = context(t);

  insertRow(ctx.sqlite, 'users', {
    id: 'USER-MINIMAL',
    name: 'Test Sevak',
    mobile: '9876543210',
    city: 'Shrirampur',
  });
  const row = ctx.sqlite.prepare('SELECT * FROM users WHERE id = ?').get('USER-MINIMAL');
  assert.equal(row.status, 'pending', 'new users must not be trusted by default');
  assert.equal(row.role, 'vihar_sevak');
  assert.equal(row.state, 'Maharashtra');
  assert.equal(row.sevak_id, null);

  assert.throws(
    () => seedUser(ctx.sqlite, { id: 'USER-SHORT-MOBILE', mobile: '98765' }),
    CHECK,
    'mobile must be exactly 10 digits',
  );
  assert.throws(
    () => seedUser(ctx.sqlite, { id: 'USER-LONG-MOBILE', mobile: '98765432101' }),
    CHECK,
  );
  assert.throws(
    () => seedUser(ctx.sqlite, { id: 'USER-ALPHA-MOBILE', mobile: '98765abcde' }),
    CHECK,
  );
  assert.throws(
    () => seedUser(ctx.sqlite, { id: 'USER-DUP-MOBILE', mobile: '9876543210' }),
    UNIQUE,
    'mobile numbers are unique',
  );
  assert.throws(() => seedUser(ctx.sqlite, { id: 'USER-BAD-ROLE', role: 'admin' }), CHECK);
  assert.throws(() => seedUser(ctx.sqlite, { id: 'USER-BAD-STATUS', status: 'blocked' }), CHECK);
  assert.throws(() => seedUser(ctx.sqlite, { id: 'USER-BAD-SEVAK-ID', sevak_id: 'JVS-MH-1' }), CHECK);
  assert.throws(() => seedUser(ctx.sqlite, { id: 'USER-BLANK-NAME', name: '  ' }), CHECK);

  seedUser(ctx.sqlite, { id: 'USER-VALID-SEVAK-ID', mobile: '9000000042', sevak_id: 'JVS-MH-0042' });
});

test('attendance only accepts registered Sevaks, once per day, with 0/1 flags', (t) => {
  const ctx = context(t);
  seedUser(ctx.sqlite, { id: 'USER-ATT' });
  seedVihar(ctx.sqlite, { id: 'V-ATT' });

  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'attendance', {
        id: 'ATT-UNREGISTERED',
        vihar_id: 'V-ATT',
        user_id: 'USER-ATT',
        date: '2026-12-15',
      }),
    FOREIGN_KEY,
    'checking in requires a matching registrations row',
  );

  insertRow(ctx.sqlite, 'registrations', { id: 'REG-1', vihar_id: 'V-ATT', user_id: 'USER-ATT' });
  insertRow(ctx.sqlite, 'attendance', {
    id: 'ATT-1',
    vihar_id: 'V-ATT',
    user_id: 'USER-ATT',
    date: '2026-12-15',
    verified: 1,
    punctual: 1,
  });

  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'attendance', {
        id: 'ATT-DUPLICATE-DAY',
        vihar_id: 'V-ATT',
        user_id: 'USER-ATT',
        date: '2026-12-15',
      }),
    UNIQUE,
    'one check-in per Sevak per Vihar per day',
  );
  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'attendance', {
        id: 'ATT-BAD-FLAG',
        vihar_id: 'V-ATT',
        user_id: 'USER-ATT',
        date: '2026-12-16',
        verified: 2,
      }),
    CHECK,
  );
  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'attendance', {
        id: 'ATT-BAD-DATE',
        vihar_id: 'V-ATT',
        user_id: 'USER-ATT',
        date: '15/12/2026',
      }),
    CHECK,
  );
});

test('routes keep one segment per day and cascade when a vihar is deleted', (t) => {
  const ctx = context(t);
  seedVihar(ctx.sqlite, { id: 'V-ROUTE' });

  insertRow(ctx.sqlite, 'routes', {
    id: 1,
    vihar_id: 'V-ROUTE',
    day_number: 1,
    from_city: 'Shrirampur',
    to_city: 'Rahata',
    distance_km: 18,
  });

  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'routes', {
        id: 2,
        vihar_id: 'V-ROUTE',
        day_number: 1,
        from_city: 'Shrirampur',
        to_city: 'Rahata',
      }),
    UNIQUE,
    'day numbers are unique per vihar',
  );
  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'routes', {
        id: 3,
        vihar_id: 'V-ROUTE',
        day_number: 0,
        from_city: 'Shrirampur',
        to_city: 'Rahata',
      }),
    CHECK,
  );
  assert.throws(
    () =>
      insertRow(ctx.sqlite, 'routes', {
        id: 4,
        vihar_id: 'V-MISSING',
        day_number: 1,
        from_city: 'Shrirampur',
        to_city: 'Rahata',
      }),
    FOREIGN_KEY,
  );

  ctx.sqlite.prepare('DELETE FROM vihars WHERE id = ?').run('V-ROUTE');
  assert.equal(countRows(ctx.sqlite, 'routes'), 0, 'deleting a vihar must remove its route');
});
