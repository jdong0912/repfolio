import { actor } from '../actor.mjs';
import { props } from '../props.mjs';
import { iron } from './iron.mjs';
import { offset } from '../characters.mjs';

function curl(st, camber) {
  const { bar, glove } = iron(st);
  const { shade, flick } = props(st);
  // Supinated hands sit on the straight shaft or on the two inner slopes.
  const b = actor(st, {
    top: [400, 252],
    lean: camber ? 0 : 2,
    spread: 1,
    hipSpread: 1,
    view: camber ? 'front' : 'turn',
    headAt: camber ? [400, 127] : [409, 126],
    angle: camber ? -6 : 6,
    face: camber ? { turn: 'front', look: -5 } : { look: 6, wide: 0.94 },
  });
  const y = camber ? 344 : 323;
  const a = camber ? 0 : -6;
  const at = (x, h = 0) => offset([400, y], [x, h], a);
  const hand = (s) => at(s * (camber ? 141 : 160), camber ? -27 : 0);
  shade(camber ? 311 : 282, 736, 95, 12);
  shade(camber ? 489 : 522, 736, 95, 12);
  b.leg(b.hipF, [468, 560], [camber ? 489 : 522, 736, 0, 1], { back: true });
  b.leg(b.hipN, [325, 560], [camber ? 311 : 282, 736, 0, -1]);
  b.chest();
  b.head();
  b.arm(b.far, [camber ? 582 : 521, camber ? 455 : 446], hand(1), { back: true, hideHand: true });
  b.arm(b.near, [camber ? 218 : 266, camber ? 455 : 446], hand(-1), { hideHand: true });
  bar([400, y], a, { width: 306, size: camber ? 0.76 : 0.89, depth: camber ? 0.32 : 0.39, camber });
  for (const s of [-1, 1]) {
    glove(hand(s), a - s * (camber ? 40 : 0), s, true, 1.08);
    st.group('flexion', st.at(...at(s * 301, 116), 0, s, 1), () => {
      flick('M-142 115Q-43 100-8 0Q1-13 8 2Q-18 102-142 115');
      flick('M-94 139Q-12 109 11 49Q22 34 24 53Q-12 122-94 139', true);
    });
  }
}

// A low squat and a long split stance need different views of the bar.
// In both, the shaft passes behind the neck before the gloves close.
function loaded(st, lunge) {
  const { bar, glove } = iron(st);
  const { shade } = props(st);
  const b = actor(
    st,
    lunge
      ? {
          top: [402, 196],
          lean: 18,
          spread: 0.69,
          hipSpread: 0.5,
          headAt: [446, 53],
          angle: -4,
          face: { turn: 'chase', look: 8, wide: 0.83, mood: 'smile' },
        }
      : {
          top: [391, 268],
          lean: 17,
          spread: 1,
          hipSpread: 0.99,
          headAt: [432, 133],
          angle: 2,
          face: { turn: 'turn', look: 6, wide: 0.89 },
        },
  );
  const z = lunge ? [394, 219] : [389, 266];
  const a = lunge ? -9 : 3;
  const left = offset(z, [lunge ? -175 : -176, 0], a);
  const right = offset(z, [lunge ? 190 : 184, 0], a);
  if (lunge) {
    shade(91, 682, 91, 10);
    shade(631, 688, 105, 12);
    b.leg(b.hipN, [239, 593], [52, 605, 67, 1], { back: true });
    b.leg(b.hipF, [598, 451], [612, 688, 0, 1]);
  } else {
    shade(240, 659, 110, 12);
    shade(581, 659, 111, 12);
    b.leg(b.hipF, [588, 451], [579, 658, 0, 1], { back: true });
    b.leg(b.hipN, [182, 437], [241, 658, 0, -1]);
  }
  bar(z, a, { width: lunge ? 315 : 303, size: lunge ? 1.04 : 1.03, depth: lunge ? 0.62 : 0.4 });
  b.arm(b.far, lunge ? [549, 304] : [538, 369], right, { back: true, hideHand: true });
  b.chest();
  b.arm(b.near, lunge ? [260, 345] : [242, 359], left, { hideHand: true });
  glove(right, a, -1);
  glove(left, a, 1);
  b.head();
}
export const drawings = {
  'barbell-curl': (st) => curl(st, false),
  'ez-bar-curl': (st) => curl(st, true),
  'barbell-squat': (st) => loaded(st, false),
  'barbell-lunge': (st) => loaded(st, true),
};
