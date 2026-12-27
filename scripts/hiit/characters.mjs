// Original Repfolio model sheets for Kou and Dang. Every artwork owns its
// painter so coordinates, layer IDs and expression changes cannot leak between exports.
export const characters = ['kou', 'dang'];
const rotate = ([x, y], angle) => {
  const r = (angle * Math.PI) / 180;
  return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
};
export const offset = ([x, y], point, angle = 0) => {
  const [u, v] = rotate(point, angle);
  return [x + u, y + v];
};

export function studio(character, { model = false } = {}) {
  if (!characters.includes(character)) throw Error('Unknown character: ' + character);
  const isKou = character === 'kou';
  const blank = 'none';
  const ink = '#292727',
    soft = '#504A45',
    deep = '#201F1F';
  const putty = '#D2C7BB',
    puttyHi = '#E0D7CB',
    puttyLo = '#A79B91';
  const joint = '#595552',
    metal = '#3F3D3B',
    lightJoint = '#726C66';
  const A = {
    main: '#86949D',
    light: '#ABB6BC',
    dark: '#606C74',
    mid: '#75838D',
    shell: '#C9C9C8',
    edge: '#A2A3A4',
    face: '#D1D1CF',
    brim: '#DDDDDA',
    hand: '#84929B',
    handLo: '#65727B',
  };
  const C = {
    main: '#A48A80',
    light: '#C3ABA0',
    dark: '#765F59',
    mid: '#90766E',
    shell: '#CCBFB1',
    edge: '#A99A8D',
    face: '#DED5CA',
    brim: '#E2D7CB',
    hand: putty,
    handLo: puttyLo,
  };
  const p = isKou ? A : C;
  const parts = [],
    ids = new Map();
  let depth = 1,
    rearView = false,
    echo = false;
  let prefix = '',
    eyeOpen = 1,
    keyAngle = 0,
    eyeShift = 0;
  const S = model ? 3.25 : 8.15;
  const f = n => String(+n.toFixed(2));
  const add = s => parts.push('  '.repeat(depth) + s);
  function group(name, transform, fn) {
    let id = '';
    if (name) {
      const layer = prefix + name;
      const n = (ids.get(layer) || 0) + 1;
      ids.set(layer, n);
      id = ' id="' + layer + (n > 1 ? '-' + n : '') + '"';
    }
    add('<g' + id + (transform ? ' transform="' + transform + '"' : '') + '>');
    depth++;
    fn();
    depth--;
    add('</g>');
  }
  function at(x, y, a = 0, s = 1, h = s) {
    return (
      'translate(' +
      f(x) +
      ' ' +
      f(y) +
      ')' +
      (a ? ' rotate(' + f(a) + ')' : '') +
      (s !== 1 || h !== 1 ? ' scale(' + f(s) + ' ' + f(h) + ')' : '')
    );
  }
  function paint(colour) {
    if (!echo || colour === blank) return colour;
    if (colour === ink || colour === deep) return '#314F55';
    if ([puttyHi, p.face, p.brim, p.shell].includes(colour)) return '#D4E1DE';
    if ([p.main, p.mid, p.hand].includes(colour)) return '#89A6A6';
    if ([p.light, putty].includes(colour)) return '#B8CBCA';
    return '#769694';
  }
  const styling = (fill, stroke, w) =>
    ' fill="' +
    paint(fill) +
    '"' +
    (stroke === blank || w === 0
      ? ''
      : ' stroke="' + paint(stroke) + '" stroke-width="' + f(model ? w : Math.max(w, 4)) + '"');
  const path = (d, c, st = ink, w = S) => add('<path d="' + d + '"' + styling(c, st, w) + '/>');
  const flat = (d, c) => path(d, c, blank, 0);
  const pen = (d, c = ink, w = S * 0.74) => path(d, blank, c, w);
  const oval = (x, y, w, h, c, s = ink, l = S) =>
    add(
      '<ellipse cx="' +
        f(x) +
        '" cy="' +
        f(y) +
        '" rx="' +
        f(w) +
        '" ry="' +
        f(h) +
        '"' +
        styling(c, s, l) +
        '/>',
    );
  const disc = (x, y, r, c, s = ink, l = S) => oval(x, y, r, r, c, s, l);
  const dot = (x, y, r, c) => disc(x, y, r, c, blank, 0);
  const glint = (x, y, w, h, c, a = -32) => {
    group('', at(x, y, a), () => oval(0, 0, w, h, c, blank));
  };
  function screw(x, y, r = 6, c = puttyHi, s = 1) {
    oval(x, y, r * s, r, c, ink, 2.25);
    if (!model) return;
    pen(
      'M' +
        f(x - r * 0.72 * s) +
        ' ' +
        f(y + r * 0.05) +
        'q' +
        f(0.45 * r * s) +
        ' ' +
        f(r) +
        ' ' +
        f(1.39 * r * s) +
        ' ' +
        f(0.12 * r),
      puttyLo,
      1.7,
    );
  }
  // Three offset vents echo the three unequal faces of Repfolio's silver mark.
  function vents(x, y, angle, scale = 1) {
    group('chest-vents', at(x, y, angle, scale), () => {
      if (!model) {
        pen('M-16 -6V9 M0 -14V12 M16 -7V9', deep, 8.5);
        return;
      }
      for (const [a, b, c] of [
        [-14, -7, 9],
        [0, -13, 11],
        [14, -8, 8],
      ]) {
        pen('M' + a + ' ' + (b + 2) + 'V' + (c + 2), puttyHi, 5.7);
        pen('M' + a + ' ' + b + 'V' + c, deep, 6);
      }
    });
  }
  function pin(x, y, r, far = false, stone = false) {
    disc(x, y, r, stone ? putty : joint);

    group('', at(x, y, 0, r / 26), () => {
      flat('M-23 1Q-17 21 1 19Q17 19 24 1C21 33-23 33-23 1', stone ? puttyLo : metal);
      if (far) pen('M-8-24C11-22 14 19-8 24', stone ? puttyLo : metal, 2.4);
      else glint(-10, -12, 7, 3, stone ? puttyHi : lightJoint);
    });
  }
  function align(a, b, w, fn) {
    const [x, y] = a,
      dx = b[0] - x,
      dy = b[1] - y;
    group('', at(x, y, (Math.atan2(-dx, dy) * 180) / Math.PI, w, Math.hypot(dx, dy) / 100), fn);
  }
  // Mechanical sleeves have full socket ends. The joint centres are shared with the next part.
  function tube(a, b, w, kind = 'plain', colour = putty, shade = puttyLo, gloss = puttyHi) {
    align(a, b, w, () => {
      let d, sh, hi;
      if (kind === 'socket') {
        d = 'M-24 6C-22-10 21-11 24 5Q32 49 29 94Q1 112-30 94Q-31 54-24 6Z';
        sh = 'M19 3Q27 46 23 83C6 93-10 96-28 88V93Q0 108 27 93Q29 43 22 5Z';
        hi = 'M-22 35Q-21 4-13 4L-17 31Z';
      } else if (kind === 'bell') {
        d = 'M-23 7C-22-8 19-9 23 5C29 35 35 67 33 93Q30 106 0 108Q-33 108-34 93C-34 62-29 31-23 7Z';
        sh = 'M18 3Q26 37 24 79Q4 73-31 88L-32 95Q-25 107 1 106Q28 104 31 93Q32 58 22 5Z';
        hi = 'M-26 55Q-24 6-13 5L-17 39Q-22 57-26 55Z';
      } else if (kind === 'shin') {
        d = 'M-24 5C-23-8 20-9 24 4L31 99Q2 113-31 98Z';
        sh = 'M18 3L19 81Q9 94-28 94L-29 97Q0 110 29 98L22 4Z';
        hi = 'M-21 22L-22 68Q-19 49-14 15Z';
      } else if (kind === 'thigh') {
        d = 'M-30 4Q-3-19 30 5Q29 55 25 92C13 110-11 109-25 94Q-29 61-30 4Z';
        sh = 'M-28 5C-9 23 15 17 18 21L17 92L23 91Q27 43 28 5Q-5-14-28 5Z';
        hi = 'M-22 24Q-16 39-20 77Z';
      } else {
        d = 'M-21 0C-20-13 19-12 21 0Q24 45 19 99Q0 111-19 99Q-24 45-21 0Z';
        sh = 'M11-4Q18 43 12 95Q-7 102-16 96L-17 99Q-2 108 17 98Q22 50 19 0Z';
        hi = 'M-17 26Q-15 49-17 77Q-20 54-17 26Z';
      }
      path(d, colour);
      flat(sh, shade);
      flat(hi, gloss);
    });
  }
  function forearm(a, b, w, p, kind = 'socket') {
    const tint = p === C ? C.main : putty;
    const shade = p === C ? C.dark : puttyLo;
    tube(a, b, w, kind, tint, shade, p === C ? C.light : puttyHi);
    align(a, b, w, () => {
      oval(0, 94, kind === 'bell' ? 31 : 29, 11, shade, ink, 2.3);
      oval(0, 99, 20, 11, joint, ink, 3);
    });
  }
  function mitt(x, y, p, side = 1, angle = 0, scale = 1, pose = 'rest') {
    group('', at(x, y, angle, side * scale, scale), () => {
      if (pose === 'fist') {
        path('M-23-3Q-5-16 14-9C39-5 47 22 33 35Q33 57 9 54Q0 61-18 53C-40 49-46 19-23-3Z', p.hand);

        flat('M-35 27Q-21 54 0 42Q27 51 35 26L31 36C31 49 17 55 9 52Q-22 65-35 27', p.handLo);
        pen('M29 11Q20 29 33 35 M-26 42Q-13 49-16 33 M-3 52Q-12 45-9 39');
        glint(-13, 4, 10, 3.8, puttyHi);
      } else if (pose === 'open') {
        path(
          'M-17-2C4-17 45 11 47 33C48 41 39 46 29 37C28 76 8 91-7 83C-23 90-39 80-39 66C-56 55-45 13-17-2Z',
          p.hand,
        );

        flat('M-40 31Q-36 73-12 68Q14 85 27 36Q24 89-7 81Q-26 88-37 65Q-44 60-40 31', p.handLo);
        pen('M-7 82C-14 73-9 62-8 54 M-27 80Q-34 68-26 52 M20 23Q26 32 29 37');
      } else {
        path(
          'M-22-1Q-3-13 16-4C37 7 49 40 40 54Q28 67 17 47C12 67 32 74 20 86Q11 95-1 88C-15 92-30 84-34 77C-58 59-48 16-22-1Z',
          p.hand,
        );

        flat(
          'M-44 32Q-41 66-22 71Q-7 85 18 81L21 82Q14 94-1 86Q-17 90-33 75Q-47 66-44 32M17 40Q32 57 41 45C39 65 24 60 17 47Z',
          p.handLo,
        );
        pen('M17 48Q16 42 18 34 M0 88Q-11 79-12 63 M-24 81Q-31 75-32 61');
        glint(-23, 15, 10, 3, p === A ? A.light : puttyHi, -55);
      }
    });
  }
  function boot(x, baseline, p, side = 1, angle = 0, scale = 1) {
    group('', at(x, baseline, angle, side * scale, scale), () => {
      const cuff = p === A ? A.shell : p.mid;
      const low = p === A ? A.edge : p.dark;
      if (rearView) {
        path('M-50-14L-40-94Q-25-107 26-101Q38-100 43-92L51-50Q69-44 71-17Z', cuff);
        path('M-53-17L-48-57Q-35-71 2-68L47-74Q54-54 65-50Q75-42 72-17Q11 1-53-17Z', p.main);

        flat('M-51-18L-46-53Q-43-13 38-24L68-29L69-16Z', p.mid);
        path('M-12-80Q-1-76 11-81L13-45Q0-42-11-45Z', cuff, ink, 2.6);
        screw(0, -58, 5);
        pen('M45-72Q36-52 47-18', p.dark, 2.4);

        path('M-55-23Q-16-15 73-21L76-5Q27 2-55-3Z', metal);
        return;
      }
      if (p === C) {
        path('M-56-18L-44-88Q-28-91 30-96Q45-98 44-87L62-19Z', p.mid);
        flat('M-45-84Q-26-89 22-91Q-30-78-48-32Z', p.dark);
        path('M-55-15C-37-110 83-98 84-16Q29-3-55-15Z', p.main);

        flat('M-49-29Q-17-11 78-25L82-17Q34-4-53-17Z', p.mid);
        screw(-30, -73, 6.8, puttyHi, 0.79);
        glint(40, -58, 15, 5, p.light, 25);

        path('M-56-20C-19-12 51-12 83-20L86-5Q39 5-57-3Z', metal, ink, 3.3);
        return;
      }
      path('M-51-27L-40-93Q-33-108 23-101Q39-100 43-91L58-19Z', cuff);
      flat('M28-98Q28-81 22-53L48-28 39-92Z', low);
      path('M-54-15Q-56-38-48-59C-36-86 5-90 38-78C66-68 84-41 83-14C45-5-19-3-54-15Z', p.main);

      flat('M-52-40Q-45-14 23-17Q69-18 78-34Q82-27 81-16Q27-4-52-16Z', p.mid);
      if (p === A) {
        path('M-48-84Q-18-113 31-99L39-79Q3-83-26-61Q-52-44-55-62Z', cuff, ink, 2.8);
        screw(-33, -76, 6);
      }
      glint(41, -60, 16, 5, p.light, 25);

      path('M-56-20C-19-12 51-12 83-20L86-5Q39 5-57-3Z', metal, ink, 3.3);
    });
  }
  // A • folded strap, horizontal enamel lid and offset smile
  function drumEar(x, y, r, side, p) {
    group('', at(x, y, 0, r * side, r), () => {
      path('M-14-34C-38-30-33 30-12 34L8 35C38 32 39-27 11-34Z', p.mid);

      oval(10, 0, 20, 34, p.main, ink, 2.5);
      oval(13, 1, 6, 9, puttyHi, ink, 2.3);
      pen('M-22 19Q-17 32 2 32', p.dark, 3);
    });
  }
  function headA(x, y, a = 0, expression = 'listen', face = 'turn') {
    const front = face === 'front',
      rear = face === 'back',
      profile = face === 'profile';
    group('head', at(x, y, a), () => {
      if (!profile && face !== 'chase') drumEar(159, 14, 0.97, 1, A);
      if (front || rear) drumEar(-159, 14, 0.97, -1, A);
      group('enamel-box', at(0, 0, 0, profile ? 0.645 : 1, 1), () => {
        path(
          'M-159-46Q-158-65-125-67C-68-74 63-74 127-67Q157-66 159-47L158 42C158 77 138 87 105 90Q-8 97-110 91Q-158 89-158 48Z',
          A.face,
        );

        flat(
          'M-157-44Q-129-58-115-56L-116 37C-115 78-85 85-33 84Q108 82 144 71C132 92 51 92-96 90Q-157 92-156 44Z',
          A.shell,
        );
        flat('M-158-46Q-70-58 157-49V-39Q-68-47-157-29ZM-150 39Q-137 79-91 86Q-151 86-150 39Z', A.edge);

        path('M-161-49C-160-84-108-92-40-92H33C103-92 150-85 161-49Q-14-68-161-49Z', A.shell);

        flat('M-151-61C-122-90-84-91 78-89Q-109-88-151-61', A.brim);
        pen('M-145-56L-127-60', A.brim, 3.4);

        path(
          'M-164-47C-160-63-18-70 106-61Q154-59 164-49C169-44 163-36 158-39C117-54-103-57-157-38Q-167-36-164-47Z',
          A.brim,
          ink,
          2.8,
        );
        pen('M-156-43Q-110-59 70-54Q126-53 155-44', A.edge, 2.6);
        if (rear) {
          path('M-104-12Q-104-24-86-25H78Q94-25 94-11V45Q94 58 76 58H-88Q-104 58-104 44Z', A.shell, soft, 2.3);
          for (const xx of [-87, 76]) for (const yy of [-9, 41]) screw(xx, yy, 4.2);
          pen('M-38 13H30', soft, 5);
        }
      });
      group(
        'hinged-carry-tab',
        at(profile ? -4 : -6, -85, front || rear ? 0 : -3, profile ? 0.67 : 1, 1),
        () => {
          path('M-40-3Q-14-41 28-41Q57-40 61-5H38Q32-31-1-5Z', joint);
          path('M-59-3Q-27-44 13-44Q54-46 59-16Q47-34 23-29Q-3-23-27 6C-44 19-68 11-59-3Z', A.main);
          flat('M-49-6Q-18-43 23-40Q-11-38-49-6Z', A.light);
          screw(-41, 0, 5.8, puttyHi, 1.3);
        },
      );
      if (!front && !rear)
        drumEar(
          profile ? -42 : face === 'chase' ? -122 : -149,
          14,
          profile ? 1.17 : face === 'chase' ? 1.24 : 1.07,
          -1,
          A,
        );
      if (!rear)
        group('features', at(profile ? 54 : front ? 0 : face === 'chase' ? 53 : 22, 10), () => {
          for (const xx of profile ? [17] : face === 'chase' ? [-61, 61] : [-77, 77]) {
            if (expression === 'smile') pen('M' + (xx - 13) + ' 4q11-24 26 0', deep, model ? 5.6 : 9.5);
            else oval(xx + eyeShift, 0, model ? 10 : 15, (model ? 18.5 : 23) * eyeOpen, deep, blank);
          }
          const mx = profile ? 23 : front ? 4 : 13;
          if (expression === 'wonder') dot(mx, 31, model ? 8 : 11, deep);
          else pen('M' + (mx - 14) + ' 28q13 10 28-2', deep, model ? 4.5 : 9.2);
        });
    });
  }
  function torsoA(x, y, angle, face) {
    const rear = face === 'back',
      side = face === 'profile',
      turn = face === 'turn' || side;
    group('chassis', at(x, y, angle, side ? 0.79 : 1, 1), () => {
      path(
        'M-55-6C-19-15 30-14 58-6C88 1 93 35 103 96C116 174 94 225 24 236C-59 249-112 208-108 135C-105 59-95 1-55-6Z',
        A.main,
      );
      flat('M-92 39Q-117 201-26 219Q65 243 97 169C65 280-123 250-105 120Q-101 61-92 39', A.dark);

      flat('M-68-1C-34-14 41-16 66 1Q53 43-48 7Q-75 17-81 46Z', A.mid);
      pen('M-87 75Q-92 88-90 137', A.light, 3);

      group('service-panel', at(turn ? 28 : 0, rear ? 66 : 86, turn ? -3 : 0, turn ? 0.93 : 1, 1), () => {
        path(
          'M-58 7Q2-8 57 7C68 9 74 41 78 76Q82 109 57 111Q-5 120-62 109C-81 104-78 86-76 64Q-72 13-58 7Z',
          rear ? A.mid : putty,
          ink,
          2.9,
        );

        flat('M-75 76C-61 101-39 110 54 110Q-19 120-61 107Q-78 103-75 76', rear ? A.dark : puttyLo);
        for (const [u, v] of [
          [-52, 20],
          [52, 20],
          [-53, 94],
          [55, 94],
        ])
          screw(u, v, 5.7);
        if (rear) for (let i = 0; i < 3; i++) pen('M-31 ' + (40 + 13 * i) + 'H32', metal, 4.5);
      });
      if (!rear) vents(turn ? 57 : 42, 48, -23, 1.04);
    });
  }
  function basicLeg(id, p, hip, knee, ankle, shoe, side, far = false, sc = 1) {
    group(id, '', () => {
      tube(hip, knee, sc, 'thigh');
      tube(knee, ankle, sc, 'shin');
      pin(...knee, 25.5 * sc, far);
      boot(shoe[0], shoe[1], p, side, 0, sc);
    });
  }
  function armA(id, shoulder, elbow, wrist, near, pose = 'rest', orient = 0) {
    group(id, '', () => {
      disc(...shoulder, 35, putty);
      disc(...shoulder, 26, puttyLo);
      tube(shoulder, elbow, 0.99, 'plain', A.main, A.dark, A.light);
      pin(...elbow, 22, !near);
      forearm(elbow, wrist, 1.04, A);
      mitt(wrist[0], wrist[1], A, near ? 1 : -1, orient, 0.98, pose);
    });
  }
  function kou(face = 'turn', expression = 'listen') {
    rearView = face === 'back';
    const front = face === 'front',
      rear = face === 'back',
      side = face === 'profile',
      three = face === 'turn';
    const cx = side ? 264 : 270;
    const far = () =>
      armA(
        'arm-far',
        [cx + (side ? 18 : 85), 361],
        [cx + (side ? 48 : 125), 453],
        [cx + (side ? 65 : 158), 541],
        false,
        'rest',
        -4,
      );
    const near = () =>
      armA(
        'arm-near',
        [cx - (side ? 10 : 85), 356],
        [cx - (side ? 24 : 132), 450],
        [cx - (side ? 30 : 164), 543],
        true,
        'rest',
        5,
      );
    basicLeg(
      'leg-far',
      A,
      [cx + (side ? 7 : 48), 518],
      [cx + (side ? 33 : 61), 637],
      [cx + (side ? 47 : 79), 753],
      [cx + (side ? 47 : 79), 820],
      1,
      true,
      0.995,
    );
    basicLeg(
      'leg-near',
      A,
      [cx - (side ? 18 : 47), 519],
      [cx - (side ? 34 : 70), 632],
      [cx - (side ? 41 : 93), 754],
      [cx - (side ? 41 : 93), 824],
      side ? 1 : -1,
      false,
      1.025,
    );
    if (!side) far();
    torsoA(cx, 322, three ? -2 : 0, face);
    if (front || rear) near();
    group('neck', '', () => {
      path('M235 270L302 268 306 316Q270 325 232 316Z', joint);
      pen('M239 293L301 285', metal, 12);
    });
    if (!front && !rear) near();
    headA(cx + (three ? 11 : side ? 12 : 0), 210, three ? -12 : 0, expression, face);
  }
  // C • bell-shaped crown and a spring lever that follows the gaze.
  function headC(x, y, a = 0, face = 'turn', mood = 'set') {
    const side = face === 'profile',
      back = face === 'back',
      turn = face === 'turn',
      shy = mood === 'shy';
    group('head', at(x, y, a), () => {
      group('top-lever', at(0, -124, 0, back ? -1 : side ? 0.65 : 1, 1), () => {
        path('M-8 2L-8-30L7-31L9 2Z', soft);
        oval(0, 3, 22, 7, joint);
        group('signal', at(-1, -30, (shy ? 7 : mood === 'salute' ? -24 : -10) + keyAngle), () => {
          path(
            'M10-13C31-11 59-19 73-19C95-19 98 14 76 15Q44 13 15 14C-9 25-23 12-19-5Q-13-24 10-13Z',
            C.shell,
          );

          flat('M-17 5C-3 23 6 9 18 9Q45 10 75 8Q83 8 87-3Q90 15 72 13Q45 11 15 12C0 22-14 16-17 5', C.edge);
          screw(-2, 1, 7.2, C.brim);
        });
      });
      group('lining', at(0, 0, 0, side ? 0.93 : 1, 1), () => {
        path('M-163 40C-159-19 162-28 163 40C163 99-163 99-163 40Z', C.dark);
        flat('M-154 51C-112 0 110-12 157 48C165-18-149-27-154 51', soft);
      });
      group('chin-shell', at(side ? 5 : 0, 0, 0, side ? 0.94 : 1, 1), () => {
        path('M-107-18C-127 4-126 59-98 78C-68 98 29 101 77 86C119 72 131 19 101-19Z', back ? C.shell : C.face);

        flat('M-117 25Q-102 90-16 88Q57 95 96 73C83 93 3 101-74 86Q-115 75-117 25Z', C.edge);
        if (back) {
          pen('M-71-4Q-80 33-57 81M70-4Q80 33 57 81', C.edge, 2.4);
          screw(-44, 53, 6);
          screw(44, 53, 6);
        } else if (side || turn) {
          group('cheek', '', () => {
            const contour = 'M-107-18C-127 4-126 59-98 78Q-76 93-14 94';
            const seam = side ? 'M71 86Q8 87 28 23Q32 14 44-10' : 'M-14 94C-78 89-95 51-72-14';
            flat(contour + (side ? 'L71 86Q8 87 28 23Q32 14 44-10Z' : 'C-78 89-95 51-72-14Z'), C.shell);
            pen(seam, ink, 2.1);
            pen(contour, ink, 3.3);
            if (side) {
              pen('M-46 88Q-83 66-59-5', C.edge, 2.8);
              screw(-43, 49, 7);
            }
          });
        }
        flat(
          shy ? 'M-118 29Q-1 5 119 29Q113-20 101-22L-104-28Z' : 'M-119 32Q-81 2 3 2Q90 0 119 29L112-18H-106Z',
          C.edge,
        );

        if (!back)
          group('features', at(side ? 77 : turn ? 23 : 0, shy ? 57 : mood === 'salute' ? 38 : 43), () => {
            for (const xx of side ? [0] : [-41, 41]) {
              if (mood === 'smile') pen('M' + (xx - 13) + ' 5q12-25 26 0', deep, 9.5);
              else oval(xx + eyeShift, 0, model ? 8.2 : 12.5, (model ? 17.4 : 20) * eyeOpen, deep, blank);
            }
          });
      });
      group('crown', at(0, 0, 0, side ? 0.93 : 1, 1), () => {
        const dy = shy ? 18 : 0;
        const lip = 'C119 ' + (-32 + dy) + '-116 ' + (-33 + dy) + '-163 41';
        path('M-163 41C-166 13-136 7-119-51C-87-146 70-147 116-54C142-2 167 13 163 41' + lip + 'Z', C.main);

        flat('M-149 20Q-130-3-116-43Q-95-114-11-119Q-83-109-102-51Q-112-13-149 20', C.mid);
        glint(-51, -84, 28, 8.8, C.light, -36);
        if (turn) pen('M-98-18Q-91-90-27-115', C.dark, 2);
        if (side) pen('M-28-19Q-40-84-8-117', C.dark, 2.2);
        if (back) pen('M0-15V-118', C.dark, 2.5);
        for (const xx of side ? [-70, 90] : [-104, 104])
          group('', at(xx, -25, xx < 0 ? 29 : -35), () => screw(0, 0, 8.3, C.shell, 0.74));
        pen('M160 35C117 ' + (-38 + dy) + '-115 ' + (-38 + dy) + '-159 35', C.dark, 3.8);
      });
    });
  }
  function torsoC(x, y, angle, face) {
    const rear = face === 'back',
      side = face === 'profile',
      turn = face === 'turn';
    group('chassis', at(x, y, angle, side ? 0.95 : 1, 1), () => {
      path('M-99 74Q12 54 98 73C113 99 117 135 110 157C95 233-10 253-74 209Q-133 167-99 74Z', C.main);
      flat('M-97 82C-116 142-108 200-23 213Q57 229 96 186C50 259-164 246-97 82Z', C.dark);
      path('M-71 10C-48-12 41-14 68 9Q89 32 98 73Q22 56-99 74Q-84 27-71 10Z', C.shell);

      flat('M-50 2Q-28-9 45-1Q18 26-50 2', C.edge);
      if (turn) pen('M-67 73C-91 130-82 187-48 219', C.dark, 2.3);
      for (const xx of side ? [68] : [turn ? -47 : -67, turn ? 80 : 67])
        for (const yy of [88, 185]) screw(xx, yy, 5.9, puttyHi, xx > 69 ? 0.8 : 1);

      if (rear) {
        oval(0, 130, 48, 46, C.mid, ink, 2.7);
        for (let i = 0; i < 3; i++) pen('M-24 ' + (118 + i * 12) + 'H24', metal, 4.4);
      } else vents(side ? 51 : turn ? 45 : 26, 37, -22, 0.99);
    });
  }
  function armC(id, shoulder, elbow, wrist, near, ang = 0, pose = 'rest') {
    group(id, '', () => {
      disc(...shoulder, 28, putty);
      disc(...shoulder, 20, joint);
      tube(shoulder, elbow, 0.92);
      pin(...elbow, 23, !near);
      forearm(elbow, wrist, 1.03, C, 'bell');
      mitt(...wrist, C, near ? 1 : -1, ang, 0.86, pose);
    });
  }
  function accordion(x, y, angle) {
    group('neck', at(x, y, angle), () => {
      for (const y of [0, -15, -30])
        group('', at(0, y), () => {
          path('M-40 0C-38-19 41-19 40-1Q40 9 29 8Q0 4-29 9Q-39 10-40 0Z', joint, ink, 3);
          pen('M-31-3Q-6-11 14-7', lightJoint, 2.3);
        });
    });
  }
  function dang(face = 'turn', expression = 'set') {
    const side = face === 'profile',
      rear = face === 'back',
      turn = face === 'turn';
    rearView = rear;
    const cx = turn ? 263 : 270;
    basicLeg(
      'leg-far',
      C,
      [cx + (side ? 12 : 50), 631],
      [cx + (side ? 32 : 71), 696],
      [cx + (side ? 34 : 88), 773],
      [cx + (side ? 35 : 91), 821],
      1,
      true,
      0.95,
    );
    basicLeg(
      'leg-near',
      C,
      [cx - (side ? 10 : 50), 630],
      [cx - (side ? 23 : 69), 695],
      [cx - (side ? 37 : 82), 777],
      [cx - (side ? 39 : 86), 824],
      side ? 1 : -1,
      false,
      0.96,
    );
    group('upper-body', at(0, 28), () => {
      if (turn) armC('arm-far', [343, 428], [434, 461], [402, 532], false, 33, 'fist');
      else if (!side) armC('arm-far', [351, 429], [388, 498], [408, 565], false, -6);
      torsoC(cx, 409, turn ? -3 : 0, face);
      if (turn) armC('arm-near', [185, 433], [89, 463], [138, 539], true, -37, 'fist');
      else armC('arm-near', [side ? 252 : 189, 429], [side ? 246 : 152, 498], [side ? 248 : 132, 565], true, 6);
      accordion(268, 404, turn ? -4 : 0);
      headC(turn ? 271 : side ? 281 : 270, 288, turn ? -10 : 0, face, expression);
    });
  }
  // Character acting poses. These drawings keep the seams and hinge centres
  // independent of the head and hands, for a clean overlap at every angle.
  function openHand(id, x, y, p, flip = 1, a = 0, s = 1) {
    group(id, at(x, y, a, flip * s, s), () => {
      path(
        'M10 13C4 34-48 39-71 28C-92 20-95 1-80-4C-68-10-52-8-40-11C-55-16-63-25-57-34Q-51-43-37-38C-25-33-17-38-3-28Q16-18 10 13Z',
        p.hand,
      );
      flat(
        'M-87 5Q-82 24-42 24Q-5 22 4-9Q23 15-8 25Q-73 48-87 5M-56-29Q-55-22-37-15Q-33-12-40-12Q-57-18-56-29',
        p.handLo,
      );
      pen('M-40-11Q-30-11-24-7M-71 28Q-81 13-65 9L-42 5M-43 33Q-60 32-56 22Q-55 18-42 15L-32 12', ink, 2.4);
      glint(-11, -24, 11, 3.8, p === A ? A.light : puttyHi, 38);
    });
  }
  function aWonder() {
    rearView = false;
    basicLeg('leg-far', A, [315, 518], [328, 636], [335, 756], [333, 822], 1, true, 0.995);
    basicLeg('leg-near', A, [225, 518], [215, 636], [212, 754], [212, 824], -1, false, 1.012);
    group('arm-far', '', () => {
      disc(358, 356, 35, putty);
      disc(358, 356, 26, puttyLo);
      tube([358, 356], [412, 454], 1, 'plain', A.main, A.dark, A.light);
      pin(412, 454, 24);
    });
    torsoA(270, 322, 0, 'front');
    armA('arm-near', [181, 355], [145, 455], [128, 557], true, 'rest', 4);
    group('neck', '', () => tube([271, 316], [268, 268], 1.69, 'plain', joint, metal, lightJoint));
    headA(264, 211, -3, 'wonder', 'front');
    group('forearm-far', '', () => {
      forearm([412, 454], [371, 364], 1.07, A);
      group('thinking-hand', at(371, 364, -13), () => {
        path(
          'M-24-5C-44-16-24-28-32-40C-49-57-35-79-16-75Q-4-85 7-75Q28-76 34-50Q43-20 17-3Q-2 6-24-5Z',
          A.hand,
        );
        flat('M-29-20C-29 6 36-12 28-59Q46-25 16-5Q-25 10-29-20', A.handLo);
        pen('M-16-75Q-3-68-3-52M7-75Q19-66 18-54M-32-40Q-26-33-19-38', ink, 2.7);
        glint(-26, -61, 9, 3.5, A.light, -24);
      });
    });
  }
  function aSmile() {
    rearView = false;
    basicLeg('leg-far', A, [331, 521], [338, 639], [328, 752], [326, 821], 1, true);
    basicLeg('leg-near', A, [241, 514], [227, 637], [208, 753], [204, 824], -1, false);
    group('arm-far', '', () => {
      disc(372, 355, 35, putty);
      tube([372, 355], [437, 444], 1, 'plain', A.main, A.dark, A.light);
      pin(437, 444, 23, true);
      forearm([437, 444], [376, 522], 1.06, A);
      mitt(376, 522, A, -1, 65, 0.95, 'fist');
    });
    torsoA(291, 322, 1.5, 'front');
    group('neck', '', () => tube([287, 318], [274, 258], 1.62, 'plain', joint, metal, lightJoint));
    group('arm-near', '', () => {
      disc(204, 358, 35, putty);
      disc(204, 358, 25, puttyLo);
      tube([204, 358], [171, 458], 1, 'plain', A.main, A.dark, A.light);
      pin(171, 458, 23);
      forearm([171, 458], [100, 404], 1.03, A);
      openHand('offering-hand', 100, 404, A, 1, -5, 0.91);
    });
    // Mirror the face to put the near hinge on the side of the tucked arm.
    group('look-towards-palm', at(548, 0, 0, -1, 1), () => headA(269, 213, 13, 'smile', 'turn'));
  }
  function cShy() {
    rearView = false;
    basicLeg('leg-far', C, [307, 645], [304, 707], [323, 769], [327, 822], 1, true, 0.98);
    basicLeg('leg-near', C, [234, 645], [236, 707], [217, 769], [213, 824], -1, false, 0.98);
    torsoC(270, 447, 0, 'front');
    for (const s of [1, -1]) {
      armC(
        s === 1 ? 'arm-near' : 'arm-far',
        [270 - 79 * s, 470],
        [270 - 81 * s, 541],
        [270 - 44 * s, 610],
        s > 0,
        -s * 23,
        'fist',
      );
    }
    accordion(270, 444, 0);
    headC(270, 337, -1, 'front', 'shy');
  }
  function cSalute() {
    rearView = false;
    basicLeg('leg-far', C, [325, 628], [357, 692], [364, 761], [366, 824], 1, true, 0.955);
    group('leg-near', '', () => {
      tube([233, 620], [208, 687], 0.99, 'thigh');
      tube([208, 687], [182, 770], 0.97, 'shin');
      pin(208, 687, 24.5);
      boot(170, 810, C, -1, -9, 0.96);
    });
    group('arm-far', '', () => {
      disc(363, 443, 29, putty);
      tube([363, 443], [421, 507], 1);
      pin(421, 507, 23, true);
      forearm([421, 507], [367, 568], 1, C, 'bell');
      mitt(367, 568, C, -1, 36, 0.86, 'fist');
    });
    torsoC(268, 429, -8, 'turn');
    accordion(270, 429, -8);
    headC(273, 305, -14, 'turn', 'salute');
    group('arm-near', '', () => {
      disc(195, 468, 29, putty);
      disc(195, 468, 20, joint);
      tube([195, 468], [111, 507], 0.95);
      pin(111, 507, 24);
      forearm([111, 507], [100, 425], 1.07, C, 'bell');
      group('tip-the-brim', at(100, 425, -9), () => {
        path(
          'M-22-4C-32-24-10-69 35-70C60-70 76-60 69-48Q64-41 40-48C55-41 55-23 44-16C42-5 29-3 17-1Q-2 11-22-4Z',
          C.hand,
        );
        flat(
          'M-22-21Q-1 6 14-13Q35-8 50-30Q48-10 23-6Q-19 17-22-21M21-48Q35-56 50-52Q61-47 68-55Q67-41 42-51Q31-54 21-48',
          C.handLo,
        );
        pen('M41-48Q34-52 23-47M44-16Q32-14 32-31M17-1Q25-8 20-19', ink, 2.8);
        glint(-1, -37, 12, 4, puttyHi, -49);
      });
    });
  }

  function svg(w, h) {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" stroke-linejoin="round" stroke-linecap="round">\n' +
      parts.join('\n') +
      '\n</svg>\n'
    );
  }
  function study(view) {
    if (view === 'think') (isKou ? aWonder : cShy)();
    else if (view === 'greet') (isKou ? aSmile : cSalute)();
    else (isKou ? kou : dang)(view);
  }
  function modelSheet(view) {
    study(view);
    return svg(540, 880);
  }
  function contactSheet() {
    const views = ['front', 'turn', 'profile', 'back', 'think', 'greet'];
    views.forEach((view, i) => inset(view, at(540 * i, 0), () => study(view)));
    return svg(540 * views.length, 880);
  }
  function face(
    position,
    a,
    { turn = 'turn', mirror = false, look = 0, mood, lever = 0, wide = 1, blink = 1 } = {},
  ) {
    eyeShift = look;
    eyeOpen = blink;
    keyAngle = lever;
    group('gaze', at(...position, a, (mirror ? -1 : 1) * wide, 1), () => {
      if (isKou) headA(0, 0, 0, mood, turn);
      else headC(0, 0, 0, turn, mood);
    });
    eyeShift = 0;
    eyeOpen = 1;
    keyAngle = 0;
  }
  function inset(name, transform, draw, { ghost = false } = {}) {
    const before = prefix,
      prior = echo;
    group(name, transform, () => {
      prefix = name + '-';
      echo = ghost;
      draw();
      prefix = before;
      echo = prior;
    });
  }
  return {
    svg,
    modelSheet,
    contactSheet,
    isKou,
    p,
    ink,
    metal,
    joint,
    lightJoint,
    putty,
    puttyLo,
    puttyHi,
    blank,
    f,
    group,
    inset,
    at,
    path,
    pen,
    flat,
    oval,
    disc,
    dot,
    glint,
    pin,
    tube,
    forearm,
    mitt,
    boot,
    face,
    torso: isKou ? torsoA : torsoC,
    accordion,
  };
}
