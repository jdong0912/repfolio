import { actor } from '../actor.mjs';
import { props, colors as q } from '../props.mjs';
import { platform } from './platform.mjs';
import { iron } from './iron.mjs';
import { offset } from '../characters.mjs';

// The instep settles on the short pad. The front foot bears the load.
function split(st) {
  const { shade } = props(st);
  const { dumbbell, rail } = iron(st);
  const { pad, foot, pin } = platform(st);
  const b = actor(st, {
    top: [466, 247],
    lean: 17,
    spread: 0.83,
    hipSpread: 0.63,
    headAt: [515, 120],
    angle: 7,
    face: { turn: 'chase', look: 8, wide: 0.86 },
  });
  shade(117, 736, 102, 12);
  shade(727, 738, 98, 11);
  st.group('rear-support', '', () => {
    rail([117, 712], [117, 539], 54);
    foot(117, 735, 1.06);
    rail([54, 564], [174, 564], 37);
    pin(117, 569, 16);
    pad(24, 508, 166, 0, 50);
  });
  const far = [572, 573],
    near = [385, 520];
  b.arm(b.far, [551, 431], far, {
    back: true,
    hideHand: true,
    beforeHand: () => dumbbell(far, 159, { depth: 0.64, size: 0.87 }),
  });
  b.leg(b.hipN, [256, 667], [90, 416, 151, 1], { back: true });
  b.leg(b.hipF, [719, 446], [714, 738, 0, 1]);
  b.chest();
  b.head();
  b.arm(b.near, [372, 415], near, {
    hideHand: true,
    beforeHand: () => dumbbell(near, 159, { depth: 0.64, size: 0.92, thumb: -1 }),
  });
}

// A yielding, boxed canvas bag on the yoke. Webbing folds over both seams.
// Fingers hook into the raised loops rather than closing on the fabric.
function sandbag(st) {
  const { group, at, path, pen, flat, ink } = st;
  const { glove } = iron(st);
  const { shade } = props(st);
  const b = actor(st, {
    top: [405, 291],
    lean: -10,
    side: -1,
    spread: 0.85,
    hipSpread: 0.71,
    headAt: [374, 133],
    angle: 5,
    face: { turn: 'chase', wide: 0.9, look: 4 },
  });
  const origin = [398, 274],
    a = -6;
  const near = offset(origin, [215, 18], a),
    far = offset(origin, [-216, 18], a);
  shade(171, 725, 109);
  shade(693, 726, 111);
  b.leg(b.hipN, [533, 667], [774, 644, -69, -1], { back: true });
  b.leg(b.hipF, [163, 489], [163, 723, 0, -1]);
  group('sandbag', at(...origin, a, 1.21, 1.4), () => {
    path(
      'M-261-56Q-244-76-196-69Q-132-73-57-59L80-61Q133-71 180-64Q232-71 261-52C278-32 276 40 261 57Q242 75 195 68Q117 79 59 62Q-35 44-112 63Q-244 80-261 57Q-278 17-261-56Z',
      '#667F79',
      ink,
      8,
    );
    flat(
      'M-259-38Q-247-62-210-59Q-79-59 2-48Q107-62 242-54L230 17Q164 53 109 33L-156 38Q-226 48-257 25Z',
      '#8DA59B',
    );
    pen('M-246-43Q-216-58-168-50M134-50Q181-57 202-47', '#B9CAC1', 8);
    pen('M-257 34L-228 16M-76 39L-120 49M186 30L223 47', '#445E59', 6);
    path('M209-62Q254-73 266-42Q285 16 262 55Q248 76 212 67Q230 10 209-62Z', '#526C67', ink, 7);
    pen('M230-44Q253-42 254-7M255 7Q254 40 235 50', '#91ABA1', 6);
    pen('M-255-45Q-267 8-251 50Q-242 62-222 61M-246-36L-239-10M206 2L212 32', '#364F4D', 4);
    pen('M-258-32Q-266 4-250 42M-235 51L-207 57M-118 51L-72 43M47 46L101 55M232 51Q259 35 255 17', '#A3BCB2', 4);
    flat('M-92-31Q-83-16-31-28Q-54-34-60-49ZM102 15Q88 44 34 39Q51 28 102 15', '#6D8880');
    for (const s of [-1, 1])
      group('webbing', at(0, 0, 0, s, 1), () => {
        path('M125-64L161-66Q181 5 163 71L129 70Q147 0 125-64Z', '#393F3F', ink, 6);
        pen('M140-48Q156-6 144 46', '#5C6A65', 7);
        const d = 'M151-39Q181-42 180-12L178 29Q180 58 150 49';
        pen(d, ink, 30);
        pen(d, q.shadow, 14);
      });
  });
  b.arm(b.far, [193, 399], far, { back: true, hideHand: true });
  b.chest();
  b.arm(b.near, [596, 388], near, { hideHand: true });
  glove(far, a + 89, 1, false, 1.13);
  glove(near, a - 89, -1, false, 1.13);
  b.head();
}

// The athlete stands inside the hexagon. The rear rails pass behind the legs.
// Rise to a second level for the two grips, leaving the front crossbar clear.
function trap(st) {
  const { group, at } = st;
  const { plate, rail, glove } = iron(st);
  const { shade, flick } = props(st);
  const origin = [391, 501];
  const phi = -9;
  const b = actor(st, {
    top: [434, 226],
    lean: 33,
    spread: 1,
    hipSpread: 0.98,
    headAt: [508, 114],
    angle: 9,
    face: { turn: 'chase', wide: 0.96, look: 8 },
  });
  const loc = (x, y) => offset(origin, [x, y], phi);
  const grip = (s) => loc(199 * s, -46);
  shade(299, 767, 95);
  shade(488, 748, 104);
  shade(49, 763, 84, 10, 0);
  shade(744, 665, 78, 10, 0);
  group('rear-rails', at(...origin, phi), () => {
    rail([-264, 0], [-131, -142]);
    rail([-131, -142], [149, -142]);
    rail([149, -142], [264, 0]);
  });
  b.leg(b.hipF, [505, 529], [484, 748, 0, 1], { back: true });
  b.leg(b.hipN, [267, 545], [306, 767, 0, -1]);
  b.chest();
  b.head();
  group('trap-frame', at(...origin, phi), () => {
    rail([-264, 0], [-146, 113], 42, q.shadow);
    rail([-146, 113], [124, 113], 42, q.shadow);
    rail([124, 113], [264, 0], 42, q.shadow);
    for (const s of [-1, 1]) {
      const x = 199 * s;
      rail([x + 5, s === 1 ? -73 : -65], [x + 5, -107], 27);
      rail([x - 5, s === 1 ? 56 : 67], [x - 5, 16], 27);
      rail([x - 5, 16], [x + 5, -107], 31);
      rail([s * 264, 0], [s * 397, 0], 42);
      plate(s * 339, 0, { far: s === 1, size: 1.23, depth: 0.51 });
    }
  });
  b.arm(b.far, [537, 362], grip(1), { back: true, hideHand: true });
  b.arm(b.near, [260, 350], grip(-1), { hideHand: true });
  for (const s of [-1, 1]) glove(grip(s), 88, s, false, 1.11);
  for (const s of [-1, 1])
    group('lift', at(...loc(s * 350, -158), 0, s, 1), () => {
      flick('M-18 0Q-28-51-17-114Q-9-133-1-112Q-17-44-18 0');
      flick('M12-9Q8-46 18-83Q26-97 29-81Q16-35 12-9', true);
    });
}
export const drawings = {
  'dumbbell-bulgarian-split-squat': split,
  'sandbag-lunge': sandbag,
  'hex-bar-deadlift': trap,
};
