import { actor } from './actor.mjs';
import { props, colors as q } from './props.mjs';

// A plywood box with a recessed hand slot. Keep the top face visible:
// the toes are over the lip but neither boot has landed.
function box(st, y) {
  const { group, at, path, pen, flat, ink } = st;
  group('plyo-box', at(210, y), () => {
    path('M1 61L119 3L436 34L440 233L321 293L0 263Z', q.honey, ink, 8);
    path('M320 93L436 34L440 233L321 293Z', '#A87D60', ink, 7);
    path('M1 61L119 3L436 34L320 93Z', '#E2C19C', ink, 8);
    flat('M6 74L316 102V114L6 86Z', '#C39971');
    pen('M38 52L308 79M117 17L365 41', '#F3D7B5', 5.4);
    group('finger-grip', at(165, 145, 6), () => {
      pen('M-38 6H38', '#F4CFA0', 25);
      pen('M-38 0H38', ink, 27);
      pen('M-37 4H35', '#655345', 10);
    });
    pen('M363 130L399 111', ink, 19);
    pen('M21 227L21 245L78 251M334 262L421 219V197', '#92684D', 4);
    group('mark', at(163, 215, -20), () => pen('M-22-10V11M0-18V19M22-8V14', q.umber, 11));
  });
}

function boxJump(st) {
  const { isKou: K, group, at } = st;
  const { shade, flick, sweep } = props(st);
  const b = actor(st, {
    top: [299, 222],
    lean: 29,
    spread: 0.77,
    hipSpread: 0.67,
    headAt: K ? [377, 103] : [383, 94],
    angle: K ? 9 : 6,
    face: { wide: K ? 0.88 : 0.96, look: 9, lever: 6 },
  });
  const platform = K ? 616 : 590;
  shade(425, platform + 269, 241, 23);
  box(st, platform);
  b.arm(b.far, K ? [508, 264] : [515, 265], K ? [640, 131] : [635, 148], { type: 'reach', back: true });
  b.leg(b.hipF, K ? [390, 367] : [373, 357], K ? [463, 506, 6] : [441, 489, 4], { back: true });
  b.chest();
  b.leg(b.hipN, K ? [327, 414] : [318, 390], K ? [305, 569, 7] : [298, 544, 6]);
  b.head();
  b.arm(b.near, K ? [342, 284] : [336, 278], K ? [482, 288] : [477, 282], { type: 'reach', flip: -1 });
  group('lift', at(-22, platform - 619), () => {
    sweep('M56 754Q51 586 143 515', [170, 496], -32, 1.12);
    flick('M114 723Q110 631 165 569Q188 554 180 580Q137 625 114 723', true);
  });
}

// The lower, earlier pose marks the push-up phase of the burpee. Both
// original figures are drawn from the same model, including the hands.
function pushUp(st) {
  const { isKou: K } = st;
  const b = actor(st, {
    top: [461, 297],
    lean: 76,
    spread: 0.34,
    hipSpread: 0.62,
    headAt: K ? [604, 265] : [610, 256],
    angle: 23,
    face: { turn: K ? 'chase' : 'turn', wide: 0.94, look: 6, lever: -11 },
  });
  b.leg(b.hipN, [150, 338], [5, 398, 63], { back: true });
  b.arm(b.far, [361, 397], [493, 463], { type: 'flat', handAngle: 0, back: true });
  b.leg(b.hipF, [154, 396], [11, 422, 59]);
  b.chest();
  b.head();
  b.arm(b.near, [330, 385], [433, 479], { type: 'flat', handAngle: 0 });
}

function broad(st) {
  const { isKou: K, at, inset } = st;
  const { shade, flick, sweep } = props(st);
  const b = actor(st, {
    top: [363, 247],
    lean: 15,
    spread: 0.54,
    hipSpread: 0.87,
    headAt: K ? [415, 127] : [419, 110],
    angle: K ? 3 : -1,
    face: { turn: K ? 'chase' : 'turn', wide: K ? 0.92 : 0.98, look: 10, lever: 9 },
  });
  shade(556, 799, 154, 12, 0);
  shade(135, 806, 248, 11, 0);
  inset('push-up', at(-100, 490, 0, 0.64), () => pushUp(st), { ghost: true });
  b.leg(b.hipF, K ? [478, 451] : [454, 437], K ? [686, 521, -25] : [655, 498, -25], { back: true });
  b.arm(b.far, K ? [567, 262] : [556, 249], K ? [682, 158] : [682, 156], { back: true, type: 'reach' });
  b.chest();
  b.leg(b.hipN, K ? [433, 520] : [409, 498], K ? [564, 629, -26] : [529, 604, -26]);
  b.head();
  b.arm(b.near, K ? [437, 360] : [433, 348], K ? [601, 350] : [584, 337], { type: 'reach', flip: -1 });
  flick('M4 308Q124 277 193 283Q217 292 194 302Q125 300 4 308');
  flick('M-6 368Q89 340 152 342Q173 352 148 362Q76 359-6 368', true);
  sweep('M422 731Q535 702 650 713', [698, 718], 5, 1.34);
}

export const jumps = { 'box-jump': boxJump, 'burpee-broad-jump': broad };
