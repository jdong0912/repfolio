import assert from 'node:assert/strict';
import test from 'node:test';
import { pack, unpack } from '../app/archive.js';
import { canImport, empty, validate } from '../app/model.js';
import { matchesColorPattern, workoutBadgeColor } from '../app/workout-model.js';
import { fixture } from './fixture.js';

test('title patterns anchor both ends, literal except for stars; no case or regex syntax', () => {
  for (const [title, pattern, expected] of [
    ['pUsH', ' Push ', true], [' Push · 轻量 ', 'push', false], ['Push · 轻量', 'PUSH*', true],
    ['early Push', '*push', true], ['early Push · 轻量', '*pUsH*', true], ['Push', '**p***sh**',true],
    ['abc', 'ab*bc', false], ['ababa', 'a*aba', true], ['a', 'a*a', false], ['ab', 'a**b', true],
    ['a[1].?+\\', 'a[1].?+\\', true], ['a', '?', false], ['强度（轻）', '*（轻）', true],
    ['Aabcabcz', 'a*b*c*z',true], ['abc','*c*b*',false], ['', '*', true],
  ]) assert.equal(matchesColorPattern(title,pattern),expected, title+' / '+pattern);
  const rules = [{pattern:'P*', color:'aqua'},{pattern:'Push',color:'violet'}];
  assert.equal(workoutBadgeColor({name:' PUSH '},rules), 'aqua');
  assert.equal(workoutBadgeColor({name:'push'},rules.toReversed()), 'violet');
  for (const [manual,expected] of [['blue','blue'],['rose','rose'],['future','blue'],[{},'blue']])
    assert.equal(workoutBadgeColor({name:'push',calendar_color:manual},rules),expected);
  assert.equal(workoutBadgeColor({name:'other'},rules), 'blue');
});

test('ordered color preferences are private, validated, portable and preserve extension fields', async () => {
  const snapshot = fixture();
  const rules = [{id:'r1',pattern:'P*',color:'future-tone',future:{nested:1}}, {id:'r2',pattern:'PUSH',color:'rose'}];
  snapshot.data.calendar_color_rules = rules;
  const decoded = await unpack(await pack(snapshot),async () => {});
  assert.deepEqual(decoded.data,snapshot.data);
  assert.equal(decoded.manifest.counts.calendar_color_rules,2);
  assert.equal(workoutBadgeColor({name:'push'},decoded.data.calendar_color_rules),'blue');
  await assert.rejects(pack({...snapshot,manifest:{kind:'seed'}}));
  const state = {data:{...empty(),calendar_color_rules:rules},media:new Map()};
  assert.equal(canImport(state),false);
  state.data.calendar_color_rules = [];
  assert.equal(canImport(state),true); // empty list from another v8 writer is semantically empty
  delete state.data.calendar_color_rules;
  assert.equal(canImport(state),true);
  for (const bad of [null, {}, [rules[0],rules[0]], [{...rules[0],pattern:' '}], [{...rules[0],color:''}]]) {
    assert.throws(() => validate({...empty(),calendar_color_rules:bad},state.media));
  }
});
