// Contact surfaces are specified at the top of the upholstery, in side
// elevation. The steel frame and the rubber shoes remain level at every stop.
import { offset } from '../characters.mjs';
import { colors as q } from '../props.mjs';
import { iron } from './iron.mjs';

export function platform(st) {
  const { group, at, path, pen, flat, disc, dot, ink, f } = st;
  const { rail } = iron(st);
  const mat = '#577B78',
    edge = '#3C5453',
    stitch = '#92AFAB';
  function pad(x, y, w, tilt = 0, h = 44, seam = 27) {
    group('upholstery', at(x, y, tilt), () => {
      const W = f(w),
        R = f(w - 16),
        H = f(h);
      path(
        'M0 16Q0 0 17 0H' +
          R +
          'Q' +
          W +
          ' 0 ' +
          W +
          ' 16V' +
          f(h - 13) +
          'Q' +
          W +
          ' ' +
          H +
          ' ' +
          R +
          ' ' +
          H +
          'H15Q0 ' +
          H +
          ' 0 ' +
          f(h - 15) +
          'Z',
        edge,
        ink,
        7,
      );
      const right = f(w - 4);
      flat('M4 17Q4 4 17 4H' + R + 'Q' + right + ' 4 ' + right + ' 17V' + f(seam - 1) + 'H4Z', mat);
      pen('M9 17Q10 9 24 9H' + f(w - 21), stitch, 5);
      pen('M4 ' + f(seam) + 'H' + right, '#2B4646', 4);
    });
  }
  function foot(x, y, z = 1) {
    group('outrigger', at(x, y, 0, z), () => {
      path('M-66-25L54-38Q68-39 69-14L-56 0Z', q.steel, ink, 7);
      pen('M-43-22L38-31', q.bright, 5);
      path(
        'M-76-16Q-76-27-64-28L-44-30L-39-1L-66 2Q-77 3-76-16ZM41-40L63-42Q80-40 77-12L49-10Z',
        q.rubber,
        ink,
        6,
      );
      pen('M-66-19L-55-20M55-33H65', q.shadow, 5);
    });
  }
  function pin(x, y, r = 17) {
    disc(x, y, r, q.shadow, ink, 6);
    disc(x, y, r * 0.47, q.bright, ink, 4);
  }
  // In a rack the feet can be set in from the end to clear the guide bases.
  function bench(origin, angle, { length = 497, seat = 146, height = 226, inset = 0, thick = false } = {}) {
    group('bench', at(...origin), () => {
      const L = -length,
        end = seat - 90,
        left = L + 78 + inset,
        hinge = -7;
      const pt = (x, y) => offset([hinge, 0], [x, y], angle);
      const notch = left + (angle > 25 ? 61 : 26);
      const steel = '#889694';
      // Allow a band of light between the thicker rack pad and the bar
      // that supports the hinge. Keep the top contact plane unchanged.
      const drop = thick ? 33 : 0;
      const depth = thick ? 58 : 44;
      const seam = thick ? 43 : 27;
      if (thick && !angle) rail([left + 44, 49], [left + 44, 96], 38, steel);
      rail([left + 8, height - 29], [left + 57, 71 + drop], 46, steel);
      rail([end - 38, 64 + drop], [end, height - 27], 46, steel);
      foot(left, height);
      foot(end, height);
      rail([left + 14, 75 + drop], [end - 24, 75 + drop], 48);
      rail([left + 14, 65 + drop], [end - 24, 65 + drop], 19);

      if (angle) {
        const top = pt(-323, depth + 3);
        rail([notch, 63 + drop], top, 37, steel);
        rail(pt(L + 56, depth + 8), pt(-13, depth + 8), 29, steel);
        pin(...top, 13);
        pin(notch, 69 + drop, 15);
        dot(notch, 69 + drop, 6, q.honey);
        for (const i of [1, 2, 3]) dot(notch + i * 25, 76 + drop, 5, ink);
      }
      pad(...pt(L, 0), length, angle, depth, seam);
      pad(4, 0, seat, 0, depth, seam);
      const bracket = thick ? 'M-43 62H42V84L18 120Q0 133-21 120L-43 83Z' : 'M-45 50H42L18 90Q0 103-21 90Z';
      path(bracket, q.shadow, ink, 6);
      pin(0, 72 + drop, 16);
    });
  }
  // Short seat at the low end. Keep the hinge, frame and shoes fixed
  // while the support strut follows the underside of the raised pad.
  function chestSupport(origin, angle = 42) {
    group('chest-support', at(...origin), () => {
      const under = (x) => offset([0, 0], [x, 53], -angle);
      const latch = under(296);
      rail([3, 218], [70, 70], 48);
      rail([301, 208], [242, 64], 47);
      rail([269, 76], latch, 38);
      foot(8, 239);
      foot(301, 239);
      rail([5, 78], [282, 78], 46);
      rail([-76, 24], [16, 68], 32);
      rail(under(5), under(375), 33);
      pad(-138, -4, 135);
      pad(0, 0, 419, -angle);
      pin(19, 70);
      pin(...latch, 15);
      pin(271, 79, 14);
    });
  }
  return { bench, chestSupport, pad, foot, pin };
}
