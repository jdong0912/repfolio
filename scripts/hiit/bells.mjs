import { actor } from './actor.mjs';
import { props } from './props.mjs';
import { offset } from './characters.mjs';

function swing(st) {
  const { isKou: K } = st;
  const { shade, bell, flick, sweep } = props(st);
  const b = actor(st, {
    top: K ? [250, 249] : [258, 256],
    lean: -6,
    spread: 0.54,
    hipSpread: 0.88,
    angle: -7,
    headAt: K ? [253, 128] : [263, 113],
    face: { turn: K ? 'chase' : 'turn', wide: K ? 0.91 : 0.96, look: 12, lever: -14 },
  });
  const y = K ? 730 : 653;
  shade(278, y, 218, 15);
  b.leg(b.hipF, K ? [397, 546] : [381, 524], [K ? 438 : 417, y - 4, 0, 1], { back: true });
  b.leg(b.hipN, K ? [163, 543] : [178, 524], [K ? 119 : 148, y, 0, -1]);
  const grip = K ? [507, 261] : [475, 253];
  const a = -61,
    reach = offset(grip, [36, 0], a),
    front = offset(grip, [-36, 0], a);
  b.arm(b.far, K ? [404, 260] : [387, 265], reach, { back: true, hideHand: true });
  b.chest();
  b.head();
  bell(...grip, a, 0.98);
  b.hand(reach, -100, { flip: -1, scale: 0.95 });
  b.arm(b.near, K ? [347, 299] : [342, 302], front);
  st.group('upswing', st.at(0, K ? 0 : -14, 0, K ? 1 : 0.98, K ? 1 : 0.93), () => {
    sweep('M510 627Q637 593 694 482', [707, 451], -65, 1.03);
    flick('M532 644Q675 607 730 509Q746 496 744 516Q687 625 532 644', true);
  });
}

function sitUp(st) {
  const { isKou: K } = st;
  const { shade, bell, sweep } = props(st);
  const b = actor(st, {
    top: [223, 440],
    lean: -51,
    spread: 0.9,
    side: -1,
    hipSpread: 0.62,
    angle: -21,
    headAt: K ? [93, 350] : [82, 342],
    view: 'front',
    face: { mirror: false, turn: K ? 'chase' : 'turn', wide: K ? 0.9 : 0.95, look: 8, lever: 3 },
  });
  const base = K ? 641 : 634;
  shade(358, base, 148, 13);
  shade(K ? 590 : 557, base, K ? 147 : 128, 14);
  b.leg(b.hipN, K ? [553, 462] : [535, 473], K ? [632, 617, 0, 1] : [595, 613, 0, 1], { back: true });
  b.arm([258, 439], K ? [382, 414] : [372, 428], K ? [516, 355] : [501, 369], {
    type: 'reach',
    back: true,
    flip: -1,
  });
  b.chest();
  b.leg([K ? 398 : 392, 582], K ? [466, 488] : [458, 495], K ? [532, 641, 0, 1] : [499, 634, 0, 1]);
  b.head();
  const grip = K ? [330, 117] : [321, 126];
  const elbow = K ? [318, 247] : [310, 257];
  bell(...grip, -36, 0.99);
  b.arm(b.near, elbow, grip);
  sweep('M163 648Q66 637 16 565', [3, 536], -112, 1.07);
}

export const bells = {
  'kettlebell-swing': swing,
  'single-arm-kettlebell-sit-up': sitUp,
  'kettlebell-plank-pull-through': plank,
  'kettlebell-russian-twist': twist,
};

// Wide toes create a stable tripod with the planted palm. Bring the load
// out under the ribs, on a diagonal across the floor.
function plank(st) {
  const { isKou: K } = st;
  const { shade, bell, sweep, flick } = props(st);
  const b = actor(st, {
    top: [265, 265],
    lean: -70,
    spread: 0.8,
    hipSpread: 0.74,
    side: -1,
    angle: -29,
    headAt: K ? [129, 243] : [119, 229],
    face: { turn: 'turn', wide: K ? 0.84 : 0.92, look: 5, lever: 4 },
  });
  const shift = K ? 0 : 36;
  shade(123, 550, 76, 13);
  shade(296, 727, 114, 13);
  shade(714 - shift, 412, 85, 11);
  shade(643 - shift, 607, 85, 11);
  b.leg(b.hipN, K ? [591, 305] : [568, 301], [757 - shift, 358, -49, -1], { back: true });
  b.arm([207, 304], [168, 418], [132, 537], { back: true, type: 'flat', handAngle: 0, flip: -1 });
  b.leg(b.hipF, K ? [535, 427] : [519, 427], [683 - shift, 552, -49, -1]);
  b.chest();
  b.head();
  const grip = [296, 521];
  bell(...grip, 0, 0.94);
  b.arm(b.far, K ? [353, 413] : [345, 404], grip, { flip: -1 });
  sweep('M508 536Q540 634 454 667', [411, 681], 162, 1.21);
  flick('M599 639Q579 681 514 703Q479 703 508 686Q560 665 599 639', true);
}

// Sit back and counter-rotate. Both boots float clear of the contact shadow.
function twist(st) {
  const { isKou: K } = st;
  const { shade, bell, flick } = props(st);
  const b = actor(st, {
    top: [270, 417],
    lean: -36,
    spread: 0.93,
    hipSpread: 0.8,
    side: -1,
    headAt: K ? [192, 291] : [176, 265],
    angle: K ? -11 : -17,
    face: { wide: 0.96, look: 6, lever: 12 },
  });
  shade(389, 640, 195, 15);
  const near = K ? [398, 584] : [397, 584];
  b.leg([437, 542], K ? [552, 370] : [545, 361], K ? [679, 389, -54, 1] : [652, 372, -54, 1], { back: true });

  b.arm(b.far, [61, K ? 447 : 434], [106, 493], { back: true, hideHand: true });
  b.chest();
  b.head();
  b.leg(near, K ? [470, 442] : [461, 453], K ? [614, 531, -50, 1] : [589, 528, -48, 1]);
  const contact = [144, 482];
  const [x, y] = offset(contact, [34, 0], 8);
  bell(...contact, 8, 0.84);
  b.hand([109, 477], -64, { flip: -1 });
  b.arm(b.near, [327, 531], [x, y], { flip: -1 });
  st.group('rotation', st.at(0, K ? -23 : -56, 0, K ? 1 : 0.97, 1), () => {
    flick(
      'M87 141C182 31 624 40 654 181C674 272 508 299 458 294L478 316Q489 332 472 328L411 292Q405 284 415 279L475 248Q492 243 480 260L459 274C542 275 649 239 630 189C586 56 190 73 87 141',
    );
    flick('M528 308Q632 286 665 242Q672 227 676 241Q650 292 528 308', true);
  });
}
