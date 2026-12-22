import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gymFilterOptions, matchingGyms } from '../app/gym-filters.js';

test('gym filters group normalized cities and match exact machine IDs and all selected equipment', () => {
  const gyms = [{id:'b', city:'Boston'}, {id:'a2', city:' austin '}, {id:'none'}, {id:'a', city:'Austin'}];
  const data = {gyms,
    equipment:[{id:'r', name:'Row', model:'1'}, {id:'r2', name:'Row', model:'2'}, {id:'p', brand:'P', name:'Press'}],
    gym_equipment:[{gym_id:'a',equipment_id:'r'}, {gym_id:'a',equipment_id:'p'}, {gym_id:'a2',equipment_id:'r2'},
      {gym_id:'b',equipment_id:'r'}, {gym_id:'none',equipment_id:'r'}],
    actions:[{id:'not-a-machine', type:'other', name:'Bodyweight'}],
  };
  const original = structuredClone(data);
  const options = gymFilterOptions(data);
  assert.deepEqual(options.cities.map(({id}) => id), ['austin','boston','']);
  assert.deepEqual(options.equipment.map(({id}) => id).sort(), ['p','r','r2']);
  const result = (cities, gear) => matchingGyms(data, gyms, new Set(cities), new Set(gear)).map(({id}) => id);
  assert.deepEqual(result([],[]), ['b','a2','none','a']);
  assert.deepEqual(result(['austin','boston'],[]), ['b','a2','a']);
  assert.deepEqual(result([],['r']), ['b','none','a']);
  assert.deepEqual(result([],['r2']), ['a2']);
  assert.deepEqual(result(['austin'],['r','p']), ['a']);
  assert.deepEqual(result(['boston'],['r','p']), []);
  assert.deepEqual(result([''],['r']), ['none']);
  assert.deepEqual(data, original);
});

test('city and exact equipment filters preserve every custom gym order without writes', () => {
  // Exercise the combinations here. Both browser engines cover the actual
  // controls, persisted order, keyboard dismissal, photos and reload.
  const data = {
    gyms: [{ id: 'a', city: 'Ａｕｓｔｉｎ' }, { id: 'b', city: 'Austin' }, { id: 'c' }],
    gym_equipment: [
      { gym_id: 'a', equipment_id: 'row' }, { gym_id: 'a', equipment_id: 'press' },
      { gym_id: 'b', equipment_id: 'row' }, { gym_id: 'c', equipment_id: 'press' },
    ],
  };
  const before = structuredClone(data);
  const cities = [[[], 'abc'], [['austin'], 'ab'], [[''], 'c'], [['austin', ''], 'abc']];
  const gear = [[[], 'abc'], [['row'], 'ab'], [['press'], 'ac'], [['press', 'row'], 'a']];
  for (const order of ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']) {
    const ids = [...order];
    const gyms = ids.map(id => data.gyms.find(gym => gym.id === id));
    for (const [places, inCity] of cities) {
      for (const [equipment, equipped] of gear) {
        const actual = matchingGyms(data, gyms, new Set(places), new Set(equipment));
        const expected = ids.filter(id => inCity.includes(id) && equipped.includes(id));
        assert.deepEqual(actual.map(gym => gym.id), expected, JSON.stringify({ order, places, equipment }));
      }
    }
    assert.deepEqual(gyms.map(gym => gym.id), ids);
  }
  assert.deepEqual(data, before);
});
