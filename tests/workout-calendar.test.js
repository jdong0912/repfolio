import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shiftWorkoutMonth, workoutMonthWeeks, groupWorkoutDates } from '../app/workout-calendar.js';

test('calendar month navigation clamps days across leap years and years, within the schema range', () => {
  assert.equal(shiftWorkoutMonth('2027-12-31', 1), '2028-01-31');
  assert.equal(shiftWorkoutMonth('2028-01-31', -1), '2027-12-31');
  assert.equal(shiftWorkoutMonth('2028-01-31', 1), '2028-02-29');
  assert.equal(shiftWorkoutMonth('2028-02-29', 1, 31), '2028-03-31');
  assert.equal(shiftWorkoutMonth('2100-01-31', 1), '2100-02-28');
  assert.equal(shiftWorkoutMonth('2000-03-31', -1), '2000-02-29');
  assert.equal(shiftWorkoutMonth('0001-01-01', -1), null);
  assert.equal(shiftWorkoutMonth('9999-12-01', 1), null);
});

test('calendar weeks run Monday to Sunday, including six-row and ancient months', () => {
  const weeks = (date) => workoutMonthWeeks(date);
  const may = weeks('2022-05-10');
  assert.equal(may.length, 6);
  assert.deepEqual(may[0].map(({ day }) => day), [25, 26, 27, 28, 29, 30, 1]);
  assert.equal(may[5][1].date, '2022-05-31');
  assert.equal(may[5][2].date, undefined);
  assert.equal(weeks('2028-02-01').flat().filter((item) => item.date).length, 29);
  assert.equal(weeks('2028-02-01')[0][1].date, '2028-02-01');
  assert.equal(weeks('0001-01-02')[0][0].date, '0001-01-01');
  assert(weeks('9999-12-01').at(-1).some(({ day, date }) => !day && !date));
});

test('calendar groups use the existing created-at order and stable id tie-breaker without mutating originals', () => {
  const source = [
    { id: 'd', created_at: 6, date: '2028-02-02' }, { id: 'a', created_at: 4, date: '2028-02-02' },
    { id: 'b', created_at: 6, date: '2028-02-02' }, { id: 'c', created_at: 12, date: '2028-02-03' },
  ];
  const days = groupWorkoutDates(source);
  assert.deepEqual(days.get('2028-02-02').map(({ id }) => id), ['b', 'd', 'a']);
  assert.deepEqual(days.get('2028-02-03').map(({ id }) => id), ['c']);
  assert.deepEqual(source.map(({ id }) => id), ['d', 'a', 'b', 'c']);
});
