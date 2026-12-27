// Contact coordinates are in model units. Project the torso rigidly, then
// build the limbs from joint centres, handle centres and shoe contact points.
import { offset } from './characters.mjs';

export const bearing = ([x, y], [u, v]) => (Math.atan2(x - u, v - y) * 180) / Math.PI;
// Only the offline pose editor sets this per-painter override. Each plate
// supplies the same joint coordinates to both the editor and the exporter.
export function actor(st, pose) {
  return (st.makeActor ?? baseActor)(st, pose);
}

export function baseActor(st, pose) {
  const {
    top,
    lean = 0,
    spread = 0.81,
    hipSpread = spread,
    side = 1,
    angle = lean * 0.5,
    headAt,
    face = {},
    view = 'turn',
  } = pose;
  const {
    p,
    isKou: K,
    at,
    group,
    tube,
    boot,
    forearm,
    mitt,
    pin,
    path,
    flat,
    disc,
    glint,
    ink,
    joint,
    putty,
    puttyLo,
    puttyHi,
    pen,
  } = st;
  const local = (u, v) => offset(top, [u * side, v], lean);
  const near = local(-spread * (K ? 89 : 84), K ? 38 : 27);
  const far = local(spread * (K ? 89 : 84), K ? 31 : 20);
  const hipN = local(-hipSpread * 49, K ? 197 : 193),
    hipF = local(hipSpread * 49, K ? 195 : 191);
  const center = headAt || local(18, K ? -118 : -146);
  const head = () => st.face(center, angle, { mirror: side < 0, ...face });
  function chest() {
    group('body', at(...top, lean, side, 1), () => st.torso(0, 0, 0, view));
    const neckBase = local(2, -2),
      neck = local(3, -86);
    group('neck-joint', '', () => {
      tube(neck, neckBase, K ? 1.65 : 1.54, 'plain', joint, st.metal, st.lightJoint);
      if (!K) st.accordion(...neckBase, bearing(neck, neckBase));
      else group('', at(...neckBase, lean), () => pen('M-30 -8Q-3 0 29-8', st.metal, 8));
    });
  }
  function leg(hip, knee, foot, { back = false } = {}) {
    const [x, y, a = 0, flip = side, z = 1] = foot;
    const w = back ? 0.95 : 1;
    const size = z * (K ? 0.99 : 0.96) * (back ? 0.965 : 1);
    const socket = offset([x, y], [0, -(K ? 70 : 56) * size], a);
    group(back ? 'trailing-leg' : 'leading-leg', '', () => {
      if (!back) pin(...hip, 34 * w, false);
      for (const [start, end, kind] of [
        [hip, knee, 'thigh'],
        [knee, socket, 'shin'],
      ]) {
        if (back) tube(start, end, w, kind, '#BBAFA4', '#8B8179', '#C9BFB3');
        else tube(start, end, w, kind);
      }
      pin(...knee, 26.5 * w, back);

      boot(x, y, p, flip, a, size);
    });
  }
  // Measure to the grip centre. The palm wraps back over the cuff.
  // Draw the bar before closing the fingers.
  function hand(grip, a, { type = 'grip', flip = 1, scale = 1 } = {}) {
    const size = scale * (K ? 1 : 0.925);
    group('hand', at(...grip, a, flip * size, size), () => {
      if (type === 'open') {
        mitt(0, -38, p, 1, 0, 1, 'open');
      } else if (type === 'reach') {
        path(
          'M-24-31C-45-12-30 44-9 58Q-1 62 3 53Q16 71 25 57Q34 52 22 24C19 12 26 8 30 2Q42-15 37-22Q30-31 19-17Q12-35-3-37Q-16-39-24-31Z',
          p.hand,
        );
        flat('M-27-23Q-29 6-16 29Q-8 42 1 45L2 53Q-5 68-19 42Q-39 1-27-23', p.handLo);
        pen('M19-17Q12-11 10 0M3 53Q-4 39-6 23M22 59Q10 41 9 24', ink, 3.8);
      } else if (type === 'flat') {
        path('M-32-35Q-4-43 17-34Q18-19 32-17C79-15 78 11 54 12L-34 12Q-46 5-38-12Z', p.hand);
        flat('M-35-24Q-39-6-21 0L64 2Q68 8 51 9H-31Q-45 6-35-24', p.handLo);
        pen('M30-13Q43-9 42 7M8-7Q22-3 21 8', ink, 4);
      } else if (type === 'fist') {
        mitt(0, -23, p, 1, 0, 1, 'fist');
      } else {
        path(
          'M-24-20Q-13-38 11-32Q25-31 27-20Q42-15 39 6Q41 26 25 30Q17 40 0 35Q-12 39-25 30Q-41 26-40 1Q-40-14-24-20Z',
          p.hand,
        );
        flat(
          'M-36 2Q-32 24-15 20Q2 28 13 23Q31 26 37 9Q37 26 24 28Q18 36 0 32Q-12 36-26 27Q-38 24-36 2Z',
          p.handLo,
        );
        pen('M-26 29Q-31 18-27 11M-5 35Q-12 26-9 15M18 33Q13 29 14 15', ink, 4);
        path('M-29-21Q-17-17-9-11Q5-2-4 7Q-10 12-20 6L-31 0', p.hand, ink, 4.3);
        glint(11, -18, 12, 4, p.light, 23);
      }
    });
  }
  function arm(shoulder, elbow, grip, options = {}) {
    const { back = false, type = 'grip', handAngle, hideHand = false, beforeHand } = options;
    const w = back ? 0.94 : 1;
    const a = handAngle ?? bearing(elbow, grip);
    const cuff = offset(grip, [0, -(type === 'open' ? 38 : type === 'flat' ? 32 : 24) * w], a);
    group(back ? 'far-arm' : 'near-arm', '', () => {
      disc(...shoulder, (K ? 35 : 29) * w, putty);
      disc(...shoulder, (K ? 26 : 20) * w, K ? puttyLo : joint);
      if (K) tube(shoulder, elbow, w, 'plain', back ? p.mid : p.main, p.dark, p.light);
      else tube(shoulder, elbow, 0.95 * w, 'plain', back ? '#BFB2A6' : putty, puttyLo, puttyHi);
      pin(...elbow, 23 * w, back);
      forearm(elbow, cuff, 1.04 * w, p, K ? 'socket' : 'bell');
      beforeHand?.();
      if (!hideHand) hand(grip, a, { ...options, scale: w });
    });
  }
  return { near, far, hipN, hipF, local, chest, head, arm, leg, hand };
}
