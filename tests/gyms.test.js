import assert from 'node:assert/strict';
import test from 'node:test';
import { matchGyms } from '../app/gyms.js';

const gyms = Object.freeze([
  Object.freeze({ id: 'a', name: 'Café Strength', city: 'Beijing', notes: 'optional hidden note' }),
  Object.freeze({ id: 'b', name: '山峰训练房', city: '北京' }),
  Object.freeze({ id: 'c', name: 'Coast Athletics' }),
]);

test('gym search uses only the known name and city and accepts IME-composed text', () => {
  assert.deepEqual(matchGyms(gyms, '  CAFE\u0301 streng  '), [gyms[0]]);
  assert.deepEqual(matchGyms(gyms, '北京'), [gyms[1]]);
  assert.deepEqual(matchGyms(gyms, 'coast'), [gyms[2]]);
  assert.deepEqual(matchGyms(gyms, 'hidden note'), []);
});

test('the scaffold preserves input order without writing to the source snapshot', () => {
  assert.equal(matchGyms(gyms, '   '), gyms);
  assert.deepEqual(matchGyms(gyms, 'strength Beijing'), [gyms[0]]);
  assert.deepEqual(gyms.map(({ id }) => id), ['a', 'b', 'c']);
});
