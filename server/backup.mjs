// Operator backup/restore for the pilot JSON file (server/api.mjs stores it
// as { state, credentials, sessions, meta } in pilot.json).
//
// Safety rules:
//   - The destination must be a NEW file. An existing destination (file,
//     directory, or symlink) is never overwritten, truncated, or unlinked.
//   - The source is only read. It is validated before anything is written.
//   - The copy is published atomically: written to a private temp file in
//     the destination directory (mode 0600), verified by re-reading its
//     SHA-256, then hard-linked into place. link(2) fails instead of
//     overwriting if the destination appeared in the meantime. A failed
//     run leaves no destination file and no temp file behind.
//   - Missing destination directories are created with mode 0700. Existing
//     directories are left alone; the file itself is always 0600.
//   - No default locations: both paths are required arguments, so this
//     tool never touches a pilot database unless the operator names it.
//
// Usage:
//   node server/backup.mjs backup  <pilot.json>   <new-backup.json>
//   node server/backup.mjs restore <backup.json>  <new-pilot.json>
//   node server/backup.mjs validate <pilot.json>
//
// Only pilot.json is copied. The sibling admin.txt (initial admin PIN) is
// a separate private file and must be kept safe by the operator separately.
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync, closeSync, fchmodSync, fsyncSync, linkSync, lstatSync, mkdirSync,
  openSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MAX_PILOT_BYTES = 64 * 1024 * 1024;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class BackupError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BackupError';
  }
}

function fail(message) {
  throw new BackupError(message);
}

const isPlainObject = value =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function requireObject(value, label) {
  if (!isPlainObject(value)) fail(label + ' must be a JSON object.');
  return value;
}

function requireArray(value, label) {
  if (!Array.isArray(value)) fail(label + ' must be an array.');
  return value;
}

function requireString(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a non-empty string.');
  return value;
}

function isValidDate(value) {
  return typeof value === 'string' && DATE_RE.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

function collectIds(items, label) {
  const ids = new Set();
  for (const item of items) {
    requireObject(item, label + ' entry');
    requireString(item.id, label + ' id');
    if (ids.has(item.id)) fail('Duplicate ' + label + ' id "' + item.id + '".');
    ids.add(item.id);
  }
  return ids;
}

// Validates the shape api.mjs writes and reads back. Extra fields are
// allowed (forward compatibility); the fields the pilot depends on must
// have the right types and cross-references must resolve.
export function validatePilotDb(db) {
  requireObject(db, 'Pilot JSON');
  const state = requireObject(db.state, 'Pilot "state"');
  const credentials = requireObject(db.credentials, 'Pilot "credentials"');
  const sessions = requireObject(db.sessions, 'Pilot "sessions"');
  if (db.meta !== undefined) {
    requireObject(db.meta, 'Pilot "meta"');
    if (db.meta.cleanStartV1 !== undefined && typeof db.meta.cleanStartV1 !== 'boolean') {
      fail('Pilot "meta.cleanStartV1" must be a boolean.');
    }
  }

  const users = requireArray(state.users, 'Pilot "state.users"');
  const sanghs = requireArray(state.sanghs, 'Pilot "state.sanghs"');
  const saints = requireArray(state.saints, 'Pilot "state.saints"');
  const vihars = requireArray(state.vihars, 'Pilot "state.vihars"');
  const registrations = requireArray(state.registrations, 'Pilot "state.registrations"');
  const attendance = requireArray(state.attendance, 'Pilot "state.attendance"');
  const announcements = requireArray(state.announcements, 'Pilot "state.announcements"');
  if (state.auditLog !== undefined) requireArray(state.auditLog, 'Pilot "state.auditLog"');
  if (state.counters !== undefined) {
    requireObject(state.counters, 'Pilot "state.counters"');
    for (const value of Object.values(state.counters)) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        fail('Pilot "state.counters" values must be non-negative numbers.');
      }
    }
  }

  const userIds = collectIds(users, 'User');
  const mobiles = new Set();
  for (const user of users) {
    requireString(user.name, 'User "' + user.id + '" name');
    if (typeof user.mobile !== 'string' || !/^\d{10}$/.test(user.mobile)) {
      fail('User "' + user.id + '" must have a 10-digit mobile number.');
    }
    if (mobiles.has(user.mobile)) fail('Duplicate mobile number for user "' + user.id + '".');
    mobiles.add(user.mobile);
    requireString(user.city, 'User "' + user.id + '" city');
    requireString(user.state, 'User "' + user.id + '" state');
    requireString(user.role, 'User "' + user.id + '" role');
    requireString(user.status, 'User "' + user.id + '" status');
  }

  const sanghIds = collectIds(sanghs, 'Sangh');
  for (const sangh of sanghs) requireString(sangh.name, 'Sangh "' + sangh.id + '" name');

  collectIds(saints, 'Saint');
  for (const saint of saints) requireString(saint.name, 'Saint "' + saint.id + '" name');

  const viharIds = collectIds(vihars, 'Vihar');
  for (const vihar of vihars) {
    requireString(vihar.title, 'Vihar "' + vihar.id + '" title');
    if (typeof vihar.sanghId !== 'string' || !sanghIds.has(vihar.sanghId)) {
      fail('Vihar "' + vihar.id + '" references an unknown Sangh.');
    }
    if (!isValidDate(vihar.startDate) || !isValidDate(vihar.endDate) || vihar.endDate < vihar.startDate) {
      fail('Vihar "' + vihar.id + '" must have valid start/end dates (YYYY-MM-DD, end on or after start).');
    }
    if (vihar.createdBy !== undefined &&
        (typeof vihar.createdBy !== 'string' || !userIds.has(vihar.createdBy))) {
      fail('Vihar "' + vihar.id + '" references an unknown creator.');
    }
    if (vihar.distanceKm !== undefined &&
        (typeof vihar.distanceKm !== 'number' || !Number.isFinite(vihar.distanceKm) || vihar.distanceKm < 0)) {
      fail('Vihar "' + vihar.id + '" distanceKm must be a non-negative number.');
    }
    if (vihar.routeSegments !== undefined) {
      const segments = requireArray(vihar.routeSegments, 'Vihar "' + vihar.id + '" routeSegments');
      for (const segment of segments) {
        requireObject(segment, 'Vihar "' + vihar.id + '" route segment');
        requireString(segment.to, 'Vihar "' + vihar.id + '" route segment destination');
        if (typeof segment.km !== 'number' || !Number.isFinite(segment.km) || segment.km <= 0) {
          fail('Vihar "' + vihar.id + '" route segment km must be a positive number.');
        }
      }
    }
  }

  collectIds(registrations, 'Registration');
  const pairs = new Set();
  for (const reg of registrations) {
    if (!userIds.has(reg.userId)) fail('Registration "' + reg.id + '" references an unknown user.');
    if (!viharIds.has(reg.viharId)) fail('Registration "' + reg.id + '" references an unknown Vihar.');
    const key = reg.userId + '\0' + reg.viharId;
    if (pairs.has(key)) fail('Duplicate registration for user "' + reg.userId + '" and Vihar "' + reg.viharId + '".');
    pairs.add(key);
  }

  collectIds(attendance, 'Attendance');
  const checkins = new Set();
  for (const entry of attendance) {
    if (!userIds.has(entry.userId)) fail('Attendance "' + entry.id + '" references an unknown user.');
    if (!viharIds.has(entry.viharId)) fail('Attendance "' + entry.id + '" references an unknown Vihar.');
    if (!isValidDate(entry.date)) fail('Attendance "' + entry.id + '" must have a valid date (YYYY-MM-DD).');
    const key = entry.userId + '\0' + entry.viharId + '\0' + entry.date;
    if (checkins.has(key)) fail('Duplicate attendance for user "' + entry.userId + '" on ' + entry.date + '.');
    checkins.add(key);
  }

  requireArray(announcements, 'Pilot "state.announcements"');
  collectIds(announcements, 'Announcement');

  // Credentials are written only by api.mjs password(): a 16-byte random
  // salt and a 32-byte scrypt hash, both hex. Anything else is not a pilot
  // database this service could sign in against.
  for (const [userId, cred] of Object.entries(credentials)) {
    if (!userIds.has(userId)) fail('Credentials reference an unknown user "' + userId + '".');
    requireObject(cred, 'Credentials for user "' + userId + '"');
    if (typeof cred.salt !== 'string' || !/^[0-9a-f]{32}$/i.test(cred.salt)) {
      fail('Credentials for user "' + userId + '" have an invalid salt.');
    }
    if (typeof cred.hash !== 'string' || !/^[0-9a-f]{64}$/i.test(cred.hash)) {
      fail('Credentials for user "' + userId + '" have an invalid hash.');
    }
  }

  for (const [key, session] of Object.entries(sessions)) {
    if (!key) fail('Session keys must be non-empty.');
    requireObject(session, 'Session');
    if (!userIds.has(session.userId)) fail('A session references an unknown user.');
    if (typeof session.expires !== 'number' || !Number.isFinite(session.expires) || session.expires <= 0) {
      fail('A session has an invalid expiry.');
    }
  }

  return db;
}

export function parsePilotJson(text, label = 'Pilot JSON') {
  let db;
  try {
    db = JSON.parse(Buffer.isBuffer(text) ? text.toString('utf8') : text);
  } catch (err) {
    fail('Invalid JSON in ' + label + ': ' + err.message);
  }
  return validatePilotDb(db);
}

export function summarizePilotDb(db) {
  return {
    users: db.state.users.length,
    sanghs: db.state.sanghs.length,
    saints: db.state.saints.length,
    vihars: db.state.vihars.length,
    registrations: db.state.registrations.length,
    attendance: db.state.attendance.length,
    announcements: db.state.announcements.length,
    credentials: Object.keys(db.credentials).length,
    sessions: Object.keys(db.sessions).length,
  };
}

function describeCounts(counts) {
  return counts.users + ' users, ' + counts.sanghs + ' sanghs, ' + counts.vihars + ' vihars, ' +
    counts.registrations + ' registrations, ' + counts.attendance + ' attendance records, ' +
    counts.announcements + ' announcements';
}

function readPilotFile(sourcePath) {
  let stat;
  try {
    stat = statSync(sourcePath);
  } catch (err) {
    fail('Cannot read source file "' + sourcePath + '" (' + err.code + ': ' + err.message + ').');
  }
  if (!stat.isFile()) fail('Source is not a regular file: "' + sourcePath + '".');
  if (stat.size === 0) fail('Source file is empty: "' + sourcePath + '".');
  if (stat.size > MAX_PILOT_BYTES) {
    fail('Source file is too large (' + stat.size + ' bytes; limit ' + MAX_PILOT_BYTES + '): "' + sourcePath + '".');
  }
  let raw;
  try {
    raw = readFileSync(sourcePath);
  } catch (err) {
    fail('Cannot read source file "' + sourcePath + '" (' + err.code + ': ' + err.message + ').');
  }
  if (raw.length > MAX_PILOT_BYTES) fail('Source file is too large: "' + sourcePath + '".');
  const db = parsePilotJson(raw, '"' + sourcePath + '"');
  return { db, raw, bytes: raw.length, sha256: createHash('sha256').update(raw).digest('hex') };
}

export function validatePilotFile(sourcePath) {
  if (typeof sourcePath !== 'string' || !sourcePath) fail('A source file path is required.');
  const resolved = resolve(sourcePath);
  const { bytes, sha256, db } = readPilotFile(resolved);
  return { source: resolved, bytes, sha256, counts: summarizePilotDb(db) };
}

function assertDestinationAbsent(destination) {
  try {
    lstatSync(destination);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    fail('Cannot inspect destination "' + destination + '" (' + err.code + ': ' + err.message + ').');
  }
  fail('Refusing to overwrite existing destination: "' + destination + '". Choose a new destination path.');
}

function ensureParentDirectory(parent) {
  let stat = null;
  try {
    stat = statSync(parent);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      fail('Cannot inspect destination directory "' + parent + '" (' + err.code + ': ' + err.message + ').');
    }
  }
  if (stat) {
    if (!stat.isDirectory()) fail('Destination directory is not a directory: "' + parent + '".');
    return;
  }
  try {
    mkdirSync(parent, { recursive: true, mode: 0o700 });
    chmodSync(parent, 0o700);
  } catch (err) {
    fail('Cannot create destination directory "' + parent + '" (' + err.code + ': ' + err.message + ').');
  }
}

function fsyncDirectory(dir) {
  let fd;
  try {
    fd = openSync(dir, 'r');
    fsyncSync(fd);
  } catch {
    // Directory fsync is unsupported on some filesystems (e.g. macOS may
    // reject it); the file itself was already fsynced before publishing.
  } finally {
    if (fd !== undefined) { try { closeSync(fd); } catch { /* already closed */ } }
  }
}

function copyValidatedPilot(sourcePath, destinationPath, action) {
  if (typeof sourcePath !== 'string' || !sourcePath) fail('A source file path is required.');
  if (typeof destinationPath !== 'string' || !destinationPath) fail('A destination file path is required.');
  const source = resolve(sourcePath);
  const destination = resolve(destinationPath);
  if (source === destination) {
    fail('Source and destination are the same file: "' + source + '". Choose a new destination path.');
  }

  const parent = dirname(destination);
  assertDestinationAbsent(destination);
  ensureParentDirectory(parent);
  assertDestinationAbsent(destination);
  // Catch aliases through symlinked directories as well as identical paths.
  try {
    if (realpathSync(source) === join(realpathSync(parent), basename(destination))) {
      fail('Source and destination are the same file: "' + source + '". Choose a new destination path.');
    }
  } catch (err) {
    if (err instanceof BackupError) throw err;
    // Source does not exist yet: readPilotFile below reports that clearly.
  }

  // Validate the source fully before creating anything at the destination.
  const { db, raw, bytes, sha256 } = readPilotFile(source);

  const tempPath = join(parent,
    '.' + basename(destination) + '.tmp-' + process.pid + '-' + randomBytes(8).toString('hex'));
  let tempCreated = false;
  let fd;
  try {
    fd = openSync(tempPath, 'wx', 0o600);
    tempCreated = true;
    fchmodSync(fd, 0o600);
    writeFileSync(fd, raw);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;

    const written = readFileSync(tempPath);
    if (createHash('sha256').update(written).digest('hex') !== sha256) {
      fail('Written copy failed verification; destination was not created.');
    }

    try {
      linkSync(tempPath, destination);
    } catch (err) {
      if (err.code === 'EEXIST') {
        fail('Refusing to overwrite existing destination: "' + destination + '". Choose a new destination path.');
      }
      fail('Cannot create destination "' + destination + '" (' + err.code + ': ' + err.message + ').');
    }
    tempCreated = false;
    try { unlinkSync(tempPath); } catch { /* destination is complete; stray temp is private */ }
    try {
      const mode = statSync(destination).mode & 0o777;
      if (mode !== 0o600) chmodSync(destination, 0o600);
    } catch { /* file was just created 0600 via the temp file */ }
    fsyncDirectory(parent);
  } catch (err) {
    if (fd !== undefined) { try { closeSync(fd); } catch { /* ignore */ } }
    if (tempCreated) { try { unlinkSync(tempPath); } catch { /* ignore */ } }
    if (err instanceof BackupError) throw err;
    fail(action + ' failed: ' + err.message);
  }

  return { source, destination, bytes, sha256, counts: summarizePilotDb(db) };
}

export function backupPilot(sourcePath, destinationPath) {
  return copyValidatedPilot(sourcePath, destinationPath, 'Backup');
}

export function restorePilot(sourcePath, destinationPath) {
  return copyValidatedPilot(sourcePath, destinationPath, 'Restore');
}

export const USAGE = [
  'Vihar Hub pilot backup/restore (pilot.json only; admin.txt is NOT copied)',
  '',
  'Usage:',
  '  node server/backup.mjs backup  <pilot.json>   <new-backup.json>',
  '  node server/backup.mjs restore <backup.json>  <new-pilot.json>',
  '  node server/backup.mjs validate <pilot.json>',
  '',
  'Rules:',
  '  - Both paths are required; there is no default pilot location.',
  '  - The destination must be a new file. Existing files are never overwritten.',
  '  - The source is validated before copying and is never modified.',
  '  - The destination file is created with owner-only permissions (0600).',
  '  - For restore: stop the API, move the live pilot.json aside yourself,',
  '    restore to a new path, check it, then move it into place yourself.',
].join('\n');

function printResult(label, result) {
  console.log(label + ' written to ' + result.destination);
  console.log('Source: ' + result.source);
  console.log('Size: ' + result.bytes + ' bytes');
  console.log('SHA-256: ' + result.sha256);
  console.log('Contents: ' + describeCounts(result.counts));
  console.log('Permissions: 0600 (owner read/write only)');
}

export function main(argv = process.argv.slice(2)) {
  const [command, ...args] = argv;
  if (command === '--help' || command === '-h' || command === 'help') {
    if (args.length === 0) {
      console.log(USAGE);
      return 0;
    }
  }
  try {
    if (command === 'backup' && args.length === 2) {
      printResult('Backup', backupPilot(args[0], args[1]));
      return 0;
    }
    if (command === 'restore' && args.length === 2) {
      printResult('Restored pilot file', restorePilot(args[0], args[1]));
      return 0;
    }
    if (command === 'validate' && args.length === 1) {
      const result = validatePilotFile(args[0]);
      console.log('Valid pilot JSON: ' + result.source);
      console.log('Size: ' + result.bytes + ' bytes');
      console.log('SHA-256: ' + result.sha256);
      console.log('Contents: ' + describeCounts(result.counts));
      return 0;
    }
  } catch (err) {
    console.error('Error: ' + err.message);
    return 1;
  }
  console.error(USAGE);
  return 2;
}

const isMain = process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  process.exitCode = main();
}
