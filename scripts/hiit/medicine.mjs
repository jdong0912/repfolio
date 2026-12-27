import { actor } from './actor.mjs';
import { props, colors as q } from './props.mjs';

// Heavy stitched panels. Avoid the continuous channel lines of a basketball.
function medicine(st, x, y, r, angle) {
  const { disc, pen, group, at, path, flat, ink } = st;
  group('medicine-ball', at(x, y, angle, r / 100), () => {
    disc(0, 0, 96, q.rubber, ink, 9);
    path('M-70-59Q-2-27 70-59C100-24 100 24 70 59Q0 24-70 59C-100 24-100-25-70-59Z', q.clay, ink, 6);
    flat('M-83 16Q-26 58 62 17Q78 4 86-13Q94 19 69 55Q0 21-68 55Q-81 38-83 16', q.umber);
    flat('M-78 19Q-90-15-64-45Q-34-32-2-34Q-61-26-78 19', q.honey);
    flat('M-49-70Q-12-96 31-83Q-16-85-43-67', q.shadow);
    for (const x of [-24, -9, 7, 22]) pen('M' + x + ' -68l4 16', q.tan, 4.5);
    for (const x of [-22, -7, 8, 23]) pen('M' + x + ' 50l4 15', q.honey, 4.4);
    group('patch', at(0, 1, -22), () => pen('M-19-10V10M0-17V17M19-9V10', ink, 10));
  });
}

function wallBall(st) {
  const { isKou: K, group, path, pen, oval, ink, at } = st;
  const { shade, flick, sweep } = props(st);
  const y = K ? 845 : 776;
  const b = actor(st, {
    top: [192, 366],
    lean: -3,
    spread: 0.51,
    hipSpread: 0.98,
    angle: -21,
    headAt: K ? [140, 242] : [144, 221],
    face: {
      turn: K ? 'chase' : 'turn',
      look: 9,
      wide: K ? 0.848 : 0.94,
      lever: 10,
      mood: K ? 'wonder' : 'salute',
    },
  });
  shade(225, y + 2, 203, 14);
  b.leg(b.hipF, K ? [335, 664] : [331, 630], [349, y - 15, 11], { back: true });
  b.leg(b.hipN, K ? [156, 670] : [159, 626], [110, y - 19, 14]);
  group('high-target', at(713, 129), () => {
    const h = y - 129;
    shade(1, h, 86, 12);
    pen('M14-36V' + (h - 25), ink, 37);
    pen('M14-36V' + (h - 25), q.shadow, 23);
    pen('M8 126V' + (h - 26), q.steel, 6);
    group('brace', at(0, h), () => {
      path('M-53-23L-4-91V-21Z', q.steel);
      path('M-71-24H47Q57-24 57-14V-3H-76V-15Z', q.rubber);
    });
    oval(3, 0, 53, 126, q.shadow, ink, 9);
    oval(-18, 0, 54, 126, q.pine, ink, 9);
    oval(-18, 0, 39, 95, q.bright);
    oval(-18, 0, 24, 68, q.jade);
    oval(-18, 0, 10, 34, q.bright, st.blank);
  });
  b.arm(b.far, [344, 353], [452, 242], { back: true, type: 'reach', flip: -1 });
  b.chest();
  b.head();
  b.arm(b.near, [252, 393], [348, 281], { type: 'reach' });
  medicine(st, 523, 70, 96, -28);
  sweep('M494 418Q544 331 552 248', [560, 214], -85, 1.02);
  flick('M560 399Q592 327 590 258Q601 236 605 258Q603 341 560 399', true);
}

function slam(st) {
  const { isKou: K, group, at } = st;
  const { shade, flick, sweep } = props(st);
  const b = actor(st, {
    top: [386, 285],
    lean: 55,
    spread: 0.74,
    angle: K ? 35 : 31,
    headAt: K ? [503, 203] : [502, 176],
    face: {
      wide: K ? 0.91 : 0.97,
      look: 6,
      turn: 'turn',
      lever: -31,
      blink: K ? 0.95 : 0.88,
      mood: K ? 'wonder' : 'set',
    },
  });
  const y = K ? 673 : 611;
  shade(234, y, 215, 13);
  b.leg(b.hipF, K ? [372, 499] : [337, 478], [K ? 322 : 308, y - 2, 0], { back: true });
  b.leg(b.hipN, K ? [193, 505] : [189, 468], [K ? 111 : 121, y, 0, -1]);
  b.arm(b.far, K ? [531, 384] : [531, 358], K ? [653, 413] : [641, 359], {
    back: true,
    type: 'reach',
    flip: -1,
  });
  b.chest();
  b.arm(b.near, K ? [365, 358] : [358, 342], K ? [455, 451] : [432, 422], { type: 'open' });
  b.head();
  shade(582, y, 118, 15);
  medicine(st, 582, y - 97, 97, 22);
  group('impact', at(582, y), () => {
    flick('M-108-15L-158-64L-146-16ZM109-23L171-89L151-31Z');
    flick('M148-9L202-33L192-10Z', true);
  });
  sweep(K ? 'M689 79Q810 227 753 438' : 'M711 71Q811 187 746 395', K ? [742, 470] : [735, 434], 108, 1.16);
  flick(
    K
      ? 'M775 117C830 180 847 317 800 393Q819 269 763 133Q754 113 775 117'
      : 'M771 105C832 165 849 271 795 365Q816 223 758 117Q750 99 771 105',
    true,
  );
}

export const medicinePlates = { 'wall-ball': wallBall, 'medicine-ball-slam': slam };
