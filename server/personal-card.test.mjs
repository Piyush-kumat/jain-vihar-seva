import assert from 'node:assert/strict';
import test from 'node:test';
import { personalCardStats } from '../src/store/personalCardStats.js';

const vihar = {
  id: 'current', startDate: '2026-05-30', endDate: '2026-06-02', distanceKm: 20,
  routeSegments: [{ day: 1, km: 5.5 }, { day: 2, km: 6.25 }, { day: 3, km: 8.25 }],
};
const record = (viharId, date, verified = true) => ({ viharId, date, verified });

test('daily distances come only from verified route days, newest first', () => {
  const { walkingDays } = personalCardStats(vihar, [
    record('current', '2026-05-30'), record('current', '2026-05-30'),
    record('current', '2026-05-31', false), record('current', '2026-06-01'),
    record('current', '2026-06-02'),
  ], new Map());
  assert.deepEqual(walkingDays, [
    { date: '2026-06-02', km: null }, { date: '2026-06-01', km: 8.25 }, { date: '2026-05-30', km: 5.5 },
  ]);
  assert.deepEqual(personalCardStats(vihar, [], new Map()).walkingDays, []);
});

test('previous Vihars are distinct, verified, and completed before this Vihar', () => {
  const prior = { status: 'completed', endDate: '2026-05-28' };
  const vihars = new Map([
    ['prior', prior], ['unverified', prior], ['ongoing', { ...prior, status: 'active' }],
    ['later', { ...prior, endDate: '2026-06-01' }],
    ['early', { ...prior, endDate: '2026-06-01', completedAt: '2026-05-28T04:00:00Z' }],
  ]);
  const rows = [...vihars.keys()].map(id => record(id, '2026-05-27', id !== 'unverified'));
  rows.push(record('prior', '2026-05-28'), record('current', '2026-05-30'));
  assert.equal(personalCardStats(vihar, rows, vihars).previousCount, 2);
});
