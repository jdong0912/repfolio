import { offset } from '../characters.mjs';
import { actor } from '../actor.mjs';
import { props } from '../props.mjs';
import { platform } from './platform.mjs';
import { iron } from './iron.mjs';

// Three different supports: one palm and the opposite knee, the whole
// chest on a raised pad, or a free hip hinge under a single straight shaft.
function single(st) {
  const { shade, flick } = props(st);
  const { dumbbell } = iron(st);
  const { bench } = platform(st);
  const b = actor(st, {
    top: [508, 246],
    lean: 68,
    spread: 0.61,
    hipSpread: 0.5,
    angle: 25,
    headAt: [677, 179],
    face: { turn: 'chase', look: 6, wide: 0.88 },
  });
  const seat = 542;
  shade(150, 773, 101, 12);
  shade(625, 773, 97, 12);
  shade(124, 801, 99, 12);
  bench([539, seat], 0, { seat: 170, length: 460 });
  b.leg(b.hipF, [348, seat - 27], [68, seat - 34, 90, 1], { back: true });
  b.arm(b.far, [565, 426], [608, seat - 13], { type: 'flat', handAngle: 0, back: true });
  b.chest();
  b.head();
  b.leg(b.hipN, [236, 530], [124, 801, 0, 1]);
  const grip = [372, 348];
  b.arm([468, 221], [301, 151], grip, {
    hideHand: true,
    beforeHand: () => dumbbell(grip, -7, { size: 1.03, depth: 0.4, thumb: 1 }),
  });
  flick('M215 358Q161 255 217 139Q225 118 206 126Q139 242 215 358');
  flick('M165 324Q138 253 166 190Q167 170 153 186Q122 254 165 324', true);
}

// Look across the high end of the bench to show the gap under each elbow.
// The forearms descend on either side of the pad, not along the rib cage.
function supported(st) {
  const { shade } = props(st);
  const { dumbbell } = iron(st);
  const { chestSupport } = platform(st);
  const b = actor(st, {
    top: [451, 255],
    lean: 49,
    hipSpread: 0.8,
    angle: 15,
    headAt: [540, 107],
    face: { turn: 'turn', look: 2, wide: 0.88 },
  });
  function pull(socket, elbow, grip, back) {
    b.arm(socket, elbow, grip, {
      back,
      hideHand: true,
      beforeHand: () =>
        dumbbell(grip, back ? 14 : -17, {
          size: back ? 0.91 : 1.01,
          depth: 0.49,
          palm: back,
          thumb: back ? -1 : 1,
        }),
    });
  }
  shade(297, 779, 96, 12);
  shade(590, 779, 97, 12);
  shade(110, 769, 96, 10);
  shade(417, 801, 98, 10);
  b.leg(b.hipF, [360, 571], [417, 801, 0, 1], { back: true });
  chestSupport([285, 540]);
  pull([523, 312], [756, 218], [809, 412], true);
  b.chest();
  b.leg([260, 391], [176, 540], [110, 769, 0, -1]);
  b.head();
  pull([372, 250], [173, 135], [125, 320], false);
}

function overhand(st) {
  const { shade } = props(st);
  const { bar, glove } = iron(st);
  const b = actor(st, {
    top: [475, 256],
    lean: 63,
    hipSpread: 0.7,
    angle: 21,
    headAt: [598, 138],
    face: { turn: 'chase', look: 8, wide: 0.87, mood: 'smile' },
  });
  const center = [438, 425];
  const angle = -5;
  const left = offset(center, [-183, 0], angle);
  const right = offset(center, [176, 0], angle);
  shade(200, 790, 103, 12);
  shade(464, 758, 102, 12);
  b.leg(b.hipF, [513, 541], [464, 758, 0, 1], { back: true });
  b.arm([492, 319], [562, 212], right, { back: true, hideHand: true });
  b.chest();
  b.head();
  b.leg(b.hipN, [346, 548], [200, 790, 0, 1]);
  b.arm([405, 222], [201, 169], left, { hideHand: true });
  bar(center, angle, { width: 335, size: 1.03, depth: 0.59 });
  glove(left, angle, 1);
  glove(right, angle, -1);
}

export const drawings = {
  'dumbbell-single-arm-row': single,
  'dumbbell-incline-row': supported,
  'barbell-overhand-row': overhand,
};
