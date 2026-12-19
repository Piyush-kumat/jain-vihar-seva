import { regions } from '../src/data/regions.mjs';
import { day, check, field, viharData } from '../backend/src/rules.mjs';
import { createServer } from 'node:http';
import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildSeedState } from '../src/data/seed.js';
import { canAdmin, ROLES } from '../src/theme.js';

const digest = key => createHash('sha256').update(key).digest('hex');
function trimId(value, message) {
  check(typeof value === 'string' && value.trim() && value.length <= 100, message);
  return value.trim();
}
function password(pin) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(pin, salt, 32).toString('hex') };
}
export function createApi(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, 'pilot.json');
  function save(db) {
    writeFileSync(file + '.tmp', JSON.stringify(db), { mode: 0o600, flush: true });
    renameSync(file + '.tmp', file);
  }
  if (!existsSync(file)) {
    const pin = String(randomInt(10000000, 100000000));
    const state = buildSeedState();
    const admin = state.users.find(u => u.role === ROLES.SUPER_ADMIN);
    writeFileSync(join(directory, 'admin.txt'), 'Mobile ' + admin.mobile + '\nPIN ' + pin + '\n', { mode: 0o600 });
    save({ state, credentials: { [admin.id]: password(pin) }, sessions: {}, meta: { cleanStartV1: true } });
  }
  const original = readFileSync(file, 'utf8');
  let db = JSON.parse(original);
  const { state } = db;
  for (const key of ['vihars', 'registrations', 'attendance', 'announcements', 'saints', 'auditLog']) {
    state[key] ??= [];
  }
  if (!db.meta?.cleanStartV1) {
    // Retire the old numbered fixtures without discarding real published trips.
    state.users = state.users.filter(u => Object.hasOwn(db.credentials, u.id));
    for (const [key, prefix] of [['vihars', 'VIHAR'], ['saints', 'SAINT'], ['announcements', 'ANN'], ['auditLog', 'AUD']]) {
      const fixture = new RegExp('^' + prefix + '[0-9]{3}$');
      state[key] = state[key].filter(row => !fixture.test(row.id));
    }
    state.sanghs = state.sanghs.filter(s => s.id === 'SANGH001' || state.vihars.some(v => v.sanghId === s.id));
    db.meta = { ...db.meta, cleanStartV1: true };
  }
  const users = new Set(state.users.map(u => u.id));
  const trips = new Map(state.vihars.map(v => [v.id, v]));
  for (const id of Object.keys(db.credentials)) if (!users.has(id)) delete db.credentials[id];
  const beforeSessionCleanup = JSON.stringify(db);
  for (const [key, session] of Object.entries(db.sessions)) {
    if (!users.has(session.userId) || session.expires <= Date.now()) delete db.sessions[key];
  }
  const afterSessionCleanup = JSON.stringify(db);
  const pair = row => JSON.stringify([row.viharId, row.userId]);
  const registered = new Set();
  state.registrations = state.registrations.filter(row => {
    if (!trips.has(row.viharId) || !users.has(row.userId) || registered.has(pair(row))) return false;
    registered.add(pair(row));
    return true;
  });
  for (const v of state.vihars) {
    const row = { userId: v.createdBy, viharId: v.id };
    if (v.approvalStatus === 'approved' && users.has(v.createdBy) && !registered.has(pair(row))) {
      state.registrations.push({ ...row, id: randomUUID(), createdAt: day() });
      registered.add(pair(row));
    }
  }
  const seen = new Set();
  const today = day();
  state.attendance = state.attendance.filter(row => {
    const trip = trips.get(row.viharId);
    const key = JSON.stringify([row.viharId, row.userId, row.date]);
    if (!registered.has(pair(row)) || seen.has(key) || !row.date ||
        row.date < trip.startDate || row.date > trip.endDate || row.date > today) return false;
    seen.add(key);
    return true;
  });
  const repaired = beforeSessionCleanup !== JSON.stringify(JSON.parse(original)) || afterSessionCleanup !== JSON.stringify(db);
  if (repaired) {
    // Preserve an exact private copy before changing historical records.
    writeFileSync(file + '.before-' + randomUUID(), original, { mode: 0o600, flag: 'wx', flush: true });
  }
  if (repaired || beforeSessionCleanup !== afterSessionCleanup) save(db);
  const attempts = new Map();
  const profiles = new Map(state.users.map(user => [user.id, user]));
  let revision = randomUUID();
  function commit(next) {
    save(next);
    db = next;
    revision = randomUUID();
  }
  function snapshot(user) {
    const { users, vihars, registrations, attendance, announcements, sanghs, saints } = db.state;
    const admin = canAdmin(user.role);
    const today = day();
    const approved = vihars.filter(v => v.approvalStatus === 'approved');
    const visible = new Set(approved.map(v => v.id));
    return { currentUserId: user.id, state: {
      users: users.filter(u => admin || u.status === 'approved').map(u => {
        if (admin || u.id === user.id) return u;
        const { id, name, city, role, status } = u;
        return { id, name, city, role, status };
      }),
      vihars: approved.map(v => ({ ...v,
        status: v.endDate < today ? 'completed' : v.startDate <= today ? 'active' : 'planned' })),
      registrations: registrations.filter(r => visible.has(r.viharId)),
      attendance: attendance.filter(a => visible.has(a.viharId)),
      announcements, saints, sanghs: sanghs.filter(s => s.status === 'approved'),
    }};
  }

  function handle(req, body, res) {
    const route = req.method + ' ' + req.url;
    const now = Date.now();
    const key = digest((req.headers.authorization || '').replace(/^Bearer /, ''));
    const session = db.sessions[key];
    const actor = session?.expires > now && profiles.get(session.userId);
    const auth = route === 'POST /login' || route === 'POST /signup';
    check(auth || actor?.status === 'approved', 'Please sign in again.', 401);
    if (route === 'GET /state') {
      const tag = '"' + revision + '-' + actor.id + '-' + day() + '"';
      res.setHeader('ETag', tag);
      if (req.headers['if-none-match'] === tag) {
        res.statusCode = 304;
        return;
      }
      return snapshot(actor);
    }
    // Copy only collections changed by this request. Publish after the atomic save.
    const state = { ...db.state };
    const next = { ...db, state };
    if (auth || route === 'POST /logout') next.sessions = { ...db.sessions };
    if (auth) {
      const { mobile, password: pin = body.pin } = body;
      check(typeof mobile === 'string' && /^\d{10}$/.test(mobile), 'Enter a 10-digit mobile number.');
      check(typeof pin === 'string' && pin.trim() && pin.length <= 128, 'Enter your password.');
      state.users = state.users.slice();
      const index = state.users.findIndex(u => u.mobile === mobile);
      let user = state.users[index];
      if (route === 'POST /signup') {
        check(pin.length >= 6, 'Use at least 6 characters.');
        check(regions.includes(body.state), 'Choose an Indian state or union territory.');
        check(!user, 'That number is already in use. Sign in instead.', 409);
        user = { id: randomUUID(), name: field(body.name, 'your name'), mobile, city: field(body.city, 'your city'),
          state: field(body.state, 'your state'), role: ROLES.SEVAK, status: 'approved', joinedAt: day() };
        state.users.push(user);
        next.credentials = { ...db.credentials, [user.id]: password(pin) };
      } else {
        const attemptsKey = req.socket.remoteAddress;
        const recent = (attempts.get(attemptsKey) || []).filter(t => t > now - 60000);
        check(recent.length < 10, 'Too many attempts. Wait one minute.', 429);
        attempts.set(attemptsKey, [...recent, now]);
        const stored = user && next.credentials[user.id];
        check(stored && user.status === 'approved' && timingSafeEqual(scryptSync(pin, stored.salt, 32), Buffer.from(stored.hash, 'hex')),
          'Check your mobile number and password.', 403);
        attempts.delete(attemptsKey);
        user = state.users[index] = { ...user };
      }
      user.lastSignIn = day();
      const token = randomBytes(32).toString('hex');
      for (const [id, entry] of Object.entries(next.sessions)) if (entry.expires <= now) delete next.sessions[id];
      next.sessions[digest(token)] = { userId: user.id, expires: now + 30 * 86400000 };
      commit(next);
      profiles.set(user.id, user);
      return { token, ...snapshot(user) };
    }
    let id;
    let updatedActor;
    if (route === 'POST /logout') {
      delete next.sessions[key];
    } else if (route === 'POST /profile') {
      const name = field(body.name, 'your name');
      const city = field(body.city, 'your city');
      check(typeof body.state === 'string' && regions.includes(body.state), 'Choose an Indian state or union territory.');
      check(typeof body.mobile === 'string' && /^\d{10}$/.test(body.mobile), 'Enter a 10-digit mobile number.');
      let nextPassword = null;
      if (body.newPassword !== undefined && body.newPassword !== null && body.newPassword !== '') {
        check(typeof body.newPassword === 'string' && body.newPassword.trim() &&
          body.newPassword.length >= 6 && body.newPassword.length <= 128, 'Use 6–128 characters.');
        nextPassword = body.newPassword;
      }
      const mobileChanged = body.mobile !== actor.mobile;
      const passwordChanged = nextPassword !== null;
      if (mobileChanged || passwordChanged) {
        check(typeof body.currentPassword === 'string' && body.currentPassword.length > 0 &&
          body.currentPassword.length <= 128, 'Enter your current password to save this change.');
        const attemptsKey = 'profile:' + actor.id;
        const recent = (attempts.get(attemptsKey) || []).filter(t => t > now - 60000);
        check(recent.length < 10, 'Too many attempts. Wait one minute.', 429);
        attempts.set(attemptsKey, [...recent, now]);
        const stored = db.credentials[actor.id];
        check(stored && timingSafeEqual(scryptSync(body.currentPassword, stored.salt, 32), Buffer.from(stored.hash, 'hex')),
          'Your current password is incorrect.', 403);
        attempts.delete(attemptsKey);
      }
      if (mobileChanged) {
        check(!state.users.some(u => u.id !== actor.id && u.mobile === body.mobile),
          'That mobile number is already used by another account.', 409);
      }
      updatedActor = { ...actor, name, city, state: body.state, mobile: body.mobile };
      state.users = state.users.map(u => u.id === actor.id ? updatedActor : u);
      if (passwordChanged) {
        next.credentials = { ...db.credentials, [actor.id]: password(nextPassword) };
        next.sessions = { ...db.sessions };
        for (const [sessKey, entry] of Object.entries(next.sessions)) {
          if (entry.userId === actor.id && sessKey !== key) delete next.sessions[sessKey];
        }
      }
      id = actor.id;
    } else if (route === 'POST /vihars' || route === 'POST /vihars/edit') {
      check(canAdmin(actor.role), 'Only admins can publish Vihars.', 403);
      const data = viharData(body, state.sanghs, route === 'POST /vihars/edit');
      const editing = route === 'POST /vihars/edit';
      if (editing) check(state.vihars.some(v => v.id === body.viharId && v.approvalStatus === 'approved'), 'Vihar not found.', 404);
      check(!state.vihars.some(v => (!editing || v.id !== body.viharId) && v.approvalStatus === 'approved' && v.title.trim().toLowerCase() === data.title.toLowerCase() && v.startDate === data.startDate && v.sanghId === data.sanghId),
        'A Vihar with this name and start date already exists for this Sangh.', 409);
      if (editing) {
        id = body.viharId;
        state.vihars = state.vihars.map(v => v.id === id ? { ...v, ...data } : v);
      } else {
        id = randomUUID();
        state.vihars = state.vihars.slice();
        state.registrations = state.registrations.slice();
        state.vihars.unshift({ ...data, id, approvalStatus: 'approved', createdBy: actor.id });
        // Publishing counts the admin as a participant from the start: they
        // appear in the roster and can check in without registering.
        state.registrations.push({ id: randomUUID(), userId: actor.id, viharId: id, createdAt: day() });
      }
    } else if (route === 'POST /vihars/delete') {
      check(actor.role === ROLES.SUPER_ADMIN, 'Only super admins can delete Vihars.', 403);
      check(typeof body.viharId === 'string' && body.viharId.length <= 100, 'Choose a Vihar.');
      id = body.viharId;
      check(state.vihars.some(v => v.id === id), 'This Vihar no longer exists.', 404);
      state.vihars = state.vihars.filter(v => v.id !== id);
      state.registrations = state.registrations.filter(r => r.viharId !== id);
      state.attendance = state.attendance.filter(a => a.viharId !== id);
    } else if (route === 'POST /attendance/admin') {
      check(canAdmin(actor.role), 'Only admins can manage attendance.', 403);
      const { viharId, userId, present } = body;
      check(typeof viharId === 'string' && viharId.trim() && viharId.length <= 100, 'Choose a Vihar.');
      check(typeof userId === 'string' && userId.trim() && userId.length <= 100, 'Choose a member.');
      check(typeof present === 'boolean', 'Choose whether the member is present.');
      const date = day();
      const v = state.vihars.find(v => v.id === viharId && v.approvalStatus === 'approved');
      check(v, 'Vihar not found.', 404);
      check(v.startDate <= date && v.endDate >= date, 'Attendance can only be marked during an active Vihar.');
      const member = state.users.find(u => u.id === userId && u.status === 'approved');
      check(member, 'Member not found.', 404);
      check(state.registrations.some(r => r.viharId === v.id && r.userId === member.id), 'This member is not registered for this Vihar.');
      const matches = a => a.viharId === v.id && a.userId === member.id && a.date === date;
      const existing = state.attendance.find(matches);
      if (present) {
        if (!existing) {
          const record = { id: randomUUID(), userId: member.id, viharId: v.id, date, verified: true };
          state.attendance = [record, ...state.attendance];
          id = record.id;
        } else {
          id = existing.id;
          if (!existing.verified) {
            state.attendance = state.attendance.slice();
            state.attendance[state.attendance.indexOf(existing)] = { ...existing, verified: true };
          }
        }
      } else {
        id = existing?.id ?? null;
        if (existing) state.attendance = state.attendance.filter(a => !matches(a));
      }
    } else if (route === 'POST /saints') {
      check(canAdmin(actor.role), 'Only admins can add saints.', 403);
      const name = field(body.name, 'the saint name', 150);
      const optional = (value, label, max = 150) => {
        if (value === undefined || value === null) return '';
        check(typeof value === 'string' && value.length <= max, 'Check ' + label + '.');
        return value.trim();
      };
      const saint = { id: randomUUID(), name,
        order: optional(body.order, 'the order'),
        city: optional(body.city, 'the city'),
        note: optional(body.note, 'the note', 500),
        status: 'approved' };
      state.saints = [...state.saints, saint];
      id = saint.id;
    } else if (route === 'POST /register/withdraw') {
      const viharId = trimId(body.viharId, 'Choose a Vihar.');
      const v = state.vihars.find(v => v.id === viharId && v.approvalStatus === 'approved' && v.status !== 'cancelled' && v.endDate >= day());
      check(v, 'This Vihar is no longer open.');
      check(v.createdBy !== actor.id, 'The organiser cannot withdraw from their own Vihar.');
      const matches = row => row.viharId === v.id && row.userId === actor.id;
      check(state.registrations.some(matches), 'You are not registered for this Vihar.', 404);
      check(!state.attendance.some(a => matches(a) && a.verified === true), 'You cannot withdraw after your attendance is verified.');
      state.attendance = state.attendance.filter(a => !matches(a));
      state.registrations = state.registrations.filter(r => !matches(r));
      id = v.id;
    } else if (route === 'POST /register/remove') {
      check(canAdmin(actor.role), 'Only admins can remove participants.', 403);
      const viharId = trimId(body.viharId, 'Choose a Vihar.');
      const targetId = trimId(body.userId, 'Choose a person.');
      const v = state.vihars.find(v => v.id === viharId && v.approvalStatus === 'approved' && v.status !== 'cancelled');
      check(v, 'Vihar not found.', 404);
      check(v.endDate >= day(), 'This Vihar is no longer open.');
      check(v.createdBy !== targetId, 'The organiser cannot be removed from their own Vihar.');
      const matches = row => row.viharId === v.id && row.userId === targetId;
      check(state.registrations.some(matches), 'This member is not registered for this Vihar.', 404);
      state.attendance = state.attendance.filter(a => !matches(a));
      state.registrations = state.registrations.filter(r => !matches(r));
      id = v.id;
    } else if (route === 'POST /register' || route === 'POST /attendance') {
      const v = state.vihars.find(v => v.id === body.viharId && v.approvalStatus === 'approved');
      const date = day();
      check(v && v.endDate >= date, 'This Vihar is no longer open.');
      const matches = row => row.userId === actor.id && row.viharId === v.id;
      const registered = state.registrations.some(matches);
      const record = { id: randomUUID(), userId: actor.id, viharId: v.id };
      if (route === 'POST /register') {
        check(!registered, 'You are already registered.', 409);
        state.registrations = state.registrations.slice();
        state.registrations.push({ ...record, createdAt: date });
      } else {
        check(registered && date >= v.startDate, 'Check in during a Vihar you have joined.');
        check(!state.attendance.some(a => matches(a) && a.date === date), 'Already checked in today.', 409);
        state.attendance = state.attendance.slice();
        state.attendance.unshift({ ...record, date, verified: false });
      }
    } else check(false, 'Unknown request.', 404);
    commit(next);
    if (updatedActor) profiles.set(updatedActor.id, updatedActor);
    return route === 'POST /logout' ? {} : { id, ...snapshot(updatedActor || actor) };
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
      res.end(JSON.stringify(handle(req, body, res)));
    } catch (err) {
      res.statusCode = err.status || (err instanceof SyntaxError ? 400 : 500);
      res.end(JSON.stringify({ error: err.status ? err.message : 'Could not process this request.' }));
    }
  });
}
