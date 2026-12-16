// Shared test setup for the JVS backend: real migrations, a D1 adapter over
// node:sqlite, schema-shaped fixtures, and a Worker invocation helper.
//
// Tests never mock the Worker or the SQL. Each test gets a fresh in-memory
// database built from backend/migrations/*.sql, so schema drift surfaces here
// instead of in production.
//
// Run from the repository root (jain-vihar-seva/):
//   node --test backend/test/*.test.mjs
//
// No third-party dependencies and no network access are required.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import worker from '../../src/index.mjs';
import { D1Database } from './d1.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

export const BACKEND_ROOT = resolve(HERE, '..', '..');
export const MIGRATIONS_DIR = join(BACKEND_ROOT, 'migrations');
export const WORKER_PATH = join(BACKEND_ROOT, 'src', 'index.mjs');

export const ORIGIN = 'https://jvs.test';
export const PUBLIC_PATH = '/api/public';

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

function assertIdentifier(name) {
  if (!IDENTIFIER.test(String(name))) {
    throw new Error(`Refusing to interpolate unsafe SQL identifier: ${String(name)}`);
  }
}

/** Sorted `*.sql` files in backend/migrations, failing loudly when missing. */
export function migrationFiles() {
  let entries;
  try {
    entries = readdirSync(MIGRATIONS_DIR);
  } catch (error) {
    throw new Error(
      `Unable to read backend migrations at ${MIGRATIONS_DIR}: ${error.message}. ` +
        'Backend tests need migrations/0001_initial.sql before they can run.',
    );
  }

  const files = entries.filter((name) => name.endsWith('.sql')).sort();
  if (files.length === 0) {
    throw new Error(
      `No .sql migrations found in ${MIGRATIONS_DIR}. Backend tests need the initial schema.`,
    );
  }
  return files;
}

/** Execute every migration file, in filename order, on a raw SQLite handle. */
export function applyMigrations(sqlite, files = migrationFiles()) {
  const applied = [];

  for (const file of files) {
    const path = join(MIGRATIONS_DIR, file);
    const sql = readFileSync(path, 'utf8');
    if (sql.trim() === '') {
      throw new Error(`Migration ${file} is empty`);
    }
    sqlite.exec(sql);
    applied.push(file);
  }

  return applied;
}

/**
 * Build an isolated Worker environment.
 *
 * @returns {{
 *   sqlite: DatabaseSync,
 *   db: D1Database,
 *   env: { DB: D1Database },
 *   migrations: string[],
 *   close: () => void,
 * }}
 */
export function createTestContext({ migrate = true } = {}) {
  // In-memory database, foreign keys on: the same defaults D1 applies.
  const sqlite = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  const migrations = migrate ? applyMigrations(sqlite) : [];
  const db = new D1Database(sqlite);

  return {
    sqlite,
    db,
    env: { DB: db },
    migrations,
    close() {
      sqlite.close();
    },
  };
}

/** PRAGMA table_info for a project table, as plain objects. */
export function tableColumns(sqlite, table) {
  assertIdentifier(table);
  return sqlite.prepare(`PRAGMA table_info(${table})`).all().map((row) => ({ ...row }));
}

/** TRUE when `table` exists in the migrated schema. */
export function tableExists(sqlite, table) {
  assertIdentifier(table);
  const row = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table);
  return Boolean(row);
}

export function countRows(sqlite, table) {
  assertIdentifier(table);
  return sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
}

/**
 * Insert a row, rejecting unknown columns instead of silently dropping them.
 * This keeps fixtures honest when the schema changes.
 */
export function insertRow(sqlite, table, row) {
  assertIdentifier(table);

  const columns = new Set(tableColumns(sqlite, table).map((column) => column.name));
  if (columns.size === 0) {
    throw new Error(`Table "${table}" does not exist in the migrated schema`);
  }

  const keys = Object.keys(row);
  if (keys.length === 0) {
    throw new Error(`insertRow("${table}") needs at least one column value`);
  }

  const unknown = keys.filter((key) => !columns.has(key));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown column(s) for ${table}: ${unknown.join(', ')}. ` +
        `Available columns: ${[...columns].join(', ')}`,
    );
  }

  const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
  return sqlite.prepare(sql).run(...keys.map((key) => row[key]));
}

// ---------------------------------------------------------------------------
// Fixtures. Defaults are deliberately valid so each test only states what it
// changes.
// ---------------------------------------------------------------------------

export function seedSangh(sqlite, overrides = {}) {
  const row = {
    id: 'SANGH-TEST',
    name: 'Shrirampur Jain Sangh',
    city: 'Shrirampur',
    state: 'Maharashtra',
    status: 'approved',
    ...overrides,
  };
  insertRow(sqlite, 'sanghs', row);
  return row;
}

/** Idempotently make sure a sangh row exists (vihars require one). */
export function ensureSangh(sqlite, id = 'SANGH-TEST') {
  const existing = sqlite.prepare('SELECT id FROM sanghs WHERE id = ?').get(id);
  if (existing) return existing.id;
  seedSangh(sqlite, { id, name: `Test Sangh ${id}` });
  return id;
}

export function seedUser(sqlite, overrides = {}) {
  const row = {
    id: 'USER-TEST',
    name: 'Test Coordinator',
    mobile: '9876543210',
    city: 'Shrirampur',
    state: 'Maharashtra',
    role: 'city_coordinator',
    status: 'approved',
    ...overrides,
  };
  insertRow(sqlite, 'users', row);
  return row;
}

/**
 * Insert a vihar. `schedule` and `route_note` carry sentinel text by default so
 * privacy tests can prove they never reach the public feed.
 */
export function seedVihar(sqlite, overrides = {}) {
  const row = {
    id: 'VIHAR-TEST',
    sangh_id: 'SANGH-TEST',
    title: 'Shrirampur to Rahata Vihar Seva',
    start_city: 'Shrirampur',
    destination: 'Rahata',
    start_date: '2026-12-15',
    end_date: '2026-12-20',
    status: 'active',
    approval_status: 'approved',
    distance_km: 18,
    schedule: 'PRIVATE-SCHEDULE-SENTINEL daily 6:00 AM at Sangh Bhavan',
    route_note: 'PRIVATE-ROUTE-NOTE-SENTINEL exact route shared with registered Sevaks only',
    ...overrides,
  };

  ensureSangh(sqlite, row.sangh_id);

  // The schema enforces "active/completed only once approved". Keep fixtures
  // valid unless the caller is explicitly testing that rule.
  const statusOverridden = Object.hasOwn(overrides, 'status');
  const approval = row.approval_status;
  if (
    !statusOverridden &&
    approval !== undefined &&
    approval !== 'approved' &&
    row.status !== 'planned' &&
    row.status !== 'cancelled'
  ) {
    row.status = 'planned';
  }

  insertRow(sqlite, 'vihars', row);
  return row;
}

/**
 * Insert a notification. `is_public` defaults to 1 here because public-feed
 * tests exist to prove the filter; the schema default (0) is asserted in
 * schema.test.mjs instead.
 */
export function seedNotification(sqlite, overrides = {}) {
  const row = {
    id: 'NOTICE-TEST',
    title: 'Shrirampur Vihar update',
    body: 'Assemble at Shrirampur Sangh Bhavan at 6:00 AM.',
    is_public: 1,
    ...overrides,
  };
  insertRow(sqlite, 'notifications', row);
  return row;
}

// ---------------------------------------------------------------------------
// Worker invocation
// ---------------------------------------------------------------------------

const executionContextStub = {
  waitUntil() {},
  passThroughOnException() {},
};

/**
 * Call the Worker exactly as Cloudflare would: a WHATWG Request, the env
 * bindings, and a third execution-context argument.
 *
 * @returns {Promise<{
 *   response: Response,
 *   status: number,
 *   headers: Headers,
 *   text: string,
 *   json: unknown,
 * }>}
 */
export async function callWorker(env, options = {}) {
  const { path = PUBLIC_PATH, method = 'GET', headers, body, origin = ORIGIN } = options;

  const url = new URL(path, origin);
  const init = { method };
  if (headers !== undefined) init.headers = headers;
  if (body !== undefined) init.body = body;

  const request = new Request(url, init);

  const handler = typeof worker === 'function' ? { fetch: worker } : worker;
  if (!handler || typeof handler.fetch !== 'function') {
    throw new Error(`Worker at ${WORKER_PATH} does not export a default fetch handler`);
  }

  const response = await handler.fetch(request, env, executionContextStub);
  const text = await response.text();

  let json = null;
  if (text.length > 0) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  return { response, status: response.status, headers: response.headers, text, json };
}

/** Shorthand for GET /api/public. */
export function publicFeed(env, options = {}) {
  return callWorker(env, { ...options, path: options.path ?? PUBLIC_PATH });
}
