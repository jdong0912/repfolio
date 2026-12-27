import { actor } from '../actor.mjs';
import { props } from '../props.mjs';
import { platform } from './platform.mjs';
import { iron } from './iron.mjs';

function standing(st, pose, feet = [282, 518], knees = [320, 480]) {
  const { shade } = props(st);
  const b = actor(st, {
    top: [400, 270],
    spread: 1,
    hipSpread: 1,
    angle: -6,
    headAt: [402, 146],
    view: 'front',
    face: { turn: 'front' },
    ...pose,
  });
  const [l, r] = feet;
  const [ln, rn] = knees;
  shade(l, 748, 93, 11);
  shade(r, 748, 93, 11);
  b.leg(pose.side === -1 ? b.hipN : b.hipF, [rn, 564], [r, 748, 0, 1], { back: true });
  b.leg(pose.side === -1 ? b.hipF : b.hipN, [ln, 565], [l, 748, 0, -1]);
  return b;
}

function arm(st, b, far, elbow, grip, axis, options = {}) {
  const { dumbbell } = iron(st);
  b.arm(options.start ?? (far ? b.far : b.near), elbow, grip, {
    back: far,
    hideHand: true,
    beforeHand: () => dumbbell(grip, axis, { thumb: far ? -1 : 1, ...options }),
  });
}

// Both elbows are at shoulder height. Wrists trail the elbows slightly.
function lateral(st) {
  const { group, at } = st;
  const { flick } = props(st);
  const b = standing(st, { angle: -5, face: { turn: 'front', look: 7 } });
  arm(st, b, true, [602, 278], [732, 310], 106, { size: 0.95, depth: 0.6 });
  b.chest();
  arm(st, b, false, [198, 278], [68, 310], 74, { size: 0.95, depth: 0.6 });
  b.head();
  for (const side of [-1, 1])
    group('abduction', at(400, 414, 0, side, 1), () => {
      flick('M160 193Q278 147 299 20Q301 8 308 10Q315 12 312 27Q283 159 160 193');
      flick('M225 189Q287 145 311 65Q319 42 325 58Q310 135 225 189', true);
    });
}

// The two straight arms extend towards the same point at shoulder height.
// Separating the wrists in depth keeps both hexagonal ends in view.
function front(st) {
  const { shade, flick } = props(st);
  const b = actor(st, {
    top: [263, 265],
    spread: 0.58,
    hipSpread: 0.63,
    angle: 2,
    lean: 1,
    headAt: [261, 125],
    face: { turn: 'chase', wide: 0.81, look: 14 },
  });
  shade(255, 750, 193, 14);
  b.leg(b.hipF, [316, 574], [341, 740, 0, 1], { back: true });
  b.leg(b.hipN, [196, 579], [169, 751, 0, 1]);
  arm(st, b, true, [537, 239], [738, 191], 139, { size: 0.88, depth: 0.69, start: [343, 278] });
  b.chest();
  b.head();
  arm(st, b, false, [370, 376], [521, 391], 139, { size: 0.99, depth: 0.72, start: [208, 354] });
  flick('M393 649Q534 610 572 481Q583 466 590 483Q558 613 393 649');
  flick('M472 643Q564 598 600 514Q609 499 615 514Q580 605 472 643', true);
}

// Seated overhead press seen from just left of centre. The elbows open
// laterally, keeping both shafts readable against the neutral end-on view.
function shoulder(st) {
  const { flick, shade } = props(st);
  const b = actor(st, {
    top: [423, 282],
    headAt: [407, 148],
    side: -1,
    angle: 4,
    lean: 5,
    spread: 0.95,
    hipSpread: 0.81,
    face: { turn: 'chase', wide: 0.91, mood: 'smile' },
  });
  shade(497, 739, 164, 12);
  shade(108, 711, 92);
  shade(238, 781, 102);
  const { pad, foot, pin } = platform(st);
  const { rail } = iron(st);
  b.leg(b.hipF, [137, 480], [116, 711, 0, -1], { back: true });
  rail([524, 709], [437, 556], 56);
  rail([420, 714], [550, 714], 51);
  foot(421, 742, 0.88);
  foot(552, 742, 0.91);
  rail([319, 578], [509, 578], 37);
  rail([520, 564], [573, 341], 44);
  pad(584, 313, 198, 101, 68);
  pad(278, 512, 268, 0, 54);
  pin(474, 581, 17);
  b.leg(b.hipN, [251, 538], [240, 779, 0, -1]);
  arm(st, b, true, [164, 165], [170, -13], 1, { thumb: 1, size: 0.94, depth: 0.24 });
  b.chest();
  b.head();
  arm(st, b, false, [668, 183], [659, -1], 4, { thumb: -1, size: 1, depth: 0.33 });
  for (const s of [-1, 1])
    st.group('press', st.at(412, 70 + s * 10, 0, s, 1), () => {
      flick('M304 146Q292 92 300 33Q306 14 314 32Q306 100 304 146');
      flick('M330 109Q321 48 328 19Q333 9 338 20Q332 62 330 109', true);
    });
}

// Facing right, the forearms lie in front of the shoulders. Both handles
// follow the direction of gaze. The end caps and elbows show the neutral grip.
function neutral(st) {
  const { flick, shade } = props(st);
  const b = actor(st, {
    top: [339, 285],
    headAt: [356, 146],
    angle: -2,
    lean: -4,
    spread: 0.83,
    face: { turn: 'chase', look: 4, wide: 0.82 },
  });
  shade(297, 752, 164, 13);
  shade(653, 717, 97);
  shade(520, 779, 105);
  const { pad, foot, pin } = platform(st);
  const { rail } = iron(st);
  b.leg(b.hipF, [611, 468], [637, 720, 0, 1], { back: true });
  rail([260, 720], [342, 550], 56);
  rail([263, 722], [384, 722], 51);
  foot(227, 750, 0.91);
  foot(379, 750, 0.88);
  rail([257, 581], [431, 581], 37);
  rail([266, 567], [215, 343], 44);
  pad(231, 316, 198, 80, 54);
  pad(228, 514, 242, 0, 56);
  pin(294, 588, 17);
  b.leg(b.hipN, [483, 535], [517, 779, 0, 1]);
  arm(st, b, true, [598, 125], [574, -62], 114, { size: 1.02, depth: 0.79, thumb: 1 });
  b.chest();
  b.head();
  arm(st, b, false, [161, 182], [115, -12], 114, { size: 1.05, depth: 0.79 });
  for (const [x, y] of [
    [8, 54],
    [685, -14],
  ])
    st.group('press', st.at(x, y), () => {
      flick('M5 146Q-13 60-8-19Q1-40 8-21Q3 55 5 146');
      flick('M-24 101Q-38 32-31 8Q-23-3-20 11Q-24 40-24 101', true);
    });
}

function alternating(st) {
  const { flick } = props(st);
  const b = standing(
    st,
    {
      top: [399, 266],
      headAt: [394, 137],
      lean: -3,
      angle: 6,
      view: 'turn',
      side: -1,
      face: { turn: 'turn', wide: 0.94, mirror: true, look: 9 },
    },
    [292, 506],
    [321, 478],
  );
  // The forearm rotates palm up as the bell rises.
  arm(st, b, true, [248, 443], [129, 288], -3, { thumb: -1, palm: true, depth: 0.22, size: 1.03 });
  b.chest();
  b.head();
  arm(st, b, false, [555, 437], [642, 580], 4, { thumb: 1, palm: true, depth: 0.29, size: 1.01 });
  flick('M122 562Q43 472 79 385Q88 369 96 387Q70 469 122 562');
  flick('M78 555Q27 485 45 416Q55 396 60 416Q42 489 78 555', true);
  flick('M651 301Q740 349 735 454Q730 482 720 457Q719 381 651 301', true);
}

function singleHammer(st) {
  const { flick } = props(st);
  const b = standing(
    st,
    {
      top: [400, 273],
      headAt: [414, 138],
      lean: 2,
      view: 'turn',
      angle: 8,
      face: { turn: 'chase', look: 7, wide: 0.94 },
    },
    [273, 515],
    [321, 465],
  );
  arm(st, b, true, [542, 439], [670, 333], 84, { size: 1.02, depth: 0.29 });
  b.chest();
  b.head();
  arm(st, b, false, [229, 432], [154, 588], 145, { depth: 0.78, size: 1.02, thumb: -1 });
  flick('M653 607Q750 556 748 462Q756 443 766 462Q773 561 653 607');
  flick('M733 585Q794 539 782 475Q787 461 794 476Q809 553 733 585', true);
  flick('M139 301Q51 355 57 483Q66 493 74 480Q62 377 139 301', true);
}
function doubleHammer(st) {
  const { flick } = props(st);
  const b = standing(
    st,
    { angle: -4, headAt: [400, 149], face: { turn: 'front', mood: 'smile' } },
    [298, 502],
    [330, 470],
  );
  arm(st, b, true, [529, 444], [646, 334], 97, { depth: 0.3, size: 1.01 });
  b.chest();
  b.head();
  arm(st, b, false, [271, 444], [154, 334], 83, { depth: 0.3, size: 1.01, thumb: -1 });
  for (const s of [-1, 1])
    st.group('curl', st.at(400, 344, 0, s, 1), () => {
      flick('M209 240Q321 208 326 104Q331 89 341 105Q335 222 209 240');
      flick('M273 249Q353 214 355 133Q358 117 365 134Q366 210 273 249', true);
    });
}
function overhead(st) {
  const { shade, flick, sweep } = props(st);
  const b = actor(st, {
    top: [398, 264],
    angle: 4,
    lean: -2,
    headAt: [455, 121],
    view: 'turn',
    spread: 0.9,
    face: { turn: 'chase', look: 8, wide: 0.89 },
  });
  shade(397, 754, 202, 15);
  b.leg(b.hipF, [456, 575], [498, 748, 0, 1], { back: true });
  b.leg(b.hipN, [324, 580], [302, 752, 0, -1]);
  b.chest();
  b.head();
  arm(st, b, false, [222, 16], [89, 131], 54, { size: 1.05, start: [292, 269] });
  b.arm([479, 306], [397, 371], [274, 223], { back: true, handAngle: 108, type: 'grip', flip: -1 });
  sweep('M-60 104Q-57-42 109-68', [135, -71], -12, 1.22);
  flick('M-83 61Q-72-36 25-71Q52-86 33-62Q-54-22-83 61', true);
}

export const drawings = {
  'dumbbell-alternating-curl': alternating,
  'dumbbell-alternating-hammer-curl': singleHammer,
  'dumbbell-hammer-curl': doubleHammer,
  'dumbbell-single-arm-triceps-extension': overhead,
  'dumbbell-shoulder-press': shoulder,
  'dumbbell-neutral-shoulder-press': neutral,
  'dumbbell-lateral-raise': lateral,
  'dumbbell-front-raise': front,
};
