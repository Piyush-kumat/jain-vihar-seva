import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from './api.mjs';

// Domain rules for Vihar dates/status, registration and attendance, plus
// cleanup of persisted rows that violate those rules. All data is temporary.

const DAY_MS = 86400000;
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const plusDays = (iso, n) => new Date(Date.parse(iso) + n * DAY_MS).toISOString().slice(0, 10);
const cred = pin => {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(pin, salt, 32).toString('hex') };
};
const mkUser = (id, mobile, role = 'Super Admin') => ({
  id, name: 'User ' + id, mobile, city: 'Pune', state: 'Maharashtra', role, status: 'approved',
});
const sangh = { id: 'SANGH001', name: 'Shrirampur Jain Sangh', city: 'Shrirampur', state: 'Maharashtra', coordinator: 'Office', status: 'approved' };
const mkVihar = (id, overrides = {}) => ({
  id, title: 'Vihar ' + id, approvalStatus: 'approved', sanghId: 'SANGH001', createdBy: 'admin1',
  startCity: 'Pune', destination: 'Goa', distanceKm: 5, schedule: '6 am', routeNote: 'Meet at gate',
  startDate: istToday(), endDate: istToday(),
  routeSegments: [{ day: 1, from: 'Pune', to: 'Goa', km: 5 }],
  ...overrides,
});
const seedDb = (stateOverrides = {}, extra = {}) => ({
  state: {
    users: [mkUser('admin1', '9000000001'), mkUser('member1', '9000000002', 'Vihar Sevak')],
    sanghs: [sangh], saints: [], vihars: [], registrations: [], attendance: [], announcements: [], auditLog: [],
    ...stateOverrides,
  },
  credentials: { admin1: cred('111111'), member1: cred('333333') },
  sessions: {},
  meta: { cleanStartV1: true },
  ...extra,
});

function harness(t, seed) {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-domain-'));
  if (seed) writeFileSync(join(dir, 'pilot.json'), JSON.stringify(seed));
  let server;
  const start = async () => {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  };
  const stop = () => new Promise(resolve => server.close(resolve));
  t.after(async () => {
    if (server?.listening) await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, token, data, status = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + (result.error || ''));
    return result;
  }
  const readDb = () => JSON.parse(readFileSync(join(dir, 'pilot.json'), 'utf8'));
  return { dir, start, stop, call, readDb };
}

test('Derived status and the registration/attendance windows follow the Vihar dates', async t => {
  const today = istToday();
  const h = harness(t, seedDb({
    vihars: [
      mkVihar('planned', { startDate: plusDays(today, 1), endDate: plusDays(today, 3) }),
      mkVihar('starts-today', { startDate: today, endDate: plusDays(today, 1) }),
      mkVihar('ends-today', { startDate: plusDays(today, -2), endDate: today }),
      mkVihar('completed', { startDate: plusDays(today, -3), endDate: plusDays(today, -1) }),
      mkVihar('open', { createdBy: 'nobody', startDate: today, endDate: today }),
      mkVihar('pending', { approvalStatus: 'pending', startDate: today, endDate: today }),
    ],
  }));
  await h.start();
  const admin = await h.call('login', null, { mobile: '9000000001', pin: '111111' });
  const member = await h.call('login', null, { mobile: '9000000002', pin: '333333' });
  const statusById = Object.fromEntries(admin.state.vihars.map(v => [v.id, v.status]));
  assert.deepEqual(statusById, {
    planned: 'planned', 'starts-today': 'active', 'ends-today': 'active', completed: 'completed', open: 'active',
  });
  // A pending Vihar is invisible and gets no participant backfill.
  assert(!admin.state.vihars.some(v => v.id === 'pending'));
  assert(!admin.state.registrations.some(r => r.viharId === 'pending'));
  assert(!h.readDb().state.registrations.some(r => r.viharId === 'pending' && r.userId === 'admin1'));

  // Registration: open until the end date (inclusive), closed afterwards.
  await h.call('register', member.token, { viharId: 'planned' });
  await h.call('register', member.token, { viharId: 'ends-today' });
  await h.call('register', member.token, { viharId: 'completed' }, 400);

  // Attendance: only for a registered user, only inside [startDate, endDate].
  await h.call('attendance', member.token, { viharId: 'planned' }, 400);
  await h.call('attendance', member.token, { viharId: 'open' }, 400);
  await h.call('register', member.token, { viharId: 'open' });
  await h.call('attendance', member.token, { viharId: 'open' });
  await h.call('attendance', member.token, { viharId: 'open' }, 409);
  await h.call('attendance', member.token, { viharId: 'starts-today' }, 400);
  await h.call('register', member.token, { viharId: 'starts-today' });
  await h.call('attendance', member.token, { viharId: 'starts-today' });
  await h.call('attendance', member.token, { viharId: 'ends-today' });
  await h.call('attendance', admin.token, { viharId: 'completed' }, 400);

  await h.stop();
  await h.start();
  const after = await h.call('state', admin.token);
  assert.equal(after.state.vihars.find(v => v.id === 'completed').status, 'completed');
  // Creator backfill is idempotent across restarts: one row per approved Vihar.
  for (const id of ['planned', 'starts-today', 'ends-today', 'completed']) {
    assert.equal(after.state.registrations.filter(r => r.viharId === id && r.userId === 'admin1').length, 1, id);
  }
  assert(after.state.attendance.some(a => a.viharId === 'open' && a.userId === 'member1' && a.date === today));
});

test('Publishing rejects bad distances, duplicate names and impossible date/route spans', async t => {
  const today = istToday();
  const h = harness(t);
  await h.start();
  const [mobile, pin] = readFileSync(join(h.dir, 'admin.txt'), 'utf8').match(/\d+/g);
  const admin = await h.call('login', null, { mobile, pin });
  const base = {
    title: 'Morning Seva', startCity: 'Pune', startDate: plusDays(today, 1), endDate: plusDays(today, 2),
    sanghId: 'SANGH001', schedule: '6 am at the gate', routeNote: 'Meet near the hall',
    routeSegments: [{ to: 'First stop', km: 6.5 }],
  };
  // km must be a number or numeric string (the client sends strings); booleans,
  // arrays and blanks are not distances.
  await h.call('vihars', admin.token, { ...base, title: 'Bool Km', routeSegments: [{ to: 'Stop', km: true }] }, 400);
  await h.call('vihars', admin.token, { ...base, title: 'Array Km', routeSegments: [{ to: 'Stop', km: [5] }] }, 400);
  await h.call('vihars', admin.token, { ...base, title: 'Blank Km', routeSegments: [{ to: 'Stop', km: '' }] }, 400);
  const stringKm = await h.call('vihars', admin.token, { ...base, title: 'String Km', routeSegments: [{ to: 'Stop', km: '6.5' }] });
  assert.equal(stringKm.state.vihars.find(v => v.id === stringKm.id).distanceKm, 6.5);

  // Same name (any case), start date and Sangh is a duplicate; a different start is not.
  await h.call('vihars', admin.token, base);
  await h.call('vihars', admin.token, { ...base, title: 'morning seva' }, 409);
  await h.call('vihars', admin.token, { ...base, startDate: plusDays(today, 3), endDate: plusDays(today, 3) });

  // Route segments may not exceed the inclusive day span.
  await h.call('vihars', admin.token, {
    ...base, title: 'Too Many Days', startDate: today, endDate: today,
    routeSegments: [{ to: 'A', km: 1 }, { to: 'B', km: 1 }],
  }, 400);
  // Leap span: Feb 28 -> Mar 1 of the next leap year is 3 inclusive days.
  let leapYear = Number(today.slice(0, 4));
  const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  while (!isLeap(leapYear) || `${leapYear}-03-01` <= today) leapYear++;
  const leapBase = {
    ...base, title: 'Leap Route', startDate: `${leapYear}-02-28`, endDate: `${leapYear}-03-01`,
    routeSegments: [{ to: 'A', km: 1 }, { to: 'B', km: 1 }, { to: 'C', km: 1 }],
  };
  await h.call('vihars', admin.token, leapBase);
  await h.call('vihars', admin.token, { ...leapBase, title: 'Leap Too Long', routeSegments: [...leapBase.routeSegments, { to: 'D', km: 1 }] }, 400);

  // Impossible and closed ranges are rejected; an ongoing range is allowed.
  let nonLeapYear = Number(today.slice(0, 4));
  while (isLeap(nonLeapYear)) nonLeapYear++;
  await h.call('vihars', admin.token, { ...base, title: 'Fake Leap Day', startDate: `${nonLeapYear}-02-29`, endDate: `${nonLeapYear}-03-01` }, 400);
  await h.call('vihars', admin.token, { ...base, title: 'Backwards', startDate: plusDays(today, 2), endDate: plusDays(today, 1) }, 400);
  await h.call('vihars', admin.token, { ...base, title: 'Already Over', startDate: plusDays(today, -2), endDate: plusDays(today, -1) }, 400);
  const ongoing = await h.call('vihars', admin.token, {
    ...base, title: 'Ongoing Seva', startDate: plusDays(today, -1), endDate: today,
  });
  assert.equal(ongoing.state.vihars.find(v => v.id === ongoing.id).status, 'active');
});

test('Persisted duplicate, orphan, out-of-window and future rows are cleaned on load', async t => {
  const today = istToday();
  const h = harness(t, seedDb({
    vihars: [
      mkVihar('v-active', { startDate: today, endDate: plusDays(today, 1) }),
      mkVihar('v-future', { startDate: plusDays(today, 1), endDate: plusDays(today, 2) }),
      mkVihar('v-other', { createdBy: 'nobody', startDate: today, endDate: today }),
      mkVihar('v-pending', { approvalStatus: 'pending', startDate: today, endDate: today }),
    ],
    registrations: [
      { id: 'r1', userId: 'member1', viharId: 'v-active', createdAt: today },
      { id: 'r2', userId: 'member1', viharId: 'v-active', createdAt: today },
      { id: 'r3', userId: 'ghost', viharId: 'v-active', createdAt: today },
      { id: 'r4', userId: 'member1', viharId: 'v-nonexistent', createdAt: today },
      { id: 'r5', userId: 'member1', viharId: 'v-pending', createdAt: today },
    ],
    attendance: [
      { id: 'a1', userId: 'member1', viharId: 'v-active', date: today, verified: true },
      { id: 'a2', userId: 'member1', viharId: 'v-active', date: today, verified: true },
      { id: 'a3', userId: 'member1', viharId: 'v-active', date: plusDays(today, -1), verified: true },
      { id: 'a4', userId: 'admin1', viharId: 'v-future', date: plusDays(today, 1), verified: true },
      { id: 'a5', userId: 'admin1', viharId: 'v-active', date: today, verified: true },
      { id: 'a6', userId: 'member1', viharId: 'v-other', date: today, verified: true },
    ],
  }, {
    sessions: {
      expiredSess: { userId: 'admin1', expires: Date.now() - 1000 },
      validSess: { userId: 'admin1', expires: Date.now() + 100000 },
    },
  }));
  await h.start();
  // Cleanup is persisted at load, before any request is served.
  const persisted = h.readDb();
  const memberRegs = persisted.state.registrations.filter(r => r.userId === 'member1' && r.viharId === 'v-active');
  assert.equal(memberRegs.length, 1);
  assert(!persisted.state.registrations.some(r => r.userId === 'ghost' || r.viharId === 'v-nonexistent'));
  assert(!persisted.state.registrations.some(r => r.userId === 'admin1' && r.viharId === 'v-pending'));
  assert.deepEqual(persisted.state.attendance.map(a => a.id).sort(), ['a1', 'a5']);
  assert(!('expiredSess' in persisted.sessions));
  assert('validSess' in persisted.sessions);

  const admin = await h.call('login', null, { mobile: '9000000001', pin: '111111' });
  // Rows for a non-approved Vihar stay in the file but are not exposed.
  assert(!admin.state.registrations.some(r => r.viharId === 'v-pending'));
  assert.equal(admin.state.registrations.filter(r => r.viharId === 'v-active' && r.userId === 'member1').length, 1);
  assert.deepEqual(admin.state.attendance.map(a => a.id).sort(), ['a1', 'a5']);

  await h.stop();
  await h.start();
  const after = await h.call('state', admin.token);
  assert.deepEqual(after.state.attendance.map(a => a.id).sort(), ['a1', 'a5']);
  assert.equal(after.state.registrations.filter(r => r.userId === 'admin1' && r.viharId === 'v-active').length, 1);
});

test('A database missing whole collections still loads and accepts registrations', async t => {
  const today = istToday();
  const h = harness(t, {
    state: { users: [mkUser('admin1', '9000000001')], sanghs: [sangh], vihars: [] },
    credentials: { admin1: cred('111111') },
    sessions: {},
    meta: { cleanStartV1: true },
  });
  await h.start();
  const admin = await h.call('login', null, { mobile: '9000000001', pin: '111111' });
  for (const key of ['registrations', 'attendance', 'announcements', 'saints']) {
    assert(Array.isArray(admin.state[key]), key);
  }
  const { id } = await h.call('vihars', admin.token, {
    title: 'Recovered Collections', startCity: 'Pune', startDate: today, endDate: plusDays(today, 1),
    sanghId: 'SANGH001', schedule: '6 am', routeNote: 'Meet at gate', routeSegments: [{ to: 'Goa', km: 5 }],
  });
  const member = await h.call('signup', null, {
    name: 'New Member', mobile: '8000000007', pin: 'Sample Pass 128997!', city: 'Pune', state: 'Maharashtra',
  });
  await h.call('register', member.token, { viharId: id });
  await h.call('attendance', member.token, { viharId: id });
});

test('The legacy clean start drops credentials and sessions of users who never signed up', async t => {
  const h = harness(t, {
    state: {
      users: [mkUser('admin1', '9000000001'), mkUser('mock1', '9000000009', 'Vihar Sevak')],
      sanghs: [sangh], saints: [], vihars: [], registrations: [], attendance: [], announcements: [], auditLog: [],
    },
    credentials: { admin1: cred('111111'), ghost1: cred('222222') },
    sessions: {
      ghostSess: { userId: 'ghost1', expires: Date.now() + 100000 },
      adminSess: { userId: 'admin1', expires: Date.now() + 100000 },
    },
  });
  await h.start();
  const persisted = h.readDb();
  assert.deepEqual(Object.keys(persisted.credentials), ['admin1']);
  assert(!('ghostSess' in persisted.sessions));
  assert('adminSess' in persisted.sessions);
  const admin = await h.call('login', null, { mobile: '9000000001', pin: '111111' });
  assert.deepEqual(admin.state.users.map(u => u.id), ['admin1']);
});

test('Publishing over a never-approved Vihar is not blocked by its name', async t => {
  const today = istToday();
  const h = harness(t, seedDb({
    vihars: [mkVihar('v-pending', { title: 'Shared Name', approvalStatus: 'pending', startDate: today, endDate: today })],
  }));
  await h.start();
  const admin = await h.call('login', null, { mobile: '9000000001', pin: '111111' });
  const published = await h.call('vihars', admin.token, {
    title: 'Shared Name', startCity: 'Pune', startDate: today, endDate: today,
    sanghId: 'SANGH001', schedule: '6 am', routeNote: 'Meet at gate', routeSegments: [{ to: 'Goa', km: 5 }],
  });
  assert(published.id);
  assert.equal(published.state.vihars.filter(v => v.title === 'Shared Name').length, 1);
});

test('Members and admins can sign back in immediately after sign-out', async t => {
  const h = harness(t, seedDb());
  await h.start();
  for (const [mobile, pin] of [['9000000001', '111111'], ['9000000002', '333333']]) {
    const first = await h.call('login', null, { mobile, pin });
    await h.call('logout', first.token, {});
    const second = await h.call('login', null, { mobile, pin });
    assert.equal(second.currentUserId, first.currentUserId);
    assert.equal((await h.call('state', second.token)).currentUserId, first.currentUserId);
  }
});
