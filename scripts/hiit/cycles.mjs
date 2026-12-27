import { actor } from './actor.mjs';
import { props, colors as q } from './props.mjs';
import { hardware } from './erg.mjs';

function cycle(st, air) {
  const { isKou: K, at, group, disc, path, pen, ink, dot, flat } = st;
  const { shade, flick } = props(st);
  const { tube, fan, bar } = hardware(st);
  const b = actor(
    st,
    air
      ? {
          top: [218, 246],
          lean: 12,
          spread: 0.75,
          hipSpread: 0.53,
          headAt: K ? [234, 121] : [228, 98],
          angle: K ? 0 : -6,
          face: { turn: K ? 'chase' : 'turn', wide: 0.89, look: 9, lever: 15 },
        }
      : {
          top: [323, 269],
          lean: 35,
          spread: 0.61,
          hipSpread: 0.68,
          headAt: K ? [394, 159] : [402, 147],
          angle: K ? 9 : 8,
          face: { turn: K ? 'chase' : 'turn', wide: K ? 0.86 : 0.95, look: 5, lever: -22 },
        },
  );
  const deck = K ? 791 : 751;
  const mount = air ? 168 : 206;
  const cx = air ? 294 : 322,
    cy = K ? 635 : 604;
  const wheel = air ? [641, deck - 241, 212] : [558, deck - 156, 128];
  const [wx, wy, r] = wheel;
  const pedalX = K ? 42 : 28,
    pedalY = K ? 88 : 74;
  const high = [cx + pedalX, cy - pedalY],
    low = [cx - pedalX, cy + pedalY];
  function pedal(pt) {
    group('pedal', at(...pt), () => {
      pen('M-49 0H46', ink, 22);
      pen('M-29-2H23', q.honey, 7);
    });
  }
  shade(406, deck + 8, 350, 15);
  group('base', at(0, deck), () => {
    tube('M124-11H642', 25);
    bar(130, 0, 160);
    bar(638, 0, 164);
  });
  b.leg(b.hipF, air ? [K ? 370 : 350, 424] : [K ? 423 : 418, 427], [high[0] - 21, high[1] - 11, 0, 1, 0.94], {
    back: true,
  });
  pedal(high);
  tube('M' + high.join(' ') + 'L' + cx + ' ' + cy, 21);
  const seatY = air ? 483 : 470;
  tube('M129 ' + (deck - 18) + 'L' + (mount + 34) + ' 537L' + (mount + 6) + ' ' + seatY, 30);
  group('saddle', at(mount, seatY), () => {
    path('M-74-16Q-64-23-20-18L65-11Q85-8 84 2Q81 14 54 16H-50Q-76 15-74-16Z', q.rubber);
    pen('M-59-9L-14-7', q.shadow, 6);
  });
  if (air) {
    tube('M199 537L294 ' + cy + 'L439 461L610 ' + wy + 'L651 ' + (deck - 21), 36);
    tube('M294 ' + cy + 'L614 ' + (deck - 14), 17);
    group('push-link', '', () => {
      tube('M' + high.join(' ') + 'L483 533L439 461L604 37', 23);
      pen('M601 46L533 220', ink, 39);
      pen('M600 48L537 212', q.pine, 23);
    });
    fan(...wheel, 6, true);
  } else {
    tube('M221 557L484 555L322 ' + cy + 'L221 557', 36);
    tube('M627 ' + (deck - 19) + 'L484 555L547 315', 34);
    pen('M236 552L466 550', q.mint, 9);
    group('loop-handle', at(-11, -38), () => {
      pen('M521 320L537 363Q541 383 584 372L667 351Q699 339 684 308Q675 290 650 295L598 311', ink, 30);
      pen('M583 371L660 349Q691 337 679 311', q.shadow, 9);
    });
    group('flywheel', at(wx, wy, 0, r / 125), () => {
      disc(0, 0, 122, q.rubber, ink, 9);
      disc(0, 0, 101, q.jade, ink, 6);
      disc(0, 0, 81, q.pine, ink, 6);
      disc(0, 0, 61, q.steel, ink, 6);
      flat('M-80 0Q-75-72-6-77Q-66-59-80 0', q.mint);
      pen('M34-52Q65-33 61-5', q.steel, 6);
    });
  }
  pen('M' + cx + ' ' + cy + 'L' + wx + ' ' + wy, ink, 45);
  pen('M' + cx + ' ' + cy + 'L' + wx + ' ' + wy, q.rubber, 30);
  disc(wx, wy, 31, q.shadow, ink, 8);
  disc(wx, wy, 13, q.mint);
  disc(cx, cy, 52, q.rubber, ink, 7);
  disc(cx, cy, 35, q.shadow);
  tube('M' + cx + ' ' + cy + 'L' + low.join(' '), 23);
  disc(cx, cy, 13, q.steel);
  pedal(low);
  if (air) {
    b.arm(b.far, K ? [423, 207] : [421, 205], [566, 131], { back: true, flip: -1 });
    group('pull-link', '', () => {
      tube('M' + low.join(' ') + 'L484 560L439 461L413 157', 23);
      disc(439, 461, 21, q.shadow);
      dot(439, 461, 9, q.mint);
      pen('M413 160L430 361', ink, 34);
      pen('M413 160L430 361', q.pine, 18);
    });
  } else b.arm(b.far, [467, 306], [615, 262], { back: true, flip: -1 });
  b.chest();
  b.leg(b.hipN, air ? (K ? [293, 534] : [288, 527]) : K ? [323, 524] : [311, 510], [
    low[0] - 19,
    low[1] - 10,
    4,
  ]);
  b.head();
  if (air) {
    b.arm(b.near, K ? [242, 379] : [242, 375], [426, 318]);
    group('draft', at(-2, K ? -79 : -105, 0, 1.17), () => {
      flick('M553 266C644 251 680 204 654 191Q640 184 628 201C635 148 708 171 684 221Q657 269 553 266');
      flick('M588 304C692 293 738 236 713 216C785 253 687 317 588 304', true);
    });
  } else {
    b.arm(b.near, K ? [370, 354] : [363, 352], [534, 333]);
    flick(K ? 'M659 486L711 428Q733 421 722 448Z' : 'M666 456L719 410Q733 407 724 427Z');
    flick(K ? 'M691 500L750 483Q763 482 755 494Z' : 'M701 471L757 459Q770 460 762 470Z', true);
  }
}
export const cycles = { bike: st => cycle(st, false), 'assault-bike': st => cycle(st, true) };
