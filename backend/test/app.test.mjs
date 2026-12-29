import { pbkdf2Sync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.mjs';
import { day } from '../src/rules.mjs';
import { regions } from '../../src/data/regions.mjs';

const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url);
const ALL_MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter(file => file.endsWith('.sql'))
  .sort();

function applyMigrations(db) {
  for (const file of ALL_MIGRATIONS) {
    db.exec(readFileSync(new URL(file, MIGRATIONS_DIR), 'utf8'));
  }
}

test('D1 signup, sign-out, sign-in, publishing, registration and check-in', async t => {
  assert.equal(new Set(regions).size,36);
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const DB = {
    exec: sql => db.exec(sql), dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args),meta:{changes:1}})
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  async function call(path, data, token, status=200) {
    const req = new Request('https://local/'+path, { method:data?'POST':'GET', body:JSON.stringify(data),
      headers:token ? {Authorization:'Bearer '+token} : {} });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }
  const profile = { name:'Example', mobile:'9000000001', city:'Pune', state:'Maharashtra', password:'Six!42' };
  await call('signup',{...profile,password:'short'},null,400);
  await call('signup',{...profile,state:'Unknown'},null,400);
  const first = await call('signup',profile);
  assert.ok(first.token.includes('.'));
  await call('state',undefined,first.token);
  await call('state',undefined,first.token.split('.')[0],401);
  await call('state',undefined,first.token + 'x',401);
  await call('logout',{},first.token);
  await call('state',undefined,first.token,401);
  await call('login',{...profile,password:'incorrect'},null,403);
  const legacy = pbkdf2Sync(profile.password,'legacy',100000,32,'sha256').toString('hex');
  db.prepare("UPDATE account_passwords SET salt='legacy',verifier=?,iterations=100000").run(legacy);
  await call('login',{...profile,password:'incorrect'},null,403);
  assert.equal(db.prepare('SELECT verifier FROM account_passwords').get().verifier,legacy);
  const upgraded = await call('login',profile);
  assert.equal(upgraded.currentUserId,first.currentUserId);
  assert.equal(db.prepare('SELECT iterations FROM account_passwords').get().iterations,0);
  await call('logout',{},upgraded.token);
  await call('state',undefined,upgraded.token,401);
  const admin = await call('login',profile);
  assert.equal(admin.currentUserId,first.currentUserId);
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const other = await call('signup',{...profile,mobile:'9000000002'});
  const pins = [[18.52,73.86],[18.53,73.87]];
  const trip = {title:'Walk',schedule:'Morning',startDate:day(),endDate:day(),sanghId:'SANGH001',startCity:'Pune',
    routeSegments:[{to:'Temple',km:1.24,pins}]};
  const created = await call('vihars',trip,admin.token);
  assert.deepEqual(created.state.vihars[0].routeSegments[0].pins,pins);
  assert.deepEqual(created.state.registrations,[]);
  await call('register',{viharId:created.id},admin.token);
  await call('register',{viharId:created.id},other.token);
  const saved = await call('attendance',{viharId:created.id},other.token);
  assert.equal(saved.state.attendance.length,1);
  assert.equal(saved.state.rankings.length,0);
  assert.equal(saved.state.vihars[0].participants,2);
  assert.match(saved.state.users.find(u=>u.id===other.currentUserId).accountRef,/^[A-F0-9]{12}$/);
  const adminFromOther = saved.state.users.find(u=>u.id===admin.currentUserId);
  assert.equal(adminFromOther.accountRef,null);
  assert.equal(adminFromOther.mobile,'9000000001');
  assert.equal(adminFromOther.city,'Pune');
  assert.equal(adminFromOther.avatarVersion,null);
  assert.equal(adminFromOther.state,null);
  assert.equal(adminFromOther.joinedAt,null);
  assert.equal(adminFromOther.lastSignIn,null);
  const edit = {...trip,viharId:created.id,title:'Updated',routeSegments:[{to:'Garden',km:3,pins}]};
  await call('vihars/edit',edit,other.token,403);
  const updated = await call('vihars/edit',edit,admin.token);
  assert.equal(updated.state.vihars[0].destination,'Garden');
  assert.equal(updated.state.vihars[0].title,'Updated');
  assert.equal(updated.state.vihars[0].routeSegments.length,1);
  assert.equal(updated.state.registrations.length,2);
  assert.equal(updated.state.attendance.length,1);
  await call('vihars/delete',{viharId:created.id},other.token,403);
  await call('vihars/delete',{viharId:'missing'},admin.token,404);
  await call('vihars/delete',{viharId:''},admin.token,404);
  await call('vihars/delete',{},admin.token,400);
  assert.equal(db.prepare('SELECT count(*) n FROM vihars WHERE id=?').get(created.id).n,1);
  const deleted = await call('vihars/delete',{viharId:created.id},admin.token);
  assert.equal(deleted.id,created.id);
  assert.equal(deleted.state.vihars.length,0);
  assert.equal(deleted.state.registrations.length,0);
  assert.equal(deleted.state.attendance.length,0);
  assert.equal(deleted.state.rankings.length,0);
  for (const table of ['routes','registrations','attendance']) {
    assert.equal(db.prepare('SELECT count(*) n FROM '+table+' WHERE vihar_id=?').get(created.id).n,0,table);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM vihars WHERE id=?').get(created.id).n,0);
  db.exec("UPDATE ba_session SET expiresAt='2000-01-01T00:00:00.000Z'");
  await call('state',undefined,admin.token,401);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('admin attendance marking and saint approval', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const DB = {
    exec: sql => db.exec(sql), dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args),meta:{changes:1}})
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  async function call(path, data, token, status=200) {
    const req = new Request('https://local/'+path, { method:data?'POST':'GET', body:JSON.stringify(data),
      headers:token ? {Authorization:'Bearer '+token} : {} });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }
  const profile = { name:'Example', mobile:'9000000010', city:'Pune', state:'Maharashtra', password:'Six!42' };
  const admin = await call('signup',profile);
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const sevak = await call('signup',{...profile,mobile:'9000000011'});
  const outsider = await call('signup',{...profile,mobile:'9000000012'});
  const trip = {title:'Walk',schedule:'Morning',startDate:day(),endDate:day(),sanghId:'SANGH001',startCity:'Pune',
    routeSegments:[{to:'Temple',km:1.24}]};
  const created = await call('vihars',trip,admin.token);
  await call('register',{viharId:created.id},sevak.token);
  const mark = {viharId:created.id,userId:sevak.currentUserId,present:true};

  // Permissions: both admin roles only, and approved registered people only.
  await call('attendance/admin',mark,sevak.token,403);
  await call('saints',{name:'Muni Shri'},sevak.token,403);
  await call('attendance/admin',{...mark,userId:outsider.currentUserId},admin.token,400);
  await call('attendance/admin',{...mark,present:'yes'},admin.token,400);
  await call('attendance/admin',{...mark,viharId:''},admin.token,400);
  await call('attendance/admin',{...mark,viharId:'missing'},admin.token,400);

  // Unverified self check-ins do not count in rankings.
  const selfCheck = await call('attendance',{viharId:created.id},sevak.token);
  assert.equal(selfCheck.state.rankings.length,0);

  // Admin marks today verified, idempotently.
  const marked = await call('attendance/admin',mark,admin.token);
  assert.equal(marked.state.rankings.length,1);
  assert.equal(marked.state.rankings[0].userId,sevak.currentUserId);
  assert.equal(marked.state.rankings[0].monthly,1);
  assert.equal(marked.state.rankings[0].annual,1);
  assert.equal(marked.state.attendance.find(a => a.userId===sevak.currentUserId).verified,true);
  await call('attendance/admin',mark,admin.token);
  assert.equal(db.prepare('SELECT count(*) n FROM attendance WHERE vihar_id=? AND user_id=?').get(created.id,sevak.currentUserId).n,1);
  assert.equal(db.prepare('SELECT verified,verified_by FROM attendance WHERE vihar_id=? AND user_id=?').get(created.id,sevak.currentUserId).verified,1);

  // Undo is idempotent and does not touch other rows.
  const undone = await call('attendance/admin',{...mark,present:false},admin.token);
  assert.equal(undone.state.rankings.length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM attendance WHERE vihar_id=? AND user_id=?').get(created.id,sevak.currentUserId).n,0);
  await call('attendance/admin',{...mark,present:false},admin.token);
  assert.equal(db.prepare('SELECT count(*) n FROM attendance WHERE vihar_id=? AND user_id=?').get(created.id,sevak.currentUserId).n,0);

  // Attendance cannot be marked outside an active Vihar window.
  const future = {...trip,startDate:day(),endDate:day()};
  const futureDate = new Date(Date.now() + 330*60000 + 86400000).toISOString().slice(0,10);
  const planned = await call('vihars',{...future,startDate:futureDate,endDate:futureDate},admin.token);
  await call('attendance/admin',{viharId:planned.id,userId:admin.currentUserId,present:true},admin.token,400);

  // Saints: admins add approved records, name required, others optional.
  await call('saints',{},admin.token,400);
  await call('saints',{name:'   '},admin.token,400);
  await call('saints',{name:'Muni Shri',order:5},admin.token,400);
  const added = await call('saints',{name:' Acharya Shri ',order:'Digambar',city:'Pune',note:'Senior'},admin.token);
  const full = added.state.saints.find(s => s.id===added.id);
  assert.equal(full.name,'Acharya Shri');
  assert.equal(full.order,'Digambar');
  assert.equal(full.city,'Pune');
  assert.equal(full.note,'Senior');
  assert.equal(full.status,'approved');
  const minimal = await call('saints',{name:'Muni Shri'},admin.token);
  const bare = minimal.state.saints.find(s => s.id===minimal.id);
  assert.equal(bare.name,'Muni Shri');
  assert.equal(bare.order,null);
  assert.equal(bare.city,null);
  assert.equal(bare.note,null);
  assert.equal(minimal.state.saints.length,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('group photo: admin only, stored once, served to members, removable', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const DB = {
    exec: sql => db.exec(sql), dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args),meta:{changes:1}})
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  async function call(path, data, token, status=200) {
    const req = new Request('https://local/'+path, { method:data?'POST':'GET', body:JSON.stringify(data),
      headers:token ? {Authorization:'Bearer '+token} : {} });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }
  async function photo(viharId, token, status=200) {
    const req = new Request('https://local/photo?viharId='+encodeURIComponent(viharId), { headers: { Authorization:'Bearer '+token } });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    if (status !== 200) {
      const result = await res.json();
      assert.equal(res.status,status,result.error);
      return result;
    }
    assert.equal(res.status,200);
    return { type:res.headers.get('content-type'), bytes:new Uint8Array(await res.arrayBuffer()) };
  }
  const profile = { name:'Example', mobile:'9000000020', city:'Pune', state:'Maharashtra', password:'Six!42' };
  const admin = await call('signup',profile);
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const member = await call('signup',{...profile,mobile:'9000000021'});
  const trip = {title:'Walk',schedule:'Morning',startDate:day(),endDate:day(),sanghId:'SANGH001',startCity:'Pune',
    routeSegments:[{to:'Temple',km:1.24}]};
  const created = await call('vihars',trip,admin.token);
  assert.equal(created.state.vihars[0].photoVersion,null);

  // Valid tiny JPEG (non-empty, larger than the 1 KB minimum is not required for the server's 1 KB rule;
  // this payload is padded below to clear it).
  const jpeg = Uint8Array.from(Buffer.alloc(2048, 0xAB));
  const dataUrl = 'data:image/jpeg;base64,' + Buffer.from(jpeg).toString('base64');

  // Only admins may change it, and only for an existing Vihar.
  await call('vihars/photo',{viharId:created.id,dataUrl},member.token,403);
  await call('vihars/photo',{viharId:'missing',dataUrl},admin.token,404);
  await call('vihars/photo',{viharId:created.id,dataUrl:'not-an-image'},admin.token,400);
  await call('vihars/photo',{viharId:created.id,dataUrl:'data:image/gif;base64,AAAA'},admin.token,400);
  await call('vihars/photo',{viharId:created.id,dataUrl:'data:image/jpeg;base64,AAA'},admin.token,400);
  const huge = 'data:image/jpeg;base64,' + 'A'.repeat(1200000);
  const tooBig = await worker.fetch(new Request('https://local/vihars/photo',{method:'POST',
    headers:{Authorization:'Bearer '+admin.token}, body: JSON.stringify({viharId:created.id,dataUrl:huge})}),{DB,BETTER_AUTH_SECRET});
  assert.equal(tooBig.status,413);

  const uploaded = await call('vihars/photo',{viharId:created.id,dataUrl},admin.token);
  assert.ok(uploaded.state.vihars[0].photoVersion);
  assert.equal(db.prepare('SELECT count(*) n FROM vihar_photos').get().n,1);

  // Members and admins can both read the bytes; signed-out callers cannot.
  const seen = await photo(created.id,member.token);
  assert.equal(seen.type,'image/jpeg');
  assert.deepEqual(seen.bytes, jpeg);
  await photo(created.id,admin.token);
  await call('state',undefined,null,401);

  // Replacing keeps one row and a new version.
  await call('vihars/photo',{viharId:created.id,dataUrl},admin.token);
  assert.equal(db.prepare('SELECT count(*) n FROM vihar_photos').get().n,1);

  // Removing deletes the bytes; the snapshot reports none.
  const removed = await call('vihars/photo/remove',{viharId:created.id},admin.token);
  assert.equal(removed.state.vihars[0].photoVersion,null);
  assert.equal(db.prepare('SELECT count(*) n FROM vihar_photos').get().n,0);
  await photo(created.id,member.token,404);

  // Deleting the Vihar cascades to its photo.
  await call('vihars/photo',{viharId:created.id,dataUrl},admin.token);
  await call('vihars/delete',{viharId:created.id},admin.token);
  assert.equal(db.prepare('SELECT count(*) n FROM vihar_photos').get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('member self-withdraw and admin participant removal', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const DB = {
    exec: sql => db.exec(sql), dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args),meta:{changes:1}})
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  async function call(path, data, token, status=200) {
    const req = new Request('https://local/'+path, { method:data?'POST':'GET', body:JSON.stringify(data),
      headers:token ? {Authorization:'Bearer '+token} : {} });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }
  const profile = { name:'Example', mobile:'9000000030', city:'Pune', state:'Maharashtra', password:'Six!42' };
  const superAdmin = await call('signup',profile);
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(superAdmin.currentUserId);
  const stateAdmin = await call('signup',{...profile,mobile:'9000000031'});
  db.prepare("UPDATE users SET role='state_admin' WHERE id=?").run(stateAdmin.currentUserId);
  const cityCoord = await call('signup',{...profile,mobile:'9000000032'});
  db.prepare("UPDATE users SET role='city_coordinator' WHERE id=?").run(cityCoord.currentUserId);
  const sevak1 = await call('signup',{...profile,mobile:'9000000033'});
  const sevak2 = await call('signup',{...profile,mobile:'9000000034'});
  const outsider = await call('signup',{...profile,mobile:'9000000035'});

  const today = day();
  const shift = days => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0,10);
  const tomorrow = shift(1);
  const yesterday = shift(-1);
  const baseTrip = { title:'Walk', schedule:'Morning', startDate:today, endDate:today, sanghId:'SANGH001', startCity:'Pune',
    routeSegments:[{to:'Temple',km:2}] };
  const active = await call('vihars',{...baseTrip,title:'Active Walk'},superAdmin.token);
  const planned = await call('vihars',{...baseTrip,title:'Planned Walk',startDate:tomorrow,endDate:tomorrow},superAdmin.token);

  await call('register',{viharId:active.id},superAdmin.token);
  await call('register',{viharId:planned.id},superAdmin.token);
  // Seed completed, cancelled and pending Vihars directly to test edge states.
  db.prepare(`INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,status,approval_status,distance_km,created_by)
    VALUES('v-completed','SANGH001','Past Walk','Pune','Temple',?,?,'completed','approved',2,?)`).run(yesterday,yesterday,superAdmin.currentUserId);
  db.prepare(`INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,status,approval_status,distance_km,created_by)
    VALUES('v-cancelled','SANGH001','Cancelled Walk','Pune','Temple',?,?,'cancelled','approved',2,?)`).run(today,today,superAdmin.currentUserId);
  db.prepare(`INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,status,approval_status,distance_km,created_by)
    VALUES('v-pending','SANGH001','Pending Walk','Pune','Temple',?,?,'planned','pending',2,?)`).run(today,today,superAdmin.currentUserId);
  for (const vid of ['v-completed','v-cancelled','v-pending']) {
    db.prepare('INSERT INTO registrations(id,vihar_id,user_id) VALUES(?,?,?)').run(crypto.randomUUID(),vid,superAdmin.currentUserId);
    db.prepare('INSERT INTO registrations(id,vihar_id,user_id) VALUES(?,?,?)').run(crypto.randomUUID(),vid,sevak1.currentUserId);
  }

  // Self-withdraw validation & guards.
  await call('register/withdraw',{viharId:planned.id},null,401);
  for (const bad of [undefined,'','   ',42,'x'.repeat(101)]) {
    const err = await call('register/withdraw',{viharId:bad},sevak1.token,400);
    assert.equal(err.error,'Choose a Vihar.');
  }
  for (const closed of ['missing','v-completed','v-cancelled','v-pending']) {
    const err = await call('register/withdraw',{viharId:closed},sevak1.token,400);
    assert.equal(err.error,'This Vihar is no longer open.');
  }
  await call('register/withdraw',{viharId:planned.id},superAdmin.token);
  await call('register',{viharId:planned.id},superAdmin.token);
  assert.equal((await call('register/withdraw',{viharId:planned.id},sevak1.token,404)).error,
    'You are not registered for this Vihar.');

  // Self-withdraw on planned Vihar decrements participants, deletes registration, and allows re-registering.
  const joinedPlanned = await call('register',{viharId:planned.id},sevak1.token);
  assert.equal(joinedPlanned.state.vihars.find(v => v.id === planned.id).participants,2);
  const withdrewPlanned = await call('register/withdraw',{viharId:planned.id},sevak1.token);
  assert.equal(withdrewPlanned.id,planned.id);
  assert.equal(withdrewPlanned.state.vihars.find(v => v.id === planned.id).participants,1);
  assert.equal(withdrewPlanned.state.registrations.some(r => r.viharId === planned.id && r.userId === sevak1.currentUserId),false);
  assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE vihar_id=? AND user_id=?').get(planned.id,sevak1.currentUserId).n,0);
  await call('register/withdraw',{viharId:planned.id},sevak1.token,404);
  const rejoinedPlanned = await call('register',{viharId:planned.id},sevak1.token);
  assert.equal(rejoinedPlanned.state.vihars.find(v => v.id === planned.id).participants,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);

  // Self-withdraw on active Vihar with unverified self check-in deletes both attendance and registration.
  await call('register',{viharId:active.id},sevak1.token);
  await call('attendance',{viharId:active.id},sevak1.token);
  await call('register',{viharId:active.id},sevak2.token);
  await call('attendance',{viharId:active.id},sevak2.token);
  const withdrewActive = await call('register/withdraw',{viharId:active.id},sevak1.token);
  assert.equal(withdrewActive.id,active.id);
  assert.equal(withdrewActive.state.vihars.find(v => v.id === active.id).participants,2);
  assert.equal(withdrewActive.state.registrations.some(r => r.viharId === active.id && r.userId === sevak1.currentUserId),false);
  assert.equal(withdrewActive.state.attendance.some(a => a.viharId === active.id && a.userId === sevak1.currentUserId),false);
  assert.equal(db.prepare('SELECT count(*) n FROM attendance WHERE vihar_id=? AND user_id=?').get(active.id,sevak1.currentUserId).n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE vihar_id=? AND user_id=?').get(active.id,sevak1.currentUserId).n,0);
  // Other participants and other Vihars are untouched.
  assert.equal(db.prepare('SELECT count(*) n FROM attendance WHERE vihar_id=? AND user_id=?').get(active.id,sevak2.currentUserId).n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE vihar_id=? AND user_id=?').get(planned.id,sevak1.currentUserId).n,1);

  // Self-withdraw is blocked after admin verifies attendance.
  await call('register',{viharId:active.id},sevak1.token);
  await call('attendance/admin',{viharId:active.id,userId:sevak1.currentUserId,present:true},superAdmin.token);
  assert.equal((await call('register/withdraw',{viharId:active.id},sevak1.token,400)).error,
    'You cannot withdraw after your attendance is verified.');
  assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE vihar_id=? AND user_id=?').get(active.id,sevak1.currentUserId).n,1);

  // Admin remove validation & permission checks.
  await call('register/remove',{viharId:active.id,userId:sevak1.currentUserId},null,401);
  assert.equal((await call('register/remove',{viharId:active.id,userId:sevak1.currentUserId},sevak1.token,403)).error,
    'Only admins can remove participants.');
  assert.equal((await call('register/remove',{viharId:active.id,userId:sevak1.currentUserId},cityCoord.token,403)).error,
    'Only admins can remove participants.');
  for (const bad of [undefined,'','   ',42,'x'.repeat(101)]) {
    assert.equal((await call('register/remove',{viharId:bad,userId:sevak1.currentUserId},superAdmin.token,400)).error,'Choose a Vihar.');
    assert.equal((await call('register/remove',{viharId:active.id,userId:bad},superAdmin.token,400)).error,'Choose a person.');
  }
  for (const missing of ['missing','v-cancelled','v-pending']) {
    assert.equal((await call('register/remove',{viharId:missing,userId:sevak1.currentUserId},superAdmin.token,404)).error,'Vihar not found.');
  }
  assert.equal((await call('register/remove',{viharId:'v-completed',userId:sevak1.currentUserId},superAdmin.token,400)).error,
    'This Vihar is no longer open.');
  assert.equal((await call('register/remove',{viharId:active.id,userId:superAdmin.currentUserId},superAdmin.token,400)).error,
    'The organiser cannot be removed from their own Vihar.');
  assert.equal((await call('register/remove',{viharId:active.id,userId:superAdmin.currentUserId},stateAdmin.token,400)).error,
    'The organiser cannot be removed from their own Vihar.');
  assert.equal((await call('register/remove',{viharId:active.id,userId:outsider.currentUserId},superAdmin.token,404)).error,
    'This member is not registered for this Vihar.');

  // Super admin removes participant with verified attendance from active Vihar (updates rankings & participants).
  const kickedVerified = await call('register/remove',{viharId:active.id,userId:sevak1.currentUserId},superAdmin.token);
  assert.equal(kickedVerified.id,active.id);
  assert.equal(kickedVerified.state.vihars.find(v => v.id === active.id).participants,2);
  assert.equal(kickedVerified.state.registrations.some(r => r.viharId === active.id && r.userId === sevak1.currentUserId),false);
  assert.equal(kickedVerified.state.attendance.some(a => a.viharId === active.id && a.userId === sevak1.currentUserId),false);
  assert.equal(kickedVerified.state.rankings.some(r => r.userId === sevak1.currentUserId),false);
  assert.equal(db.prepare('SELECT count(*) n FROM attendance WHERE vihar_id=? AND user_id=?').get(active.id,sevak1.currentUserId).n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE vihar_id=? AND user_id=?').get(active.id,sevak1.currentUserId).n,0);
  // Still registered on planned and completed.
  assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE vihar_id=? AND user_id=?').get(planned.id,sevak1.currentUserId).n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE vihar_id=? AND user_id=?').get('v-completed',sevak1.currentUserId).n,1);

  // State admin removes participant with unverified attendance from active Vihar, and from planned Vihar.
  const kickedUnverified = await call('register/remove',{viharId:active.id,userId:sevak2.currentUserId},stateAdmin.token);
  assert.equal(kickedUnverified.id,active.id);
  assert.equal(kickedUnverified.state.vihars.find(v => v.id === active.id).participants,1);
  assert.equal(kickedUnverified.state.attendance.some(a => a.viharId === active.id && a.userId === sevak2.currentUserId),false);
  assert.equal(kickedUnverified.state.registrations.some(r => r.viharId === active.id && r.userId === sevak2.currentUserId),false);

  const kickedPlanned = await call('register/remove',{viharId:planned.id,userId:sevak1.currentUserId},stateAdmin.token);
  assert.equal(kickedPlanned.id,planned.id);
  assert.equal(kickedPlanned.state.vihars.find(v => v.id === planned.id).participants,1);
  assert.equal(kickedPlanned.state.registrations.some(r => r.viharId === planned.id && r.userId === sevak1.currentUserId),false);

  // Kicked member can register again while Vihar is open.
  const reJoined = await call('register',{viharId:planned.id},sevak1.token);
  assert.equal(reJoined.state.vihars.find(v => v.id === planned.id).participants,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('signed-in users can edit profile details, mobile number and password', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const DB = {
    exec: sql => db.exec(sql), dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args),meta:{changes:1}})
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  async function call(path, data, token, status=200) {
    const req = new Request('https://local/'+path, { method:data?'POST':'GET', body:JSON.stringify(data),
      headers:token ? {Authorization:'Bearer '+token} : {} });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }

  const initial = { name:'Asha Shah', mobile:'9000000040', city:'Pune', state:'Maharashtra', password:'OldPass!1' };
  const user = await call('signup', initial);
  const secondDevice = await call('login', { mobile: initial.mobile, password: initial.password });
  const other = await call('signup', { name:'Rohan Jain', mobile:'9000000041', city:'Nashik', state:'Maharashtra', password:'Other!1' });

  // Unauthenticated and invalid inputs are rejected.
  await call('profile', { name:'Asha', city:'Pune', state:'Maharashtra', mobile:initial.mobile }, null, 401);
  await call('profile', { name:'   ', city:'Pune', state:'Maharashtra', mobile:initial.mobile }, user.token, 400);
  await call('profile', { name:'Asha', city:'', state:'Maharashtra', mobile:initial.mobile }, user.token, 400);
  await call('profile', { name:'Asha', city:'Pune', state:'Unknown', mobile:initial.mobile }, user.token, 400);
  await call('profile', { name:'Asha', city:'Pune', state:'Maharashtra', mobile:'12345' }, user.token, 400);
  await call('profile', { name:'Asha', city:'Pune', state:'Maharashtra', mobile:initial.mobile, newPassword:'short', currentPassword:initial.password }, user.token, 400);
  await call('profile', { name:'Asha', city:'Pune', state:'Maharashtra', mobile:initial.mobile, newPassword:'      ', currentPassword:initial.password }, user.token, 400);

  // Editing name, city and state works without currentPassword, trims whitespace,
  // never escalates role or edits another user, and invalidates ETag for others.
  const beforePoll = await worker.fetch(new Request('https://local/state', { headers: { Authorization:'Bearer '+other.token } }), { DB, BETTER_AUTH_SECRET });
  const beforeTag = beforePoll.headers.get('etag');
  await beforePoll.text();

  const basic = await call('profile', {
    name: '  Asha Mehta  ', city: '  Surat  ', state: 'Gujarat', mobile: initial.mobile,
    role: 'super_admin', userId: other.currentUserId,
  }, user.token);
  assert.equal(basic.id, user.currentUserId);
  const me = basic.state.users.find(u => u.id === user.currentUserId);
  assert.equal(me.name, 'Asha Mehta');
  assert.equal(me.city, 'Surat');
  assert.equal(me.state, 'Gujarat');
  assert.equal(me.mobile, initial.mobile);
  assert.equal(me.role, 'Vihar Sevak');
  assert.equal(basic.state.users.find(u => u.id === other.currentUserId).name, 'Rohan Jain');

  const afterPoll = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization:'Bearer '+other.token, 'If-None-Match': beforeTag },
  }), { DB, BETTER_AUTH_SECRET });
  assert.equal(afterPoll.status, 200);
  assert.notEqual(afterPoll.headers.get('etag'), beforeTag);
  const otherView = await afterPoll.json();
  assert.equal(otherView.state.users.find(u => u.id === user.currentUserId).name, 'Asha Mehta');
  assert.equal(otherView.state.users.find(u => u.id === user.currentUserId).city, 'Surat');

  // Changing mobile requires currentPassword and rejects duplicates.
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000042' }, user.token, 400);
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000042', currentPassword:'Wrong!1' }, user.token, 403);
  await call('state', undefined, user.token, 200); // wrong currentPassword must not invalidate session
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:other.state.users.find(u=>u.id===other.currentUserId).mobile, currentPassword:initial.password }, user.token, 409);

  const mobileUpdated = await call('profile', {
    name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000042', currentPassword:initial.password,
  }, user.token);
  assert.equal(mobileUpdated.state.users.find(u => u.id === user.currentUserId).mobile, '9000000042');
  await call('login', { mobile: initial.mobile, password: initial.password }, null, 403);
  const reloginMobile = await call('login', { mobile: '9000000042', password: initial.password });
  assert.equal(reloginMobile.currentUserId, user.currentUserId);
  await call('logout', {}, reloginMobile.token);

  // Changing password requires currentPassword, keeps current session alive,
  // revokes other sessions, and updates sign-in credentials.
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000042', newPassword:'NewPass!2' }, user.token, 400);
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000042', newPassword:'NewPass!2', currentPassword:'Wrong!1' }, user.token, 403);
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000042', newPassword:'NewPass!2', currentPassword:initial.password }, user.token);
  await call('state', undefined, user.token, 200);
  await call('state', undefined, secondDevice.token, 401);
  await call('login', { mobile:'9000000042', password:initial.password }, null, 403);
  const reloginPassword = await call('login', { mobile:'9000000042', password:'NewPass!2' });
  assert.equal(reloginPassword.currentUserId, user.currentUserId);

  // Legacy PBKDF2 password works for profile verification and upgrades to scrypt.
  const legacy = pbkdf2Sync('NewPass!2','legacySalt',100000,32,'sha256').toString('hex');
  db.prepare("UPDATE account_passwords SET salt='legacySalt',verifier=?,iterations=100000 WHERE user_id=?").run(legacy, user.currentUserId);
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000043', currentPassword:'Wrong!1' }, user.token, 403);
  await call('profile', { name:'Asha Mehta', city:'Surat', state:'Gujarat', mobile:'9000000043', currentPassword:'NewPass!2' }, user.token);
  assert.equal(db.prepare('SELECT iterations FROM account_passwords WHERE user_id=?').get(user.currentUserId).iterations, 0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('group photo: GET /photo returns exact binary bytes when D1 returns BLOB as plain JS Array', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const toD1Row = row => {
    if (!row || typeof row !== 'object') return row;
    const copy = { ...row };
    for (const [k, v] of Object.entries(copy)) {
      if (v instanceof Uint8Array) copy[k] = Array.from(v);
    }
    return copy;
  };
  const DB = {
    exec: sql => db.exec(sql), dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => toD1Row(stmt.get(...args)),
        run: () => stmt.run(...args),
        all: () => ({ results: stmt.all(...args).map(toD1Row), meta: { changes: 1 } }),
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  async function call(path, data, token, status=200) {
    const req = new Request('https://local/'+path, { method:data?'POST':'GET', body:JSON.stringify(data),
      headers:token ? {Authorization:'Bearer '+token} : {} });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }

  const profile = { name:'Photo Admin', mobile:'9000000050', city:'Pune', state:'Maharashtra', password:'Six!42' };
  const admin = await call('signup', profile);
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const member = await call('signup', { ...profile, name:'Photo Member', mobile:'9000000051' });
  const created = await call('vihars', {
    title:'D1 Photo Walk', schedule:'Morning', startDate:day(), endDate:day(), sanghId:'SANGH001', startCity:'Pune',
    routeSegments:[{ to:'Temple', km:2 }],
  }, admin.token);

  // Build binary payload starting with JPEG SOI/APP0 header and covering all byte values 0x00..0xFF.
  const jpeg = new Uint8Array(2048);
  jpeg.set([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01], 0);
  for (let i = 12; i < jpeg.length - 2; i++) jpeg[i] = i & 0xFF;
  jpeg[jpeg.length - 2] = 0xFF;
  jpeg[jpeg.length - 1] = 0xD9;
  const dataUrl = 'data:image/jpeg;base64,' + Buffer.from(jpeg).toString('base64');

  const uploaded = await call('vihars/photo', { viharId: created.id, dataUrl }, admin.token);
  const expectedVersion = uploaded.state.vihars[0].photoVersion;
  assert.ok(expectedVersion);

  // Confirm the simulated D1 driver really yields a plain JS Array of numbers for the BLOB column.
  const simulatedRow = DB.prepare('SELECT bytes FROM vihar_photos WHERE vihar_id=?').bind(created.id).first();
  assert.equal(Array.isArray(simulatedRow.bytes), true);
  assert.equal(simulatedRow.bytes[0], 0xFF);
  assert.equal(simulatedRow.bytes[1], 0xD8);

  const res = await worker.fetch(
    new Request('https://local/photo?viharId=' + encodeURIComponent(created.id), {
      headers: { Authorization: 'Bearer ' + member.token },
    }),
    { DB, BETTER_AUTH_SECRET }
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.equal(res.headers.get('etag'), '"' + expectedVersion + '"');
  const received = new Uint8Array(await res.arrayBuffer());
  assert.equal(received.byteLength, jpeg.byteLength);
  assert.deepEqual(received, jpeg);

  // Empty BLOB returns 404 rather than serving an empty broken image.
  db.prepare('UPDATE vihar_photos SET bytes=? WHERE vihar_id=?').run(new Uint8Array(0), created.id);
  const emptyRes = await worker.fetch(
    new Request('https://local/photo?viharId=' + encodeURIComponent(created.id), {
      headers: { Authorization: 'Bearer ' + member.token },
    }),
    { DB, BETTER_AUTH_SECRET }
  );
  assert.equal(emptyRes.status, 404);
});

test('Vihar Sadhu / Sadhvi details, start session slot, validation and legacy compatibility', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const DB = {
    exec: sql => db.exec(sql), dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args),meta:{changes:1}})
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  async function call(path, data, token, status=200) {
    const req = new Request('https://local/'+path, { method:data?'POST':'GET', body:JSON.stringify(data),
      headers:token ? {Authorization:'Bearer '+token} : {} });
    const res = await worker.fetch(req,{DB,BETTER_AUTH_SECRET});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }

  const admin = await call('signup', { name:'Slot Admin', mobile:'9000000060', city:'Pune', state:'Maharashtra', password:'Six!42' });
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const base = {
    title: 'Morning Vihar',
    startDate: day(),
    endDate: day(),
    sanghId: 'SANGH001',
    startCity: 'Pune',
    routeSegments: [{ to: 'Temple', km: 2.5 }],
  };

  // 1. Sadhu-only Vihar: sadhuName, sadhuCount populated; sadhviName='', sadhviCount=null.
  const created = await call('vihars', {
    ...base,
    title: 'Sadhu Morning Vihar',
    sadhuName: '  Acharya Shri Vidyasagar Ji  ',
    sadhuCount: '7',
    startSlot: '  Morning  ',
    schedule: '',
  }, admin.token);
  const first = created.state.vihars.find(v => v.id === created.id);
  assert.equal(first.sadhuName, 'Acharya Shri Vidyasagar Ji');
  assert.equal(first.sadhuCount, 7);
  assert.equal(first.sadhviName, '');
  assert.equal(first.sadhviCount, null);
  assert.equal(first.startSlot, 'morning');
  assert.equal(first.schedule, '');

  const fetched = await call('state', undefined, admin.token);
  const fetchedFirst = fetched.state.vihars.find(v => v.id === created.id);
  assert.equal(fetchedFirst.sadhuName, 'Acharya Shri Vidyasagar Ji');
  assert.equal(fetchedFirst.sadhuCount, 7);
  assert.equal(fetchedFirst.sadhviName, '');
  assert.equal(fetchedFirst.sadhviCount, null);
  assert.equal(fetchedFirst.startSlot, 'morning');
  assert.equal(fetchedFirst.schedule, '');

  // 2. Sadhvi-only Vihar: sadhviName, sadhviCount populated; sadhuName='', sadhuCount=null.
  const sadhviOnly = await call('vihars', {
    ...base,
    title: 'Sadhvi Morning Vihar',
    sadhviName: '  Sadhvi Shri Ratnaprabha Ji  ',
    sadhviCount: '4',
    startSlot: 'morning',
    schedule: '',
  }, admin.token);
  const sadhviRow = sadhviOnly.state.vihars.find(v => v.id === sadhviOnly.id);
  assert.equal(sadhviRow.sadhuName, '');
  assert.equal(sadhviRow.sadhuCount, null);
  assert.equal(sadhviRow.sadhviName, 'Sadhvi Shri Ratnaprabha Ji');
  assert.equal(sadhviRow.sadhviCount, 4);
  assert.equal(sadhviRow.startSlot, 'morning');

  // 3. Combined Vihar with BOTH separate Sadhu and Sadhvi sections populated & edited independently.
  const combined = await call('vihars', {
    ...base,
    title: 'Combined Sangh Vihar',
    sadhuName: '  Muni Shri Pramansagar Ji  ',
    sadhuCount: 6,
    sadhviName: '  Aryika Shri Vishuddhamati Ji  ',
    sadhviCount: 9,
    startSlot: 'morning',
    schedule: '6:00 AM at Upashray',
  }, admin.token);
  const combinedRow = combined.state.vihars.find(v => v.id === combined.id);
  assert.equal(combinedRow.sadhuName, 'Muni Shri Pramansagar Ji');
  assert.equal(combinedRow.sadhuCount, 6);
  assert.equal(combinedRow.sadhviName, 'Aryika Shri Vishuddhamati Ji');
  assert.equal(combinedRow.sadhviCount, 9);

  // Edit Sadhu details independently while preserving Sadhvi details.
  const editedSadhu = await call('vihars/edit', {
    ...base,
    viharId: combined.id,
    title: 'Combined Sangh Vihar',
    sadhuName: 'Acharya Shri Samaysagar Ji',
    sadhuCount: 12,
    sadhviName: 'Aryika Shri Vishuddhamati Ji',
    sadhviCount: 9,
    startSlot: 'evening',
    schedule: '5:30 PM at Upashray',
  }, admin.token);
  const afterEditedSadhu = editedSadhu.state.vihars.find(v => v.id === combined.id);
  assert.equal(afterEditedSadhu.sadhuName, 'Acharya Shri Samaysagar Ji');
  assert.equal(afterEditedSadhu.sadhuCount, 12);
  assert.equal(afterEditedSadhu.sadhviName, 'Aryika Shri Vishuddhamati Ji');
  assert.equal(afterEditedSadhu.sadhviCount, 9);
  assert.equal(afterEditedSadhu.startSlot, 'evening');
  assert.equal(afterEditedSadhu.schedule, '5:30 PM at Upashray');

  // Edit Sadhvi details independently and clear Sadhu details while preserving Sadhvi.
  const editedSadhvi = await call('vihars/edit', {
    ...base,
    viharId: combined.id,
    title: 'Combined Sangh Vihar',
    sadhuName: '',
    sadhuCount: null,
    sadhviName: 'Sadhvi Shri Kanakprabha Ji',
    sadhviCount: '15',
    startSlot: 'afternoon',
  }, admin.token);
  const afterEditedSadhvi = editedSadhvi.state.vihars.find(v => v.id === combined.id);
  assert.equal(afterEditedSadhvi.sadhuName, '');
  assert.equal(afterEditedSadhvi.sadhuCount, null);
  assert.equal(afterEditedSadhvi.sadhviName, 'Sadhvi Shri Kanakprabha Ji');
  assert.equal(afterEditedSadhvi.sadhviCount, 15);
  assert.equal(afterEditedSadhvi.startSlot, 'afternoon');
  assert.equal(afterEditedSadhvi.schedule, '');

  // Clear Sadhvi details too.
  const clearedBoth = await call('vihars/edit', {
    ...base,
    viharId: combined.id,
    title: 'Combined Sangh Vihar',
    sadhuName: '',
    sadhuCount: '',
    sadhviName: '',
    sadhviCount: null,
    startSlot: 'afternoon',
  }, admin.token);
  const afterCleared = clearedBoth.state.vihars.find(v => v.id === combined.id);
  assert.equal(afterCleared.sadhuName, '');
  assert.equal(afterCleared.sadhuCount, null);
  assert.equal(afterCleared.sadhviName, '');
  assert.equal(afterCleared.sadhviCount, null);

  // 4. Legacy creation with schedule and without sadhu/sadhvi/startSlot still works.
  const legacy = await call('vihars', {
    ...base,
    title: 'Legacy Vihar',
    schedule: '6:00 AM at Sangh Gate',
  }, admin.token);
  const legacyRow = legacy.state.vihars.find(v => v.id === legacy.id);
  assert.equal(legacyRow.sadhuName, '');
  assert.equal(legacyRow.sadhuCount, null);
  assert.equal(legacyRow.sadhviName, '');
  assert.equal(legacyRow.sadhviCount, null);
  assert.equal(legacyRow.startSlot, '');
  assert.equal(legacyRow.schedule, '6:00 AM at Sangh Gate');

  // 5. Validation rejections for Sadhu and Sadhvi fields independently.
  for (const badCount of [0, -2, 2.5, 501, true, false, 'abc', '-2', '2.5', '0', '501', {}]) {
    const sadhuErr = await call('vihars', { ...base, title: 'Bad Sadhu Count', startSlot: 'morning', sadhuCount: badCount }, admin.token, 400);
    assert.equal(sadhuErr.error, 'Enter the number of Sadhus (1–500).');
    const sadhviErr = await call('vihars', { ...base, title: 'Bad Sadhvi Count', startSlot: 'morning', sadhviCount: badCount }, admin.token, 400);
    assert.equal(sadhviErr.error, 'Enter the number of Sadhvis (1–500).');
  }
  for (const badSlot of ['midnight', 'night', '   ', 123, true]) {
    const err = await call('vihars', { ...base, title: 'Bad Slot', startSlot: badSlot, schedule: '6 AM' }, admin.token, 400);
    assert.equal(err.error, 'Choose Morning, Afternoon or Evening for Vihar start time.');
  }
  for (const badName of ['x'.repeat(151), 123, true]) {
    const sadhuErr = await call('vihars', { ...base, title: 'Bad Sadhu Name', startSlot: 'morning', sadhuName: badName }, admin.token, 400);
    assert.equal(sadhuErr.error, 'Check the Sadhu name.');
    const sadhviErr = await call('vihars', { ...base, title: 'Bad Sadhvi Name', startSlot: 'morning', sadhviName: badName }, admin.token, 400);
    assert.equal(sadhviErr.error, 'Check the Sadhvi name.');
  }
  // Missing both startSlot and schedule is rejected; non-string schedule with startSlot is also rejected.
  assert.equal((await call('vihars', { ...base, title: 'No Slot Or Schedule' }, admin.token, 400)).error,
    'Check the meeting time and location.');
  assert.equal((await call('vihars', { ...base, title: 'Empty Both', startSlot: '', schedule: '' }, admin.token, 400)).error,
    'Check the meeting time and location.');
  assert.equal((await call('vihars', { ...base, title: 'Non-string Schedule', startSlot: 'morning', schedule: 123 }, admin.token, 400)).error,
    'Check the meeting time and location.');

  // SQLite CHECK constraints protect the DB columns directly as well.
  assert.throws(() => db.prepare('UPDATE vihars SET sadhu_count=0 WHERE id=?').run(created.id));
  assert.throws(() => db.prepare('UPDATE vihars SET sadhu_count=501 WHERE id=?').run(created.id));
  assert.throws(() => db.prepare('UPDATE vihars SET sadhvi_count=0 WHERE id=?').run(created.id));
  assert.throws(() => db.prepare('UPDATE vihars SET sadhvi_count=501 WHERE id=?').run(created.id));
  assert.throws(() => db.prepare("UPDATE vihars SET start_slot='midnight' WHERE id=?").run(created.id));
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});


function createInstrumentedHarness(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  applyMigrations(db);
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const queries = [];
  const DB = {
    exec: sql => db.exec(sql),
    dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => { queries.push(query); return stmt.get(...args); },
        run: () => { queries.push(query); return stmt.run(...args); },
        all: () => { queries.push(query); return { results: stmt.all(...args), meta: { changes: 1 } }; },
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  return { db, DB, BETTER_AUTH_SECRET, queries };
}

test('GET /photo If-None-Match 304, /state ETag isolation, zero BLOB read on 304, and Cache-Control with/without ?v=', async t => {
  const { db, DB, BETTER_AUTH_SECRET, queries } = createInstrumentedHarness(t);
  const env = { DB, BETTER_AUTH_SECRET };

  const signupRes = await worker.fetch(new Request('https://local/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Photo Owner', mobile: '9000000070', city: 'Pune', state: 'Maharashtra', password: 'Six!42' }),
  }), env);
  assert.equal(signupRes.status, 200);
  const admin = await signupRes.json();
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);

  const viharRes = await worker.fetch(new Request('https://local/vihars', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + admin.token },
    body: JSON.stringify({
      title: 'Photo Cache Walk',
      schedule: '6:00 AM',
      startDate: day(),
      endDate: day(),
      sanghId: 'SANGH001',
      startCity: 'Pune',
      routeSegments: [{ to: 'Temple', km: 2 }],
    }),
  }), env);
  assert.equal(viharRes.status, 200);
  const created = await viharRes.json();

  const jpeg = Uint8Array.from(Buffer.alloc(2048, 0xCC));
  const dataUrl = 'data:image/jpeg;base64,' + Buffer.from(jpeg).toString('base64');
  const uploadRes = await worker.fetch(new Request('https://local/vihars/photo', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + admin.token },
    body: JSON.stringify({ viharId: created.id, dataUrl }),
  }), env);
  assert.equal(uploadRes.status, 200);
  const uploaded = await uploadRes.json();
  const photoVersion = uploaded.state.vihars[0].photoVersion;
  assert.ok(photoVersion);

  const stateRes = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + admin.token },
  }), env);
  assert.equal(stateRes.status, 200);
  const stateEtag = stateRes.headers.get('etag');
  assert.ok(stateEtag);

  // 1. Without ?v= -> Cache-Control: private, no-cache; Vary: Authorization; nosniff; Server-Timing
  const unversioned = await worker.fetch(new Request('https://local/photo?viharId=' + encodeURIComponent(created.id), {
    headers: { Authorization: 'Bearer ' + admin.token },
  }), env);
  assert.equal(unversioned.status, 200);
  assert.equal(unversioned.headers.get('cache-control'), 'private, no-cache');
  assert.equal(unversioned.headers.get('vary'), 'Authorization');
  assert.equal(unversioned.headers.get('x-content-type-options'), 'nosniff');
  assert.match(unversioned.headers.get('server-timing') || '', /auth;dur=[\d.]+,\s*db;dur=[\d.]+,\s*total;dur=[\d.]+/);
  const photoEtag = unversioned.headers.get('etag');
  assert.equal(photoEtag, '"' + photoVersion + '"');
  assert.notEqual(photoEtag, stateEtag);
  assert.deepEqual(new Uint8Array(await unversioned.arrayBuffer()), jpeg);

  // 2. With ?v= -> Cache-Control: private, max-age=604800, immutable
  const versioned = await worker.fetch(new Request(
    `https://local/photo?viharId=${encodeURIComponent(created.id)}&v=${encodeURIComponent(photoVersion)}`,
    { headers: { Authorization: 'Bearer ' + admin.token } },
  ), env);
  assert.equal(versioned.status, 200);
  assert.equal(versioned.headers.get('cache-control'), 'private, max-age=604800, immutable');
  assert.equal(versioned.headers.get('vary'), 'Authorization');
  await versioned.arrayBuffer();

  // 3. Sending /state's ETag to /photo MUST NOT falsely return 304
  const stateTagOnPhoto = await worker.fetch(new Request('https://local/photo?viharId=' + encodeURIComponent(created.id), {
    headers: { Authorization: 'Bearer ' + admin.token, 'If-None-Match': stateEtag },
  }), env);
  assert.equal(stateTagOnPhoto.status, 200);
  assert.equal(stateTagOnPhoto.headers.get('etag'), photoEtag);
  assert.deepEqual(new Uint8Array(await stateTagOnPhoto.arrayBuffer()), jpeg);

  // 4. Sending /photo's ETag returns 304 Not Modified with ZERO BLOB bytes read
  queries.length = 0;
  const hit304 = await worker.fetch(new Request(
    `https://local/photo?viharId=${encodeURIComponent(created.id)}&v=${encodeURIComponent(photoVersion)}`,
    { headers: { Authorization: 'Bearer ' + admin.token, 'If-None-Match': photoEtag } },
  ), env);
  assert.equal(hit304.status, 304);
  assert.equal(hit304.headers.get('etag'), photoEtag);
  assert.equal(hit304.headers.get('cache-control'), 'private, max-age=604800, immutable');
  assert.equal(hit304.headers.get('vary'), 'Authorization');
  assert.equal(hit304.headers.get('x-content-type-options'), 'nosniff');
  assert.match(hit304.headers.get('server-timing') || '', /auth;dur=[\d.]+,\s*db;dur=[\d.]+,\s*total;dur=[\d.]+/);
  assert.equal((await hit304.arrayBuffer()).byteLength, 0);
  assert.equal(queries.some(q => /\bbytes\b/i.test(q)), false, '304 probe must never select BLOB bytes');

  // 5. RFC 9110 If-None-Match variants: weak W/, comma-separated list, and "*"
  for (const inm of [`W/${photoEtag}`, `"stale-1", ${photoEtag}, "stale-2"`, '*']) {
    const res = await worker.fetch(new Request('https://local/photo?viharId=' + encodeURIComponent(created.id), {
      headers: { Authorization: 'Bearer ' + admin.token, 'If-None-Match': inm },
    }), env);
    assert.equal(res.status, 304, `Expected 304 for If-None-Match: ${inm}`);
    assert.equal(res.headers.get('cache-control'), 'private, no-cache');
    assert.equal(res.headers.get('vary'), 'Authorization');
  }

  // 6. If-None-Match on a Vihar without a photo still returns 404
  const missingRes = await worker.fetch(new Request('https://local/photo?viharId=missing', {
    headers: { Authorization: 'Bearer ' + admin.token, 'If-None-Match': '*' },
  }), env);
  assert.equal(missingRes.status, 404);
});

test('headers, post-mutation ETag, CORS allowlist, 405 Allow, streaming body limit, and non-string routeNote', async t => {
  const { db, DB, BETTER_AUTH_SECRET } = createInstrumentedHarness(t);
  const env = { DB, BETTER_AUTH_SECRET };

  // 1. GET /health headers & no wildcard CORS when CORS_ORIGINS is unset
  const health = await worker.fetch(new Request('https://local/health', {
    headers: { Origin: 'https://app.example.com' },
  }), env);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.match(health.headers.get('server-timing') || '', /auth;dur=[\d.]+,\s*db;dur=[\d.]+,\s*total;dur=[\d.]+/);
  assert.equal(health.headers.get('access-control-allow-origin'), null);

  // 2. CORS allowlist when CORS_ORIGINS is configured
  const corsEnv = { ...env, CORS_ORIGINS: 'https://app.example.com, https://admin.example.com' };
  const preflightOk = await worker.fetch(new Request('https://local/state', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://app.example.com',
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'Authorization, If-None-Match',
    },
  }), corsEnv);
  assert.equal(preflightOk.status, 204);
  assert.equal(preflightOk.headers.get('access-control-allow-origin'), 'https://app.example.com');
  assert.match(preflightOk.headers.get('access-control-allow-methods') || '', /GET.*POST.*PUT.*DELETE.*OPTIONS/);
  assert.match(preflightOk.headers.get('access-control-allow-headers') || '', /Authorization.*Content-Type.*If-None-Match/);
  assert.match(preflightOk.headers.get('access-control-expose-headers') || '', /ETag.*Server-Timing/);
  assert.equal(preflightOk.headers.get('x-content-type-options'), 'nosniff');

  const disallowedOrigin = await worker.fetch(new Request('https://local/health', {
    headers: { Origin: 'https://evil.example.com' },
  }), corsEnv);
  assert.equal(disallowedOrigin.status, 200);
  assert.equal(disallowedOrigin.headers.get('access-control-allow-origin'), null);

  // 3. 405 Method Not Allowed + Allow header BEFORE auth/body parsing
  for (const [path, method, expectedAllow] of [
    ['/state', 'POST', 'GET'],
    ['/photo', 'POST', 'GET'],
    ['/health', 'POST', 'GET'],
    ['/vihars', 'GET', 'POST'],
    ['/login', 'GET', 'POST'],
    ['/me/photo', 'PATCH', 'GET, POST, PUT, DELETE'],
    ['/me/photo/remove', 'GET', 'POST'],
    ['/members/user-1/photo', 'POST', 'GET'],
    ['/saints/photo', 'GET', 'POST'],
    ['/saints/photo/remove', 'GET', 'POST'],
    ['/saints/saint-1/photo', 'POST', 'GET'],
    ['/vihars/complete', 'GET', 'POST'],
    ['/vihars/vihar-1/complete', 'GET', 'POST'],
    ['/.well-known/assetlinks.json', 'POST', 'GET'],
    ['/v/vihar-1', 'POST', 'GET'],
  ]) {
    const res = await worker.fetch(new Request('https://local' + path, { method }), env);
    assert.equal(res.status, 405, `${method} ${path} should be 405`);
    assert.equal(res.headers.get('allow'), expectedAllow);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await res.json(), { error: 'Method not allowed.' });
  }

  // 4. Post-mutation ETag on /signup and /vihars immediately produces 304 on GET /state
  const signupRes = await worker.fetch(new Request('https://local/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Header Admin', mobile: '9000000080', city: 'Pune', state: 'Maharashtra', password: 'Six!42' }),
  }), env);
  assert.equal(signupRes.status, 200);
  const signupTag = signupRes.headers.get('etag');
  assert.ok(signupTag, 'POST /signup should emit post-write ETag');
  const admin = await signupRes.json();

  const immediate304 = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + admin.token, 'If-None-Match': signupTag },
  }), env);
  assert.equal(immediate304.status, 304);
  assert.equal(immediate304.headers.get('etag'), signupTag);
  assert.equal(immediate304.headers.get('vary'), 'Authorization');
  assert.equal(immediate304.headers.get('x-content-type-options'), 'nosniff');

  // Weak ETag W/ match also yields 304 on /state
  const weak304 = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + admin.token, 'If-None-Match': 'W/' + signupTag },
  }), env);
  assert.equal(weak304.status, 304);

  // Authenticated request with CORS_ORIGINS combines Vary: Origin and Authorization
  const authedCors = await worker.fetch(new Request('https://local/state', {
    headers: { Origin: 'https://app.example.com', Authorization: 'Bearer ' + admin.token },
  }), corsEnv);
  assert.equal(authedCors.status, 200);
  assert.equal(authedCors.headers.get('access-control-allow-origin'), 'https://app.example.com');
  const varyTokens = (authedCors.headers.get('vary') || '').split(',').map(s => s.trim().toLowerCase());
  assert.ok(varyTokens.includes('origin'), 'Vary should include Origin');
  assert.ok(varyTokens.includes('authorization'), 'Vary should include Authorization');

  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);

  // 5. Non-string routeNote returns 400 (not 500 TypeError)
  const baseVihar = {
    title: 'Note Check Walk',
    schedule: '6:00 AM',
    startDate: day(),
    endDate: day(),
    sanghId: 'SANGH001',
    startCity: 'Pune',
    routeSegments: [{ to: 'Temple', km: 2 }],
  };
  for (const badRouteNote of [123, {}, [], true]) {
    const res = await worker.fetch(new Request('https://local/vihars', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + admin.token },
      body: JSON.stringify({ ...baseVihar, routeNote: badRouteNote }),
    }), env);
    assert.equal(res.status, 400, `Expected 400 for routeNote=${JSON.stringify(badRouteNote)}`);
    assert.equal((await res.json()).error, 'Check the route notes.');
  }

  // Valid mutation returns fresh post-write ETag different from pre-write signupTag
  const createdRes = await worker.fetch(new Request('https://local/vihars', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + admin.token },
    body: JSON.stringify({ ...baseVihar, routeNote: '  Keep left  ' }),
  }), env);
  assert.equal(createdRes.status, 200);
  const postCreateTag = createdRes.headers.get('etag');
  assert.ok(postCreateTag);
  assert.notEqual(postCreateTag, signupTag);
  const created = await createdRes.json();
  assert.equal(created.state.vihars[0].routeNote, 'Keep left');

  const afterCreate304 = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + admin.token, 'If-None-Match': postCreateTag },
  }), env);
  assert.equal(afterCreate304.status, 304);

  // 6. Streaming UTF-8 byte limit (413) & invalid JSON (400) without Content-Type
  const oversized = await worker.fetch(new Request('https://local/profile', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + admin.token },
    body: JSON.stringify({ name: 'A', city: 'अ'.repeat(30000) }), // 90,000 UTF-8 bytes > 64,000
  }), env);
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).error, 'Request too large.');

  const oversizedSaint = await worker.fetch(new Request('https://local/saints', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + admin.token },
    body: JSON.stringify({ name: 'A', dataUrl: 'a'.repeat(1_550_000) }), // > 1,500,000 bytes
  }), env);
  assert.equal(oversizedSaint.status, 413);
  assert.equal((await oversizedSaint.json()).error, 'Request too large.');

  const invalidJson = await worker.fetch(new Request('https://local/saints', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + admin.token },
    body: '{broken',
  }), env);
  assert.equal(invalidJson.status, 400);
  assert.equal((await invalidJson.json()).error, 'Invalid request.');
});

test('fast WebCrypto bearer auth matches Better Auth and skips schema introspection queries', async t => {
  const { db, DB, BETTER_AUTH_SECRET, queries } = createInstrumentedHarness(t);
  const env = { DB, BETTER_AUTH_SECRET };

  // Confirm all 5 indexes from 0009_query_indexes.sql are present
  const indexNames = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map(r => r.name),
  );
  for (const idx of [
    'idx_users_ba_email',
    'idx_vihars_approval_start',
    'idx_vihars_approval_id',
    'idx_vihar_photos_meta',
    'idx_attendance_verified_date_user',
  ]) {
    assert.ok(indexNames.has(idx), `Missing index ${idx}`);
  }

  queries.length = 0;
  const signupRes = await worker.fetch(new Request('https://local/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Auth User', mobile: '9000000090', city: 'Pune', state: 'Maharashtra', password: 'Six!42' }),
  }), env);
  assert.equal(signupRes.status, 200);
  const user = await signupRes.json();

  // Zero pragma_table_info / sqlite_master introspection queries from Better Auth
  assert.equal(
    queries.some(q => /pragma_table_info|sqlite_master/i.test(q)),
    false,
    'Better Auth must not run schema introspection queries',
  );

  // Lowercase "bearer " prefix and URL-encoded token both authenticate cleanly
  const lowerRes = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'bearer ' + user.token },
  }), env);
  assert.equal(lowerRes.status, 200);

  const encodedRes = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + encodeURIComponent(user.token) },
  }), env);
  assert.equal(encodedRes.status, 200);

  // Unsigned, tampered payload, tampered signature, wrong scheme, and wrong secret -> 401
  const [rawToken, sig] = user.token.split('.');
  const flippedSig = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
  const flippedToken = (rawToken[0] === 'a' ? 'b' : 'a') + rawToken.slice(1);
  for (const badAuth of [
    '',
    'Basic ' + user.token,
    'Bearer ',
    'Bearer ' + rawToken,
    'Bearer ' + rawToken + '.' + flippedSig,
    'Bearer ' + flippedToken + '.' + sig,
    'Bearer ' + user.token + 'x',
  ]) {
    const res = await worker.fetch(new Request('https://local/state', {
      headers: badAuth ? { Authorization: badAuth } : {},
    }), env);
    assert.equal(res.status, 401, `Expected 401 for Authorization: ${badAuth}`);
  }

  // Wrong BETTER_AUTH_SECRET -> 401
  const wrongSecretRes = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + user.token },
  }), { DB, BETTER_AUTH_SECRET: crypto.randomUUID() });
  assert.equal(wrongSecretRes.status, 401);

  // Non-approved user -> 401
  db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(user.currentUserId);
  const suspendedRes = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + user.token },
  }), env);
  assert.equal(suspendedRes.status, 401);
  db.prepare("UPDATE users SET status='approved' WHERE id=?").run(user.currentUserId);

  // Expired session -> 401
  db.prepare("UPDATE ba_session SET expiresAt='2000-01-01T00:00:00.000Z' WHERE userId=?").run(user.currentUserId);
  const expiredRes = await worker.fetch(new Request('https://local/state', {
    headers: { Authorization: 'Bearer ' + user.token },
  }), env);
  assert.equal(expiredRes.status, 401);
});

test('user profile avatars: POST/PUT /me/photo, GET /me/photo & /members/:id/photo, 304 zero-BLOB read, DELETE /me/photo', async t => {
  const { db, DB, BETTER_AUTH_SECRET, queries } = createInstrumentedHarness(t);
  const env = { DB, BETTER_AUTH_SECRET };

  // Confirm 0010 covering indexes exist
  const indexNames = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map(r => r.name),
  );
  assert.ok(indexNames.has('idx_user_photos_meta'), 'Missing idx_user_photos_meta');
  assert.ok(indexNames.has('idx_saint_photos_meta'), 'Missing idx_saint_photos_meta');

  async function call(path, data, token, status = 200, method) {
    const m = method || (data !== undefined ? 'POST' : 'GET');
    const req = new Request('https://local/' + path, {
      method: m,
      body: data !== undefined ? JSON.stringify(data) : undefined,
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    const res = await worker.fetch(req, env);
    const result = await res.json();
    assert.equal(res.status, status, `${m} ${path} ${result.error || ''}`);
    return { res, result };
  }

  const { result: alice } = await call('signup', {
    name: 'Alice Shah', mobile: '9000000101', city: 'Pune', state: 'Maharashtra', password: 'Six!42',
  });
  const { result: bob } = await call('signup', {
    name: 'Bob Jain', mobile: '9000000102', city: 'Surat', state: 'Gujarat', password: 'Six!42',
  });

  // No avatar initially
  assert.equal(alice.state.users.find(u => u.id === alice.currentUserId).avatarVersion, null);
  await call('me/photo', undefined, alice.token, 404);
  await call(`members/${alice.currentUserId}/photo`, undefined, bob.token, 404);
  await call('me/photo', { dataUrl: 'x' }, null, 401);

  const smallPng = new Uint8Array(512);
  smallPng.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], 0);
  for (let i = 8; i < smallPng.length; i++) smallPng[i] = i & 0xFF;
  const pngUrl = 'data:image/png;base64,' + Buffer.from(smallPng).toString('base64');

  const webpBytes = new Uint8Array(640);
  for (let i = 0; i < webpBytes.length; i++) webpBytes[i] = (i * 7) & 0xFF;
  const webpUrl = 'data:image/webp;base64,' + Buffer.from(webpBytes).toString('base64');

  // Reject bad inputs, too small (<256B), and too large (>512KB)
  await call('me/photo', { dataUrl: 'not-valid' }, alice.token, 400);
  await call('me/photo', { dataUrl: 'data:image/gif;base64,' + Buffer.alloc(300, 1).toString('base64') }, alice.token, 400);
  await call('me/photo', { dataUrl: 'data:image/png;base64,' + Buffer.alloc(100, 1).toString('base64') }, alice.token, 400);
  const tooLargeAvatar = 'data:image/jpeg;base64,' + Buffer.alloc(520_000, 2).toString('base64');
  await call('me/photo', { dataUrl: tooLargeAvatar }, alice.token, 413);

  // Upload via POST /me/photo
  const { result: uploaded } = await call('me/photo', { dataUrl: pngUrl }, alice.token);
  const v1 = uploaded.state.users.find(u => u.id === alice.currentUserId).avatarVersion;
  assert.ok(v1);

  // Fellow member Bob sees Alice's avatarVersion and fetches GET /members/:id/photo
  const { result: bobState } = await call('state', undefined, bob.token);
  const aliceFromBob = bobState.state.users.find(u => u.id === alice.currentUserId);
  assert.equal(aliceFromBob.avatarVersion, v1);
  assert.equal(aliceFromBob.mobile, '9000000101');
  assert.equal(aliceFromBob.city, 'Pune');
  assert.equal(aliceFromBob.state, null);
  assert.equal(aliceFromBob.joinedAt, null);
  assert.equal(aliceFromBob.lastSignIn, null);
  assert.equal(aliceFromBob.accountRef, null);

  // Unauthenticated member photo fetch fails 401
  const unauthedPhoto = await worker.fetch(
    new Request(`https://local/members/${alice.currentUserId}/photo`),
    env,
  );
  assert.equal(unauthedPhoto.status, 401);

  // Unversioned fetch -> private, no-cache
  const unversioned = await worker.fetch(
    new Request(`https://local/members/${alice.currentUserId}/photo`, {
      headers: { Authorization: 'Bearer ' + bob.token },
    }),
    env,
  );
  assert.equal(unversioned.status, 200);
  assert.equal(unversioned.headers.get('content-type'), 'image/png');
  assert.equal(unversioned.headers.get('cache-control'), 'private, no-cache');
  assert.equal(unversioned.headers.get('vary'), 'Authorization');
  const avatarEtag = unversioned.headers.get('etag');
  assert.equal(avatarEtag, `"${v1}"`);
  assert.deepEqual(new Uint8Array(await unversioned.arrayBuffer()), smallPng);

  // Versioned fetch -> private, max-age=604800, immutable
  const versioned = await worker.fetch(
    new Request(`https://local/members/${alice.currentUserId}/photo?v=${encodeURIComponent(v1)}`, {
      headers: { Authorization: 'Bearer ' + bob.token },
    }),
    env,
  );
  assert.equal(versioned.status, 200);
  assert.equal(versioned.headers.get('cache-control'), 'private, max-age=604800, immutable');
  await versioned.arrayBuffer();

  // If-None-Match 304 on /members/:id/photo reads ZERO BLOB bytes
  queries.length = 0;
  const hit304 = await worker.fetch(
    new Request(`https://local/members/${alice.currentUserId}/photo?v=${encodeURIComponent(v1)}`, {
      headers: { Authorization: 'Bearer ' + bob.token, 'If-None-Match': avatarEtag },
    }),
    env,
  );
  assert.equal(hit304.status, 304);
  assert.equal(hit304.headers.get('etag'), avatarEtag);
  assert.equal(hit304.headers.get('cache-control'), 'private, max-age=604800, immutable');
  assert.equal(queries.some(q => /\bbytes\b/i.test(q)), false, '304 probe must never select BLOB bytes');

  // Replace via PUT /me/photo and verify GET /me/photo
  const { result: replaced } = await call('me/photo', { dataUrl: webpUrl }, alice.token, 200, 'PUT');
  const v2 = replaced.state.users.find(u => u.id === alice.currentUserId).avatarVersion;
  assert.ok(v2);
  const myPhotoRes = await worker.fetch(
    new Request('https://local/me/photo', {
      headers: { Authorization: 'Bearer ' + alice.token },
    }),
    env,
  );
  assert.equal(myPhotoRes.status, 200);
  assert.equal(myPhotoRes.headers.get('content-type'), 'image/webp');
  assert.deepEqual(new Uint8Array(await myPhotoRes.arrayBuffer()), webpBytes);

  // Delete via DELETE /me/photo
  const { result: deleted } = await call('me/photo', undefined, alice.token, 200, 'DELETE');
  assert.equal(deleted.state.users.find(u => u.id === alice.currentUserId).avatarVersion, null);
  await call(`members/${alice.currentUserId}/photo`, undefined, bob.token, 404);

  // Re-upload and remove via POST /me/photo/remove
  await call('me/photo', { dataUrl: pngUrl }, alice.token);
  const { result: removed } = await call('me/photo/remove', {}, alice.token);
  assert.equal(removed.state.users.find(u => u.id === alice.currentUserId).avatarVersion, null);
  await call('me/photo', undefined, alice.token, 404);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('saint category (sadhu/sadhvi) and saint photos: create with photo, upload, fetch + 304, remove', async t => {
  const { db, DB, BETTER_AUTH_SECRET, queries } = createInstrumentedHarness(t);
  const env = { DB, BETTER_AUTH_SECRET };

  async function call(path, data, token, status = 200) {
    const req = new Request('https://local/' + path, {
      method: data !== undefined ? 'POST' : 'GET',
      body: data !== undefined ? JSON.stringify(data) : undefined,
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    const res = await worker.fetch(req, env);
    const result = await res.json();
    assert.equal(res.status, status, `${path} ${result.error || ''}`);
    return result;
  }

  const admin = await call('signup', {
    name: 'Saint Admin', mobile: '9000000110', city: 'Pune', state: 'Maharashtra', password: 'Six!42',
  });
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const member = await call('signup', {
    name: 'Saint Member', mobile: '9000000111', city: 'Pune', state: 'Maharashtra', password: 'Six!42',
  });

  const img1 = Uint8Array.from(Buffer.alloc(512, 0x42));
  const img2 = Uint8Array.from(Buffer.alloc(768, 0x7E));
  const dataUrl1 = 'data:image/jpeg;base64,' + Buffer.from(img1).toString('base64');
  const dataUrl2 = 'data:image/png;base64,' + Buffer.from(img2).toString('base64');

  // Category validation
  const badCat = await call('saints', { name: 'Bad Cat', category: 'other' }, admin.token, 400);
  assert.equal(badCat.error, 'Choose Sadhu Ji or Sadhvi Ji.');
  await call('saints', { name: 'Bad Cat Num', category: 123 }, admin.token, 400);
  assert.throws(() =>
    db.prepare("INSERT INTO saints(id,name,category,status) VALUES('bad','X','invalid','approved')").run(),
  );

  // Create Sadhu with default category and no photo
  const sadhu = await call('saints', { name: 'Muni Shri A' }, admin.token);
  const sadhuRow = sadhu.state.saints.find(s => s.id === sadhu.id);
  assert.equal(sadhuRow.category, 'sadhu');
  assert.equal(sadhuRow.photoVersion, null);

  // Create Sadhvi WITH photo in the same POST /saints request
  const sadhvi = await call('saints', {
    name: 'Sadhvi Shri B',
    category: '  Sadhvi  ',
    order: 'Shwetambar',
    city: 'Surat',
    dataUrl: dataUrl1,
  }, admin.token);
  const sadhviRow = sadhvi.state.saints.find(s => s.id === sadhvi.id);
  assert.equal(sadhviRow.category, 'sadhvi');
  assert.ok(sadhviRow.photoVersion);

  const edit = { saintId: sadhvi.id, name: '  Revised name  ', category: 'sadhu', order: 'New order', city: '', note: 'Updated note' };
  await call('saints/edit', edit, null, 401);
  await call('saints/edit', edit, member.token, 403);
  await call('saints/edit', { ...edit, saintId: 'missing' }, admin.token, 404);
  await call('saints/edit', { ...edit, name: ' ' }, admin.token, 400);
  await call('saints/edit', { ...edit, category: 'other' }, admin.token, 400);
  const revised = await call('saints/edit', edit, admin.token);
  assert.equal(revised.id, sadhvi.id);
  assert.deepEqual(revised.state.saints.find(s => s.id === revised.id), {
    ...sadhviRow, name: 'Revised name', category: 'sadhu', order: 'New order', city: null, note: 'Updated note',
  });

  // Member fetches saint photo + 304 zero-BLOB read
  const fetched = await worker.fetch(
    new Request(`https://local/saints/${sadhvi.id}/photo?v=${encodeURIComponent(sadhviRow.photoVersion)}`, {
      headers: { Authorization: 'Bearer ' + member.token },
    }),
    env,
  );
  assert.equal(fetched.status, 200);
  assert.equal(fetched.headers.get('content-type'), 'image/jpeg');
  assert.equal(fetched.headers.get('cache-control'), 'private, max-age=604800, immutable');
  const saintEtag = fetched.headers.get('etag');
  assert.equal(saintEtag, `"${sadhviRow.photoVersion}"`);
  assert.deepEqual(new Uint8Array(await fetched.arrayBuffer()), img1);

  queries.length = 0;
  const hit304 = await worker.fetch(
    new Request(`https://local/saints/${sadhvi.id}/photo`, {
      headers: { Authorization: 'Bearer ' + member.token, 'If-None-Match': saintEtag },
    }),
    env,
  );
  assert.equal(hit304.status, 304);
  assert.equal(hit304.headers.get('cache-control'), 'private, no-cache');
  assert.equal(queries.some(q => /\bbytes\b/i.test(q)), false, '304 probe must never select BLOB bytes');

  // Permissions & upload/replace/remove via /saints/photo & /saints/photo/remove
  const nonAdminErr = await call('saints/photo', { saintId: sadhu.id, dataUrl: dataUrl2 }, member.token, 403);
  assert.equal(nonAdminErr.error, 'Only admins can update saint photos.');
  await call('saints/photo/remove', { saintId: sadhvi.id }, member.token, 403);
  await call('saints/photo', { saintId: 'missing', dataUrl: dataUrl2 }, admin.token, 404);
  await call('saints/photo/remove', { saintId: 'missing' }, admin.token, 404);

  const uploaded = await call('saints/photo', { saintId: sadhu.id, dataUrl: dataUrl2 }, admin.token);
  const sadhuPhotoVer = uploaded.state.saints.find(s => s.id === sadhu.id).photoVersion;
  assert.ok(sadhuPhotoVer);
  const fetched2 = await worker.fetch(
    new Request(`https://local/saints/${sadhu.id}/photo`, {
      headers: { Authorization: 'Bearer ' + member.token },
    }),
    env,
  );
  assert.equal(fetched2.status, 200);
  assert.equal(fetched2.headers.get('content-type'), 'image/png');
  assert.deepEqual(new Uint8Array(await fetched2.arrayBuffer()), img2);

  const removed = await call('saints/photo/remove', { saintId: sadhu.id }, admin.token);
  assert.equal(removed.state.saints.find(s => s.id === sadhu.id).photoVersion, null);
  const afterRemove = await worker.fetch(
    new Request(`https://local/saints/${sadhu.id}/photo`, {
      headers: { Authorization: 'Bearer ' + member.token },
    }),
    env,
  );
  assert.equal(afterRemove.status, 404);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('admin mark Vihar completed/reopen, completion guards, and registeredUserIds / presentUserIds', async t => {
  const { db, DB, BETTER_AUTH_SECRET } = createInstrumentedHarness(t);
  const env = { DB, BETTER_AUTH_SECRET };

  async function call(path, data, token, status = 200) {
    const req = new Request('https://local/' + path, {
      method: data !== undefined ? 'POST' : 'GET',
      body: data !== undefined ? JSON.stringify(data) : undefined,
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    const res = await worker.fetch(req, env);
    const result = await res.json();
    assert.equal(res.status, status, `${path} ${result.error || ''}`);
    return result;
  }

  const admin = await call('signup', {
    name: 'Complete Admin', mobile: '9000000120', city: 'Pune', state: 'Maharashtra', password: 'Six!42',
  });
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const member1 = await call('signup', {
    name: 'Sevak One', mobile: '9000000121', city: 'Pune', state: 'Maharashtra', password: 'Six!42',
  });
  const member2 = await call('signup', {
    name: 'Sevak Two', mobile: '9000000122', city: 'Nashik', state: 'Maharashtra', password: 'Six!42',
  });

  const today = day();
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  const created = await call('vihars', {
    title: 'Active Completion Walk',
    startSlot: 'morning',
    startDate: today,
    endDate: today,
    sanghId: 'SANGH001',
    startCity: 'Pune',
    routeSegments: [{ to: 'Derasar', km: 4 }],
  }, admin.token);

  await call('register', { viharId: created.id }, admin.token);
  await call('register', { viharId: created.id }, member1.token);
  await call('attendance/admin', { viharId: created.id, userId: member1.currentUserId, present: true }, admin.token);

  // Regular member sees registeredUserIds & presentUserIds on Vihar without seeing other users' attendance rows
  const member2State = await call('state', undefined, member2.token);
  const vFromMember2 = member2State.state.vihars.find(v => v.id === created.id);
  assert.deepEqual([...vFromMember2.registeredUserIds].sort(), [admin.currentUserId, member1.currentUserId].sort());
  assert.deepEqual(vFromMember2.presentUserIds, [member1.currentUserId]);
  assert.equal(member2State.state.attendance.length, 0);
  assert.equal(member2State.state.registrations.length, 0);

  // Non-admin cannot mark completed
  const errMember = await call('vihars/complete', { viharId: created.id }, member1.token, 403);
  assert.equal(errMember.error, 'Only admins can mark a Vihar completed.');
  await call('vihars/complete', { viharId: 'missing' }, admin.token, 404);
  await call('vihars/complete', { viharId: created.id, completed: 'yes' }, admin.token, 400);

  // Admin marks Vihar completed
  const done = await call('vihars/complete', { viharId: created.id }, admin.token);
  const doneVihar = done.state.vihars.find(v => v.id === created.id);
  assert.equal(doneVihar.status, 'completed');
  assert.ok(doneVihar.completedAt);
  assert.equal(doneVihar.completedBy, admin.currentUserId);

  // Participation mutations are blocked on completed Vihar
  await call('register', { viharId: created.id }, member2.token, 400);
  await call('register/withdraw', { viharId: created.id }, member1.token, 400);
  await call('register/remove', { viharId: created.id, userId: member1.currentUserId }, admin.token, 400);
  await call('attendance', { viharId: created.id }, admin.token, 400);
  await call('attendance/admin', { viharId: created.id, userId: admin.currentUserId, present: true }, admin.token, 400);

  const correction = {viharId:created.id,userId:admin.currentUserId,present:true,date:today};
  await call('attendance/admin', correction, member1.token, 403);
  await call('attendance/admin', {...correction,date:yesterday}, admin.token, 400);
  await call('attendance/admin', correction, admin.token);
  const fixed = await call('attendance/admin', {...correction,present:false}, admin.token);
  assert.deepEqual(fixed.state.vihars.find(v=>v.id===created.id).presentUserIds,[member1.currentUserId]);
  const history = await call('state',undefined,member1.token);
  assert.equal(history.state.attendance.find(a=>a.viharId===created.id).verified,true);
  // Reopen via parameterized route POST /vihars/:id/complete with { completed: false }
  const reopened = await call(`vihars/${created.id}/complete`, { completed: false }, admin.token);
  const reopenedVihar = reopened.state.vihars.find(v => v.id === created.id);
  assert.equal(reopenedVihar.status, 'active');
  assert.equal(reopenedVihar.completedAt, null);
  assert.equal(reopenedVihar.completedBy, null);

  // The saved profile determines eligibility even when a shared link or old client supplies a city.
  await call('register', { viharId: created.id, city: 'Pune' }, member2.token, 403);
  await call('profile', { name: 'Sevak Two', mobile: '9000000122', city: '  pUNE ', state: 'Maharashtra' }, member2.token);
  await call('register', { viharId: created.id }, member2.token);
  const afterPresent = await call('attendance/admin', { viharId: created.id, userId: member2.currentUserId, present: true }, admin.token);
  const updatedV = afterPresent.state.vihars.find(v => v.id === created.id);
  assert.equal(updatedV.registeredUserIds.length, 3);
  assert.deepEqual([...updatedV.presentUserIds].sort(), [member1.currentUserId, member2.currentUserId].sort());

  const remote = await call('vihars', {
    title: 'Remote walk', startDate: today, endDate: today, startSlot: 'morning',
    sanghId: 'SANGH001', startCity: 'Navi Mumbai', startPlace: 'Temple, Sector 6',
    routeSegments: [{ to: 'Station', km: 3 }],
  }, admin.token);
  const walk = remote.state.vihars.find(v => v.id === remote.id);
  assert.deepEqual(walk.registeredUserIds, []);
  assert.equal(walk.routeSegments[0].from, 'Temple, Sector 6');
  await call('register', { viharId: remote.id }, admin.token, 403);
  await call('profile', { name: 'Sevak Two', mobile: '9000000122', city: 'NAVI   MUMBAI', state: 'Maharashtra' }, member2.token);
  const joined = await call('register', { viharId: remote.id }, member2.token);
  assert.equal(joined.state.registrations.length, 2);

  // Past-date Vihar cannot be reopened
  db.prepare(`INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,status,approval_status,distance_km,created_by)
    VALUES('v-past','SANGH001','Past Walk','Pune','Temple',?,?,'completed','approved',2,?)`).run(yesterday, yesterday, admin.currentUserId);
  await call('vihars/complete', { viharId: 'v-past', completed: false }, admin.token, 400);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('public /.well-known/assetlinks.json and /v/:id OG share page (XSS-safe, no PII, 404 for hidden)', async t => {
  const { db, DB, BETTER_AUTH_SECRET } = createInstrumentedHarness(t);
  const env = { DB, BETTER_AUTH_SECRET };

  // 1. Assetlinks endpoint is public, cached, and contains exact Android package + SHA-256 fingerprint
  const alRes = await worker.fetch(new Request('https://vihar-hub.example.org/.well-known/assetlinks.json'), env);
  assert.equal(alRes.status, 200);
  assert.equal(alRes.headers.get('cache-control'), 'public, max-age=3600');
  assert.equal(alRes.headers.get('vary'), null);
  const alBody = await alRes.json();
  assert.equal(Array.isArray(alBody), true);
  assert.equal(alBody[0].target.package_name, 'com.piyushkumat.jainviharseva');
  assert.deepEqual(alBody[0].target.sha256_cert_fingerprints, [
    'F4:29:F0:0C:AC:86:E2:47:A3:F6:76:B7:1B:D1:A8:62:D4:63:C6:1C:FF:15:32:CE:DB:3E:A6:8B:11:D9:9F:E6',
  ]);

  // 2. Seed an admin and create a Vihar containing HTML/XSS characters and private schedule/routeNote
  const adminRes = await worker.fetch(new Request('https://vihar-hub.example.org/signup', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Private Organiser Name',
      mobile: '9988776655',
      city: 'Pune',
      state: 'Maharashtra',
      password: 'Six!42',
    }),
  }), env);
  const admin = await adminRes.json();
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);

  const today = day();
  const vRes = await worker.fetch(new Request('https://vihar-hub.example.org/vihars', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + admin.token },
    body: JSON.stringify({
      title: 'Seva <script>alert("xss")</script> & Walk',
      startDate: today,
      endDate: today,
      sanghId: 'SANGH001',
      startCity: '<b>Pune</b>',
      startSlot: 'morning',
      sadhuName: 'Acharya "Shri" Ji',
      sadhuCount: 3,
      sadhviName: 'Sadhvi <Ji>',
      sadhviCount: 2,
      schedule: 'SECRET_SCHEDULE_9988776655',
      routeNote: 'SECRET_NOTE_PRIVATE',
      routeSegments: [{ to: 'Derasar & Hall', km: 5.5 }],
    }),
  }), env);
  const created = await vRes.json();

  // Public GET /v/:id without auth returns 200 HTML with OG tags, escaped HTML, deep links, APK link, NO PII
  const shareRes = await worker.fetch(
    new Request(`https://vihar-hub.example.org/v/${encodeURIComponent(created.id)}`),
    env,
  );
  assert.equal(shareRes.status, 200);
  assert.match(shareRes.headers.get('content-type') || '', /^text\/html/i);
  assert.equal(shareRes.headers.get('vary'), null);
  const html = await shareRes.text();
  assert.match(html, /property="og:title"/);
  assert.match(html, /property="og:description"/);
  assert.match(html, /property="og:type" content="website"/);
  assert.match(html, /property="og:site_name" content="Vihar Hub"/);
  assert.ok(html.includes(`https://vihar-hub.example.org/v/${encodeURIComponent(created.id)}`));
  assert.ok(html.includes(`intent://vihar/${encodeURIComponent(created.id)}#Intent;scheme=jainviharseva;package=com.piyushkumat.jainviharseva;end`));
  assert.ok(html.includes(`jainviharseva://vihar/${encodeURIComponent(created.id)}`));
  assert.ok(html.includes('https://github.com/Piyush-kumat/jain-vihar-seva/releases/latest'));
  assert.ok(html.includes('Shrirampur Jain Sangh'));
  assert.ok(html.includes('5.5 km'));
  // Escaped XSS payloads, never raw script tags
  assert.equal(html.includes('<script>alert'), false);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.equal(html.includes('<b>Pune</b>'), false);
  assert.ok(html.includes('&lt;b&gt;Pune&lt;/b&gt;'));
  // Zero PII or private notes
  assert.equal(html.includes('9988776655'), false);
  assert.equal(html.includes('Private Organiser Name'), false);
  assert.equal(html.includes('SECRET_SCHEDULE_9988776655'), false);
  assert.equal(html.includes('SECRET_NOTE_PRIVATE'), false);

  // 3. Missing, cancelled, and pending Vihars return 404 HTML
  db.prepare(`INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,status,approval_status,distance_km)
    VALUES('v-canc','SANGH001','Cancelled','Pune','Temple',?,?,'cancelled','approved',2)`).run(today, today);
  db.prepare(`INSERT INTO vihars(id,sangh_id,title,start_city,destination,start_date,end_date,status,approval_status,distance_km)
    VALUES('v-pend','SANGH001','Pending','Pune','Temple',?,?,'planned','pending',2)`).run(today, today);
  for (const hiddenId of ['does-not-exist', 'v-canc', 'v-pend']) {
    const r = await worker.fetch(new Request(`https://vihar-hub.example.org/v/${hiddenId}`), env);
    assert.equal(r.status, 404, `Expected 404 for /v/${hiddenId}`);
    assert.match(r.headers.get('content-type') || '', /^text\/html/i);
    const bodyText = await r.text();
    assert.match(bodyText, /Vihar not found/i);
  }
});

test('only a super admin can grant State Admin access to an approved member', async t => {
  const { db, DB, BETTER_AUTH_SECRET } = createInstrumentedHarness(t);
  async function post(path, data, token, status = 200) {
    const response = await worker.fetch(new Request('https://local/' + path, {
      method: 'POST',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(data),
    }), { DB, BETTER_AUTH_SECRET });
    const result = await response.json();
    assert.equal(response.status, status, result.error || path);
    return result;
  }
  const profile = { name: 'Example', city: 'Pune', state: 'Maharashtra', password: 'Six!42' };
  const owner = await post('signup', { ...profile, mobile: '9000000031' });
  const member = await post('signup', { ...profile, mobile: '9000000032' });
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(owner.currentUserId);
  const grant = { userId: member.currentUserId, role: 'super_admin' };
  await post('members/promote', grant, null, 401);
  await post('members/promote', grant, member.token, 403);
  await post('members/promote', { userId: owner.currentUserId }, owner.token, 409);
  await post('members/promote', { userId: 'missing' }, owner.token, 409);
  db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(member.currentUserId);
  await post('members/promote', grant, owner.token, 409);
  db.prepare("UPDATE users SET status='approved' WHERE id=?").run(member.currentUserId);
  const result = await post('members/promote', grant, owner.token);
  assert.equal(result.state.users.find(u => u.id === member.currentUserId).role, 'State Admin');
  await post('members/promote', grant, owner.token, 409);
  await post('members/promote', grant, member.token, 403);
  await post('saints', { name: 'Example Saint', category: 'sadhu' }, member.token);
  const logs = db.prepare("SELECT * FROM audit_logs WHERE action='grant_state_admin'").all();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].actor_id, owner.currentUserId);
  assert.equal(logs[0].entity_id, member.currentUserId);
});
