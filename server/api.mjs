import { matchesStartCity } from '../src/data/cities.mjs';
import { regionSet } from '../src/data/regions.mjs';
import { day, check, field, viharData } from '../backend/src/rules.mjs';
import { matchesIfNoneMatch } from '../backend/src/db.mjs';
import {
  ASSET_LINKS,
  parseImageDataUrl,
  renderNotFoundViharHtml,
  renderPublicViharHtml,
  validateSaintCategory,
  saintProfileFields,
} from '../backend/src/community-shared.mjs';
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
  let repaired = false;
  let sessionsChanged = false;
  for (const key of ['vihars', 'registrations', 'attendance', 'announcements', 'saints', 'auditLog']) {
    if (state[key] === undefined || state[key] === null) {
      state[key] = [];
      repaired = true;
    }
  }
  if (!db.meta?.cleanStartV1) {
    // Retire the old numbered fixtures without discarding real published trips.
    state.users = state.users.filter(u => Object.hasOwn(db.credentials, u.id));
    for (const [key, prefix] of [['vihars', 'VIHAR'], ['saints', 'SAINT'], ['announcements', 'ANN'], ['auditLog', 'AUD']]) {
      const fixture = new RegExp('^' + prefix + '[0-9]{3}$');
      state[key] = state[key].filter(row => !fixture.test(row.id));
    }
    const usedSanghs = new Set(state.vihars.map(v => v.sanghId));
    state.sanghs = state.sanghs.filter(s => s.id === 'SANGH001' || usedSanghs.has(s.id));
    db.meta = { ...db.meta, cleanStartV1: true };
    repaired = true;
  }
  const users = new Map(state.users.map(u => [u.id, u]));
  const trips = new Map(state.vihars.map(v => [v.id, v]));
  for (const id of Object.keys(db.credentials)) {
    if (!users.has(id)) {
      delete db.credentials[id];
      repaired = true;
    }
  }
  const startupNow = Date.now();
  for (const [key, session] of Object.entries(db.sessions)) {
    if (!users.has(session.userId) || session.expires <= startupNow) {
      delete db.sessions[key];
      sessionsChanged = true;
    }
  }
  const pairKey = (viharId, userId) => viharId + '\0' + userId;
  const registered = new Set();
  const nextRegistrations = [];
  for (const row of state.registrations) {
    const key = pairKey(row.viharId, row.userId);
    if (!trips.has(row.viharId) || !users.has(row.userId) || registered.has(key)) {
      repaired = true;
      continue;
    }
    registered.add(key);
    nextRegistrations.push(row);
  }
  state.registrations = nextRegistrations;
  const today = day();
  for (const v of state.vihars) {
    if (v.approvalStatus === 'approved' && matchesStartCity(users.get(v.createdBy)?.city, v.startCity)) {
      const key = pairKey(v.id, v.createdBy);
      if (!registered.has(key)) {
        state.registrations.push({ userId: v.createdBy, viharId: v.id, id: randomUUID(), createdAt: today });
        registered.add(key);
        repaired = true;
      }
    }
  }
  const seen = new Set();
  const nextAttendance = [];
  for (const row of state.attendance) {
    const trip = trips.get(row.viharId);
    const pk = pairKey(row.viharId, row.userId);
    const key = pk + '\0' + row.date;
    if (!registered.has(pk) || seen.has(key) || !row.date ||
        row.date < trip.startDate || row.date > trip.endDate || row.date > today) {
      repaired = true;
      continue;
    }
    seen.add(key);
    nextAttendance.push(row);
  }
  state.attendance = nextAttendance;
  if (repaired) {
    // Preserve an exact private copy before changing historical records.
    writeFileSync(file + '.before-' + randomUUID(), original, { mode: 0o600, flag: 'wx', flush: true });
  }
  if (repaired || sessionsChanged) save(db);
  const attempts = new Map();
  const profiles = new Map();
  const byMobile = new Map();
  for (const user of state.users) {
    profiles.set(user.id, user);
    if (user.mobile) byMobile.set(user.mobile, user);
  }
  let revision = randomUUID();
  let baseSnapshot = null;
  let baseSnapshotRev = null;
  let baseSnapshotDay = null;
  function commit(next) {
    save(next);
    db = next;
    revision = randomUUID();
  }
  function recordAttempt(attemptsKey, now) {
    const cutoff = now - 60000;
    if (attempts.size > 1000) {
      for (const [k, list] of attempts) {
        if (!list.some(t => t > cutoff)) attempts.delete(k);
      }
    }
    const recent = (attempts.get(attemptsKey) || []).filter(t => t > cutoff);
    check(recent.length < 10, 'Too many attempts. Wait one minute.', 429);
    attempts.set(attemptsKey, [...recent, now]);
  }
  function getBaseSnapshot(todayStr) {
    if (baseSnapshot && baseSnapshotRev === revision && baseSnapshotDay === todayStr) {
      return baseSnapshot;
    }
    const { users, vihars, registrations, attendance, announcements, sanghs, saints } = db.state;
    const userPhotos = db.userPhotos || {};
    const saintPhotos = db.saintPhotos || {};
    const approvedUserIds = new Set();
    const allUsers = [];
    const approvedPublicUsers = [];
    for (const u of users) {
      const enriched = { ...u, avatarVersion: userPhotos[u.id]?.uploadedAt || null };
      allUsers.push(enriched);
      if (u.status === 'approved') {
        approvedUserIds.add(u.id);
        const { id, name, city, mobile, role, status, avatarVersion } = enriched;
        approvedPublicUsers.push({ id, name, city, mobile, role, status, avatarVersion });
      }
    }
    const regByVihar = new Map();
    for (const r of registrations) {
      if (!approvedUserIds.has(r.userId)) continue;
      let list = regByVihar.get(r.viharId);
      if (!list) {
        list = [];
        regByVihar.set(r.viharId, list);
      }
      list.push(r.userId);
    }
    const presentByVihar = new Map();
    for (const a of attendance) {
      if (a.verified !== true || !approvedUserIds.has(a.userId)) continue;
      let set = presentByVihar.get(a.viharId);
      if (!set) {
        set = new Set();
        presentByVihar.set(a.viharId, set);
      }
      set.add(a.userId);
    }
    const approvedVihars = [];
    const visible = new Set();
    for (const v of vihars) {
      if (v.approvalStatus === 'approved' && v.status !== 'cancelled') {
        visible.add(v.id);
        const completedAt = v.completedAt || null;
        const computedStatus =
          v.status === 'completed' || completedAt
            ? 'completed'
            : v.endDate < todayStr
              ? 'completed'
              : v.startDate <= todayStr
                ? 'active'
                : 'planned';
        approvedVihars.push({
          ...v,
          status: computedStatus,
          completedAt,
          completedBy: v.completedBy || null,
          registeredUserIds: regByVihar.get(v.id) || [],
          presentUserIds: Array.from(presentByVihar.get(v.id) || []),
        });
      }
    }
    const enrichedSaints = saints.map(s => ({
      ...s,
      category: s.category || 'sadhu',
      photoVersion: saintPhotos[s.id]?.uploadedAt || null,
    }));
    baseSnapshot = {
      allUsers,
      approvedPublicUsers,
      vihars: approvedVihars,
      registrations: registrations.filter(r => visible.has(r.viharId)),
      attendance: attendance.filter(a => visible.has(a.viharId)),
      announcements,
      saints: enrichedSaints,
      sanghs: sanghs.filter(s => s.status === 'approved'),
    };
    baseSnapshotRev = revision;
    baseSnapshotDay = todayStr;
    return baseSnapshot;
  }
  function snapshot(user, todayStr = day()) {
    const base = getBaseSnapshot(todayStr);
    const admin = canAdmin(user.role);
    const selfWithAvatar = {
      ...user,
      avatarVersion: (db.userPhotos || {})[user.id]?.uploadedAt || null,
    };
    return { currentUserId: user.id, state: {
      users: admin ? base.allUsers : base.approvedPublicUsers.map(u => (u.id === user.id ? selfWithAvatar : u)),
      vihars: base.vihars,
      registrations: base.registrations,
      attendance: base.attendance,
      announcements: base.announcements,
      saints: base.saints,
      sanghs: base.sanghs,
    }};
  }

  function servePilotPhoto(photo, notFoundMsg, url, req, res) {
    check(photo && photo.base64, notFoundMsg, 404);
    const cacheControl = url.searchParams.get('v')
      ? 'private, max-age=604800, immutable'
      : 'private, no-cache';
    const etag = '"' + photo.uploadedAt + '"';
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('ETag', etag);
    res.setHeader('Vary', 'Authorization');
    if (matchesIfNoneMatch(req.headers['if-none-match'], etag)) {
      res.statusCode = 304;
      return { __raw: true, body: null };
    }
    const buf = Buffer.from(photo.base64, 'base64');
    check(buf.length > 0, notFoundMsg, 404);
    res.setHeader('Content-Type', photo.mime);
    res.setHeader('Content-Disposition', 'inline');
    return { __raw: true, body: buf };
  }

  function handle(req, url, body, res) {
    const pathname = url.pathname;
    const route = req.method + ' ' + pathname;

    // Public routes (no authentication required)
    if (route === 'GET /.well-known/assetlinks.json') {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return ASSET_LINKS;
    }
    const publicViharMatch = req.method === 'GET' ? /^\/v\/([^/]+)$/.exec(pathname) : null;
    if (publicViharMatch) {
      let viharId = '';
      try {
        viharId = decodeURIComponent(publicViharMatch[1]).trim();
      } catch {
        viharId = '';
      }
      const todayStr = day();
      const v =
        viharId && viharId.length <= 100
          ? db.state.vihars.find(
              row => row.id === viharId && row.approvalStatus === 'approved' && row.status !== 'cancelled',
            )
          : null;
      if (!v) {
        res.statusCode = 404;
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return { __raw: true, body: renderNotFoundViharHtml() };
      }
      const completedAt = v.completedAt || null;
      const computedStatus =
        v.status === 'completed' || completedAt
          ? 'completed'
          : v.endDate < todayStr
            ? 'completed'
            : v.startDate <= todayStr
              ? 'active'
              : 'planned';
      const sangh = db.state.sanghs.find(s => s.id === v.sanghId);
      const summary = {
        id: v.id,
        title: v.title,
        startCity: v.startCity,
        destination: v.destination,
        startDate: v.startDate,
        endDate: v.endDate,
        distanceKm: v.distanceKm,
        sadhuName: v.sadhuName || '',
        sadhuCount: v.sadhuCount ?? null,
        sadhviName: v.sadhviName || '',
        sadhviCount: v.sadhviCount ?? null,
        startSlot: v.startSlot || '',
        status: computedStatus,
        completedAt,
        sanghName: sangh?.name || '',
      };
      const proto = req.headers['x-forwarded-proto'] || 'http';
      const origin = req.headers.host ? `${proto}://${req.headers.host}` : 'http://127.0.0.1';
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return { __raw: true, body: renderPublicViharHtml(summary, origin) };
    }

    const now = Date.now();
    const key = digest((req.headers.authorization || '').replace(/^Bearer /i, ''));
    const session = db.sessions[key];
    const actor = session?.expires > now && profiles.get(session.userId);
    const auth = route === 'POST /login' || route === 'POST /signup';
    check(auth || actor?.status === 'approved', 'Please sign in again.', 401);
    if (route === 'GET /state') {
      const todayStr = day();
      const tag = '"' + revision + '-' + actor.id + '-' + todayStr + '"';
      res.setHeader('ETag', tag);
      if (matchesIfNoneMatch(req.headers['if-none-match'], tag)) {
        res.statusCode = 304;
        return;
      }
      return snapshot(actor, todayStr);
    }
    if (route === 'GET /me/photo') {
      return servePilotPhoto((db.userPhotos || {})[actor.id], 'No profile photo.', url, req, res);
    }
    const memberPhotoMatch = req.method === 'GET' ? /^\/members\/([^/]+)\/photo$/.exec(pathname) : null;
    if (memberPhotoMatch) {
      let memberId = '';
      try {
        memberId = decodeURIComponent(memberPhotoMatch[1]);
      } catch {
        check(false, 'Choose a member.');
      }
      memberId = trimId(memberId, 'Choose a member.');
      return servePilotPhoto((db.userPhotos || {})[memberId], 'No profile photo.', url, req, res);
    }
    const saintPhotoMatch = req.method === 'GET' ? /^\/saints\/([^/]+)\/photo$/.exec(pathname) : null;
    if (saintPhotoMatch) {
      let saintId = '';
      try {
        saintId = decodeURIComponent(saintPhotoMatch[1]);
      } catch {
        check(false, 'Choose a saint.');
      }
      saintId = trimId(saintId, 'Choose a saint.');
      return servePilotPhoto((db.saintPhotos || {})[saintId], 'No photo for this saint.', url, req, res);
    }
    // Copy only collections changed by this request. Publish after the atomic save.
    const state = { ...db.state };
    const next = { ...db, state };
    if (auth || route === 'POST /logout') next.sessions = { ...db.sessions };
    if (auth) {
      const { mobile, password: pin = body.pin } = body;
      check(typeof mobile === 'string' && /^\d{10}$/.test(mobile), 'Enter a 10-digit mobile number.');
      check(typeof pin === 'string' && pin.trim() && pin.length <= 128, 'Enter your password.');
      let user = byMobile.get(mobile);
      const todayStr = day();
      if (route === 'POST /signup') {
        check(pin.length >= 6, 'Use at least 6 characters.');
        check(regionSet.has(body.state), 'Choose an Indian state or union territory.');
        check(!user, 'That number is already in use. Sign in instead.', 409);
        user = { id: randomUUID(), name: field(body.name, 'your name'), mobile, city: field(body.city, 'your city'),
          state: field(body.state, 'your state'), role: ROLES.SEVAK, status: 'approved', joinedAt: todayStr, lastSignIn: todayStr };
        state.users = db.state.users.slice();
        state.users.push(user);
        next.credentials = { ...db.credentials, [user.id]: password(pin) };
      } else {
        const attemptsKey = req.socket.remoteAddress;
        recordAttempt(attemptsKey, now);
        const stored = user && db.credentials[user.id];
        check(stored && user.status === 'approved' && timingSafeEqual(scryptSync(pin, stored.salt, 32), Buffer.from(stored.hash, 'hex')),
          'Check your mobile number and password.', 403);
        attempts.delete(attemptsKey);
        state.users = db.state.users.slice();
        const index = state.users.indexOf(user);
        user = { ...user, lastSignIn: todayStr };
        state.users[index >= 0 ? index : state.users.findIndex(u => u.id === user.id)] = user;
      }
      const token = randomBytes(32).toString('hex');
      for (const [id, entry] of Object.entries(next.sessions)) if (entry.expires <= now) delete next.sessions[id];
      next.sessions[digest(token)] = { userId: user.id, expires: now + 30 * 86400000 };
      commit(next);
      profiles.set(user.id, user);
      byMobile.set(user.mobile, user);
      return { token, ...snapshot(user, todayStr) };
    }
    let id;
    let updatedActor;
    let promotedMember;
    if (route === 'POST /logout') {
      delete next.sessions[key];
    } else if (route === 'POST /members/promote') {
      check(actor.role === ROLES.SUPER_ADMIN, 'Only super admins can add admins.', 403);
      id = trimId(body.userId, 'Choose an eligible member.');
      const member = profiles.get(id);
      check(member?.status === 'approved' && !canAdmin(member.role), 'Choose an eligible member.', 409);
      promotedMember = { ...member, role: ROLES.STATE_ADMIN };
      state.users = state.users.map(user => user.id === id ? promotedMember : user);
      state.auditLog = [...state.auditLog, {
        id: randomUUID(), actorId: actor.id, action: 'grant_state_admin', entityType: 'user',
        entityId: id, details: member.role, createdAt: new Date().toISOString(),
      }];
    } else if (route === 'POST /profile') {
      const name = field(body.name, 'your name');
      const city = field(body.city, 'your city');
      check(typeof body.state === 'string' && regionSet.has(body.state), 'Choose an Indian state or union territory.');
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
        recordAttempt(attemptsKey, now);
        const stored = db.credentials[actor.id];
        check(stored && timingSafeEqual(scryptSync(body.currentPassword, stored.salt, 32), Buffer.from(stored.hash, 'hex')),
          'Your current password is incorrect.', 403);
        attempts.delete(attemptsKey);
      }
      if (mobileChanged) {
        const owner = byMobile.get(body.mobile);
        check(!owner || owner.id === actor.id,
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
    } else if (route === 'POST /me/photo' || route === 'PUT /me/photo') {
      const { mime, bytes } = parseImageDataUrl(body.dataUrl, 512_000, 256);
      next.userPhotos = {
        ...(db.userPhotos || {}),
        [actor.id]: {
          mime,
          base64: Buffer.from(bytes).toString('base64'),
          uploadedAt: new Date().toISOString(),
        },
      };
      id = actor.id;
    } else if (route === 'POST /me/photo/remove' || route === 'DELETE /me/photo') {
      next.userPhotos = { ...(db.userPhotos || {}) };
      delete next.userPhotos[actor.id];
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
        if (matchesStartCity(actor.city, data.startCity)) {
          state.registrations.push({ id: randomUUID(), userId: actor.id, viharId: id, createdAt: day() });
        }
      }
    } else if (
      route === 'POST /vihars/complete' ||
      (req.method === 'POST' && /^\/vihars\/([^/]+)\/complete$/.test(pathname))
    ) {
      check(canAdmin(actor.role), 'Only admins can mark a Vihar completed.', 403);
      const paramMatch = /^\/vihars\/([^/]+)\/complete$/.exec(pathname);
      let rawId = body.viharId;
      if (paramMatch) {
        try {
          rawId = decodeURIComponent(paramMatch[1]);
        } catch {
          check(false, 'Choose a Vihar.');
        }
      }
      const viharId = trimId(rawId, 'Choose a Vihar.');
      const completed = body.completed === undefined ? true : body.completed;
      check(typeof completed === 'boolean', 'Choose whether to mark this Vihar completed.');
      const v = state.vihars.find(
        row => row.id === viharId && row.approvalStatus === 'approved' && row.status !== 'cancelled',
      );
      check(v, 'Vihar not found.', 404);
      if (completed !== false) {
        const nowIso = new Date().toISOString();
        state.vihars = state.vihars.map(row =>
          row.id === v.id
            ? { ...row, status: 'completed', completedAt: nowIso, completedBy: actor.id }
            : row,
        );
      } else {
        check(v.endDate >= day(), 'Cannot reopen a Vihar whose end date has passed.');
        state.vihars = state.vihars.map(row =>
          row.id === v.id
            ? { ...row, status: 'active', completedAt: null, completedBy: null }
            : row,
        );
      }
      id = v.id;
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
      const v = state.vihars.find(v => v.id === viharId && v.approvalStatus === 'approved' && v.status !== 'cancelled');
      check(v, 'Vihar not found.', 404);
      check(
        v.status !== 'completed' && !v.completedAt && v.startDate <= date && v.endDate >= date,
        'Attendance can only be marked during an active Vihar.',
      );
      const found = profiles.get(userId);
      const member = found?.status === 'approved' ? found : null;
      check(member, 'Member not found.', 404);
      check(state.registrations.some(r => r.viharId === v.id && r.userId === member.id), 'This member is not registered for this Vihar.');
      const matches = a => a.viharId === v.id && a.userId === member.id && a.date === date;
      const existingIndex = state.attendance.findIndex(matches);
      const existing = existingIndex >= 0 ? state.attendance[existingIndex] : null;
      if (present) {
        if (!existing) {
          const record = { id: randomUUID(), userId: member.id, viharId: v.id, date, verified: true };
          state.attendance = [record, ...state.attendance];
          id = record.id;
        } else {
          id = existing.id;
          if (!existing.verified) {
            state.attendance = state.attendance.slice();
            state.attendance[existingIndex] = { ...existing, verified: true };
          }
        }
      } else {
        id = existing?.id ?? null;
        if (existing) state.attendance = state.attendance.filter(a => !matches(a));
      }
    } else if (route === 'POST /saints') {
      check(canAdmin(actor.role), 'Only admins can add saints.', 403);
      const name = field(body.name, 'the saint name', 150);
      const category = validateSaintCategory(body.category);
      const optional = (value, label, max = 150) => {
        if (value === undefined || value === null) return '';
        check(typeof value === 'string' && value.length <= max, 'Check ' + label + '.');
        return value.trim();
      };
      const hasPhoto = body.dataUrl !== undefined && body.dataUrl !== null && body.dataUrl !== '';
      const photo = hasPhoto ? parseImageDataUrl(body.dataUrl, 850_000, 256) : null;
      const saint = {
        id: randomUUID(),
        name,
        category,
        order: optional(body.order, 'the order'),
        city: optional(body.city, 'the city'),
        note: optional(body.note, 'the note', 500),
        status: 'approved',
      };
      state.saints = [...state.saints, saint];
      if (photo) {
        next.saintPhotos = {
          ...(db.saintPhotos || {}),
          [saint.id]: {
            mime: photo.mime,
            base64: Buffer.from(photo.bytes).toString('base64'),
            uploadedBy: actor.id,
            uploadedAt: new Date().toISOString(),
          },
        };
      }
      id = saint.id;
    } else if (route === 'POST /saints/edit') {
      check(canAdmin(actor.role), 'Only admins can edit saints.', 403);
      id = trimId(body.saintId, 'Choose a saint.');
      const fields = saintProfileFields(body, 150);
      const existing = state.saints.find(s => s.id === id && (!s.status || s.status === 'approved'));
      check(existing, 'Saint not found.', 404);
      state.saints = state.saints.map(s => s === existing ? { ...s, ...fields } : s);
    } else if (route === 'POST /saints/photo') {
      check(canAdmin(actor.role), 'Only admins can update saint photos.', 403);
      const saintId = trimId(body.saintId, 'Choose a saint.');
      const existing = state.saints.find(s => s.id === saintId && s.status === 'approved');
      check(existing, 'Saint not found.', 404);
      const { mime, bytes } = parseImageDataUrl(body.dataUrl, 850_000, 256);
      next.saintPhotos = {
        ...(db.saintPhotos || {}),
        [saintId]: {
          mime,
          base64: Buffer.from(bytes).toString('base64'),
          uploadedBy: actor.id,
          uploadedAt: new Date().toISOString(),
        },
      };
      id = saintId;
    } else if (route === 'POST /saints/photo/remove') {
      check(canAdmin(actor.role), 'Only admins can update saint photos.', 403);
      const saintId = trimId(body.saintId, 'Choose a saint.');
      const existing = state.saints.find(s => s.id === saintId && s.status === 'approved');
      check(existing, 'Saint not found.', 404);
      next.saintPhotos = { ...(db.saintPhotos || {}) };
      delete next.saintPhotos[saintId];
      id = saintId;
    } else if (route === 'POST /register/withdraw') {
      const viharId = trimId(body.viharId, 'Choose a Vihar.');
      const v = state.vihars.find(
        v =>
          v.id === viharId &&
          v.approvalStatus === 'approved' &&
          v.status !== 'cancelled' &&
          v.status !== 'completed' &&
          !v.completedAt &&
          v.endDate >= day(),
      );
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
      check(
        v.endDate >= day() && v.status !== 'completed' && !v.completedAt,
        'This Vihar is no longer open.',
      );
      check(v.createdBy !== targetId, 'The organiser cannot be removed from their own Vihar.');
      const matches = row => row.viharId === v.id && row.userId === targetId;
      check(state.registrations.some(matches), 'This member is not registered for this Vihar.', 404);
      state.attendance = state.attendance.filter(a => !matches(a));
      state.registrations = state.registrations.filter(r => !matches(r));
      id = v.id;
    } else if (route === 'POST /register' || route === 'POST /attendance') {
      const v = state.vihars.find(
        v =>
          v.id === body.viharId &&
          v.approvalStatus === 'approved' &&
          v.status !== 'cancelled' &&
          v.status !== 'completed' &&
          !v.completedAt,
      );
      const date = day();
      check(v && v.endDate >= date, 'This Vihar is no longer open.');
      const matches = row => row.userId === actor.id && row.viharId === v.id;
      const registered = state.registrations.some(matches);
      const record = { id: randomUUID(), userId: actor.id, viharId: v.id };
      if (route === 'POST /register') {
        check(matchesStartCity(actor.city, v.startCity), 'Your profile city must match the starting city.', 403);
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
    if (promotedMember) {
      profiles.set(id, promotedMember);
      if (promotedMember.mobile) byMobile.set(promotedMember.mobile, promotedMember);
    }
    if (updatedActor) {
      if (actor.mobile !== updatedActor.mobile) byMobile.delete(actor.mobile);
      byMobile.set(updatedActor.mobile, updatedActor);
      profiles.set(updatedActor.id, updatedActor);
    }
    return route === 'POST /logout' ? {} : { id, ...snapshot(updatedActor || actor) };
  }
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const pathname = url.pathname;
      let body = {};
      if (req.method === 'POST' || req.method === 'PUT') {
        const maxBytes =
          pathname === '/saints' || pathname === '/saints/photo' || pathname === '/vihars/photo'
            ? 1_500_000
            : pathname === '/me/photo'
              ? 1_000_000
              : 64_000;
        let raw = '';
        let totalBytes = 0;
        req.setEncoding('utf8');
        for await (const piece of req) {
          totalBytes += Buffer.byteLength(piece, 'utf8');
          check(totalBytes <= maxBytes, 'Request too large.', 413);
          raw += piece;
        }
        body = JSON.parse(raw || '{}');
        check(body && typeof body === 'object' && !Array.isArray(body), 'Invalid request.');
      }
      const result = handle(req, url, body, res);
      if (res.statusCode === 304) {
        res.end();
        return;
      }
      if (result && result.__raw) {
        res.end(result.body);
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = err.status || (err instanceof SyntaxError ? 400 : 500);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.status ? err.message : 'Could not process this request.' }));
    }
  });
}
