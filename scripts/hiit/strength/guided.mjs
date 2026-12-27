import { offset } from '../characters.mjs';
import { actor } from '../actor.mjs';
import { props } from '../props.mjs';
import { platform } from './platform.mjs';
import { iron } from './iron.mjs';
import { smith } from './smith.mjs';

// The shoulder, head and backrest rotate about the same hinge. The seat
// and both shoes stay put. Elbows are set independently in the camera view.
const flat = {
  angle: 0,
  head: -338,
  inset: 0,
  near: [363, 294],
  far: [531, 260],
  bar: { center: [391, 110], top: -27, stop: 405, perspective: 0.09 },
};
const incline = {
  angle: 38,
  head: -373,
  inset: 134,
  near: [514, 171],
  far: [633, 156],
  bar: { center: [466, -16], top: -167, stop: 511, perspective: 0.14 },
};
const low = {
  angle: 15,
  head: -349,
  inset: 100,
  near: [430, 238],
  far: [581, 207],
  bar: { center: [408, 54], top: -83, stop: 460, perspective: 0.125 },
};

function press(st, { angle, head, inset, near, far, bar }) {
  const { shade } = props(st);
  const { bench } = platform(st);
  const pivot = [515, 551];
  const length = angle ? 453 : 411;
  const proj = (x, y) => offset(pivot, [x, y], angle);
  const b = actor(st, {
    top: proj(-197, -89),
    lean: angle - 90,
    angle: angle - 63,
    headAt: proj(head, -118),
    face: { turn: 'chase', look: 6, wide: 0.8, mood: angle === 15 ? 'smile' : undefined },
  });
  const rig = smith(st, {
    ...bar,
    angle: -6,
    width: 484,
    guide: 393,
    grip: 110,
    size: 0.96,
    depth: 0.61,
    floor: 752,
  });
  rig.frame();
  shade(pivot[0] - length + 78 + inset, 786, 101, 10);
  shade(546, 786, 100, 10);
  shade(841, 773, 89, 10);
  shade(694, 813, 95, 11);
  b.leg(proj(2, -103), [744, 485], [841, 773, 0, 1], { back: true });
  bench(pivot, angle, { length, inset, seat: 121, height: 230, thick: true });
  b.arm(proj(-132, -144), far, rig.right, { back: true, hideHand: true });
  b.chest();
  b.head();
  b.leg(proj(-7, -57), [667, 517], [694, 813, 0, 1]);
  b.arm(proj(-179, -51), near, rig.left, { hideHand: true });
  rig.shaft();
  rig.hands();
}

function shoulder(st) {
  const { shade } = props(st);
  const { pad, pin, foot } = platform(st);
  const { rail } = iron(st);
  const rig = smith(st, {
    center: [420, 35],
    angle: -3,
    width: 408,
    guide: 314,
    grip: 203,
    size: 0.92,
    depth: 0.41,
    top: -93,
    floor: 760,
    stop: 425,
  });
  const b = actor(st, {
    top: [466, 353],
    lean: 9,
    spread: 1,
    angle: 0,
    side: -1,
    headAt: [433, 213],
    face: { turn: 'chase', look: 6, wide: 0.93, mood: 'smile' },
  });
  rig.frame();
  shade(512, 797, 124, 11);
  shade(248, 800, 88, 11);
  shade(390, 839, 96, 11);
  b.leg(b.hipF, [236, 557], [248, 800, 0, -1], { back: true });
  st.group('press-seat', '', () => {
    rail([544, 756], [456, 632], 53);
    rail([446, 772], [560, 772], 45);
    foot(458, 798, 0.78);
    foot(574, 794, 0.88);
    rail([346, 632], [550, 632], 36);
    rail([543, 610], [592, 399], 43);
    pad(613, 363, 209, 100, 65);
    pad(319, 571, 244, 0, 47);
    pin(480, 632, 17);
  });
  b.arm(b.far, [176, 224], rig.left, { back: true, hideHand: true });
  b.chest();
  b.head();
  b.leg(b.hipN, [367, 601], [390, 839, 0, -1]);
  b.arm(b.near, [666, 196], rig.right, { hideHand: true });
  rig.shaft();
  rig.hands();
}

function row(st) {
  const { shade } = props(st);
  const rig = smith(st, {
    center: [424, 419],
    angle: -6,
    width: 422,
    guide: 330,
    grip: 173,
    size: 0.95,
    depth: 0.56,
    top: -83,
    floor: 752,
    stop: 170,
  });
  const b = actor(st, {
    top: [463, 249],
    lean: 56,
    hipSpread: 0.74,
    angle: 22,
    headAt: [568, 121],
    face: { turn: 'chase', look: 6, wide: 0.83 },
  });
  rig.frame();
  shade(256, 797, 94, 11);
  shade(517, 777, 100, 11);
  b.leg(b.hipF, [528, 546], [517, 777, 0, 1], { back: true });
  b.arm([479, 285], [530, 212], rig.right, { back: true, hideHand: true });
  b.chest();
  b.head();
  b.leg(b.hipN, [360, 551], [256, 797, 0, 1]);
  b.arm([404, 199], [211, 142], rig.left, { hideHand: true });
  rig.shaft();
  rig.hands();
}

function squat(st) {
  const { shade } = props(st);
  const rig = smith(st, {
    center: [412, 259],
    angle: 2,
    width: 401,
    guide: 316,
    grip: 194,
    size: 1.05,
    depth: 0.47,
    top: -118,
    floor: 689,
    stop: 284,
  });
  const b = actor(st, {
    top: [424, 246],
    lean: 22,
    spread: 1,
    hipSpread: 0.93,
    angle: 1,
    headAt: [456, 103],
    face: { turn: 'turn', look: 7, wide: 0.9 },
  });
  rig.frame();
  shade(294, 729, 96, 12);
  shade(544, 702, 103, 12);
  b.leg(b.hipF, [613, 463], [544, 702, 0, 1], { back: true });
  b.leg(b.hipN, [195, 454], [294, 729, 0, -1]);
  // Only this bar passes behind the neck. Close the hands over the exposed shaft.
  rig.shaft();
  b.arm(b.far, [550, 343], rig.right, { back: true, hideHand: true });
  b.chest();
  b.arm(b.near, [282, 359], rig.left, { hideHand: true });
  rig.hands();
  b.head();
}

export const drawings = {
  'smith-seated-shoulder-press': shoulder,
  'smith-bench-press': (st) => press(st, flat),
  'smith-incline-press': (st) => press(st, incline),
  'smith-low-incline-press': (st) => press(st, low),
  'smith-bent-over-row': row,
  'smith-squat': squat,
};
