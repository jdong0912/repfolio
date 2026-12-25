import assert from 'node:assert/strict';
import test from 'node:test';
import { formatJourneyHours, hourMs, journeySnapshot } from '../app/journey-model.js';

const strength=(date,elapsed_ms,running_since=null)=>Object.freeze({date,elapsed_ms,running_since});
const cardio=(date,duration_s,type='hike')=>Object.freeze({date,duration_s,type});
const today='2031-03-31';

test('duration sums saved sessions per channel without changing day deduplication or dates',()=>{
  const data=Object.freeze({
    workouts:Object.freeze([
      strength('2029-03-20',2*hourMs),
      strength('2030-12-31',hourMs), strength('2030-12-31',hourMs/2),
      strength('2031-01-01',0), strength('2031-01-01',hourMs,12345),
      strength('2031-03-31',30780000),
      strength('2031-04-01',10*hourMs),
    ]),
    cardio:Object.freeze([
      cardio('2030-12-31',1800,'hyrox'),cardio('2030-12-31',600,'hiit'),
      cardio('2031-02-01',1200,'hike'),cardio('2031-03-31',7.75*3600,'cycling'),
      cardio('2032-01-01',3600),
    ]),
  });
  const snapshot=structuredClone(data), s=journeySnapshot(data,today);
  assert.deepEqual(data,snapshot);
  assert.deepEqual([s.first,s.total,s.strength,s.cardio,s.ceiling],['2029-03-20',5,4,3,8]);
  assert.equal(s.months.length,12);assert.equal(s.months[0].key,'2030-04');
  const [dec,jan,feb,mar]=s.months.slice(-4);
  assert.deepEqual([dec.total,dec.strength,dec.cardio],[1,1,1]);
  assert.deepEqual(dec.durations,{total:1.5*hourMs+2400000,strength:1.5*hourMs,cardio:2400000});
  assert.deepEqual(jan.durations,{total:null,strength:null,cardio:0});
  assert.deepEqual(feb.durations,{total:1200000,strength:0,cardio:1200000});
  assert.deepEqual(mar.durations,{total:58680000,strength:30780000,cardio:27900000});
  assert.deepEqual(s.durations,{total:2*hourMs+1.5*hourMs+58680000+3600000,strength:2*hourMs+1.5*hourMs+30780000,cardio:27900000+3600000});
  assert.equal(s.durationCeiling,20*hourMs);
  assert.equal(journeySnapshot({workouts:[strength(today,106200000)]},today).durationCeiling,30*hourMs);
  assert.equal(journeySnapshot({cardio:[cardio(today,900)]},today).durationCeiling,0.4*hourMs);
  assert.deepEqual(Object.values(mar.durations).map(v=>formatJourneyHours(v,{monthly:true})),['16.3','8.6','7.8']);
  assert.deepEqual(Object.values(mar.durations).map(v=>formatJourneyHours(v)),['16','9','8']);
  assert.equal(formatJourneyHours(jan.durations.total),'—');
  assert.equal(formatJourneyHours(feb.durations.strength,{monthly:true}),'0.0');
});

test('all unknown, known zero contribution and truly empty history are distinct',()=>{
  const unknown=[strength('2031-02-01',0),strength('2031-02-02',120000,1000),{date:'2031-02-03'}];
  let s=journeySnapshot({workouts:unknown},today);
  assert.equal(s.total,3);assert.deepEqual(s.durations,{total:null,strength:null,cardio:0});
  assert.deepEqual(s.months.at(-2).durations,s.durations);
  assert.deepEqual(s.months.at(-1).durations,{total:0,strength:0,cardio:0});
  assert.deepEqual(s.months[0].durations,{total:0,strength:0,cardio:0});
  s=journeySnapshot({workouts:[...unknown,strength('2031-02-03',15*60000)],cardio:[]},today);
  assert.deepEqual(s.durations,{total:900000,strength:900000,cardio:0});
  s=journeySnapshot({workouts:unknown,cardio:[cardio('2031-02-01',1)]},today);
  assert.deepEqual(s.durations,{total:1000,strength:null,cardio:1000});
  s=journeySnapshot({workouts:[strength('2031-04-01',hourMs)],cardio:[cardio('2032-01-01',3600)]},today);
  assert.equal(s.first,null);assert.equal(s.total,0);assert.deepEqual(s.durations,{total:0,strength:0,cardio:0});
  assert(s.months.every(m=>m.durations.total===0));assert(s.durationCeiling>0);
});

test('round half-up using raw integer milliseconds, support very large valid durations without a capped axis',()=>{
  for(const [ms,whole,tenth] of [[0,'0','0.0'],[179999,'0','0.0'],[180000,'0','0.1'],[1799999,'0','0.5'],[1800000,'1','0.5'],[30780000,'9','8.6'],[null,'—','—']]){
    assert.equal(formatJourneyHours(ms),whole);assert.equal(formatJourneyHours(ms,{monthly:true}),tenth);
  }
  const large=8.64e15;
  const s=journeySnapshot({workouts:[strength('2031-03-01',large),strength('2031-03-02',large)],cardio:[cardio('2031-03-03',599999)]},today);
  assert(s.durationCeiling>=s.durations.total);
  assert(Number.isFinite(s.durationCeiling));
  assert(s.durations.strength>Number.MAX_SAFE_INTEGER);
  assert(!formatJourneyHours(s.durations.total,{monthly:true}).includes('e'));
  assert.equal(s.total,3);
  const shifted=journeySnapshot({workouts:[strength('2030-12-31',hourMs)],cardio:[cardio('2031-01-01',3600)]},'2031-01-01');
  assert.equal(shifted.months[0].key,'2030-02');assert.equal(shifted.months.at(-1).key,'2031-01');
  assert.deepEqual(shifted.months.slice(-2).map(m=>m.durations.total),[hourMs,hourMs]);
});


test('exact valid elapsed sum beyond MAX_SAFE_INTEGER rounds one millisecond below or at the half boundary',()=>{
  const base=3000000000n*BigInt(hourMs), first=8000000000000000n;
  const split=sum=>[strength(today,Number(first)),strength(today,Number(sum-first))];
  for(const [offset,whole,tenth] of [
    [179999n,'3000000000','3000000000.0'],
    [180000n,'3000000000','3000000000.1'],
    [1799999n,'3000000000','3000000000.5'],
    [1800000n,'3000000001','3000000000.5'],
  ]) {
    const sum=base+offset, workouts=split(sum);
    assert(workouts.every(w=>Number.isSafeInteger(w.elapsed_ms)&&w.elapsed_ms<=8.64e15));
    const s=journeySnapshot({workouts},today);
    assert.equal(s.durations.strength,sum);assert.equal(s.durations.total,sum);
    assert.equal(s.months.at(-1).durations.total,sum);
    assert.equal(formatJourneyHours(s.durations.total),whole);
    assert.equal(formatJourneyHours(s.durations.total,{monthly:true}),tenth);
    assert(s.durationCeiling>=sum);
  }
  const sum=base+179999n;
  const both=journeySnapshot({workouts:split(sum-1000n),cardio:[cardio(today,1)]},today);
  assert.equal(both.durations.total,sum);assert.equal(both.durations.cardio,1000);
  assert.equal(formatJourneyHours(both.durations.total,{monthly:true}),'3000000000.0');
  // This demonstrates the exact failure of summing using Number before rounding.
  assert.notEqual(BigInt(Number(sum)),sum);
});
