// Synthetic-only tests: every file lives in a fresh temp directory and is
// removed afterwards. These tests never read the real pilot database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupPilot, parsePilotJson, restorePilot, validatePilotDb, validatePilotFile } from './backup.mjs';

const cliPath = fileURLToPath(new URL('./backup.mjs', import.meta.url));

function cred() {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync('synthetic-pin', salt, 32).toString('hex') };
}

function syntheticDb() {
  const sessionKey = createHash('sha256').update('synthetic-token').digest('hex');
  return {
    state: {
      users: [
        { id: 'USER001', name: 'Synthetic Admin', mobile: '9876500001', city: 'Pune',
          state: 'Maharashtra', role: 'Super Admin', status: 'approved', joinedAt: '2026-12-16' },
        { id: 'user-synthetic-1', name: 'Synthetic Member', mobile: '9876500002', city: 'Pune',
          state: 'Maharashtra', role: 'Vihar Sevak', status: 'approved', joinedAt: '2026-12-16' },
      ],
      sanghs: [
        { id: 'SANGH001', name: 'Synthetic Sangh', city: 'Pune', state: 'Maharashtra',
          coordinator: 'Office', status: 'approved' },
      ],
      saints: [],
      vihars: [
        { id: 'vihar-synthetic-1', title: 'Synthetic Vihar', startDate: '2026-12-16', endDate: '2026-12-17',
          sanghId: 'SANGH001', schedule: '6 am synthetic', routeNote: 'Synthetic only',
          startCity: 'Pune', destination: 'Synthetic Stop', distanceKm: 5,
          routeSegments: [{ day: 1, from: 'Pune', to: 'Synthetic Stop', km: 5 }],
          approvalStatus: 'approved', createdBy: 'USER001' },
      ],
      registrations: [
        { id: 'reg-synthetic-1', userId: 'user-synthetic-1', viharId: 'vihar-synthetic-1', createdAt: '2026-12-16' },
      ],
      attendance: [
        { id: 'att-synthetic-1', userId: 'user-synthetic-1', viharId: 'vihar-synthetic-1', date: '2026-12-16', verified: true },
      ],
      announcements: [
        { id: 'ann-synthetic-1', title: 'Synthetic', body: 'Synthetic only', createdBy: 'USER001' },
      ],
      auditLog: [],
      counters: { user: 3, vihar: 2, reg: 2, att: 2, ann: 2 },
    },
    credentials: { USER001: cred(), 'user-synthetic-1': cred() },
    sessions: { [sessionKey]: { userId: 'USER001', expires: Date.now() + 86400000 } },
    meta: { cleanStartV1: true },
  };
}

function tmpDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-backup-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeSynthetic(t, name = 'pilot.json', db = syntheticDb()) {
  const dir = tmpDir(t);
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify(db), { mode: 0o600 });
  return { dir, file, db };
}

const modeOf = file => statSync(file).mode & 0o777;

test('validatePilotDb accepts a synthetic pilot database and rejects broken shapes', () => {
  const db = syntheticDb();
  assert.doesNotThrow(() => validatePilotDb(structuredClone(db)));

  const rejects = [
    ['not an object', () => validatePilotDb([1, 2])],
    ['missing state arrays', db => { delete db.state.vihars; return db; }],
    ['duplicate user id', db => { db.state.users.push(db.state.users[0]); return db; }],
    ['duplicate mobile', db => { db.state.users[1].mobile = db.state.users[0].mobile; return db; }],
    ['bad mobile', db => { db.state.users[0].mobile = '123'; return db; }],
    ['credential for unknown user', db => { db.credentials.ghost = cred(); return db; }],
    ['bad credential hash', db => { db.credentials.USER001.hash = 'zz'; return db; }],
    ['session for unknown user', db => {
      const key = Object.keys(db.sessions)[0];
      db.sessions[key] = { userId: 'ghost', expires: 1 };
      return db;
    }],
    ['vihar referencing unknown sangh', db => { db.state.vihars[0].sanghId = 'NOSUCH'; return db; }],
    ['vihar with impossible date', db => { db.state.vihars[0].endDate = '2027-02-30'; return db; }],
    ['registration referencing unknown vihar', db => { db.state.registrations[0].viharId = 'nope'; return db; }],
    ['duplicate registration pair', db => {
      db.state.registrations.push({ id: 'reg-synthetic-2', userId: 'user-synthetic-1', viharId: 'vihar-synthetic-1' });
      return db;
    }],
    ['duplicate attendance same day', db => {
      db.state.attendance.push({ id: 'att-synthetic-2', userId: 'user-synthetic-1', viharId: 'vihar-synthetic-1', date: '2026-12-16' });
      return db;
    }],
  ];
  for (const [label, mutate] of rejects) {
    assert.throws(() => validatePilotDb(mutate(structuredClone(syntheticDb()))), Error, label);
  }
  assert.throws(() => parsePilotJson('{not json', 'test file'), /Invalid JSON/);
  assert.throws(() => parsePilotJson('[]'), /must be a JSON object/);
});

test('backup writes a private copy to a new destination and leaves the source untouched', t => {
  const { dir, file, db } = writeSynthetic(t);
  const sourceBefore = readFileSync(file);
  const destination = join(dir, 'backups', 'nested', 'pilot-backup.json');

  const result = backupPilot(file, destination);

  assert.equal(result.bytes, sourceBefore.length);
  assert.equal(result.sha256, createHash('sha256').update(sourceBefore).digest('hex'));
  assert.deepEqual(result.counts, {
    users: 2, sanghs: 1, saints: 0, vihars: 1, registrations: 1,
    attendance: 1, announcements: 1, credentials: 2, sessions: 1,
  });
  assert.deepEqual(readFileSync(destination), sourceBefore);
  assert.deepEqual(JSON.parse(readFileSync(destination, 'utf8')), db);
  assert.equal(modeOf(destination), 0o600);
  // Newly created destination directories are private too.
  assert.equal(modeOf(join(dir, 'backups')), 0o700);
  assert.equal(modeOf(join(dir, 'backups', 'nested')), 0o700);
  assert.deepEqual(readFileSync(file), sourceBefore);
});

test('backup and restore refuse every existing destination and keep its bytes', t => {
  const { dir, file } = writeSynthetic(t);
  const destination = join(dir, 'existing.json');
  writeFileSync(destination, 'sentinel-do-not-touch', { mode: 0o600 });

  assert.throws(() => backupPilot(file, destination), /Refusing to overwrite/);
  assert.throws(() => restorePilot(file, destination), /Refusing to overwrite/);
  assert.equal(readFileSync(destination, 'utf8'), 'sentinel-do-not-touch');

  // A directory as destination is refused too, and a second backup onto the
  // file the first backup created is refused.
  assert.throws(() => backupPilot(file, dir), /Refusing to overwrite/);
  const created = join(dir, 'created.json');
  backupPilot(file, created);
  const createdBefore = readFileSync(created);
  assert.throws(() => backupPilot(file, created), /Refusing to overwrite/);
  assert.deepEqual(readFileSync(created), createdBefore);
});

test('synthetic roundtrip: backup then restore to a new path reproduces the original', t => {
  const { dir, file, db } = writeSynthetic(t);
  const backup = join(dir, 'pilot-2026-12-16.json');
  const restored = join(dir, 'restored', 'pilot.json');

  backupPilot(file, backup);
  const result = restorePilot(backup, restored);

  assert.deepEqual(JSON.parse(readFileSync(restored, 'utf8')), db);
  assert.deepEqual(readFileSync(restored), readFileSync(file));
  assert.equal(result.sha256, createHash('sha256').update(readFileSync(file)).digest('hex'));
  assert.equal(modeOf(restored), 0o600);
  assert.deepEqual(validatePilotFile(restored).counts, result.counts);
});

test('invalid or missing sources fail before any destination is created', t => {
  const dir = tmpDir(t);
  const junk = join(dir, 'junk.json');
  writeFileSync(junk, '{"state": 42}', { mode: 0o600 });
  const notJson = join(dir, 'not-json.json');
  writeFileSync(notJson, 'hello', { mode: 0o600 });

  for (const [source, pattern] of [
    [junk, /state/],
    [notJson, /Invalid JSON/],
    [join(dir, 'absent.json'), /Cannot read source/],
  ]) {
    const destination = join(dir, 'should-not-exist.json');
    assert.throws(() => backupPilot(source, destination), pattern);
    assert.equal(existsSync(destination), false);
  }

  // Same source and destination is refused even before reading.
  assert.throws(() => backupPilot(junk, junk), /same file/);
});

test('CLI: help, validate, backup, restore, and overwrite refusal', t => {
  const { dir, file } = writeSynthetic(t);
  const run = args => spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });

  const help = run(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /backup/);
  assert.match(help.stdout, /restore/);

  assert.notEqual(run([]).status, 0);
  assert.notEqual(run(['backup', file]).status, 0);
  assert.notEqual(run(['frobnicate', file, join(dir, 'x.json')]).status, 0);

  const validated = run(['validate', file]);
  assert.equal(validated.status, 0, validated.stderr);
  assert.match(validated.stdout, /Valid pilot JSON/);
  assert.match(validated.stdout, /SHA-256: [0-9a-f]{64}/);
  // The CLI never prints record contents (names, mobiles, credentials).
  assert.doesNotMatch(validated.stdout, /98765|Synthetic|synthetic-token/);

  const backup = join(dir, 'cli-backup.json');
  const backedUp = run(['backup', file, backup]);
  assert.equal(backedUp.status, 0, backedUp.stderr);
  assert.match(backedUp.stdout, /Backup written to /);
  assert.equal(modeOf(backup), 0o600);

  const again = run(['backup', file, backup]);
  assert.notEqual(again.status, 0);
  assert.match(again.stderr, /Refusing to overwrite/);

  const restored = join(dir, 'cli-restored.json');
  const restoredRun = run(['restore', backup, restored]);
  assert.equal(restoredRun.status, 0, restoredRun.stderr);
  assert.deepEqual(readFileSync(restored), readFileSync(file));

  const badValidate = run(['validate', join(dir, 'absent.json')]);
  assert.notEqual(badValidate.status, 0);
});
