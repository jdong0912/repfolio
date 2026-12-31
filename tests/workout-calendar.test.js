import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shiftWorkoutMonth, workoutMonthWeeks, groupWorkoutDates, recordFacts } from '../app/workout-calendar.js';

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
  assert.equal(may[5][2].date, '2022-06-01');
  assert.equal(weeks('2028-02-01').flat().filter((item) => item.date.startsWith('2028-02')).length, 29);
  assert.equal(weeks('2028-02-01')[0][1].date, '2028-02-01');
  assert.equal(weeks('0001-01-02')[0][0].date, '0001-01-01');
  assert(weeks('9999-12-01').at(-1).some(({ day, date }) => !day && !date));
});

test('each visible neighboring date has its own exact civil date across month and year boundaries', () => {
  for (const date of ['2027-01-01','2027-12-31','2028-01-01','2028-02-01','2028-03-01','2027-11-01']) {
    const dates = workoutMonthWeeks(date).flat().map(cell=>cell.date);
    assert.equal(dates.length, new Set(dates).size);
    for(let i=1;i<dates.length;i++) {
      const next = new Date(dates[i-1]+'T00:00:00Z');
      next.setUTCDate(next.getUTCDate()+1);
      assert.equal(dates[i],next.toISOString().slice(0,10));
    }
  }
  assert.equal(workoutMonthWeeks('2028-01-01')[0][0].date,'2027-12-27');
  assert.equal(workoutMonthWeeks('2028-03-01')[0][1].date,'2028-02-29');
  assert.equal(workoutMonthWeeks('2027-12-01').at(-1).at(-1).date,'2028-01-02');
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

test('strength summaries split completed sets by saved warmup flag, including orphan movements', () => {
  const work = Object.freeze({ warmup:false, done:true });
  const warmup = Object.freeze({ warmup:true, done:true });
  const draftWarmup = Object.freeze({ warmup:true, done:false });
  const draftWork = Object.freeze({ warmup:false, done:false });
  const summary = (sets) => recordFacts({elapsed_ms:0, actions:[{sets}]});
  const r = {elapsed_ms:240000, actions:[{sets:[work, draftWork, draftWarmup]},
    {kind:'historical_orphan', sets:[work, warmup]}]};
  assert.deepEqual(recordFacts(r), ['正式 2 组', '热身 1 组', '4 分钟']);
  assert.deepEqual(summary([work, draftWarmup]), ['正式 1 组']);
  assert.deepEqual(summary([warmup, draftWork]), ['热身 1 组']);
  assert.deepEqual(summary([draftWarmup, draftWork]), []);
  assert.deepEqual(recordFacts({elapsed_ms:0, running_since:100, actions:[]}), []);
  assert.deepEqual(recordFacts({elapsed_ms:60000, actions:[]}), ['1 分钟']);
});

test('cardio summaries continue to show one recorded metric with duration', () => {
  assert.deepEqual(recordFacts({cardio:true, type:'stairs', duration_s:56, floors:12, steps:320}), ['56 秒', '12 层']);
  assert.deepEqual(recordFacts({cardio:true, type:'hiit', duration_s:900, distance_km:40}), ['15 分钟']);
  assert.deepEqual(recordFacts({cardio:true, type:'run', duration_s:1500, distance_km:3.2}), ['25 分钟', '3.2 km']);
});

test('calendar palette is closed for edits, forgiving for reads and isolated to one optional field', async () => {
  const { calendarColor, calendarPalette, setCalendarColor } = await import('../app/workout-model.js');
  const original = {id:'a', actions:[{note:'untouched'}], future:{nested:2}};
  const record = structuredClone(original);
  for (const value of [null, undefined, {}, ['blue'], '', '__proto__', 'url(test)']) {
    assert.equal(calendarColor(value), 'blue');
    assert.throws(() => setCalendarColor(record, value));
    assert.deepEqual(record, original);
  }
  assert.equal(Object.keys(calendarPalette).length, 6);
  for (const color of Object.keys(calendarPalette)) {
    setCalendarColor(record, color);
    assert.equal(calendarColor(record.calendar_color), color);
  }
  setCalendarColor(record, 'blue');
  assert.deepEqual(record, {...original, calendar_color:'blue'});
});
