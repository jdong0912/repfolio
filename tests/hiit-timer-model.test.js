import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCardio, maxDuration } from '../app/cardio-model.js';
import { summarizeWod } from '../app/wod-model.js';
import { crossedWorkHalfway, buildHiitRecord, snapshotWod, createRun, startRun, phaseDuration, phaseSeconds,
  advanceRun, pauseRun, resumeRun, phaseIdentity, referenceAt, workAfter, continueCycle,
  finishRun, sampleRun, restoredRun, reopenManualRun, saveHiitRecord, matchingRecordedRun, hiitSessionKey, hiitSessionMeta,
  maxActiveMs } from '../app/hiit-timer-model.js';

const workout = (overrides={}) => ({
  id:'wod-example', name:'Classic 4X3', stage_rest_s:5, cycles:2, cycle_rest_s:7,
  stages:[
    {id:'stage-a',on_s:4,off_s:2,exercises:[
      {id:'row-1',exercise_id:'hiit-rower',name:'划船机'},
      {id:'row-2',exercise_id:'hiit-rower',name:'划船机'},
    ]},
    {id:'stage-b',on_s:3,off_s:0,exercises:[{id:'ski-1',exercise_id:'hiit-ski-erg',name:'滑雪机'}]},
  ], ...overrides,
});
const launch = w => startRun(createRun(w,'run-example'),new Date(2027,0,1,10,0,0));
const ready = w => advanceRun(w,launch(w),3000);

test('fixed WOD phase start times match the existing summary exactly; repeated actions retain separate identities',()=>{
  const w=workout();
  let run=ready(w), last=phaseIdentity(run), schedule=[];
  for (let second=0; second<=43;second++) {
    const identity=phaseIdentity(run);
    if(!second||identity!==last) {
      const ref=referenceAt(w,run.phase.kind==='work'?run.phase:workAfter(w,run.phase));
      schedule.push([second,run.phase.kind,ref?.id,run.phase.cycle]);
    }
    last=identity;
    if(second<43)run=advanceRun(w,run,1000);
  }
  assert.deepEqual(schedule,[
    [0,'work','row-1',0],[4,'rest','row-2',0],[6,'work','row-2',0],
    [10,'stage-rest','ski-1',0],[15,'work','ski-1',0],[18,'cycle-rest','row-1',0],
    [25,'work','row-1',1],[29,'rest','row-2',1],[31,'work','row-2',1],
    [35,'stage-rest','ski-1',1],[40,'work','ski-1',1],
  ]);
  assert.equal(run.status,'finished'); assert.equal(run.ended,'complete');
  assert.equal(run.elapsed_ms,summarizeWod(w).total_s*1000);
  assert.equal(run.completed_actions,6);assert.equal(run.completed_cycles,2);
  assert.deepEqual(restoredRun(w,run),run,'finished checkpoint at exact final boundary is recoverable');
});
test('manual cycle recovery counts actual wait, pauses do not count and manual continue never adds a trailing rest',()=>{
  const w=workout({cycle_rest_s:null});
  let r=advanceRun(w,ready(w),18000);
  assert.equal(r.phase.kind,'manual-rest');assert.equal(phaseDuration(w,r.phase),null);
  assert.equal(r.completed_cycles,1);
  r=advanceRun(w,r,2500);assert.equal(phaseSeconds(w,r),2);
  r=pauseRun(r);assert.equal(advanceRun(w,r,4000),r);
  r=resumeRun(r);r=advanceRun(w,r,3500);assert.equal(r.phase_ms,6000);
  r=continueCycle(w,r);assert.equal(r.phase.cycle,1);assert.equal(r.phase.kind,'work');
  r=advanceRun(w,r,18000);assert.equal(r.status,'finished');
  assert.equal(r.elapsed_ms,42000); assert.equal(r.completed_cycles,2);
});
test('unbounded timed cycles keep running, zero boundaries skip without ghost work or OFF, single fixed cycle ends',()=>{
  const w=workout({cycles:null,cycle_rest_s:0,stage_rest_s:0});
  w.stages[0].off_s=0;
  let r=advanceRun(w,ready(w),11000);
  assert.equal(r.phase.kind,'work');assert.equal(r.phase.cycle,1);
  assert.equal(r.completed_cycles,1);assert.equal(r.completed_actions,3);
  r=advanceRun(w,r,11500);assert.equal(r.phase_ms,500);
  assert.equal(r.phase.cycle,2);assert.equal(finishRun(r).ended,'manual');
  const one={...w,cycles:1,cycle_rest_s:null};
  r=advanceRun(one,ready(one),11001);
  assert.equal(r.status,'finished');assert.equal(r.elapsed_ms,11000);
});
test('a short late foreground tick carries exact elapsed across transitions; suspension does not backfill',()=>{
  const w=workout();
  let r=ready(w);
  r=advanceRun(w,r,3750);
  r=sampleRun(w,r,100,400).run;
  assert.equal(r.phase.kind,'rest');assert.equal(r.phase_ms,50);
  const interrupted=sampleRun(w,r,400,10000);
  assert.equal(interrupted.interrupted,true);assert.equal(interrupted.run.status,'paused');
  assert.equal(interrupted.run.elapsed_ms,4050);
  assert.equal(advanceRun(w,interrupted.run,5000),interrupted.run);
  const suspended=sampleRun(w,r,400,401,10000);
  assert.equal(suspended.interrupted,true,'wall gap catches a sleeping monotonic clock without crediting wall time');
  assert.equal(suspended.run.elapsed_ms,4050);
  assert.equal(advanceRun(w,resumeRun(interrupted.run),1950).phase.kind,'work');
});
test('restore accepts paused recovery and exact counters and rejects mismatches; ready draft is not restored',()=>{
  const w=workout({cycles:null,cycle_rest_s:null});
  let r=advanceRun(w,ready(w),18500);
  assert.equal(restoredRun(w,r)?.status,'paused');
  assert.equal(restoredRun(w,r)?.phase.kind,'manual-rest');
  assert.equal(restoredRun(w,{...r,phase:{...r.phase,action:100}}),null);
  assert.equal(restoredRun(w,{...r,completed_actions:0}),null);
  assert.equal(restoredRun(w,createRun(w)),null);
  r=continueCycle(w,r);
  assert.equal(restoredRun(w,r).phase.cycle,1);
});
test('overflow ends exactly at existing cardio limit and is never recorded as completed',()=>{
  const w=workout({cycles:null,cycle_rest_s:null});
  let r=advanceRun(w,ready(w),18000);
  r=advanceRun(w,r,maxActiveMs+1);
  assert.equal(r.status,'finished');assert.equal(r.ended,'limit');
  assert.equal(r.elapsed_ms,maxActiveMs);
  assert.equal(buildHiitRecord(w,r).duration_s,maxDuration);
  assert.equal(restoredRun(w,r).ended,'limit');
});
test('record is actual integral seconds, not planned length; uses normal HIIT cardio and idempotent stable id',()=>{
  const w=workout(), draft={cardio:[]};
  const run=finishRun(advanceRun(w,ready(w),4950));
  const record=buildHiitRecord(w,run,{gym:{id:'gym',name:'场馆'},avgHr:150,zone5_s:0,zone4_s:23});
  assert.equal(record.duration_s,4);assert.equal(record.type,'hiit');
  assert.equal(record[hiitSessionKey].ended,'manual');
  assert.equal(record[hiitSessionKey].completed_actions,1);
  assert.equal(record[hiitSessionKey].completed_cycles,0);
  assert.equal(record.date,'2027-01-01');assert.equal(record.gym_id,'gym');
  assert.equal(record.avg_hr_bpm,150);
  assert.equal(record.zone5_s,0);assert.equal(record.zone4_s,23);assert(!Object.hasOwn(record,'zone3_s'));
  assert.throws(()=>buildHiitRecord(w,run,{zone3_s:-1}),/心率区间/);
  assert.equal(saveHiitRecord(draft,w,run,{gym:{id:'gym',name:'场馆'},avgHr:150,zone5_s:0,zone4_s:23}),true);
  assert.equal(saveHiitRecord(draft,w,run),false);
  assert.deepEqual(draft.cardio,[record]);validateCardio(draft);
  assert.equal(matchingRecordedRun(draft,w,run),true);
  assert.equal(hiitSessionMeta({...record,[hiitSessionKey]:{format:'future'}}),null);
  assert.throws(()=>buildHiitRecord(w,finishRun(advanceRun(w,ready(w),999))),/1 秒/);
  assert.throws(()=>saveHiitRecord({cardio:[{...record,type:'run'}]},w,run),/冲突/);
});
test('snapshot uses exact live identity and retains stale readable name without rebinding',()=>{
  const w=workout();
  w.stages[1].exercises[0]={id:'deleted',exercise_id:'deleted-exercise',name:'旧动作'};
  const data={hiit_exercises:[{id:'hiit-rower',name:'划船机（新）',icon_key:'rower',image:null},
    {id:'not-deleted-exercise',name:'旧动作',icon_key:'default',image:null}],hiit_exercise_preset_revision:2};
  const snapshot=snapshotWod(w,data);
  assert.equal(snapshot.stages[0].exercises[0].name,'划船机（新）');
  assert.equal(snapshot.stages[0].exercises[1].id,'row-2');
  assert.equal(snapshot.stages[1].exercises[0].exercise_id,'deleted-exercise');
  assert.equal(snapshot.stages[1].exercises[0].name,'旧动作');
  assert.equal(w.stages[0].exercises[0].name,'划船机');
});

test('each work occurrence crosses its exact midpoint once, including odd durations and paused resume',()=>{
  const w=workout();w.stages[0].on_s=5;w.stages[0].off_s=0;
  let r=ready(w);
  const step=delta=>{const previous=r;r=advanceRun(w,r,delta);return crossedWorkHalfway(w,previous,r);};
  assert.equal(step(2499),false);
  const before= r; r=pauseRun(r);
  assert.equal(crossedWorkHalfway(w,before,r),false);
  r=resumeRun(r);
  assert.equal(step(1),true);
  r=resumeRun(pauseRun(r));assert.equal(step(1),false);
  const restored=restoredRun(w,r);r=resumeRun(restored);
  assert.equal(step(1),false,'reload after midpoint never replays');
  assert.equal(step(2498),false,'work boundary never replays prior midpoint');
  assert.equal(step(2500),true,'next occurrence, including a repeated exercise id, gets its own midpoint');
  assert.equal(step(2500),false);
});

test('manual result returns to exact validated paused cursor without crediting review time',()=>{
  const fixed=workout();
  for(const elapsed of [1000,3500,7500,12500,19500,22000]) {
    const pause=pauseRun(advanceRun(fixed,launch(fixed),elapsed));
    const result=finishRun(pause);
    assert.deepEqual(reopenManualRun(fixed,restoredRun(fixed,result)),pause);
    assert.deepEqual(advanceRun(fixed,reopenManualRun(fixed,result),60000),pause);
    const continued=advanceRun(fixed,resumeRun(reopenManualRun(fixed,result)),125);
    assert.deepEqual(continued,advanceRun(fixed,resumeRun(pause),125));
  }
  const indefinite=workout({cycles:null,cycle_rest_s:null});
  const rest=pauseRun(advanceRun(indefinite,launch(indefinite),24500));
  assert.equal(rest.phase.kind,'manual-rest');
  assert.deepEqual(reopenManualRun(indefinite,finishRun(rest)),rest);
  const terminal=advanceRun(fixed,launch(fixed),46000);
  assert.equal(terminal.ended,'complete');
  assert.equal(reopenManualRun(fixed,terminal),null);
  assert.equal(reopenManualRun(indefinite,{...finishRun(rest),ended:'limit'}),null);
  assert.equal(reopenManualRun(fixed,{...finishRun(pauseRun(ready(fixed))),phase_ms:4000,completed_actions:1}),null);
});
