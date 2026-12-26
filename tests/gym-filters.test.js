import assert from 'node:assert/strict';
import { test } from 'node:test';
import { genericCableStation } from '../app/cable-catalog.js';
import { gymFilterOptions, matchingGyms } from '../app/gym-filters.js';

test('gym search matches only the normalized name and preserves display order and facet constraints', () => {
  const gyms = [
    {id:'b', name:'力量 Gym', city:'West'},
    {id:'c', name:'Lake', city:'Gym', notes:'力量'},
    {id:'a', name:'力量 ＧＹＭ', city:'East'},
  ];
  const data = {gyms, equipment:[{id:'p', name:'Press'}],
    gym_equipment:[{gym_id:'c',equipment_id:'p'}, {gym_id:'a',equipment_id:'p'}]};
  const original = structuredClone(data);
  const find = (name, cities = [], gear = []) =>
    matchingGyms(data, gyms, new Set(cities), new Set(gear), name).map(gym => gym.id);
  assert.deepEqual(find('　 '), ['b','c','a']);
  assert.deepEqual(find('  Ｇｙ '), ['b','a']);
  assert.deepEqual(find('力量'), ['b','a']);
  assert.deepEqual(find('West'), []);
  assert.deepEqual(find('Press'), []);
  assert.deepEqual(find('.*'), []);
  assert.deepEqual(find('量 gym', ['west','east'], ['p']), ['a']);
  assert.deepEqual(find('力量', ['west'], ['p']), []);
  assert.deepEqual(data, original);
});

test('gym filters group normalized cities and match exact machine IDs and all selected equipment', () => {
  const gyms = [{id:'b', city:'Boston'}, {id:'a2', city:' austin '}, {id:'none'}, {id:'a', city:'Austin'}];
  const generic = genericCableStation.id;
  const data = {gyms,
    equipment:[{id:'r', name:'Row', model:'1'}, {id:'r2', name:'Row', model:'2'}, {id:'p', brand:'P', name:'Press'}],
    gym_equipment:[{gym_id:'a',equipment_id:'r'}, {gym_id:'a',equipment_id:'p'}, {gym_id:'a2',equipment_id:'r2'},
      {gym_id:'b',equipment_id:'r'}, {gym_id:'none',equipment_id:'r'}, {gym_id:'a',equipment_id:generic}, {gym_id:'none',equipment_id:generic}],
    actions:[{id:'not-a-machine', type:'other', name:'Bodyweight'}],
  };
  const original = structuredClone(data);
  const options = gymFilterOptions(data);
  assert.deepEqual(options.cities.map(({id}) => id), ['austin','boston','']);
  assert.deepEqual(options.equipment.map(({id}) => id).sort(), [generic,'p','r','r2']);
  const result = (cities, gear) => matchingGyms(data, gyms, new Set(cities), new Set(gear)).map(({id}) => id);
  assert.deepEqual(result([],[]), ['b','a2','none','a']);
  assert.deepEqual(result(['austin','boston'],[]), ['b','a2','a']);
  assert.deepEqual(result([],['r']), ['b','none','a']);
  assert.deepEqual(result([],['r2']), ['a2']);
  assert.deepEqual(result(['austin'],['r','p']), ['a']);
  assert.deepEqual(result(['boston'],['r','p']), []);
  assert.deepEqual(result([''],['r']), ['none']);
  assert.deepEqual(result([], [generic]), ['none','a']);
  assert.deepEqual(result(['austin'],[generic,'p']), ['a']);
  assert.deepEqual(result(['boston'],[generic]), []);
  assert.deepEqual(data, original);
});
