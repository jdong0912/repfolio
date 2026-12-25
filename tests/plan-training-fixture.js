import { fixture } from './fixture.js';
import { venuePlanCandidates, venueCandidateSnapshot } from '../app/venue-plan-model.js';

export function launchFixture() {
  const seed=fixture(4),data=seed.data;
  data.actions.push({id:'solo',name:'俯卧撑',type:'other',equipment_id:null,muscle_tags:['chest']});
  data.equipment.push({id:'cs',type:'cable',name:'Cable Station',brand:'合成'});
  data.gym_equipment.push({gym_id:'g',equipment_id:'cs'});
  const all=[...venuePlanCandidates(data,null).values()];
  const candidate=(id,station=false)=>{
    const {row,action}=all.find(({row,action})=>station?row.equipment?.id==='cs':action.id===id);
    return venueCandidateSnapshot(row,action);
  };
  const missing=()=>({id:crypto.randomUUID(),equipment_id:'gone',action_id:'gone-use',cable_definition_id:null,
    type:'equipment',name:'已删除的器械',use:'旧用法'});
  const item=(id,warmup_sets,work_sets,candidates)=>({id,warmup_sets,work_sets,candidates});
  data.training_plans=[
    {id:'bound',name:'Push',gym_id:'g',gym_name:'测试馆',future:{keep:true},items:[
      item('i1',2,3,[candidate('a0')]),
      item('i2',1,2,[candidate('b'),candidate('a1'),candidate('a2'),missing()]),
      item('i3',0,1,[candidate('a0')]),
      item('i4',0,0,[candidate('solo')]),
      item('i5',0,1,[candidate('cs',true)]),
    ]},
    {id:'any',name:'Unbound',gym_id:null,gym_name:'',items:[item('j1',0,2,[candidate('a2')])]},
    {id:'deleted-gym',name:'Deleted gym',gym_id:'former',gym_name:'已删除馆',items:[item('k1',1,1,[candidate('solo')])]},
    {id:'unavailable',name:'Unavailable',gym_id:null,gym_name:'',items:[item('l1',1,1,[missing()])]},
    {id:'empty',name:'Empty plan',gym_id:null,gym_name:'',items:[]},
    {id:'or-unlinked',name:'OR unlinked',gym_id:'g',gym_name:'测试馆',items:[item('m1',0,1,[candidate('a0'),candidate('a2')])]},
    {id:'or-deleted',name:'OR deleted',gym_id:'g',gym_name:'测试馆',items:[item('n1',0,1,[candidate('a0'),missing()])]},
  ];
  data.workouts=[{id:'old',name:'历史训练',date:'2026-01-01',created_at:1,gym_id:'g',gym_name:'测试馆',elapsed_ms:12345,
    running_since:null,actions:[],extra:'保持'}];
  data.cardio=[{id:'cardio',type:'hiit',date:'2026-01-01',created_at:2,duration_s:1800}];
  return seed;
}
