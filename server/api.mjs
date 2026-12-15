import { createServer } from 'node:http';
import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildSeedState } from '../src/data/seed.js';
import { canAdmin, ROLES } from '../src/theme.js';

const day = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const digest = key => createHash('sha256').update(key).digest('hex');
function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
function field(value, label, max = 100) {
  check(typeof value === 'string' && value.trim() && value.length <= max, 'Check ' + label + '.');
  return value.trim();
}
function password(pin) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(pin, salt, 32).toString('hex') };
}
function viharData(data, sanghs) {
  const { startDate, endDate, sanghId } = data;
  for (const date of [startDate, endDate]) {
    check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date, 'Enter valid dates in YYYY-MM-DD format.');
  }
  check(endDate >= startDate && endDate >= day(), 'The end date must be today or later and on or after the start date.');
  check(sanghs.some(s => s.id === sanghId && s.status === 'approved'), 'Choose a Sangh.');
  const title = field(data.title, 'the Vihar name', 150);
  const schedule = field(data.schedule, 'the meeting time and location', 1500);
  const routeNote = field(data.routeNote || 'See the assembly details above.', 'the route notes', 1500);
  const startCity = field(data.startCity, 'the starting city');
  check(Array.isArray(data.routeSegments) && data.routeSegments.length > 0 && data.routeSegments.length <= 100, 'Add a route.');
  let destination = startCity;
  let distanceKm = 0;
  const routeSegments = data.routeSegments.map((segment, index) => {
    const from = destination;
    const to = field(segment?.to, 'the destination for day ' + (index + 1));
    const km = Number(segment.km);
    check(Number.isFinite(km) && km > 0 && km <= 10000, 'Enter a positive distance for day ' + (index + 1) + '.');
    distanceKm += km;
    destination = to;
    return { day: index + 1, from, to, km };
  });
  check(routeSegments.length <= 1 + (Date.parse(endDate) - Date.parse(startDate)) / 86400000, 'The route has more days than the date range.');
  return { title, startDate, endDate, sanghId, schedule, routeNote, startCity, destination,
    distanceKm: Number(distanceKm.toFixed(2)), routeSegments };
}

export function createApi(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, 'pilot.json');
  function save(db) {
    writeFileSync(file + '.tmp', JSON.stringify(db), { mode: 0o600 });
    renameSync(file + '.tmp', file);
  }
  if (!existsSync(file)) {
    const pin = String(randomInt(10000000, 100000000));
    const state = buildSeedState();
    const admin = state.users.find(u => u.role === ROLES.SUPER_ADMIN);
    writeFileSync(join(directory, 'admin.txt'), 'Mobile ' + admin.mobile + '\nPIN ' + pin + '\n', { mode: 0o600 });
    save({ state, credentials: { [admin.id]: password(pin) }, sessions: {}, meta: { cleanStartV1: true } });
  }
  let db = JSON.parse(readFileSync(file, 'utf8'));
  // One-time clean start for pilot databases created from the old demo seed:
  // keep only accounts that really signed up (they hold credentials - the
  // admin and members who created their own account) and drop every mock
  // Vihar, saint, announcement, registration and attendance record. The
  // flag stops this from ever deleting records added afterwards.
  if (!db.meta?.cleanStartV1) {
    const keptIds = new Set(Object.keys(db.credentials || {}));
    db.state.users = db.state.users.filter(u => keptIds.has(u.id));
    for (const id of Object.keys(db.credentials || {})) if (!keptIds.has(id)) delete db.credentials[id];
    for (const [key, entry] of Object.entries(db.sessions || {})) if (!keptIds.has(entry.userId)) delete db.sessions[key];
    db.state.sanghs = buildSeedState().sanghs;
    db.state.vihars = [];
    db.state.registrations = [];
    db.state.attendance = [];
    db.state.announcements = [];
    db.state.saints = [];
    db.state.auditLog = [];
    db.meta = { ...db.meta, cleanStartV1: true };
    save(db);
  }
  // The admin who publishes a Vihar is its first participant. Backfill any
  // Vihar published before this rule existed so counts and clocks stay true.
  let backfilled = false;
  for (const v of db.state.vihars) {
    if (v.createdBy && db.state.users.some(u => u.id === v.createdBy) &&
        !db.state.registrations.some(r => r.viharId === v.id && r.userId === v.createdBy)) {
      db.state.registrations.push({ id: randomUUID(), userId: v.createdBy, viharId: v.id, createdAt: day() });
      backfilled = true;
    }
  }
  if (backfilled) save(db);
  const attempts = new Map();
  function snapshot(user) {
    const { users, vihars, registrations, attendance, announcements, sanghs, saints } = db.state;
    const admin = canAdmin(user.role);
    const today = day();
    return { currentUserId: user.id, state: {
      users: users.filter(u => admin || u.status === 'approved').map(u => {
        if (admin || u.id === user.id) return u;
        const { id, name, city, role, status } = u;
        return { id, name, city, role, status };
      }),
      vihars: vihars.filter(v => v.approvalStatus === 'approved').map(v => ({ ...v,
        status: v.endDate < today ? 'completed' : v.startDate <= today ? 'active' : 'planned' })),
      registrations, attendance, announcements, saints, sanghs: sanghs.filter(s => s.status === 'approved'),
    }};
  }

  function handle(req, body) {
    const route = req.method + ' ' + req.url;
    const now = Date.now();
    const key = digest((req.headers.authorization || '').replace(/^Bearer /, ''));
    const session = db.sessions[key];
    const actor = session?.expires > now && db.state.users.find(u => u.id === session.userId && u.status === 'approved');
    const auth = route === 'POST /login' || route === 'POST /signup';
    check(auth || actor, 'Please sign in again.', 401);
    if (route === 'GET /state') return snapshot(actor);
    const next = structuredClone(db);
    const state = next.state;
    if (auth) {
      const { mobile, pin } = body;
      check(typeof mobile === 'string' && /^\d{10}$/.test(mobile), 'Enter a 10-digit mobile number.');
      check(typeof pin === 'string' && /^\d{6,12}$/.test(pin), 'Use a PIN of 6 to 12 digits.');
      let user = state.users.find(u => u.mobile === mobile);
      if (route === 'POST /signup') {
        check(!user, 'That number is already in use. Sign in instead.', 409);
        user = { id: randomUUID(), name: field(body.name, 'your name'), mobile, city: field(body.city, 'your city'),
          state: field(body.state, 'your state'), role: ROLES.SEVAK, status: 'approved', joinedAt: day() };
        state.users.push(user);
        next.credentials[user.id] = password(pin);
      } else {
        const attemptsKey = req.socket.remoteAddress;
        const recent = (attempts.get(attemptsKey) || []).filter(t => t > now - 60000);
        check(recent.length < 10, 'Too many attempts. Wait one minute.', 429);
        attempts.set(attemptsKey, [...recent, now]);
        const stored = user && next.credentials[user.id];
        check(stored && user.status === 'approved' && timingSafeEqual(scryptSync(pin, stored.salt, 32), Buffer.from(stored.hash, 'hex')),
          'Check your mobile number and PIN.', 403);
        attempts.delete(attemptsKey);
      }
      user.lastSignIn = day();
      const token = randomBytes(32).toString('hex');
      for (const [id, entry] of Object.entries(next.sessions)) if (entry.expires <= now) delete next.sessions[id];
      next.sessions[digest(token)] = { userId: user.id, expires: now + 30 * 86400000 };
      save(next);
      db = next;
      return { token, ...snapshot(user) };
    }
    let id;
    if (route === 'POST /logout') {
      delete next.sessions[key];
    } else if (route === 'POST /vihars') {
      check(canAdmin(actor.role), 'Only admins can publish Vihars.', 403);
      const data = viharData(body, state.sanghs);
      check(!state.vihars.some(v => v.title === data.title && v.startDate === data.startDate && v.sanghId === data.sanghId),
        'A Vihar with this name and start date already exists for this Sangh.', 409);
      id = randomUUID();
      state.vihars.unshift({ ...data, id, approvalStatus: 'approved', createdBy: actor.id });
      // Publishing counts the admin as a participant from the start: they
      // appear in the roster and can check in without registering.
      state.registrations.push({ id: randomUUID(), userId: actor.id, viharId: id, createdAt: day() });
    } else if (route === 'POST /register' || route === 'POST /attendance') {
      const v = state.vihars.find(v => v.id === body.viharId && v.approvalStatus === 'approved');
      const date = day();
      check(v && v.endDate >= date, 'This Vihar is no longer open.');
      const matches = row => row.userId === actor.id && row.viharId === v.id;
      const registered = state.registrations.some(matches);
      const record = { id: randomUUID(), userId: actor.id, viharId: v.id };
      if (route === 'POST /register') {
        check(!registered, 'You are already registered.', 409);
        state.registrations.push({ ...record, createdAt: date });
      } else {
        check(registered && date >= v.startDate, 'Check in during a Vihar you have joined.');
        check(!state.attendance.some(a => matches(a) && a.date === date), 'Already checked in today.', 409);
        state.attendance.unshift({ ...record, date, verified: true });
      }
    } else check(false, 'Unknown request.', 404);
    save(next);
    db = next;
    return route === 'POST /logout' ? {} : { id, ...snapshot(actor) };
  }
  return createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    try {
      let raw = '';
      req.setEncoding('utf8');
      for await (const piece of req) {
        raw += piece;
        check(raw.length <= 64000, 'Request too large.', 413);
      }
      const body = JSON.parse(raw || '{}');
      check(body && typeof body === 'object', 'Invalid request.');
      res.end(JSON.stringify(handle(req, body)));
    } catch (err) {
      res.statusCode = err.status || (err instanceof SyntaxError ? 400 : 500);
      res.end(JSON.stringify({ error: err.status ? err.message : 'Could not process this request.' }));
    }
  });
}
