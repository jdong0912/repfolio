// An editor-only exercise. Keep the bell centre and the grip on the same point.
// Neither this drawing nor the editor is part of the HIIT preset registry.
import { actor } from '../../../scripts/hiit/actor.mjs';
import { props } from '../../../scripts/hiit/props.mjs';

export function lateralRaise(st) {
  const { isKou: K, group, at } = st;
  const { shade, dumbbell, flick } = props(st);
  const b = actor(st, {
    top: [400, 270],
    lean: 0,
    spread: 1,
    hipSpread: 1,
    view: 'front',
    angle: K ? -5 : 5,
    headAt: K ? [398, 148] : [400, 137],
    face: { turn: 'front', look: K ? 5 : -5, lever: -18 },
  });
  const y = K ? 744 : 675;
  const feet = K ? 114 : 103;
  const hold = (x, y, a, far) => {
    const grip = [x, y];
    b.arm(far ? b.far : b.near, [400 + (far ? 1 : -1) * (K ? 207 : 183), K ? 281 : 293], grip, {
      back: far,
      flip: far ? -1 : 1,
      beforeHand: () => dumbbell(...grip, a, 0.84),
    });
  };
  shade(400 - feet, y, 95, 12);
  shade(400 + feet, y, 95, 12);
  hold(K ? 716 : 681, K ? 317 : 327, 82, true);
  b.leg(b.hipF, [480, K ? 564 : 537], [400 + feet, y, 0, 1], { back: true });
  b.leg(b.hipN, [320, K ? 564 : 537], [400 - feet, y, 0, -1]);
  b.chest();
  hold(K ? 84 : 119, K ? 317 : 327, -82, false);
  b.head();
  // Trailing curves rise from the hip, stopping short of the plates.
  for (const side of [-1, 1])
    group('lift', at(400, K ? 412 : 421, 0, side * (K ? 1 : 0.9), K ? 1 : 0.88), () => {
      flick('M160 193Q278 147 299 20Q301 8 308 10Q315 12 312 27Q283 159 160 193');
      flick('M225 189Q287 145 311 65Q319 42 325 58Q310 135 225 189', true);
    });
}
