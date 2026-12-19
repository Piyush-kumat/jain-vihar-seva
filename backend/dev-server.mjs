// Local development server: the real Worker entrypoint, a real SQLite database
// and the real migrations, wrapped in plain Node HTTP. Use it instead of the
// deployed Worker while working on the app:
//
//   npm run dev:api          (this file, port 8099)
//   adb reverse tcp:8099 tcp:8099
//   EXPO_PUBLIC_VRHUB_API=http://127.0.0.1:8099 npm start
//
// The database file defaults to /tmp/vihar-hub-dev.db so a dev run never
// touches the pilot or production data. Delete the file to start over.
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import worker from './src/index.mjs';

const MIGRATIONS = readdirSync(new URL('./migrations/', import.meta.url))
  .filter(file => file.endsWith('.sql'))
  .sort()
  .map(file => file.slice(0, -4));
const file = process.env.VRHUB_DEV_DB || '/tmp/vihar-hub-dev.db';
const fresh = !existsSync(file);
const db = new DatabaseSync(file);
db.exec('CREATE TABLE IF NOT EXISTS applied_migrations (name TEXT PRIMARY KEY)');
for (const name of MIGRATIONS) {
  if (db.prepare('SELECT 1 FROM applied_migrations WHERE name=?').get(name)) continue;
  db.exec(readFileSync(new URL('./migrations/' + name + '.sql', import.meta.url), 'utf8'));
  db.prepare('INSERT INTO applied_migrations(name) VALUES(?)').run(name);
  console.log('applied', name);
}

const DB = {
  exec: sql => db.exec(sql),
  dump() {},
  prepare(query) {
    const stmt = db.prepare(query);
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      first: () => stmt.get(...args),
      run: () => stmt.run(...args),
      all: () => ({ results: stmt.all(...args), meta: { changes: 1 } }),
    };
  },
  batch(stmts) {
    db.exec('BEGIN');
    try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  },
};

const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET || 'dev-only-secret-'.padEnd(48, 'x');
const MAPS_STUB_URL = process.env.MAPS_STUB_URL;
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;
const port = Number(process.env.PORT || 8099);

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  try {
    const request = new Request('http://127.0.0.1:' + port + req.url, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const response = await worker.fetch(request, {
      DB,
      BETTER_AUTH_SECRET,
      MAPS_STUB_URL,
      GOOGLE_MAPS_API_KEY,
    });
    const headers = Object.fromEntries(response.headers);
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Dev server failed: ' + error.message }));
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Dev API on http://127.0.0.1:' + port + ' · DB ' + file + (fresh ? ' (new)' : ''));
  console.log('Sign up in the app, then make yourself an admin with:');
  console.log("  node --input-type=module -e \"import {DatabaseSync} from 'node:sqlite';new DatabaseSync('" + file + "').prepare(\\\"UPDATE users SET role='super_admin' WHERE mobile=?\\\").run('YOUR_MOBILE')\"");
  console.log('Dev secret: ' + (process.env.BETTER_AUTH_SECRET ? 'from env' : 'generated placeholder (fine for local only)') + ' ' + randomUUID().slice(0, 0));
});