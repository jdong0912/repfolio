import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnalysisExport } from '../app/analysis-export.js';
import { empty, validate, references } from '../app/model.js';
import { unpack } from '../app/archive.js';

test('training projection preserves semantic facts, stable IDs, order and known extensions, not media or opaque fields', async () => {
  const data = {
    ...empty(), future: { token:'private-secret' },
    equipment:[{id:'machine', name:'Press', type:'equipment', brand:'Gym80', model:'1', default_action_id:'a',image:'media/a.jpg'},
      {id:'cable',name:'Cable',type:'cable'}],
    actions:[{id:'a',equipment_id:'machine',variant:'正握',muscle_tags:['chest'],notes:'座椅 3',image:'media/b.jpg'},
      {id:'archived',equipment_id:'machine',variant:'对握',muscle_tags:['chest'],archived:true},
      {id:'standalone',equipment_id:null,type:'dumbbell',name:'Press',muscle_tags:['chest'],illustration_key:'photo'}],
    gyms:[{id:'gym',name:'Gym',city:'Miami',notes:'调节',cover_image:'media/g.jpg'}],
    gym_equipment:[{gym_id:'gym',equipment_id:'machine'},{gym_id:'gym',equipment_id:'equipment-cable-station-unbranded'}],
    cable_definitions:[{id:'custom',name:'My row',part:'back'}],
    cable_metadata:[{definition_id:'custom',notes:'共享',image:'media/c.jpg'}],
    cable_station_notes:[{equipment_id:'cable',definition_id:'custom',notes:'本站'}],
    workouts:[{id:'same',name:'Push',date:'2026-12-30',created_at:1,gym_id:'gym',gym_name:'Old gym',elapsed_ms:1000,running_since:2000,
      actions:[
        {id:'entry',equipment_id:'machine',action_id:'a',cable_definition_id:null,type:'equipment',name:'Old Press',use:'Old grip',unit:'lb',image:'media/b.jpg',
          sets:[{id:'warm',weight:0,reps:12,unit:'lb',warmup:true,done:true},{id:'work',weight:70,reps:9,unit:'kg',warmup:false,done:true},{id:'draft',weight:null,reps:null,unit:'lb',warmup:false,done:false}]},
        {id:'orphan',kind:'historical_orphan',name:'Deleted machine',source_label:'old data',sets:[]},
      ]}],
    cardio:[{id:'same',type:'hiit',date:'2026-12-30',created_at:2,duration_s:100,zone5_s:0,avg_hr_bpm:150,
      'x-repfolio-hiit-session-v1':{format:'repfolio/hiit-session@1',wod_id:'wod',wod_name:'Old WOD',completed_cycles:1,completed_actions:3,ended:'manual',future:'secret'}}],
    session_day_order:{'2026-12-30':['cardio:same','strength:same','strength:gone']},
    training_ideas:[{id:'idea',name:'A',cycle_days:8,days:[{id:'day',name:'Push',items:[{id:'item',kind:'strength',warmup_sets:1,work_sets:3,directions:[{id:'d',name:'Press',part:'chest'}]},{id:'cardio',kind:'cardio',name:'Zone2',minutes:30}]}]}],
    training_plans:[{id:'plan',name:'A',gym_id:'gym',gym_name:'Gym',items:[{id:'item',warmup_sets:1,work_sets:3,candidates:[{id:'choice',type:'equipment',equipment_id:'machine',action_id:'a',cable_definition_id:null,name:'Press',use:'正握'},{id:'choice2',type:'equipment',equipment_id:'machine',action_id:'deleted',cable_definition_id:null,name:'Press',use:'Gone'}]}]}],
    hiit_exercises:[{id:'custom-hiit',name:'Custom HIIT',icon_key:'custom',image:'media/hiit.jpg'}],
    hiit_exercise_preset_revision:1,
    hiit_wods:[{id:'wod',name:'WOD',stage_rest_s:0,cycles:null,cycle_rest_s:null,stages:[{id:'stage',on_s:40,off_s:0,exercises:[{id:'one',exercise_id:'custom-hiit',name:'Custom HIIT'},{id:'two',exercise_id:'deleted',name:'Deleted'}]}]}],
    'x-repfolio-plan-pin-v1':{format:'repfolio/pinned-training-idea@1',id:'idea'},
    moments:[{id:'moment',date:'2026-12-30',gym_id:'gym',gym_name:'Gym',city:'Miami',items:[{path:'moments/video.mp4',thumb:'moments/thumb.jpg',width:1920,height:1080}]}],
    calendar_color_rules:[{id:'color',pattern:'Push',color:'blue'}],
  };
  const media = new Map([...references(data)].map(path=>[path,new Blob(['synthetic'],{
    type:path.endsWith('.mp4')?'video/mp4':'image/jpeg',
  })]));
  validate(data,media);
  const before = structuredClone(data);
  const date = new Date('2026-12-31T12:00:00Z');
  const doc = buildAnalysisExport({data,revision:9}, date);
  assert.deepEqual(data,before);
  assert.deepEqual(doc,buildAnalysisExport({data,revision:9},date));
  assert.equal(doc.catalog.equipment[0].brand,'Gym80');
  assert.equal(doc.catalog.actions[0].notes,'座椅 3');
  assert.equal(doc.catalog.actions[1].archived,true);
  assert.equal(doc.catalog.gyms[0].notes,'调节');
  assert.equal(doc.catalog.cable_metadata[0].notes,'共享');
  assert.equal(doc.catalog.cable_station_notes[0].notes,'本站');
  assert(doc.catalog.cable_definitions.some(d=>d.id==='custom'));
  assert(doc.catalog.cable_definitions.some(d=>d.id==='cable-lateral-raise'));
  assert(doc.catalog.hiit_exercises.some(d=>d.id==='hiit-farmers-walk'));
  assert.equal(doc.history.workouts[0].actions[0].name,'Old Press');
  assert.deepEqual(doc.history.workouts[0].actions[0].sets,before.workouts[0].actions[0].sets);
  assert.equal(doc.history.workouts[0].actions[1].source_label,'old data');
  assert.equal(doc.history.workouts[0].running_since,2000);
  assert.equal(doc.history.cardio[0].zone5_s,0);
  assert(!Object.hasOwn(doc.history.cardio[0],'zone4_s'));
  assert.equal(doc.history.cardio[0].hiit_session.completed_actions,3);
  assert.deepEqual(doc.history.session_day_order['2026-12-30'],['cardio:same','strength:same']);
  assert.equal(doc.planning.training_ideas[0].days[0].items[1].minutes,30);
  assert.deepEqual(doc.planning.training_plans,before.training_plans);
  assert.deepEqual(doc.planning.hiit_wods,before.hiit_wods);
  assert.equal(doc.planning.preferences.pinned_training_idea_id,'idea');
  assert.equal(doc.planning.preferences.current_training_idea_id,'idea');
  const text = JSON.stringify(doc);
  assert(!/media\/|moments\/|private-secret|"future"|"image"|"illustration_key"|"cover_image"|"icon_key"/.test(text));
  await assert.rejects(unpack(new Blob([text])));
});

test('empty library includes effective presets and explicit empty history/plan tables', () => {
  const doc = buildAnalysisExport({data:empty(),revision:0});
  assert.equal(doc.catalog.hiit_exercises.length,17);
  assert.deepEqual(doc.history,{workouts:[],cardio:[],session_day_order:{}});
  assert.equal(doc.planning.preferences.current_training_idea_id,null);
  assert.throws(()=>buildAnalysisExport({data:{...empty(),version:7},revision:0}));
});

test('synthetic year-scale history remains a small file with no loss of raw sets', () => {
  const data = empty();
  data.workouts = Array.from({length:179}, (_, i) => ({
    id:'strength-' + i, name:'Synthetic training', date:'2026-12-30', created_at:i, gym_id:null,
    gym_name:'', elapsed_ms:3600000, running_since:null,
    actions:Array.from({length:6}, (_, j)=>({
      id:'entry-' + j, equipment_id:'equipment-' + j, action_id:'action-' + j,
      cable_definition_id:null, type:'equipment', name:'Synthetic machine', use:'正握推胸',
      image:'media/fixture.jpg', unit:'kg',
      sets:Array.from({length:4},(_,k)=>({id:'set-' + k,weight:40+k,reps:8,unit:'kg',warmup:k===0,done:true})),
    })),
  }));
  data.cardio = Array.from({length:84},(_,i)=>({
    id:'cardio-' + i,type:'incline',date:'2026-12-30',created_at:i,duration_s:1800,distance_km:2.4,slope_pct:12,avg_hr_bpm:145,
  }));
  const doc = buildAnalysisExport({data,revision:100});
  assert.equal(doc.history.workouts.flatMap(w=>w.actions.flatMap(a=>a.sets)).length,4296);
  assert.equal(doc.history.cardio.length,84);
  const bytes = new Blob([JSON.stringify(doc)]).size;
  assert(bytes < 1024*1024, '263 synthetic sessions should fit comfortably under 1 MiB');
  console.log('Analysis JSON synthetic 179 strength + 84 cardio, 4,296 sets:',bytes,'bytes');
});
