import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from './api.mjs';

test('Publishing, visibility, identity and registration survive a restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, token, data, status = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(data),
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + (result.error || ''));
    return result;
  }
  const [mobile, pin] = readFileSync(join(dir, 'admin.txt'), 'utf8').match(/\d+/g);
  await call('state', null, undefined, 401);
  const admin = await call('login', null, { mobile, pin });
  await call('profile', admin.token, { name: 'Organiser', mobile, city: 'Pune', state: 'Maharashtra' });
  // Clean start: only the seeded admin exists, with no mock records.
  assert.deepEqual(admin.state.users.map(u => u.id), [admin.currentUserId]);
  assert.equal(admin.state.vihars.length, 0);
  assert.equal(admin.state.saints.length, 0);
  assert.equal(admin.state.announcements.length, 0);
  assert.equal(admin.state.registrations.length, 0);
  assert.equal(admin.state.attendance.length, 0);
  assert.deepEqual(admin.state.sanghs.map(s => s.id), ['SANGH001']);
  const profile = { name: 'Test Member', mobile: '8000000001', pin: 'Sample Pass 128997!', city: 'Pune', state: 'Maharashtra', role: 'Super Admin' };
  const user = await call('signup', null, profile);
  const other = await call('signup', null, { ...profile, mobile: '8000000002', name: 'Second Member' });
  await call('login', null, { ...profile, pin: '000000' }, 403);
  const findMember = result => result.state.users.find(u => u.id === user.currentUserId);
  assert.equal(findMember(user).role, 'Vihar Sevak');
  assert.equal(findMember(other).mobile, profile.mobile);
  assert.equal(findMember(other).city, profile.city);
  assert.equal(findMember(other).avatarVersion, null);
  assert.equal(findMember(other).state, undefined);
  assert.equal(findMember(other).joinedAt, undefined);
  assert.equal(findMember(other).lastSignIn, undefined);
  assert.equal(findMember(await call('state', admin.token)).mobile, profile.mobile);
  const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const data = { title: 'Morning seva', startCity: 'Pune', startDate: date, endDate: '2099-12-31',
    sanghId: 'SANGH001', schedule: '6 am at the gate', routeNote: 'Meet near the hall',
    routeSegments: [{ to: 'First stop', km: 6.5 }, { to: 'Second stop', km: 4 }] };
  await call('vihars', user.token, { ...data, createdBy: admin.currentUserId }, 403);
  await call('vihars', admin.token, { ...data, startDate: '2027-02-30' }, 400);
  await call('vihars', admin.token, { ...data, routeSegments: [{ to: 'Stop', km: -1 }] }, 400);
  const poll = tag => fetch('http://127.0.0.1:' + server.address().port + '/state', {
    headers: { Authorization: 'Bearer ' + user.token, ...(tag && { 'If-None-Match': tag }) },
  });
  const first = await poll();
  const tag = first.headers.get('etag');
  assert.ok(tag);
  await first.text();
  const unchanged = await poll(tag);
  assert.equal(unchanged.status, 304);
  assert.equal(await unchanged.text(), '');
  const pins = [[18.52,73.85],[18.53,73.86]];
  data.routeSegments[0].pins = [[99,0],[0,0]];
  await call('vihars', admin.token, data, 400);
  data.routeSegments[0].pins = pins;
  const { id } = await call('vihars', admin.token, data);
  const changed = await poll(tag);
  assert.equal(changed.status, 200);
  assert.notEqual(changed.headers.get('etag'), tag);
  await changed.text();
  const published = (await call('state', user.token)).state.vihars.find(v => v.id === id);
  assert.equal(published.status, 'active');
  assert.equal(published.distanceKm, 10.5);
  assert.deepEqual(published.routeSegments[0].pins, pins);
  assert.equal(published.routeSegments[1].from, 'First stop');
  assert.equal(published.createdBy, admin.currentUserId);
  assert.equal(published.schedule, data.schedule);
  assert.equal(published.routeNote, data.routeNote);
  assert(!user.state.vihars.some(v => v.approvalStatus !== 'approved'));
  const rosterAfterPublish = (await call('state', admin.token)).state.registrations.filter(r => r.viharId === id);
  assert.deepEqual(rosterAfterPublish, []);
  await call('register', admin.token, { viharId: id });
  await call('attendance', admin.token, { viharId: id });
  await call('attendance', admin.token, { viharId: id }, 409);
  await call('register', admin.token, { viharId: id }, 409);
  const registration = { viharId: id, userId: admin.currentUserId };
  await call('attendance', user.token, registration, 400);
  await call('register', user.token, registration);
  await call('register', user.token, registration, 409);
  await call('attendance', user.token, registration);
  await call('attendance', user.token, registration, 409);
  await stop();
  await start();
  for (const viewer of [other, admin]) {
    const { state } = await call('state', viewer.token);
    assert.deepEqual(state.vihars.find(v => v.id === id).routeSegments[0].pins, pins);
    const roster = state.registrations.filter(r => r.viharId === id);
    assert.deepEqual(roster.map(r => r.userId), [admin.currentUserId, user.currentUserId]);
    assert.equal(state.users.find(u => u.id === user.currentUserId).name, profile.name);
    assert(state.attendance.some(a => a.viharId === id && a.userId === user.currentUserId));
    assert(state.attendance.some(a => a.viharId === id && a.userId === admin.currentUserId));
  }
  await call('logout', admin.token, {});
  await call('vihars', admin.token, data, 401);
});

test('A legacy demo database is purged once and real signups survive', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-legacy-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  t.after(async () => {
    if (server?.listening) await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, token, data, status = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(data),
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + (result.error || ''));
    return result;
  }
  const cred = pin => {
    const salt = randomBytes(16).toString('hex');
    return { salt, hash: scryptSync(pin, salt, 32).toString('hex') };
  };
  const mkUser = (id, name, mobile, role) => ({ id, name, mobile, city: 'Pune', state: 'Maharashtra', role, status: 'approved' });
  const legacy = {
    state: {
      users: [
        mkUser('USER001', 'Piyush Kumat', '9876543210', 'Super Admin'),
        mkUser('USER003', 'Mock Member', '9000000003', 'Vihar Sevak'),
        mkUser('real-1', 'Real Member', '8000000001', 'Vihar Sevak'),
      ],
      sanghs: [
        { id: 'SANGH001', name: 'Shrirampur Jain Sangh', city: 'Shrirampur', state: 'Maharashtra', coordinator: 'Office', status: 'approved' },
        { id: 'SANGH002', name: 'Ahmednagar Jain Sangh', city: 'Ahmednagar', state: 'Maharashtra', coordinator: 'Office', status: 'approved' },
      ],
      saints: [{ id: 'SAINT001', name: 'Demo Profile', order: 'Demo', city: 'Pune', status: 'approved' }],
      vihars: [{ id: 'VIHAR001', title: 'Demo Vihar', approvalStatus: 'approved', sanghId: 'SANGH001' }],
      registrations: [{ id: 'REG001', viharId: 'VIHAR001', userId: 'USER003' }],
      attendance: [{ id: 'ATT001', viharId: 'VIHAR001', userId: 'USER003', date: '2026-12-15' }],
      announcements: [{ id: 'ANN001', title: 'Demo', body: 'Demo', createdBy: 'USER001' }],
      auditLog: [{ id: 'AUD001', text: 'Demo data loaded' }],
      counters: { user: 7, vihar: 4, reg: 5, att: 7, ann: 3 },
    },
    credentials: { USER001: cred('246810'), 'real-1': cred('135790') },
    sessions: {},
  };
  writeFileSync(join(dir, 'pilot.json'), JSON.stringify(legacy));
  await start();
  const real = await call('login', null, { mobile: '8000000001', pin: '135790' });
  assert.deepEqual(real.state.users.map(u => u.id).sort(), ['USER001', 'real-1']);
  assert.equal(real.state.vihars.length, 0);
  assert.equal(real.state.saints.length, 0);
  assert.equal(real.state.announcements.length, 0);
  assert.equal(real.state.registrations.length, 0);
  assert.equal(real.state.attendance.length, 0);
  assert.deepEqual(real.state.sanghs.map(s => s.id), ['SANGH001']);
  const admin = await call('login', null, { mobile: '9876543210', pin: '246810' });
  const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const { id } = await call('vihars', admin.token, {
    title: 'Real Vihar', startCity: 'Pune', startDate: date, endDate: '2099-12-31',
    sanghId: 'SANGH001', schedule: '6 am', routeNote: 'Meet at gate',
    routeSegments: [{ to: 'First stop', km: 5 }],
  });
  await stop();
  await start();
  const afterRestart = await call('login', null, { mobile: '8000000001', pin: '135790' });
  assert.deepEqual(afterRestart.state.vihars.map(v => v.id), [id]);
});

test('Super admin can delete a Vihar with its related records atomically', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-delete-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, token, data, status = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(data),
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + (result.error || ''));
    return result;
  }
  const [mobile, pin] = readFileSync(join(dir, 'admin.txt'), 'utf8').match(/\d+/g);
  const admin = await call('login', null, { mobile, pin });
  await call('profile', admin.token, { name: 'Organiser', mobile, city: 'Pune', state: 'Maharashtra' });
  const member = await call('signup', null, { name: 'Delete Test', mobile: '8000000011', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });
  const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const vihar = title => ({ title, startCity: 'Pune', startDate: date, endDate: '2099-12-31',
    sanghId: 'SANGH001', schedule: '6 am', routeNote: 'Meet at gate', routeSegments: [{ to: 'Stop', km: 5 }] });
  const doomed = (await call('vihars', admin.token, vihar('Doomed Vihar'))).id;
  const kept = (await call('vihars', admin.token, vihar('Kept Vihar'))).id;
  await call('register', admin.token, { viharId: doomed });
  await call('register', admin.token, { viharId: kept });
  await call('register', member.token, { viharId: doomed });
  await call('register', member.token, { viharId: kept });
  await call('attendance', member.token, { viharId: doomed });
  await call('attendance', member.token, { viharId: kept });
  await call('attendance', admin.token, { viharId: doomed });
  await call('attendance', admin.token, { viharId: kept });
  const edit = { ...vihar('Updated'), viharId: doomed };
  await call('vihars/edit', member.token, edit, 403);
  const updated = await call('vihars/edit', admin.token, edit);
  assert.equal(updated.state.vihars.find(v => v.id === doomed).title, 'Updated');
  assert.equal(updated.state.attendance.filter(a => a.viharId === doomed).length, 2);
  await call('vihars/delete', null, { viharId: doomed }, 401);
  await call('vihars/delete', member.token, { viharId: doomed }, 403);
  await call('vihars/delete', admin.token, { viharId: 42 }, 400);
  await call('vihars/delete', admin.token, { viharId: 'missing' }, 404);
  const result = await call('vihars/delete', admin.token, { viharId: doomed });
  assert.equal(result.id, doomed);
  assert.equal(result.currentUserId, admin.currentUserId);
  assert.deepEqual(result.state.vihars.map(v => v.id), [kept]);
  assert.deepEqual(result.state.registrations.map(r => r.viharId), [kept, kept]);
  assert.ok(result.state.attendance.every(a => a.viharId === kept));
  assert.equal(result.state.attendance.length, 2);
  assert.ok(result.state.vihars.some(v => v.id === kept));
  await call('vihars/delete', admin.token, { viharId: doomed }, 404);
  const state = await call('state', member.token);
  assert.deepEqual(state.state.vihars.map(v => v.id), [kept]);
  assert.ok(state.state.registrations.every(r => r.viharId === kept));
  assert.ok(state.state.attendance.every(a => a.viharId === kept));
  await stop();
  await start();
  const persisted = await call('state', admin.token);
  assert.deepEqual(persisted.state.vihars.map(v => v.id), [kept]);
  assert.equal(persisted.state.registrations.length, 2);
  assert.equal(persisted.state.attendance.length, 2);
  assert.ok(persisted.state.registrations.every(r => r.viharId === kept));
  assert.ok(persisted.state.attendance.every(a => a.viharId === kept));
});

test('Both admins can mark and undo today attendance idempotently', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-attendance-admin-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, token, data, status = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(data),
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + (result.error || ''));
    return result;
  }
  const [mobile, pin] = readFileSync(join(dir, 'admin.txt'), 'utf8').match(/\d+/g);
  const admin = await call('login', null, { mobile, pin });
  await call('profile', admin.token, { name: 'Organiser', mobile, city: 'Pune', state: 'Maharashtra' });
  const member = await call('signup', null, { name: 'Attendance Member', mobile: '8000000101', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });
  const other = await call('signup', null, { name: 'Unregistered Member', mobile: '8000000102', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });
  const stateAdmin = await call('signup', null, { name: 'State Admin', mobile: '8000000103', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  const vihar = title => ({ title, startCity: 'Pune', startDate: today, endDate: '2099-12-31',
    sanghId: 'SANGH001', schedule: '6 am', routeNote: 'Meet at gate', routeSegments: [{ to: 'Stop', km: 5 }] });
  const active = (await call('vihars', admin.token, vihar('Active Vihar'))).id;
  await call('register', member.token, { viharId: active });
  const future = (await call('vihars', admin.token, { ...vihar('Future Vihar'), startDate: tomorrow })).id;

  const mark = (token, data, status = 200) => call('attendance/admin', token, data, status);
  await mark(member.token, { viharId: active, userId: member.currentUserId, present: true }, 403);
  await mark(admin.token, { viharId: active, userId: member.currentUserId, present: 'yes' }, 400);
  await mark(admin.token, { viharId: active, userId: member.currentUserId }, 400);
  await mark(admin.token, { viharId: active, present: true }, 400);
  await mark(admin.token, { viharId: active, userId: other.currentUserId, present: true }, 400);
  await mark(admin.token, { viharId: active, userId: 'missing', present: true }, 404);
  await mark(admin.token, { viharId: 'missing', userId: member.currentUserId, present: true }, 404);
  await mark(admin.token, { viharId: future, userId: admin.currentUserId, present: true }, 400);

  const rowsFor = (result, viharId, userId) => result.state.attendance.filter(a => a.viharId === viharId && a.userId === userId);
  const marked = await mark(admin.token, { viharId: active, userId: member.currentUserId, present: true });
  assert.ok(marked.id);
  assert.equal(rowsFor(marked, active, member.currentUserId).length, 1);
  assert.equal(rowsFor(marked, active, member.currentUserId)[0].date, today);
  assert.equal(rowsFor(marked, active, member.currentUserId)[0].verified, true);
  const repeated = await mark(admin.token, { viharId: active, userId: member.currentUserId, present: true });
  assert.equal(repeated.id, marked.id);
  assert.equal(rowsFor(repeated, active, member.currentUserId).length, 1);

  const undone = await mark(admin.token, { viharId: active, userId: member.currentUserId, present: false });
  assert.equal(undone.id, marked.id);
  assert.equal(rowsFor(undone, active, member.currentUserId).length, 0);
  const undoneAgain = await mark(admin.token, { viharId: active, userId: member.currentUserId, present: false });
  assert.equal(undoneAgain.id, null);
  assert.equal(rowsFor(undoneAgain, active, member.currentUserId).length, 0);

  await stop();
  const db = JSON.parse(readFileSync(join(dir, 'pilot.json'), 'utf8'));
  db.state.users.find(u => u.id === stateAdmin.currentUserId).role = 'State Admin';
  writeFileSync(join(dir, 'pilot.json'), JSON.stringify(db));
  await start();

  await call('register', admin.token, {viharId:active});
  const byStateAdmin = await mark(stateAdmin.token, { viharId: active, userId: admin.currentUserId, present: true });
  assert.ok(byStateAdmin.id);
  assert.equal(rowsFor(byStateAdmin, active, admin.currentUserId).length, 1);
  assert.equal(rowsFor(byStateAdmin, active, admin.currentUserId)[0].verified, true);
  await mark(stateAdmin.token, { viharId: active, userId: admin.currentUserId, present: false });
  const afterUndo = await call('state', admin.token);
  assert.equal(rowsFor(afterUndo, active, admin.currentUserId).length, 0);
});

test('Admins can add approved saints with optional details', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-saints-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, token, data, status = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(data),
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + (result.error || ''));
    return result;
  }
  const [mobile, pin] = readFileSync(join(dir, 'admin.txt'), 'utf8').match(/\d+/g);
  const admin = await call('login', null, { mobile, pin });
  const member = await call('signup', null, { name: 'Saint Viewer', mobile: '8000000201', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });

  await call('saints', null, { name: 'Sadhu Ji' }, 401);
  await call('saints', member.token, { name: 'Sadhu Ji' }, 403);
  await call('saints', admin.token, {}, 400);
  await call('saints', admin.token, { name: '   ' }, 400);
  await call('saints', admin.token, { name: 42 }, 400);
  await call('saints', admin.token, { name: 'Sadhu Ji', order: 7 }, 400);
  await call('saints', admin.token, { name: 'x'.repeat(151) }, 400);
  await call('saints', admin.token, { name: 'Sadhu Ji', note: 'x'.repeat(501) }, 400);

  const full = await call('saints', admin.token, {
    name: '  Acharya Shri  ', order: ' Muni ', city: ' Pune ', note: ' Visiting this week ',
  });
  assert.ok(full.id);
  assert.equal(full.state.saints.length, 1);
  assert.deepEqual(full.state.saints[0], {
    id: full.id, name: 'Acharya Shri', category: 'sadhu', order: 'Muni', city: 'Pune',
    note: 'Visiting this week', status: 'approved', photoVersion: null,
  });

  const minimal = await call('saints', admin.token, { name: 'Guruji', category: 'Sadhvi' });
  assert.ok(minimal.id);
  assert.notEqual(minimal.id, full.id);
  assert.deepEqual(minimal.state.saints[1], {
    id: minimal.id, name: 'Guruji', category: 'sadhvi', order: '', city: '', note: '',
    status: 'approved', photoVersion: null,
  });
  const fromMember = await call('state', member.token);
  assert.deepEqual(fromMember.state.saints.map(s => s.id), [full.id, minimal.id]);

  await stop();
  await start();
  const persisted = await call('state', admin.token);
  assert.deepEqual(persisted.state.saints.map(s => s.name), ['Acharya Shri', 'Guruji']);
});

test('Members can withdraw and admins can remove participants with persistence', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-withdraw-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, token, data, status = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(data),
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + (result.error || ''));
    return result;
  }
  const [mobile, pin] = readFileSync(join(dir, 'admin.txt'), 'utf8').match(/\d+/g);
  const admin = await call('login', null, { mobile, pin });
  await call('profile', admin.token, { name: 'Organiser', mobile, city: 'Pune', state: 'Maharashtra' });
  const member = await call('signup', null, { name: 'Sevak One', mobile: '8000000301', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });
  const other = await call('signup', null, { name: 'Sevak Two', mobile: '8000000302', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const { id } = await call('vihars', admin.token, {
    title: 'Morning Walk', startCity: 'Pune', startDate: today, endDate: '2099-12-31',
    sanghId: 'SANGH001', schedule: '6 am', routeNote: 'Meet at gate', routeSegments: [{ to: 'Temple', km: 5 }],
  });

  await call('register', admin.token, { viharId: id });
  // Member registers, checks in unverified, withdraws cleanly, and re-registers.
  await call('register', member.token, { viharId: id });
  await call('attendance', member.token, { viharId: id });
  const withdrew = await call('register/withdraw', member.token, { viharId: id });
  assert.equal(withdrew.id, id);
  assert.equal(withdrew.state.registrations.some(r => r.viharId === id && r.userId === member.currentUserId), false);
  assert.equal(withdrew.state.attendance.some(a => a.viharId === id && a.userId === member.currentUserId), false);
  await call('register', member.token, { viharId: id });

  // Verified attendance blocks self-withdraw, but admin can still remove the participant.
  await call('attendance/admin', admin.token, { viharId: id, userId: member.currentUserId, present: true });
  await call('register/withdraw', member.token, { viharId: id }, 400);
  await call('register/remove', other.token, { viharId: id, userId: member.currentUserId }, 403);
  const removed = await call('register/remove', admin.token, { viharId: id, userId: member.currentUserId });
  assert.equal(removed.id, id);
  assert.equal(removed.state.registrations.some(r => r.viharId === id && r.userId === member.currentUserId), false);
  assert.equal(removed.state.attendance.some(a => a.viharId === id && a.userId === member.currentUserId), false);
  assert.equal(removed.state.registrations.some(r => r.viharId === id && r.userId === admin.currentUserId), true);

  await stop();
  await start();
  const persisted = await call('state', admin.token);
  assert.deepEqual(persisted.state.registrations.filter(r => r.viharId === id).map(r => r.userId), [admin.currentUserId]);
  assert.equal(persisted.state.attendance.filter(a => a.viharId === id && a.userId === member.currentUserId).length, 0);
});

test('Signed-in users can edit their profile details, mobile number and password', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-profile-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => {
    await stop();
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

  const initial = { name: 'Kiran Doshi', mobile: '8000000401', pin: 'Initial123', city: 'Pune', state: 'Maharashtra' };
  const user = await call('signup', null, initial);
  const secondDevice = await call('login', null, { mobile: initial.mobile, password: initial.pin });
  const other = await call('signup', null, { name: 'Other Member', mobile: '8000000402', pin: 'OtherPass1', city: 'Mumbai', state: 'Maharashtra' });

  await call('profile', null, { name: 'Kiran', city: 'Pune', state: 'Maharashtra', mobile: initial.mobile }, 401);
  await call('profile', user.token, { name: '  ', city: 'Pune', state: 'Maharashtra', mobile: initial.mobile }, 400);
  await call('profile', user.token, { name: 'Kiran', city: ' ', state: 'Maharashtra', mobile: initial.mobile }, 400);
  await call('profile', user.token, { name: 'Kiran', city: 'Pune', state: 'Nowhere', mobile: initial.mobile }, 400);
  await call('profile', user.token, { name: 'Kiran', city: 'Pune', state: 'Maharashtra', mobile: '999' }, 400);
  await call('profile', user.token, { name: 'Kiran', city: 'Pune', state: 'Maharashtra', mobile: initial.mobile, newPassword: '123', currentPassword: initial.pin }, 400);

  const poll = tag => fetch('http://127.0.0.1:' + server.address().port + '/state', {
    headers: { Authorization: 'Bearer ' + other.token, ...(tag && { 'If-None-Match': tag }) },
  });
  const firstPoll = await poll();
  const tag = firstPoll.headers.get('etag');
  await firstPoll.text();

  const updated = await call('profile', user.token, {
    name: '  Kiran Shah  ', city: '  Ahmedabad  ', state: 'Gujarat', mobile: initial.mobile,
    role: 'Super Admin',
  });
  assert.equal(updated.id, user.currentUserId);
  const me = updated.state.users.find(u => u.id === user.currentUserId);
  assert.equal(me.name, 'Kiran Shah');
  assert.equal(me.city, 'Ahmedabad');
  assert.equal(me.state, 'Gujarat');
  assert.equal(me.mobile, initial.mobile);
  assert.equal(me.role, 'Vihar Sevak');

  const changedPoll = await poll(tag);
  assert.equal(changedPoll.status, 200);
  assert.notEqual(changedPoll.headers.get('etag'), tag);
  await changedPoll.text();

  // Changing mobile requires currentPassword and rejects numbers owned by other accounts.
  await call('profile', user.token, { name: 'Kiran Shah', city: 'Ahmedabad', state: 'Gujarat', mobile: '8000000403' }, 400);
  await call('profile', user.token, { name: 'Kiran Shah', city: 'Ahmedabad', state: 'Gujarat', mobile: '8000000403', currentPassword: 'WrongPassword' }, 403);
  await call('profile', user.token, { name: 'Kiran Shah', city: 'Ahmedabad', state: 'Gujarat', mobile: '8000000402', currentPassword: initial.pin }, 409);
  const mobileChanged = await call('profile', user.token, {
    name: 'Kiran Shah', city: 'Ahmedabad', state: 'Gujarat', mobile: '8000000403', currentPassword: initial.pin,
  });
  assert.equal(mobileChanged.state.users.find(u => u.id === user.currentUserId).mobile, '8000000403');
  await call('login', null, { mobile: initial.mobile, password: initial.pin }, 403);
  const signedWithNewMobile = await call('login', null, { mobile: '8000000403', password: initial.pin });
  assert.equal(signedWithNewMobile.currentUserId, user.currentUserId);

  // Changing password keeps the current session, revokes other sessions, and survives restart.
  await call('profile', user.token, { name: 'Kiran Shah', city: 'Ahmedabad', state: 'Gujarat', mobile: '8000000403', newPassword: 'UpdatedPass9' }, 400);
  await call('profile', user.token, { name: 'Kiran Shah', city: 'Ahmedabad', state: 'Gujarat', mobile: '8000000403', newPassword: 'UpdatedPass9', currentPassword: 'WrongPassword' }, 403);
  await call('profile', user.token, {
    name: 'Kiran Shah', city: 'Ahmedabad', state: 'Gujarat', mobile: '8000000403',
    newPassword: 'UpdatedPass9', currentPassword: initial.pin,
  });
  await call('state', user.token);
  await call('state', secondDevice.token, undefined, 401);
  await call('state', signedWithNewMobile.token, undefined, 401);
  await call('login', null, { mobile: '8000000403', password: initial.pin }, 403);

  await stop();
  await start();
  const relogin = await call('login', null, { mobile: '8000000403', password: 'UpdatedPass9' });
  assert.equal(relogin.currentUserId, user.currentUserId);
  const persistedMe = relogin.state.users.find(u => u.id === user.currentUserId);
  assert.equal(persistedMe.name, 'Kiran Shah');
  assert.equal(persistedMe.city, 'Ahmedabad');
  assert.equal(persistedMe.state, 'Gujarat');
  assert.equal(persistedMe.mobile, '8000000403');
});

test('Vihar Sadhu / Sadhvi details and start session slot validate, edit and survive a restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-sadhu-slot-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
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

  const [mobile, pin] = readFileSync(join(dir, 'admin.txt'), 'utf8').match(/\d+/g);
  const admin = await call('login', null, { mobile, pin });
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const base = {
    title: 'Sadhu Vihar',
    startCity: 'Pune',
    startDate: today,
    endDate: '2099-12-31',
    sanghId: 'SANGH001',
    routeSegments: [{ to: 'Derasar', km: 3.5 }],
  };

  // 1. Sadhu-only Vihar: sadhuName, sadhuCount populated; sadhviName='', sadhviCount=null.
  const sadhuOnly = await call('vihars', admin.token, {
    ...base,
    title: 'Sadhu Only Vihar',
    sadhuName: '  Acharya Shri  ',
    sadhuCount: 5,
    startSlot: 'morning',
    schedule: '',
  });
  const sadhuOnlyVihar = sadhuOnly.state.vihars.find(v => v.id === sadhuOnly.id);
  assert.equal(sadhuOnlyVihar.sadhuName, 'Acharya Shri');
  assert.equal(sadhuOnlyVihar.sadhuCount, 5);
  assert.equal(sadhuOnlyVihar.sadhviName, '');
  assert.equal(sadhuOnlyVihar.sadhviCount, null);
  assert.equal(sadhuOnlyVihar.startSlot, 'morning');
  assert.equal(sadhuOnlyVihar.schedule, '');

  // 2. Sadhvi-only Vihar: sadhviName, sadhviCount populated; sadhuName='', sadhuCount=null.
  const sadhviOnly = await call('vihars', admin.token, {
    ...base,
    title: 'Sadhvi Only Vihar',
    sadhviName: '  Sadhvi Shri Ratnaprabha Ji  ',
    sadhviCount: '4',
    startSlot: 'morning',
    schedule: '',
  });
  const sadhviOnlyVihar = sadhviOnly.state.vihars.find(v => v.id === sadhviOnly.id);
  assert.equal(sadhviOnlyVihar.sadhuName, '');
  assert.equal(sadhviOnlyVihar.sadhuCount, null);
  assert.equal(sadhviOnlyVihar.sadhviName, 'Sadhvi Shri Ratnaprabha Ji');
  assert.equal(sadhviOnlyVihar.sadhviCount, 4);
  assert.equal(sadhviOnlyVihar.startSlot, 'morning');
  assert.equal(sadhviOnlyVihar.schedule, '');

  // 3. Combined Vihar with both separate Sadhu and Sadhvi sections populated.
  const combined = await call('vihars', admin.token, {
    ...base,
    title: 'Combined Sadhu Sadhvi Vihar',
    sadhuName: '  Muni Shri Pramansagar Ji  ',
    sadhuCount: 6,
    sadhviName: '  Aryika Shri Vishuddhamati Ji  ',
    sadhviCount: 8,
    startSlot: 'morning',
    schedule: '',
  });
  const combinedVihar = combined.state.vihars.find(v => v.id === combined.id);
  assert.equal(combinedVihar.sadhuName, 'Muni Shri Pramansagar Ji');
  assert.equal(combinedVihar.sadhuCount, 6);
  assert.equal(combinedVihar.sadhviName, 'Aryika Shri Vishuddhamati Ji');
  assert.equal(combinedVihar.sadhviCount, 8);

  // 4. Legacy creation with schedule and without the new fields still works.
  const legacy = await call('vihars', admin.token, {
    ...base,
    title: 'Legacy Schedule Vihar',
    schedule: '6:00 AM at Temple Gate',
  });
  const legacyVihar = legacy.state.vihars.find(v => v.id === legacy.id);
  assert.equal(legacyVihar.sadhuName, '');
  assert.equal(legacyVihar.sadhuCount, null);
  assert.equal(legacyVihar.sadhviName, '');
  assert.equal(legacyVihar.sadhviCount, null);
  assert.equal(legacyVihar.startSlot, '');
  assert.equal(legacyVihar.schedule, '6:00 AM at Temple Gate');

  // 5. Validation rejects invalid counts, slots, overly long names, and missing both startSlot and schedule.
  for (const badCount of [0, -2, 2.5, 501, true, 'abc']) {
    const sadhuErr = await call('vihars', admin.token, { ...base, title: 'Invalid Sadhu Count', startSlot: 'morning', sadhuCount: badCount }, 400);
    assert.equal(sadhuErr.error, 'Enter the number of Sadhus (1–500).');
    const sadhviErr = await call('vihars', admin.token, { ...base, title: 'Invalid Sadhvi Count', startSlot: 'morning', sadhviCount: badCount }, 400);
    assert.equal(sadhviErr.error, 'Enter the number of Sadhvis (1–500).');
  }
  await call('vihars', admin.token, { ...base, title: 'Invalid Slot', startSlot: 'midnight', schedule: '6 am' }, 400);
  const longSadhu = await call('vihars', admin.token, { ...base, title: 'Long Sadhu Name', startSlot: 'morning', sadhuName: 'a'.repeat(151) }, 400);
  assert.equal(longSadhu.error, 'Check the Sadhu name.');
  const longSadhvi = await call('vihars', admin.token, { ...base, title: 'Long Sadhvi Name', startSlot: 'morning', sadhviName: 'a'.repeat(151) }, 400);
  assert.equal(longSadhvi.error, 'Check the Sadhvi name.');
  await call('vihars', admin.token, { ...base, title: 'Missing Both', startSlot: '', schedule: '' }, 400);
  await call('vihars', admin.token, { ...base, title: 'Omitted Both' }, 400);

  // 6. Edit updates Sadhu and Sadhvi sections independently alongside startSlot.
  const editedEvening = await call('vihars/edit', admin.token, {
    ...base,
    viharId: combined.id,
    title: 'Combined Sadhu Sadhvi Vihar',
    sadhuName: 'Acharya Shri Samaysagar Ji',
    sadhuCount: '9',
    sadhviName: 'Aryika Shri Vishuddhamati Ji',
    sadhviCount: 8,
    startSlot: 'evening',
    schedule: '',
  });
  const eveningVihar = editedEvening.state.vihars.find(v => v.id === combined.id);
  assert.equal(eveningVihar.sadhuName, 'Acharya Shri Samaysagar Ji');
  assert.equal(eveningVihar.sadhuCount, 9);
  assert.equal(eveningVihar.sadhviName, 'Aryika Shri Vishuddhamati Ji');
  assert.equal(eveningVihar.sadhviCount, 8);
  assert.equal(eveningVihar.startSlot, 'evening');

  const editedAfternoon = await call('vihars/edit', admin.token, {
    ...base,
    viharId: combined.id,
    title: 'Combined Sadhu Sadhvi Vihar',
    sadhuName: 'Acharya Shri Samaysagar Ji',
    sadhuCount: 9,
    sadhviName: 'Sadhvi Shri Kanakprabha Ji',
    sadhviCount: 11,
    startSlot: 'afternoon',
    schedule: '2:30 PM near Hall',
  });
  const afternoonVihar = editedAfternoon.state.vihars.find(v => v.id === combined.id);
  assert.equal(afternoonVihar.sadhuName, 'Acharya Shri Samaysagar Ji');
  assert.equal(afternoonVihar.sadhuCount, 9);
  assert.equal(afternoonVihar.sadhviName, 'Sadhvi Shri Kanakprabha Ji');
  assert.equal(afternoonVihar.sadhviCount, 11);
  assert.equal(afternoonVihar.startSlot, 'afternoon');
  assert.equal(afternoonVihar.schedule, '2:30 PM near Hall');

  // 7. Verify sadhuName, sadhuCount, sadhviName, sadhviCount, startSlot survive a server restart.
  await stop();
  await start();
  const afterRestart = await call('state', admin.token);
  const persistedCombined = afterRestart.state.vihars.find(v => v.id === combined.id);
  assert.equal(persistedCombined.sadhuName, 'Acharya Shri Samaysagar Ji');
  assert.equal(persistedCombined.sadhuCount, 9);
  assert.equal(persistedCombined.sadhviName, 'Sadhvi Shri Kanakprabha Ji');
  assert.equal(persistedCombined.sadhviCount, 11);
  assert.equal(persistedCombined.startSlot, 'afternoon');
  assert.equal(persistedCombined.schedule, '2:30 PM near Hall');

  const persistedSadhuOnly = afterRestart.state.vihars.find(v => v.id === sadhuOnly.id);
  assert.equal(persistedSadhuOnly.sadhuName, 'Acharya Shri');
  assert.equal(persistedSadhuOnly.sadhuCount, 5);
  assert.equal(persistedSadhuOnly.sadhviName, '');
  assert.equal(persistedSadhuOnly.sadhviCount, null);

  const persistedSadhviOnly = afterRestart.state.vihars.find(v => v.id === sadhviOnly.id);
  assert.equal(persistedSadhviOnly.sadhuName, '');
  assert.equal(persistedSadhviOnly.sadhuCount, null);
  assert.equal(persistedSadhviOnly.sadhviName, 'Sadhvi Shri Ratnaprabha Ji');
  assert.equal(persistedSadhviOnly.sadhviCount, 4);

  const persistedLegacy = afterRestart.state.vihars.find(v => v.id === legacy.id);
  assert.equal(persistedLegacy.sadhuName, '');
  assert.equal(persistedLegacy.sadhuCount, null);
  assert.equal(persistedLegacy.sadhviName, '');
  assert.equal(persistedLegacy.sadhviCount, null);
  assert.equal(persistedLegacy.startSlot, '');
});

test('Pilot server parity: avatars, saint photos, Vihar completion, registered/present IDs, assetlinks & /v/:id', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-community-'));
  let server;
  async function start() {
    server = createApi(dir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  await start();
  t.after(async () => {
    if (server?.listening) await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  const baseUrl = () => 'http://127.0.0.1:' + server.address().port;
  async function call(path, token, data, status = 200, method) {
    const m = method || (data !== undefined ? 'POST' : 'GET');
    const response = await fetch(baseUrl() + '/' + path, {
      method: m,
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    const result = await response.json();
    assert.equal(response.status, status, `${m} ${path} ${result.error || ''}`);
    return result;
  }

  const [mobile, pin] = readFileSync(join(dir, 'admin.txt'), 'utf8').match(/\d+/g);
  const admin = await call('login', null, { mobile, pin });
  await call('profile', admin.token, { name: 'Organiser', mobile, city: 'Pune', state: 'Maharashtra' });
  const m1 = await call('signup', null, { name: 'Sevak Alpha', mobile: '8000000901', pin: 'sample123', city: 'Pune', state: 'Maharashtra' });
  const m2 = await call('signup', null, { name: 'Sevak Beta', mobile: '8000000902', pin: 'sample123', city: 'Surat', state: 'Gujarat' });

  // 1. User avatars (POST/PUT/GET/304/DELETE/remove + restart persistence)
  const avatarBytes = Uint8Array.from(Buffer.alloc(512, 0x5A));
  const avatarUrl = 'data:image/png;base64,' + Buffer.from(avatarBytes).toString('base64');
  const avatarBytes2 = Uint8Array.from(Buffer.alloc(600, 0xA5));
  const avatarUrl2 = 'data:image/webp;base64,' + Buffer.from(avatarBytes2).toString('base64');

  const up1 = await call('me/photo', m1.token, { dataUrl: avatarUrl });
  const av1 = up1.state.users.find(u => u.id === m1.currentUserId).avatarVersion;
  assert.ok(av1);

  const fetchAv = await fetch(baseUrl() + `/members/${m1.currentUserId}/photo?v=${encodeURIComponent(av1)}`, {
    headers: { Authorization: 'Bearer ' + m2.token },
  });
  assert.equal(fetchAv.status, 200);
  assert.equal(fetchAv.headers.get('content-type'), 'image/png');
  assert.equal(fetchAv.headers.get('cache-control'), 'private, max-age=604800, immutable');
  assert.deepEqual(new Uint8Array(await fetchAv.arrayBuffer()), avatarBytes);

  const hit304 = await fetch(baseUrl() + `/members/${m1.currentUserId}/photo`, {
    headers: { Authorization: 'Bearer ' + m2.token, 'If-None-Match': `"${av1}"` },
  });
  assert.equal(hit304.status, 304);

  // Replace via PUT /me/photo and verify persistence across restart
  await call('me/photo', m1.token, { dataUrl: avatarUrl2 }, 200, 'PUT');
  await stop();
  await start();
  const afterRestartAv = await fetch(baseUrl() + '/me/photo', {
    headers: { Authorization: 'Bearer ' + m1.token },
  });
  assert.equal(afterRestartAv.status, 200);
  assert.equal(afterRestartAv.headers.get('content-type'), 'image/webp');
  assert.deepEqual(new Uint8Array(await afterRestartAv.arrayBuffer()), avatarBytes2);

  // Remove via DELETE /me/photo
  const delAv = await call('me/photo', m1.token, undefined, 200, 'DELETE');
  assert.equal(delAv.state.users.find(u => u.id === m1.currentUserId).avatarVersion, null);
  const missingAv = await fetch(baseUrl() + '/me/photo', { headers: { Authorization: 'Bearer ' + m1.token } });
  assert.equal(missingAv.status, 404);

  // 2. Saint category + saint photo upload/fetch/304/remove
  const saintImg = Uint8Array.from(Buffer.alloc(512, 0x33));
  const saintDataUrl = 'data:image/jpeg;base64,' + Buffer.from(saintImg).toString('base64');
  await call('saints', admin.token, { name: 'Bad', category: 'unknown' }, 400);
  const createdSaint = await call('saints', admin.token, {
    name: 'Sadhvi Shri C', category: 'sadhvi', city: 'Pune', dataUrl: saintDataUrl,
  });
  const sRow = createdSaint.state.saints.find(s => s.id === createdSaint.id);
  assert.equal(sRow.category, 'sadhvi');
  assert.ok(sRow.photoVersion);

  const edit = { saintId: createdSaint.id, name: '  Revised name  ', category: 'sadhu', order: 'New order', city: '', note: 'Updated note' };
  await call('saints/edit', null, edit, 401);
  await call('saints/edit', m1.token, edit, 403);
  await call('saints/edit', admin.token, { ...edit, saintId: 'missing' }, 404);
  await call('saints/edit', admin.token, { ...edit, name: ' ' }, 400);
  await call('saints/edit', admin.token, { ...edit, category: 'other' }, 400);
  const revised = await call('saints/edit', admin.token, edit);
  assert.equal(revised.id, createdSaint.id);
  assert.deepEqual(revised.state.saints.find(s => s.id === revised.id), {
    ...sRow, name: 'Revised name', category: 'sadhu', order: 'New order', city: null, note: 'Updated note',
  });

  const sPhoto = await fetch(baseUrl() + `/saints/${createdSaint.id}/photo`, {
    headers: { Authorization: 'Bearer ' + m1.token },
  });
  assert.equal(sPhoto.status, 200);
  assert.equal(sPhoto.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await sPhoto.arrayBuffer()), saintImg);
  const sPhoto304 = await fetch(baseUrl() + `/saints/${createdSaint.id}/photo`, {
    headers: { Authorization: 'Bearer ' + m1.token, 'If-None-Match': `"${sRow.photoVersion}"` },
  });
  assert.equal(sPhoto304.status, 304);

  await call('saints/photo', m1.token, { saintId: createdSaint.id, dataUrl: saintDataUrl }, 403);
  await call('saints/photo/remove', admin.token, { saintId: createdSaint.id });
  const sPhotoRemoved = await fetch(baseUrl() + `/saints/${createdSaint.id}/photo`, {
    headers: { Authorization: 'Bearer ' + m1.token },
  });
  assert.equal(sPhotoRemoved.status, 404);

  // 3. Vihar completion, guards, registeredUserIds & presentUserIds
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const v = await call('vihars', admin.token, {
    title: 'Community <Walk>',
    startCity: 'Pune',
    startDate: today,
    endDate: today,
    sanghId: 'SANGH001',
    startSlot: 'morning',
    sadhuName: 'Muni Shri',
    sadhuCount: 2,
    schedule: 'SECRET_SCHED',
    routeSegments: [{ to: 'Temple', km: 3 }],
  });
  await call('register', m1.token, { viharId: v.id });
  await call('attendance/admin', admin.token, { viharId: v.id, userId: m1.currentUserId, present: true });
  const m2State = await call('state', m2.token);
  const vFromM2 = m2State.state.vihars.find(row => row.id === v.id);
  assert.deepEqual([...vFromM2.registeredUserIds].sort(), [m1.currentUserId].sort());
  assert.deepEqual(vFromM2.presentUserIds, [m1.currentUserId]);

  await call('vihars/complete', m1.token, { viharId: v.id }, 403);
  const completed = await call('vihars/complete', admin.token, { viharId: v.id });
  assert.equal(completed.state.vihars.find(row => row.id === v.id).status, 'completed');
  assert.ok(completed.state.vihars.find(row => row.id === v.id).completedAt);
  await call('register', m2.token, { viharId: v.id }, 400);
  await call('attendance', admin.token, { viharId: v.id }, 400);

  const reopened = await call('vihars/complete', admin.token, { viharId: v.id, completed: false });
  assert.equal(reopened.state.vihars.find(row => row.id === v.id).status, 'active');
  assert.equal(reopened.state.vihars.find(row => row.id === v.id).completedAt, null);
  await call('register', m2.token, { viharId: v.id, city: 'Pune' }, 403);
  await call('profile', m2.token, { name: 'Sevak Beta', mobile: '8000000902', city: 'pune', state: 'Maharashtra' });
  await call('register', m2.token, { viharId: v.id });

  // 4. Public /.well-known/assetlinks.json & /v/:id
  const al = await fetch(baseUrl() + '/.well-known/assetlinks.json');
  assert.equal(al.status, 200);
  const alJson = await al.json();
  assert.equal(alJson[0].target.package_name, 'com.piyushkumat.jainviharseva');
  assert.deepEqual(alJson[0].target.sha256_cert_fingerprints, [
    'F4:29:F0:0C:AC:86:E2:47:A3:F6:76:B7:1B:D1:A8:62:D4:63:C6:1C:FF:15:32:CE:DB:3E:A6:8B:11:D9:9F:E6',
  ]);

  const pub = await fetch(baseUrl() + `/v/${encodeURIComponent(v.id)}`);
  assert.equal(pub.status, 200);
  const pubHtml = await pub.text();
  assert.ok(pubHtml.includes('property="og:title"'));
  assert.ok(pubHtml.includes('Community &lt;Walk&gt;'));
  assert.equal(pubHtml.includes('SECRET_SCHED'), false);
  assert.equal(pubHtml.includes(mobile), false);
  assert.ok(pubHtml.includes(`intent://vihar/${encodeURIComponent(v.id)}#Intent;scheme=jainviharseva;package=com.piyushkumat.jainviharseva;end`));
  assert.ok(pubHtml.includes('https://github.com/Piyush-kumat/jain-vihar-seva/releases/latest'));

  const notFound = await fetch(baseUrl() + '/v/does-not-exist');
  assert.equal(notFound.status, 404);
});
