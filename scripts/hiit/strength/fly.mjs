import { actor } from '../actor.mjs';
import { props } from '../props.mjs';
import { platform } from './platform.mjs';
import { iron } from './iron.mjs';

// A fly opens across the chest. The two shallow elbow bends, not just
// the wrists, travel outwards. Both handles follow the length of the pad.
const flat = {
  angle: 0,
  top: [408, 438],
  head: [304, 351],
  far: [[465, 379], [630, 308], [765, 166]],
  near: [[399, 491], [218, 514], [49, 447]],
};
const incline = {
  angle: 42,
  top: [491, 350],
  head: [395, 206],
  far: [[546, 326], [698, 279], [837, 177]],
  near: [[439, 405], [264, 414], [106, 316]],
};

function fly(st, { angle, top, head, far, near }) {
  const { shade, flick } = props(st);
  const { dumbbell } = iron(st);
  const { bench } = platform(st);
  const b = actor(st, {
    top,
    lean: angle ? angle - 90 : -69,
    headAt: head,
    angle: angle ? -19 : -45,
    face: { turn: angle ? 'turn' : 'chase', look: 7, mood: angle ? 'smile' : undefined, wide: 0.82 },
  });
  function arm([socket, elbow, grip], back) {
    b.arm(socket, elbow, grip, {
      back,
      hideHand: true,
      beforeHand: () =>
        dumbbell(grip, angle || 14, {
          size: back ? 0.95 : 1.01,
          thumb: -1,
          depth: angle ? 0.48 : 0.56,
          palm: back,
        }),
    });
  }
  shade(angle ? 149 : 216, 784, 105, 10);
  shade(611, 784, 107, 10);
  shade(710, 803, 96, 10);
  shade(855, 736, 89, 10);
  b.leg([580, 431], [797, 465], [855, 736, 0, 1], { back: true });
  if (!angle) {
    // The more overhead view exposes the top face behind the near seam.
    st.group('pad-top', '', () => {
      st.path('M134 565Q135 553 151 544L244 469Q251 465 264 465H691Q708 466 708 480V559Z', '#769894', st.ink, 7);
      st.pen('M151 549L249 473H314', '#A8C1BB', 5);
    });
  }
  bench([579, 554], angle, { seat: 131, length: angle ? 506 : 441 });
  arm(far, true);
  b.chest();
  b.head();
  b.leg(angle ? [578, 490] : [545, 508], [680, 549], [710, 803, 0, 1]);
  arm(near, false);
  st.group('closing-arc', '', () => {
    if (angle) {
      flick('M120 166Q153 80 303 12Q171 50 107 155Q103 169 120 166');
      flick('M530-14Q655-3 726 47Q736 66 716 60Q655 16 530-14');
    } else {
      flick('M29 340Q59 183 225 111Q47 159 16 321Q12 339 29 340');
      flick('M389 42Q541 35 639 87Q658 91 651 74Q533 21 389 42');
    }
  });
}

export const drawings = {
  'dumbbell-flat-fly': (st) => fly(st, flat),
  'dumbbell-incline-fly': (st) => fly(st, incline),
};
