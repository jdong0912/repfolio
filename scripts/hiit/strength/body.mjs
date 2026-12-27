import { actor } from '../actor.mjs';
import { props, colors as q } from '../props.mjs';
import { platform } from './platform.mjs';
import { iron } from './iron.mjs';

// The two contact planes have separate shadows at the feet and palms.
function pressUp(st) {
  const { shade, flick } = props(st);
  const b = actor(st, {
    top: [511, 184],
    lean: 67,
    spread: 0.66,
    hipSpread: 0.55,
    angle: 28,
    headAt: [655, 131],
    face: { turn: 'chase', wide: 0.87, look: 7 },
  });
  shade(117, 503, 105, 12);
  shade(627, 432, 92, 10);
  shade(483, 491, 96, 10);
  b.leg(b.hipN, [217, 293], [49, 366, 62, 1], { back: true });
  b.arm(b.far, [469, 290], [620, 417], { type: 'flat', handAngle: 0, back: true });
  b.leg(b.hipF, [209, 348], [18, 434, 62, 1]);
  b.chest();
  b.head();
  b.arm(b.near, [359, 277], [472, 477], { type: 'flat', handAngle: 0 });
  st.group('press', st.at(365, -49, 4, 0.95), () => {
    flick('M8 0Q-15 55-9 125Q2 148 10 124Q1 73 8 0');
    flick('M-26 17Q-41 61-38 99Q-31 117-25 100Q-28 52-26 17', true);
  });
}

// Align the foot plate normal and hip pad with the inclined support.
// Lower shin restrained by a transverse foam roller, hips clear of the pad.
function roman(st) {
  const { path, ink, group, at, pen, oval, dot } = st;
  const { shade, flick } = props(st);
  const { foot, pad, pin } = platform(st);
  const { rail } = iron(st);
  const b = actor(st, {
    top: [568, 297],
    lean: 66,
    spread: 0.48,
    hipSpread: 0.49,
    view: 'turn',
    angle: 19,
    headAt: [710, 239],
    face: { turn: 'chase', wide: 0.87, look: 8 },
  });
  shade(212, 779, 132, 11);
  shade(569, 779, 123, 11);
  group('roman-chair', '', () => {
    rail([224, 745], [580, 745], 44);
    rail([560, 751], [397, 499], 45);
    rail([209, 738], [428, 473], 54);
    rail([334, 597], [460, 460], 38, q.shadow);
    foot(218, 782);
    foot(565, 782);
    pin(389, 533, 15);
    for (let i = 0; i < 3; i++) dot(312 - i * 21, 626 + i * 23, 5, ink);
    group('foot-plate', at(156, 667, 44), () => {
      path('M-106-8H108V22Q106 37 83 37H-83Q-106 37-106 18Z', q.shadow, ink, 7);
      for (let x = -85; x < 90; x += 24) pen('M' + x + ' 6v12', ink, 5);
    });
    rail([208, 540], [289, 625], 35, q.shadow);
    pad(281, 551, 226, -45, 66);
  });
  b.leg(b.hipF, [314, 497], [181, 644, 44, 1], { back: true });
  b.leg(b.hipN, [257, 501], [146, 654, 44, 1]);
  group('calf-roller', at(166, 543), () => {
    path('M-32-41L31-55Q72-52 76-13Q83 19 31 38L-12 47Z', q.pine);
    pen('M2-37L35-42', q.mint, 6);
    oval(-11, 2, 44, 47, q.jade, ink, 7);
    pin(-11, 2, 20);
  });
  b.arm(b.far, [579, 460], [447, 354], { type: 'fist', back: true });
  b.chest();
  b.head();
  b.arm(b.near, [412, 265], [521, 390], { type: 'fist' });
  flick('M633 545Q762 502 812 414Q837 398 829 426Q773 519 633 545');
  flick('M703 563Q786 534 830 470Q844 461 839 482Q798 543 703 563', true);
}

// Place the hands on the rubber insets and keep daylight under both boots.
function hang(st) {
  const { rail, glove } = iron(st);
  const { group, at, ink, pen, path } = st;
  const { flick } = props(st);
  const b = actor(st, {
    top: [347, 342],
    lean: -6,
    spread: 0.97,
    hipSpread: 0.69,
    headAt: [354, 221],
    angle: 6,
    face: { turn: 'chase', wide: 0.93, look: 9 },
  });
  group('pull-up-bar', '', () => {
    rail([12, 36], [702, 36], 40);
    for (const s of [-1, 1])
      group('anchor', at(356 + s * 322, 36, 0, s, 1), () => {
        path('M-22-1L-16-61H18L24 0Z', q.shadow, ink, 7);
        pen('M-27-63H29', ink, 15);
        pen('M-212 0H-56', ink, 44);
        pen('M-212 0H-56', q.pine, 30);
        pen('M-208-6H-68', q.jade, 9);
        pen('M-197-12V12M-71-12V12', q.mint, 4);
      });
  });
  b.arm(b.far, [552, 196], [603, 36], { back: true, hideHand: true });
  glove([603, 36], 0, -1);
  b.leg(b.hipF, [575, 482], [810, 414, -98, 1], { back: true });
  b.leg(b.hipN, [523, 555], [717, 540, -91, 1]);
  b.chest();
  b.head();
  b.arm(b.near, [148, 205], [111, 36], { hideHand: true });
  glove([111, 36], 0, 1);
  flick('M399 781Q534 737 585 633Q599 614 603 639Q565 763 399 781');
  flick('M491 800Q570 751 609 670Q623 652 623 676Q566 788 491 800', true);
}
export const drawings = { 'push-up': pressUp, 'back-extension': roman, 'hanging-leg-raise': hang };
