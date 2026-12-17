import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.mjs';
import { day } from '../src/rules.mjs';
import { regions } from '../../src/data/regions.mjs';

test('D1 signup, sign-out, sign-in, publishing, registration and check-in', async t => {
  assert.equal(new Set(regions).size,36);
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const name of ['0001_initial','0002_vihar_hub','0003_profile']) db.exec(readFileSync(new URL('../migrations/'+name+'.sql', import.meta.url),'utf8'));
  const DB = {
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args)})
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
    const res = await worker.fetch(req,{DB});
    const result = await res.json();
    assert.equal(res.status,status,path+' '+(result.error || ''));
    return result;
  }
  const profile = { name:'Example', mobile:'9000000001', city:'Pune', state:'Maharashtra', password:'Six!42' };
  await call('signup',{...profile,password:'short'},null,400);
  await call('signup',{...profile,state:'Unknown'},null,400);
  const first = await call('signup',profile);
  await call('logout',{},first.token);
  const admin = await call('login',profile);
  assert.equal(admin.currentUserId,first.currentUserId);
  db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(admin.currentUserId);
  const other = await call('signup',{...profile,mobile:'9000000002'});
  const pins = [[18.52,73.86],[18.53,73.87]];
  const trip = {title:'Walk',schedule:'Morning',startDate:day(),endDate:day(),sanghId:'SANGH001',startCity:'Pune',
    routeSegments:[{to:'Temple',km:1.24,pins}]};
  const created = await call('vihars',trip,admin.token);
  assert.deepEqual(created.state.vihars[0].routeSegments[0].pins,pins);
  assert.equal(created.state.registrations[0].userId,admin.currentUserId);
  await call('register',{viharId:created.id},other.token);
  const saved = await call('attendance',{viharId:created.id},other.token);
  assert.equal(saved.state.attendance.length,1);
  assert.equal(saved.state.rankings[0].monthly,1);
  assert.equal(saved.state.vihars[0].participants,2);
  assert.match(saved.state.users.find(u=>u.id===other.currentUserId).accountRef,/^[A-F0-9]{12}$/);
  assert.equal(saved.state.users.find(u=>u.id===admin.currentUserId).accountRef,null);
  assert.equal(saved.state.users.find(u=>u.id===admin.currentUserId).mobile,null);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
