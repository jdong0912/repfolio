// Strength drawings use the exercise-scale painter. All dimensions are in model units.
// Shaft centres coincide with the grasp coordinates, including in foreshortened views.
import { colors as q } from '../props.mjs';

export function iron(st) {
  const { group, at, path, flat, pen, ink, oval, f, blank, p } = st;
  const rubber = '#3E4545',
    warm = '#CAC9BE',
    lip = '#697878';
  const line = (a, b) => 'M' + a.map(f).join(' ') + 'L' + b.map(f).join(' ');

  // A bent thumb closes over one end of the grip. The visible knuckles
  // and the darker heel are deliberately different for supinated and overhand grips.
  function glove(grip, angle, thumb = 1, palm = false, scale = 1) {
    group('glove', at(...grip, angle, scale * thumb, scale), () => {
      path('M-35-16Q-34-33-14-34H16Q35-32 36-6L34 14Q32 35 7 36Q-18 39-32 22Q-40 12-35-16Z', p.hand, ink, 7);
      flat('M-32 4Q-26 21-6 21L30 15Q27 30 8 32Q-26 36-32 4', p.handLo);
      if (palm) {
        path('M-35 3Q-42-21-27-21H3L17-15Q24-8 15 5Q7 13-16 12Q-33 12-35 3Z', p.light, ink, 5);
        pen('M-19-20Q-24-15-19-2M-2-20Q-8-13-2 1', ink, 4);
        path('M27 18Q13 18 3 7Q-2-1 7-6L26-12Q39-11 36 1', p.hand, ink, 5);
        pen('M9-2L21-6', p.light, 4);
      } else {
        pen('M-20-32Q-30-26-26-16M-2-33Q-10-25-6-17M16-31Q10-24 12-17', ink, 4.5);
        path('M33-8Q43 7 26 21L10 24Q-5 23-2 12Q0 6 18 3', p.hand, ink, 5);
        pen('M-21-7Q-15-11-10-10', p.light, 6);
      }
    });
  }

  // Oblique projection of one rubber-coated hex head. The visible face
  // grows as the bar turns towards the viewer, the spacing shortens.
  function hex(x, depth, far) {
    group('hex', at(x, 0, 0, 1, 1), () => {
      const rx = depth * 60,
        t = 42 * Math.sqrt(1 - depth * depth);
      const face = 'M-60 0L-32-52Q-30-55-23-55H24Q30-55 33-50L60 0 32 51Q30 55 24 55H-25Q-30 55-33 50Z';
      const a = f(-t - 0.5 * rx),
        b = f(0.48 * rx),
        c = f(-t - rx);
      path('M' + c + ' 0L' + a + ' -55H' + b + 'V55H' + a + 'Z', far ? '#464D4D' : rubber, ink, 7);
      flat('M' + f(-t - rx + 6) + ' -3L' + f(-t - 0.5 * rx + 3) + ' -51H' + b + 'V-3Z', lip);
      pen('M' + f(-t - 0.5 * rx + 4) + ' -45H' + f(-0.4 * rx - 5), '#A8B3AF', 5);
      pen('M' + f(-t - rx + 6) + ' 7L' + f(-t - 0.5 * rx + 5) + ' 42', '#535D5E', 4);
      pen('M' + c + ' 0H' + b, ink, 4);
      group('end', at(0, 0, 0, depth, 1), () => {
        path(face, far ? lip : '#677876', ink, 7);
        flat('M-48-10L-29-48H23Q25-48 27-44L-24-39Z', '#9AABA6');
        oval(0, 0, 37, 37, far ? '#464D4D' : q.pine, ink, 6);
        if (!far) pen('M-26-9Q-19-29 2-28', q.mint, 4.7);
        oval(0, 0, 16, 16, warm, ink, 5);
      });
    });
  }

  // The positive end of the axis points towards us. Put the near head
  // over the knuckles only when the line of sight runs along the handle.
  function dumbbell(grip, axis = 0, { depth = 0.39, size = 0.94, thumb = 1, palm = false } = {}) {
    const along = Math.sqrt(1 - depth * depth);
    const r = 50 * along;
    group('dumbbell', at(...grip, axis, size), () => {
      hex(-r, depth, true);
      pen('M' + f(-r) + ' 0H' + f(r + 3), ink, 31);
      pen('M' + f(-r) + ' 0H' + f(r + 3), q.steel, 17);
      pen('M' + f(-r) + ' -4H' + f(r + 3), q.bright, 5);
      glove([0, 0], 0, thumb, palm, 1 / size);
      hex(r + 42 * along, depth, false);
    });
  }
  function rail(a, b, width = 29, col = q.steel) {
    const d = line(a, b);
    pen(d, ink, width);
    pen(d, col, width - 13);
    const u = b[0] - a[0],
      v = b[1] - a[1],
      r = Math.hypot(u, v),
      h = (width - 15) * 0.25;
    const shift = ([x, y]) => [x + (v * h) / r, y - (u * h) / r];
    pen(line(shift(a), shift(b)), q.bright, 4.8);
  }
  // The two discs have the same visible face. One sleeve emerges from the
  // near hub, its partner disappears behind the far bumper.
  function plate(x, y, { size = 1, depth = 0.47, far = false } = {}) {
    const a = depth * 101;
    group('bumper', at(x, y, 0, size), () => {
      path(
        'M-18-101H18C' + [18 + a * 1.34, -101, 18 + a * 1.34, 101, 18, 101].map(f).join(' ') + 'H-18Z',
        rubber,
        ink,
        8,
      );
      flat('M-10-96H17Q' + f(16 + a * 0.74) + '-96 ' + f(15 + a * 0.88) + '-53L-4-51Z', lip);
      pen('M' + f(16 + a * 0.87) + ' 36Q' + f(17 + a * 0.65) + ' 86 20 93', q.shadow, 5);
      oval(-18, 0, a, 101, q.shadow, ink, 8);
      oval(-18, 0, a * 0.76, 81, q.pine, ink, 5);
      oval(-18, 0, a * 0.59, 69, far ? '#436963' : q.jade, blank);
      oval(-18, 0, a * 0.38, 39, rubber, ink, 5);
      oval(-18, 0, a * 0.24, 21, q.steel, ink, 4);
      pen('M' + f(-18 - a * 0.57) + ' -5Q' + f(-18 - a * 0.53) + ' -47 -19-63', q.mint, 5);
      if (!far) {
        pen('M-18 0H-83', ink, 37);
        pen('M-18 0H-83', q.steel, 23);
        pen('M-26-6H-79', q.bright, 5);
        oval(-84, 0, 9, 15, q.shadow, ink, 5);
      }
    });
  }
  function bar(
    center,
    angle = 0,
    { width = 296, size = 1, depth = 0.47, camber = false, perspective = 0 } = {},
  ) {
    group(camber ? 'ez-bar' : 'straight-bar', at(...center, angle), () => {
      if (camber) {
        const d =
          'M' +
          f(-width) +
          ' 0H-222L-174 -39Q-164 -46-155-39L-84 21Q-72 31-62 23L-10-16Q0-24 10-16L62 23Q72 31 84 21L155-39Q164-46 174-39L222 0H' +
          f(width);
        pen(d, ink, 35);
        pen(d, q.steel, 21);
        group('', at(0, -4), () => pen(d, q.bright, 5));
      } else rail([-width, 0], [width, 0]);
      for (const s of [-1, 1])
        group('collar', at(width * s, 0, 0, s, 1), () => {
          const sleeve = 79 * size * (1 - s * perspective);
          pen('M-24 0H' + f(sleeve), ink, 37);
          pen('M-24 0H' + f(sleeve), q.steel, 23);
          pen('M-67-11V11', ink, 11);
          pen('M-55-12V12', ink, 6);
        });
      plate(width, 0, { size: size * (1 - perspective), depth, far: true });
      plate(-width, 0, { size: size * (1 + perspective), depth });
    });
  }
  return { dumbbell, glove, rail, bar, plate };
}
