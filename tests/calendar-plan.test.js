import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, validate, canImport, remove } from '../app/model.js';
import { pack, unpack } from '../app/archive.js';
import { buildAnalysisExport } from '../app/analysis-export.js';
import { writeCalendarPlan } from '../app/calendar-plan.js';
import { journeySnapshot } from '../app/journey-model.js';

const date = '2028-02-29', before = '2028-02-28', after = '2028-03-01';
const snapshot = () => ({data:{...empty(),gyms:[{id:'g',name:'合成馆',city:'示例市'}]},media:new Map()});
const change = {theme:'  UPPER  ',gym_id:'g'};

test('civil-date calendar intent is never an actual training day; ZIP and analysis retain distinct facts', async () => {
  const initial = snapshot(), {data,media} = initial;
  const old = await unpack(await pack(initial));
  assert.equal(old.data.calendar_plans, undefined);
  const stats = journeySnapshot(data,date);
  writeCalendarPlan(data, date, undefined, change, before);
  const [plan] = data.calendar_plans;
  assert.equal(plan.theme,'UPPER');
  assert.throws(()=>writeCalendarPlan(data,date,null,change,before));
  plan.extension = 42;
  remove(data,'gyms','g');
  assert.equal(canImport(initial),false);
  const previous = {...plan};
  writeCalendarPlan(data,date,previous,{...change,theme:'PULL'},after);
  assert.equal(plan.extension,42);
  assert.equal(plan.gym_name,'合成馆');
  assert.throws(()=>writeCalendarPlan(data,date,previous,null,after),'stale delete blocked');
  assert.deepEqual(journeySnapshot(data,date),journeySnapshot({...data,calendar_plans:[]},date));
  assert.deepEqual(journeySnapshot(old.data,date),stats);
  assert.throws(()=>writeCalendarPlan(data,before,null,change,after));
  validate(data,media);
  const restored=await unpack(await pack(initial));
  assert.deepEqual(restored.data,data);
  assert.equal(restored.manifest.counts.calendar_plans,1);
  const doc=buildAnalysisExport({...restored,revision:0});
  assert.deepEqual(doc.planning.calendar_plans,[{date,theme:'PULL',gym_id:'g',gym_name:'合成馆'}]);
  assert.deepEqual(doc.history.workouts,[]);
  assert.deepEqual(doc.history.session_day_order,{});
  assert.match(doc.dictionary.calendar_plans,/不能计入/);
  await assert.rejects(pack({...initial,manifest:{kind:'seed'}}));
  writeCalendarPlan(data,date,{...plan},null,after);
  assert.equal(canImport(initial),true);
});

test('calendar-plan validation rejects malformed rows, duplicates and impossible dates without requiring live gyms', () => {
  const {data,media}=snapshot(), row={date,theme:'LOWER',gym_id:'former',gym_name:'旧馆'};
  for(const value of [null,{},[row,row],[{...row,date:'2027-02-29'}],[{...row,date:date+'\n'}],
    [{...row,theme:' '}],[{...row,theme:'X'.repeat(121)}],[{...row,gym_id:null}],[{...row,gym_name:''}]])
    assert.throws(()=>validate({...data,calendar_plans:value},media));
  validate({...data,calendar_plans:[row]},media);
  assert.throws(()=>writeCalendarPlan(data,date,null,{...change,gym_id:'former'},before));
});

test('unassigned gym is explicit null with an empty snapshot; users can assign or clear it', async () => {
  const initial={data:empty(),media:new Map()};
  const {data,media}=initial;
  const stats=journeySnapshot(data, date);
  writeCalendarPlan(data,date,undefined,{theme:'UPPER'},before);
  const [plan]=data.calendar_plans;
  assert.deepEqual(plan,{date,theme:'UPPER',gym_id:null,gym_name:''});
  assert.equal(canImport(initial),false,'theme alone is private library data');
  validate(data,media);
  assert.deepEqual((await unpack(await pack(initial))).data,data);
  assert.deepEqual(buildAnalysisExport({...initial,revision:0}).planning.calendar_plans,[plan]);
  assert.deepEqual(journeySnapshot(data,date),stats);
  data.gyms.push({id:'g',name:'合成馆',city:'示例市'});
  writeCalendarPlan(data,date,{...plan},{...change,theme:'PULL'},before);
  assert.equal(plan.gym_name,'合成馆');
  writeCalendarPlan(data,date,{...plan},{theme:'PULL',gym_id:null},before);
  assert.deepEqual(plan,{date,theme:'PULL',gym_id:null,gym_name:''});
  assert.deepEqual((await unpack(await pack(initial))).data,data);
  validate(data,media);
  assert.throws(()=>writeCalendarPlan(data,date,{...plan},{theme:' ',gym_id:null},before));
  assert.throws(()=>validate({...data,calendar_plans:[{...plan,gym_id:undefined}]},media));
  assert.throws(()=>validate({...data,calendar_plans:[{...plan,gym_name:'stale name'}]},media));
  assert.throws(()=>validate({...data,calendar_plans:[{...plan,gym_id:'g'}]},media));
});
