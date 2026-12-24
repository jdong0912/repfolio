import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { journeySnapshot } from '../app/journey.js';

const dates = (...days) => days.map(date => Object.freeze({ date }));
const strength = dates('2029-03-20', '2030-12-31', '2030-12-31', '2031-01-01', '2031-03-01', '2031-03-31');
const cardio = dates('2030-12-31', '2030-12-31', '2031-03-01', '2031-03-02');
const today = '2031-03-31';

test('journey deduplicates dates per type and lifetime union; chart uses the latest 12 civil months', () => {
  const s = journeySnapshot({ workouts: Object.freeze(strength), cardio: Object.freeze(cardio) }, today);
  assert.equal(s.first, '2029-03-20');
  assert.deepEqual([s.total, s.strength, s.cardio], [6, 5, 3]);
  assert.equal(s.months.length, 12);
  assert.equal(s.months[0].key, '2030-04');
  assert.deepEqual(s.months.slice(-4).map(m => [m.key, m.total, m.strength, m.cardio]), [
    ['2030-12',1,1,1], ['2031-01',1,1,0], ['2031-02',0,0,0], ['2031-03',3,2,2],
  ]);
  const moved = journeySnapshot({ workouts: [...strength.slice(0,-1), {date:'2031-04-01'}], cardio }, today);
  assert.equal(moved.strength, 4); assert.equal(moved.total, 5);
  assert.equal(moved.months[11].total, 2);
  assert.equal(journeySnapshot({workouts:strength.slice(2), cardio},today).first,'2030-12-31');
});

test('journey handles empty history, ignored future records, 31-day scale and year rollover', () => {
  const blank = journeySnapshot({ cardio: dates('2032-05-01') }, today);
  assert.equal(blank.first, null); assert.equal(blank.total, 0);
  assert(blank.months.every(m => !m.total && !m.strength && !m.cardio));
  const all = Array.from({length:31},(_,i)=>({date:'2031-03-'+String(i+1).padStart(2,'0')}));
  const full = journeySnapshot({workouts:all},today);
  assert.equal(full.months[11].total,31); assert(full.ceiling >= 31);
  const next = journeySnapshot({workouts:all},'2032-03-01');
  assert.equal(next.total,31); assert.equal(next.months[0].key,'2031-04'); assert.equal(next.months[11].key,'2032-03');
  assert(next.months.every(m=>!m.total));
});

test('journey respects the local civil day in both New York and Tokyo, without reparsing saved days', () => {
  const script = `
    import { journeySnapshot } from './app/journey.js';
    import { localWorkoutDate } from './app/workout-model.js';
    const day = localWorkoutDate(new Date('2031-04-01T01:30:00Z'));
    const s = journeySnapshot({workouts:[{date:'2031-03-01'},{date:'2031-04-01'}]},day);
    console.log(JSON.stringify([day,s.months.at(-1).key,s.total,s.months.find(m=>m.key==='2031-03').total]));
  `;
  for (const [zone,expected] of [['America/New_York',['2031-03-31','2031-03',1,1]], ['Asia/Tokyo',['2031-04-01','2031-04',2,1]]]) {
    const result = spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,TZ:zone},encoding:'utf8'});
    assert.equal(result.status,0,result.stderr); assert.deepEqual(JSON.parse(result.stdout),expected);
  }
});
