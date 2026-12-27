import { actor } from './actor.mjs';
import { props } from './props.mjs';

// The near knee drives forward as the near elbow moves back.
function sprint(st) {
  const { isKou: K } = st;
  const { shade, flick } = props(st);
  const b = actor(
    st,
    K
      ? {
          top: [375, 300],
          lean: 25,
          spread: 0.63,
          headAt: [437, 170],
          angle: 6,
          face: { wide: 0.9, turn: 'chase', look: 6 },
        }
      : {
          top: [374, 310],
          lean: 26,
          spread: 0.66,
          headAt: [450, 174],
          angle: 4,
          face: { wide: 0.95, look: 17, lever: -8 },
        },
  );
  shade(K ? 286 : 316, K ? 719 : 685, K ? 191 : 180, 12, 0);
  flick(
    K
      ? 'M37 253Q120 241 224 245Q241 253 222 262Q123 264 37 253'
      : 'M98 258Q170 244 249 248Q269 257 248 265Q178 266 98 258',
  );
  flick(
    K
      ? 'M-9 298Q60 287 141 289Q161 298 140 306Q63 306-9 298'
      : 'M46 301Q101 290 181 292Q201 300 180 308Q106 309 46 301',
    true,
  );
  flick(
    K
      ? 'M52 344Q92 337 127 337Q145 344 127 351Q90 351 52 344'
      : 'M87 344Q128 337 154 337Q167 344 152 351Q129 351 87 344',
    true,
  );
  b.leg(b.hipF, K ? [189, 578] : [211, 569], K ? [0, 566, 62] : [37, 565, 58], { back: true });
  b.arm(b.far, K ? [528, 388] : [506, 394], K ? [635, 280] : [616, 298], {
    back: true,
    type: 'fist',
    flip: -1,
  });
  b.chest();
  b.leg(b.local(-26, 210), K ? [432, 433] : [419, 451], K ? [404, 634, 34] : [394, 604, 32]);
  b.arm(b.near, K ? [194, 348] : [211, 352], K ? [148, 439] : [159, 438], { type: 'fist' });
  b.head();
}
export const track = { sprint, 'ladder-drill': ladder, 'skater-jump': skater };

// One foot in the near square, the other already high over the next rung.
function ladder(st) {
  const { isKou: K, group, at, pen, path, flat, ink } = st;
  const { shade, flick } = props(st);
  const b = actor(st, {
    top: [350, 286],
    lean: 10,
    spread: 0.94,
    angle: -8,
    headAt: K ? [383, 169] : [385, 150],
    face: { turn: 'front', mood: K ? 'wonder' : 'set', lever: -9, look: K ? -9 : -11 },
    view: 'front',
  });
  group('agility-ladder', at(-7, K ? 0 : 71, 0, 1.11, K ? 1 : 0.79), () => {
    for (const d of ['M3 849L339 457', 'M422 875L615 470']) {
      pen(d, ink, 23);
      pen(d, '#65706B', 12);
    }
    for (const [x, y, u, v] of [
      [34, 812, 439, 840],
      [132, 699, 494, 723],
      [211, 606, 537, 628],
      [273, 534, 575, 552],
      [321, 480, 603, 494],
    ]) {
      group('', at(x, y, 3.75, (u - x) / 400, Math.max(0.65, (y - 300) / 545)), () => {
        path('M-5-13H402L396 14H-10Z', '#C59B64', ink, 5);
        flat('M-3-10H398L395-4H-5Z', '#E4C695');
      });
    }
    shade(247, 781, 100, 14);
    shade(384, 675, 62, 11, 0);
  });
  b.arm(b.far, K ? [546, 309] : [536, 315], K ? [619, 389] : [620, 371], {
    back: true,
    type: 'fist',
    flip: -1,
  });

  b.leg(b.hipN, K ? [259, 600] : [265, 548], K ? [266, 780, 3, -1] : [266, 689, 3, -1]);
  b.chest();
  b.leg(b.hipF, K ? [469, 461] : [453, 415], K ? [411, 631, 10] : [399, 564, 13]);
  b.arm(b.near, K ? [167, 390] : [176, 380], K ? [90, 289] : [103, 297], { type: 'fist', flip: -1 });
  b.head();
  flick(
    K
      ? 'M510 481Q553 516 517 582Q525 535 495 495Q494 481 510 481'
      : 'M485 457Q539 486 498 543Q511 500 474 472Q469 458 485 457',
  );
  flick(
    K
      ? 'M545 475Q584 506 553 552Q560 509 535 488Q532 474 545 475'
      : 'M520 445Q559 475 531 520Q536 479 509 458Q504 446 520 445',
    true,
  );
}

// Land on one bent leg. The lifted foot cuts across the back of the support leg.
function skater(st) {
  const { isKou: K } = st;
  const { shade, flick } = props(st);
  const b = actor(st, {
    top: [408, 283],
    lean: 28,
    spread: 1,
    hipSpread: 0.76,
    side: -1,
    view: 'front',
    headAt: K ? [478, 175] : [480, 166],
    angle: K ? 13 : 14,
    face: { turn: 'turn', mirror: false, look: K ? 12 : 17, wide: K ? 0.93 : 0.98, lever: -19 },
  });
  const y = K ? 743 : 682;
  shade(478, y, 129, 12);
  st.group('lateral-sweep', st.at(4, y - 744 + (K ? 1 : 9), 0, K ? 1 : 0.8, 1), () => {
    flick('M37 636Q184 703 330 646L315 634Q306 626 321 626L379 624L353 677Q341 694 340 667Q181 728 37 636');
    flick('M68 628Q134 647 218 644Q241 652 217 658Q125 661 68 628', true);
  });
  b.leg(b.hipF, K ? [393, 570] : [364, 550], K ? [152, 544, 70] : [137, 505, 67], { back: true });
  b.arm(b.far, K ? [212, 248] : [226, 249], K ? [89, 277] : [109, 284], {
    back: true,
    type: 'reach',
    flip: -1,
  });
  b.leg(b.hipN, K ? [515, 551] : [499, 527], [K ? 468 : 449, y, 1, 1]);
  b.chest();
  b.head();
  b.arm(b.near, K ? [429, 423] : [430, 406], K ? [253, 389] : [272, 370], { type: 'reach', flip: 1 });
}
