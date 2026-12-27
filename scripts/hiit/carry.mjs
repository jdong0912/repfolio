import { actor } from './actor.mjs';
import { props, colors as q } from './props.mjs';

function carry(st) {
  const { isKou: K } = st;
  const { shade, dumbbell, flick } = props(st);
  const b = actor(st, {
    top: [342, 261],
    lean: -4,
    spread: 1,
    angle: K ? -8 : 6,
    headAt: K ? [361, 145] : [357, 126],
    face: { look: 6, lever: -16, mood: 'smile' },
  });
  const y = K ? 768 : 681;
  shade(336, y, 214, 15);
  const front = K ? [129, 526] : [119, 482],
    other = K ? [576, 517] : [584, 482];
  b.arm(b.far, [511, 378], other, { back: true, beforeHand: () => dumbbell(...other, 12, 0.94), flip: -1 });
  b.leg([323, 451], K ? [291, 575] : [300, 540], K ? [217, 697, 34] : [220, 614, 30], { back: true });
  b.leg([372, 453], K ? [442, 565] : [424, 536], K ? [484, 752, -15] : [460, 663, -15]);
  b.chest();
  b.head();
  b.arm(b.near, K ? [181, 391] : [178, 379], front, { beforeHand: () => dumbbell(...front, -13, 0.99) });
  st.group('steps', st.at(K ? -46 : -43, y - 784), () => {
    flick('M95 725Q152 732 195 715Q211 710 205 722Q148 747 95 725');
    flick('M119 687Q164 694 185 685Q200 684 194 694Q162 710 119 687', true);
  });
}

// The loaded bar sits across the upper back. Its angle follows the shoulder line.
function lunge(st) {
  const { isKou: K, group, at, pen, oval, path, ink, flat } = st;
  const { shade } = props(st);
  const b = actor(st, {
    top: [294, 249],
    lean: 7,
    spread: 0.87,
    hipSpread: 0.72,
    angle: -4,
    headAt: K ? [318, 105] : [326, 95],
    face: { turn: K ? 'chase' : 'turn', wide: K ? 0.87 : 0.93, look: 8, lever: 11 },
  });
  const y = K ? 672 : 607;
  const far = [469, 237],
    near = [127, 272];
  shade(K ? 75 : 108, y, 119, 11);
  shade(K ? 518 : 494, y, 105, 11);
  b.leg(b.hipN, K ? [177, 622] : [185, 562], K ? [-30, 598, 69] : [6, 532, 68], { back: true });
  b.leg(b.hipF, K ? [507, 448] : [480, 435], [K ? 512 : 477, y, 0, 1]);
  group('barbell', at(298, 254, -6), () => {
    pen('M-318 0H320', ink, 29);
    pen('M-316 0H320', q.steel, 14);
    for (const side of [-1, 1])
      group('weight', at(252 * side, 0), () => {
        path('M-20-87H17C63-87 64 87 17 87H-20Z', q.rubber, ink, 7);
        flat('M-26-78L11-82Q26-82 34-62H-13Z', q.shadow);
        oval(-17, 0, 37, 87, q.shadow, ink, 7);
        oval(-17, 0, 23, 64, q.pine, ink, 5);
        oval(-17, 0, 12, 32, q.rubber, ink, 5);
        pen('M-23 0H' + (side < 0 ? '-74' : '-60'), ink, side < 0 ? 36 : 28);
        pen('M-18-1H' + (side < 0 ? '-74' : '-62'), q.steel, side < 0 ? 19 : 14);
        if (side < 0) oval(-74, 0, 9, 16, q.shadow, ink, 5);
      });
  });
  b.arm(b.far, [432, 351], far, { back: true, flip: -1 });
  b.chest();
  b.arm(b.near, [160, 385], near);
  b.head();
}
export const carryPlates = { 'farmers-walk': carry, 'weighted-lunge': lunge };
