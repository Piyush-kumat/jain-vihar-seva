import test from 'node:test';
import assert from 'node:assert/strict';
import { rankSevaks } from '../src/data/rankings.mjs';

test('verified days count once with competition ties, all ranks and period boundaries', () => {
  const users = ['A','B','C','D','E','F','G'].map(name => ({
    name, id:name, role:name === 'F' ? 'Admin' : 'Sevak', status:'approved'
  }));
  const attendance = [];
  for (const [userId,n] of Object.entries({A:4,B:3,C:3,D:2,E:1,F:6})) {
    for (let i=1;i<=n;i++) attendance.push({userId,date:'2026-05-0'+i,verified:true});
  }
  attendance.push(attendance[0],{userId:'G',date:'2026-05-01',verified:false},
    {userId:'G',date:'2026-05-09',verified:true},{userId:'G',date:'2026-04-10',verified:true});
  const rank = (period,rankings) => rankSevaks({users,attendance,rankings},['Sevak'],period,'2026-05-08');
  const monthly = rank('monthly');
  assert.deepEqual(monthly.map(x=>x.rank),[1,2,2,4,5,'—']);
  assert.deepEqual(monthly.map(x=>x.attendanceCount),[4,3,3,2,1,0]);
  assert.equal(rank('annual').at(-1).rank,5);
  assert.deepEqual(rank('monthly',monthly.map(x=>({userId:x.user.id,monthly:x.attendanceCount}))),monthly);
});
