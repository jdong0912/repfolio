// The three backrest settings share a hinge. Both shoes and the seat stay level.
// Each arm has a separate [elbow, grip] pair in the fixed camera frame.
import { offset } from '../characters.mjs';
import { actor } from '../actor.mjs';
import { props } from '../props.mjs';
import { iron } from './iron.mjs';
import { platform } from './platform.mjs';

const flat = {
  angle: 0,
  far: [
    [536, 246],
    [558, 72],
  ],
  near: [
    [323, 308],
    [330, 144],
  ],
};
const incline = {
  angle: 38,
  far: [
    [662, 150],
    [728, -34],
  ],
  near: [
    [497, 235],
    [512, 40],
  ],
};
const low = {
  angle: 15,
  far: [
    [656, 287],
    [665, 101],
  ],
  near: [
    [459, 376],
    [439, 189],
  ],
};
const close = {
  angle: 0,
  far: [
    [551, 283],
    [562, 82],
  ],
  near: [
    [394, 378],
    [333, 171],
  ],
  neutral: true,
};
const olympic = {
  angle: 0,
  far: [
    [515, 205],
    [554, 37],
  ],
  near: [
    [339, 282],
    [306, 83],
  ],
  barbell: true,
};

function press(st, plan) {
  const { angle, neutral, barbell } = plan;
  const { shade, flick } = props(st);
  const { bar, glove, dumbbell } = iron(st);
  const { bench } = platform(st);
  const pivot = [510, 522];
  const proj = (x, y) => offset(pivot, [x, y], angle);
  const top = proj(-205, -90);
  const b = actor(st, {
    top,
    lean: angle - 90,
    spread: 0.47,
    hipSpread: 0.36,
    angle: angle - (neutral ? 72 : barbell ? 62 : angle === 15 ? 66 : 65),
    headAt: proj(angle > 25 ? -381 : angle ? -369 : -355, neutral ? -124 : -119),
    face: {
      turn: neutral ? 'turn' : 'chase',
      look: neutral ? 7 : 4,
      wide: 0.82,
      mood: barbell || angle === 15 ? 'smile' : angle > 20 ? 'wonder' : undefined,
    },
  });
  const limb = (far) => {
    const [elbow, grip] = far ? plan.far : plan.near;
    const socket = far ? proj(-145, -140) : proj(-183, -52);
    const axis = neutral ? 5 : angle === 15 ? 150 : 145;
    b.arm(socket, elbow, grip, {
      back: far,
      hideHand: true,
      beforeHand: barbell
        ? undefined
        : () =>
            dumbbell(grip, axis, {
              palm: false,
              thumb: far ? 1 : -1,
              depth: neutral ? 0.33 : 0.76,
              size: far ? 0.94 : 1.02,
            }),
    });
  };
  shade(89, 749, 105, 10);
  shade(559, 749, 100, 10);
  shade(angle > 20 ? 712 : neutral ? 749 : 729, 752, 98, 11);
  shade(angle > 20 ? 837 : 857, 727, 92, 12);
  b.leg(proj(2, -104), [740, 475], [angle > 20 ? 826 : 848, 727, 0, 1], { back: true });
  bench(pivot, angle, { seat: 129, length: angle ? 521 : 497 });
  limb(true);
  b.chest();
  b.head();
  b.leg(proj(-9, -57), [674, 500], [angle > 20 ? 706 : neutral ? 745 : 723, 752, 0, 1]);
  limb(false);
  if (barbell) {
    bar([430, 60], -10.5, { width: 314, size: 1.03, depth: 0.53 });
    glove(plan.far[1], -10.5, -1, false);
    glove(plan.near[1], -10.5, 1, false);
  }
  const cue = plan.far[1];
  if (!barbell)
    st.group('lift', st.at(cue[0] + (neutral ? 141 : 135), cue[1] + 5), () => {
      flick('M4 148Q-8 95-8 6Q-6-13 7-2Q12 78 4 148');
      flick('M29 107Q19 55 23 27Q26 17 34 24Q38 57 29 107', true);
    });
}
export const drawings = {
  'dumbbell-bench-press': (st) => press(st, flat),
  'dumbbell-incline-press': (st) => press(st, incline),
  'dumbbell-low-incline-press': (st) => press(st, low),
  'dumbbell-neutral-bench-press': (st) => press(st, close),
  'barbell-bench-press': (st) => press(st, olympic),
};
