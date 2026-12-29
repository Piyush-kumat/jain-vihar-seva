import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStateIndexes } from '../src/store/indexes.js';

test('only verified attendance counts and multiple days count as one Vihar', () => {
  const attendance = [
    {userId:'admin',viharId:'one',date:'2026-01-01',verified:false},
    {userId:'member',viharId:'one',date:'2026-01-01',verified:true},
    {userId:'member',viharId:'one',date:'2026-01-02',verified:true},
    {userId:'member',viharId:'two',date:'2026-01-02',verified:true},
  ];
  const index = buildStateIndexes({attendance, registrations:[{userId:'admin',viharId:'one'}]});
  assert.equal(index.userCountsMap.get('admin').attended, 0);
  assert.equal(index.userCountsMap.get('member').attended, 2);
  assert.equal(index.viharCountsMap.get('one').attended, 1);
  assert.equal(index.attByUser.get('member').length, 3);
  assert.equal(index.attByUser.get('admin').length, 1);
});

import { personalHistory } from '../src/store/indexes.js';
import { validAttendanceDate } from '../src/data/attendanceDates.mjs';

test('history keeps unmarked registrations separate from verified days and other users', () => {
  const dates = ['2026-01-01','2026-01-02'];
  const index = buildStateIndexes({
    vihars: ['one','two','three'].map(id=>({id,startDate:dates[0],status:'completed'})),
    registrations: ['one','two','three'].map(viharId=>({viharId,userId:viharId==='three'?'other':'member'})),
    attendance: dates.map(date=>({date,userId:'member',viharId:'one',verified:true})),
  });
  const rows = personalHistory(index,'member');
  assert.equal(rows.length,3);
  assert.equal(rows.find(r=>r.registrationOnly && r.ended).viharId,'two');
  assert.equal(index.userCountsMap.get('member').attended,1);
});

test('corrections respect India completion date, calendar validity and today', () => {
  const valid = date => validAttendanceDate(date,'2026-02-27','2026-03-04','2026-02-28T20:00:00Z','2026-03-03');
  assert.equal(valid('2026-03-01'),true);
  for (const date of ['2026-02-26','2026-02-29','2026-03-02',null]) assert.equal(valid(date),false);
  assert.equal(validAttendanceDate('2026-03-04','2026-03-01','2026-03-05',null,'2026-03-03'),false);
});
