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
  assert.equal(findMember(other).mobile, undefined);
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
  // The publishing admin is counted as the first participant at once and
  // can check in without a separate registration step.
  const rosterAfterPublish = (await call('state', admin.token)).state.registrations.filter(r => r.viharId === id);
  assert.deepEqual(rosterAfterPublish.map(r => r.userId), [admin.currentUserId]);
  assert.equal(rosterAfterPublish[0].createdAt, date);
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
