// The slider, hand and bumper all use distances along one bar. Width,
// guide and grip are half spans before projection. The near plate is on
// the left. Keep the posts plumb even when the bar recedes in depth.
import { offset } from '../characters.mjs';
import { props, colors as q } from '../props.mjs';
import { iron } from './iron.mjs';

export function smith(st, setup) {
  const { center, angle, width, guide, grip, size, depth, top, floor, stop, perspective = 0 } = setup;
  const { group, at, pen, path, dot, disc, ink, f } = st;
  const { shade } = props(st);
  const { bar, glove } = iron(st);

  // Project a point on the shaft without moving its two ends. A wider
  // near plate and a narrower far plate use the same perspective factor.
  function along(x) {
    const distance = (x + width * perspective) / (1 + (x / width) * perspective);
    return offset(center, [distance, 0], angle);
  }
  const left = along(-grip);
  const right = along(grip);
  const outline = '#424B4B';
  const steel = '#A0ABAA';
  const chrome = '#D2D8D3';

  function upright(s) {
    const [x, y] = along(s * guide);
    const cap = top + 0.48 * (y - center[1]);
    const base = floor + 0.4 * (y - center[1]);
    const line = (u, a, b) => 'M' + u + ' ' + f(a) + 'V' + f(b);
    shade(x, base, 76, 9);
    group('smith-column', at(x, 0, 0, s, 1), () => {
      const post = line(41, cap + 19, base - 34);
      pen(post, outline, 36);
      pen(post, steel, 23);
      pen(line(47, cap + 15, base - 30), '#748484', 9);
      for (let i = cap + 68; i < base - 78; i += 83) {
        dot(38, i + 3, 7, chrome);
        dot(38, i, 6.5, outline);
      }
      const rod = line(0, cap + 9, base - 26);
      pen(rod, outline, 27);
      pen(rod, chrome, 13);
      pen(line(-4, cap + 11, base - 33), '#EBEAE1', 4);
      group('upper-stop', at(0, cap), () => {
        path('M-16 26V5Q-14-10-5-11H42L60 6V26Z', q.shadow, ink, 6);
        pen('M-6 0H36', q.steel, 5);
        dot(40, 13, 5, q.bright);
      });
      group('base', at(0, base, 0, 0.86, 1), () => {
        path('M-41-26L-10-70H54V-21Z', q.shadow, ink, 6);
        disc(1, -48, 8, chrome, ink, 4);
        path('M-84-11Q-85-24-72-25L49-37L72-30V-9L-70 3Q-84 3-84-11Z', steel, ink, 6);
        pen('M-57-16L39-26', chrome, 5);
        path(
          'M-86-9Q-86-24-76-25L-59-26L-55 2L-76 4Q-86 5-86-9ZM42-36L65-39Q81-39 77-9L50-6Z',
          q.rubber,
          ink,
          5,
        );
      });
      group('safety', at(0, base - stop), () => {
        path('M-19-9Q-19-16-12-16H48Q54-16 54-9V11L44 18H-19Z', q.pine, ink, 6);
        pen('M-9-6H32', q.mint, 5);
        dot(37, 4, 6, q.honey);
      });
    });
  }
  function frame() {
    group('smith', '', () => {
      upright(1);
      upright(-1);
    });
  }
  function shaft() {
    for (const s of [-1, 1]) {
      group('carriage', at(...along(s * guide), 0, s, 1), () => {
        path('M-19-48H23V48H-19Z', q.jade, ink, 6);
        pen('M-7-37V38', q.mint, 6);
        path('M-22-55H25V-38H-22ZM-22 37H25V55H-22Z', q.rubber, ink, 5);
        path('M-16-20L18-37H40V-23L23-14V18L15 33H-14L-25 15Z', q.shadow, ink, 5);
        disc(0, 0, 24, q.pine, ink, 5);
        disc(0, 0, 17, q.steel, ink, 4);
      });
    }
    bar(center, angle, { width, size, depth, perspective });
  }
  function hands() {
    glove(left, angle, 1);
    glove(right, angle, -1);
  }
  return { frame, shaft, hands, left, right };
}
