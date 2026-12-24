import test from 'node:test';
import assert from 'node:assert/strict';
import { reorderVenueGroup } from '../app/venue-group-list.js';

test('group plan reorder preserves exact foreign-group slots, opaque content and stale-write guards',()=>{
  const plan=(id,gym_id)=>({id,gym_id,name:'合成'+id,items:[],extra:{id}});
  const data={training_plans:[plan('a','g'),plan('x','other'),plan('b','g'),plan('u',null),plan('c','g'),plan('d','deleted')]};
  const before=structuredClone(data.training_plans.filter(p=>p.gym_id==='g'));
  const original=[...data.training_plans];
  reorderVenueGroup(data,'g',before,['c','a','b']);
  assert.deepEqual(data.training_plans,[original[4],original[1],original[0],original[3],original[2],original[5]]);
  const stable=structuredClone(data);
  for(const order of [['a','b','c'],['c','a','a'],['c','a','x']]) {
    assert.throws(()=>reorderVenueGroup(data,'g',before,order),/已更新/);
    assert.deepEqual(data,stable);
  }
  const updated=structuredClone(data.training_plans.filter(p=>p.gym_id==='g'));
  for(const order of [['a','a','c'],['a','b','x'],['a']]) {
    assert.throws(()=>reorderVenueGroup(data,'g',updated,order));
    assert.deepEqual(data,stable);
  }
});
