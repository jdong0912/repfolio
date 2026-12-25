import assert from 'node:assert/strict';
import test from 'node:test';
import { groupWorkoutDates } from '../app/workout-calendar.js';
import { deleteSessionRecord, forgetSessionPosition, orderedSessions, saveDayOrder, sessionRef } from '../app/day-order.js';

const date = '2030-01-01', other = '2030-01-02';
const base = () => ({
  workouts: [{id:'a',date,created_at:8}, {id:'b',date,created_at:3}, {id:'c',date:other,created_at:1}],
  cardio: [{id:'a',date,created_at:20}],
});
const projection = data => [...data.workouts, ...data.cardio.map(r => ({...r,cardio:true}))];
const order = (data, d) => groupWorkoutDates(projection(data), data.session_day_order).get(d)?.map(sessionRef);
const initial = ['strength:a','strength:b','cardio:a'], mixed = ['cardio:a','strength:b','strength:a'];

test('custom day order is scoped, typed, read-only; mixed arrivals append; full manual return to default removes key', () => {
  const data = base();
  const before = structuredClone(data);
  assert.deepEqual(order(data,date),initial);
  saveDayOrder(data,date,initial,mixed);
  assert.deepEqual(data,{...before,session_day_order:{[date]:mixed}});
  assert.deepEqual(order(data,date),mixed);
  assert.deepEqual(order(data,other),['strength:c']);
  const subset = projection(data).filter(r => r.id === 'a');
  assert.deepEqual(orderedSessions(subset,mixed).map(sessionRef),['cardio:a','strength:a']);
  saveDayOrder(data,date,mixed,initial);
  assert.deepEqual(data,before);
  saveDayOrder(data,date,initial,mixed);
  data.workouts.push({id:'new',date,created_at:99});
  assert.deepEqual(order(data,date),[...mixed,'strength:new']);
  // Moving a record and subsequently returning it does not resurrect the former rank.
  forgetSessionPosition(data,date,'cardio:a');
  data.cardio[0].date = other;
  assert.deepEqual(order(data,date),['strength:b','strength:a','strength:new']);
  assert.deepEqual(order(data,other),['strength:c','cardio:a']);
  data.cardio[0].date = date;
  assert.deepEqual(order(data,date),['strength:b','strength:a','strength:new','cardio:a']);
  // Older clients could leave stale IDs behind; read must not rewrite even these.
  data.session_day_order[date].unshift('cardio:orphan');
  const stored = structuredClone(data);
  assert.deepEqual(order(data,date),['strength:b','strength:a','strength:new','cardio:a']);
  assert.deepEqual(data,stored);
  forgetSessionPosition(data,date,'strength:b');
  data.workouts = data.workouts.filter(r => r.id !== 'b');
  assert.deepEqual(order(data,date),['strength:a','strength:new','cardio:a']);
});

test('reject stale drafts, duplicate/cross-day/wrong-kind references without a partial mutation', () => {
  const data = base();
  for (const [expected, order] of [
    [mixed,mixed], [initial,['strength:a','strength:a','strength:b']],
    [initial,['cardio:a','strength:c','strength:a']], [initial,['cardio:b','strength:a','cardio:a']],
    [initial,initial.slice(0,2)],
  ]) {
    assert.throws(() => saveDayOrder(data,date,expected,order),/当天记录已变化/);
    assert.deepEqual(data,base());
  }
  data.workouts[1].date = other;
  const updated = structuredClone(data);
  assert.throws(() => saveDayOrder(data,date,initial,mixed),/当天记录已变化/);
  assert.deepEqual(data,updated);
});

test('deleting exact typed session removes only its own order reference; stale date fails closed',()=>{
  const data=base();saveDayOrder(data,date,initial,mixed);
  const before=structuredClone(data);
  assert.throws(()=>deleteSessionRecord(data,{id:'a',date:other,cardio:true},true),/训练记录已变化/);
  assert.deepEqual(data,before);
  deleteSessionRecord(data,{id:'a',date,cardio:true},true);
  assert.deepEqual(data.workouts,before.workouts);
  assert.deepEqual(data.cardio,[]);
  assert.deepEqual(data.session_day_order[date],['strength:b','strength:a']);
  deleteSessionRecord(data,{id:'a',date,cardio:true},false);deleteSessionRecord(data,{id:'b',date},false);
  assert.deepEqual(data.workouts,[before.workouts[2]]);
  assert.equal(data.session_day_order,undefined);
});

test('legacy unknown cardio flag on strength cannot select the opposite table',()=>{
  const data=base();data.workouts[0].cardio=true;
  const before=structuredClone(data);
  deleteSessionRecord(data,data.workouts[0],false);
  assert.deepEqual(data.cardio,before.cardio);
  assert.deepEqual(data.workouts,before.workouts.slice(1));
  assert.throws(()=>deleteSessionRecord(data,before.cardio[0]),/训练记录类型无效/);
});
