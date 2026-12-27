// The standing models and exercise scenes are compiled locally from Repfolio.
// This adapter reuses the production painter, without accepting any path or code input.
import { studio, characters, offset } from '../../../scripts/hiit/characters.mjs';
import { baseActor, bearing } from '../../../scripts/hiit/actor.mjs';
import { props } from '../../../scripts/hiit/props.mjs';
import { plates } from '../../../scripts/hiit/library.mjs';
import { framing } from '../../../scripts/hiit/framing.mjs';

import { studies } from './studies.mjs';
const schema = 'repfolio-pose/1';
const pointIds = ['head', 'body', 'elbow1', 'elbow2', 'grip1', 'grip2', 'knee1', 'knee2', 'foot1', 'foot2'];
const entries = {
  version: [schema],
  role: [...characters],
  key: [...Object.keys(plates), ...Object.keys(studies)],
  canvas: ['scene', 'solo'],
  face: ['original', 'front', 'turn', 'profile'],
  mood: ['original', 'calm', 'smile', 'wonder', 'shy'],
  prop: ['none', 'bell', 'dumbbell', 'pair'],
  hand1: ['original', 'reach', 'fist', 'open', 'grip', 'flat'],
  hand2: ['original', 'reach', 'fist', 'open', 'grip', 'flat'],
};
const bounds = {
  angle: [-80, 80],
  lean: [-60, 60],
  lever: [-50, 50],
  look: [-28, 28],
  shoe1: [-150, 150],
  shoe2: [-150, 150],
  handTurn1: [-180, 180],
  handTurn2: [-180, 180],
  propTurn: [-180, 180],
  dx: [-1200, 1200],
  dy: [-1200, 1200],
  zoom: [30, 215],
};
function initial(role = 'kou', key = 'sprint') {
  return {
    version: schema,
    role,
    key,
    canvas: 'scene',
    face: 'original',
    mood: 'original',
    prop: 'none',
    hand1: 'original',
    hand2: 'original',
    angle: 0,
    lean: 0,
    look: 0,
    lever: 0,
    shoe1: 0,
    shoe2: 0,
    handTurn1: 0,
    handTurn2: 0,
    propTurn: 0,
    dx: 0,
    dy: 0,
    zoom: 100,
    offsets: Object.fromEntries(pointIds.map((n) => [n, [0, 0]])),
  };
}
function checked(doc) {
  const fail = () => {
    throw new Error('Invalid Repfolio pose');
  };
  const goodObject = (q, keys) =>
    q &&
    Object.getPrototypeOf(q) === Object.prototype &&
    Object.keys(q).length === keys.length &&
    keys.every((k) => Object.hasOwn(q, k));
  if (!goodObject(doc, Object.keys(initial()))) fail();
  for (const [k, allowed] of Object.entries(entries)) if (!allowed.includes(doc[k])) fail();
  if (!Object.hasOwn(studies[doc.key]?.frame ?? framing[doc.key], doc.role)) fail();
  for (const [k, [min, max]] of Object.entries(bounds))
    if (!Number.isFinite(doc[k]) || doc[k] < min || doc[k] > max) fail();
  if ((doc.role === 'kou' && doc.mood === 'shy') || (doc.role === 'dang' && doc.mood === 'wonder')) fail();
  if (!goodObject(doc.offsets, pointIds)) fail();
  for (const v of Object.values(doc.offsets)) {
    if (
      !Array.isArray(v) ||
      v.length !== 2 ||
      !v.every((num) => Number.isFinite(num) && Math.abs(num) <= 1350)
    )
      fail();
  }
  return doc;
}
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const move = ([x, y], [dx, dy]) => [x + dx, y + dy];
const minus = ([x, y], [u, v]) => [x - u, y - v];
function initFrame(doc) {
  const [x, y, s] = (studies[doc.key]?.frame ?? framing[doc.key])[doc.role];
  return [
    500 + ((x - 500) * doc.zoom) / 100 + doc.dx,
    500 + ((y - 500) * doc.zoom) / 100 + doc.dy,
    (s * doc.zoom) / 100,
  ];
}
function render(doc) {
  checked(doc);
  const stage = studio(doc.role);
  const solo = doc.canvas === 'solo';
  const plate = solo ? studio(doc.role) : stage;
  const { bell, dumbbell } = props(stage);
  const geometry = { points: {}, bones: [], limbs: [] };
  const offsets = solo ? doc.offsets : { ...doc.offsets, body: [0, 0] };
  const [x, y, scale] = initFrame(doc);
  const frame = [x, y, scale].map((n) => Number(n.toFixed(2)));
  const pos = (a) => [frame[0] + frame[2] * a[0], frame[1] + frame[2] * a[1]];
  const save = (id, v, drag = true) => {
    geometry.points[id] = { id, raw: v, pos: pos(v), drag };
    return v;
  };
  const bodyAt = (v, pose) =>
    move(move(pose.top, offsets.body), offset([0, 0], minus(v, pose.top), doc.lean));
  let index = 0;
  function actor(env, original) {
    if (index++ > 0) return baseActor(env, original); // Leave the earlier phase of a burpee intact.
    const pose = { ...original, face: { ...original.face } };
    const shiftPoint = (id, v, bool = true) => save(id, move(v, offsets[id]), bool);
    pose.top = shiftPoint('body', original.top, solo);
    pose.lean = (original.lean || 0) + doc.lean;
    pose.angle = (original.angle ?? (original.lean || 0) * 0.5) + doc.angle;
    const master = baseActor(env, original);
    const center = original.headAt ?? master.local(18, env.isKou ? -118 : -146);
    const head = doc.lean ? bodyAt(center, original) : move(center, offsets.body);
    pose.headAt = shiftPoint('head', head);
    pose.face.look = clamp((pose.face.look || 0) + doc.look, -27, 27);
    pose.face.lever = (pose.face.lever || 0) + doc.lever;
    if (doc.mood !== 'original') pose.face.mood = doc.mood;
    if (doc.face !== 'original') {
      pose.face.turn = doc.face;
      pose.face.wide = 1;
    }
    geometry.actor = pose;
    const b = baseActor(stage, pose);
    geometry.face = {
      angle: pose.angle,
      lean: pose.lean,
      look: pose.face.look,
      mood: pose.face.mood || 'calm',
      lever: pose.face.lever,
      turn: pose.face.turn || 'turn',
    };
    geometry.bones.push(['head', 'body']);
    const start = (v) => (doc.lean ? bodyAt(v, original) : move(v, offsets.body));
    let arms = 0,
      legs = 0;
    function arm(source, joint, grip, options = {}) {
      const n = ++arms;
      const s = save('shoulder' + n, start(source), false);
      const e = shiftPoint('elbow' + n, joint);
      const g = save('grip' + n, solo ? move(grip, offsets['grip' + n]) : grip, solo);
      geometry.bones.push(['body', 'shoulder' + n, 'elbow' + n, 'grip' + n]);
      const opts = { ...options };
      if (solo) {
        // On a free character the grip can move away from a handle.
        opts.hideHand = false;
        const mode = doc['hand' + n];
        if (mode !== 'original') {
          opts.type = mode;
          if (mode !== 'flat') delete opts.handAngle;
          else opts.handAngle = 0;
        }
        const paired = doc.prop === 'pair';
        const attached = paired || (n === 2 && doc.prop !== 'none');
        if (attached) {
          opts.type = 'grip';
          delete opts.handAngle;
          opts.beforeHand = () =>
            doc.prop === 'bell' ? bell(...g, doc.propTurn, 0.91) : dumbbell(...g, doc.propTurn, 0.96);
        } else delete opts.beforeHand;
        if (doc['handTurn' + n]) opts.handAngle = (opts.handAngle ?? bearing(e, g)) + doc['handTurn' + n];
      }
      // Expose numeric inputs for authoring. Drawing callbacks stay in the source plate.
      const { beforeHand, ...settings } = opts;
      geometry.limbs.push({
        arm: n,
        shoulder: s,
        elbow: e,
        grip: g,
        settings,
        paintsBeforeHand: !!beforeHand,
      });
      return b.arm(s, e, g, opts);
    }
    function leg(origin, knee, sole, opts = {}) {
      const n = ++legs;
      const s = save('hip' + n, start(origin), false);
      const k = shiftPoint('knee' + n, knee);
      const xy = save('foot' + n, solo ? move(sole, offsets['foot' + n]) : sole.slice(0, 2), solo);
      const foot = solo ? [...xy, (sole[2] || 0) + doc['shoe' + n], ...sole.slice(3)] : sole;
      geometry.bones.push(['body', 'hip' + n, 'knee' + n, 'foot' + n]);
      geometry.limbs.push({ leg: n, hip: s, knee: k, foot, settings: opts });
      return b.leg(s, k, foot, opts);
    }
    return {
      ...master,
      arm,
      leg,
      chest: b.chest,
      head: b.head,
      hand: (...args) => (solo ? undefined : b.hand(...args)),
    };
  }
  plate.makeActor = actor;
  const paint = studies[doc.key]?.paint ?? plates[doc.key];
  stage.group('scene', stage.at(x, y, 0, scale), () => paint(plate));
  if (!geometry.points.grip2 || !geometry.points.foot2) throw Error('Missing control handles');
  return { svg: stage.svg(1000, 1000), frame, ...geometry };
}
export { schema, render, initial, checked, bounds, pointIds, entries, initFrame };
