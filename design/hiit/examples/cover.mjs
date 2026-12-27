// Original frontispiece. All components use the same studio as the icons.
import { studio } from '../../../scripts/hiit/characters.mjs';
import { actor } from '../../../scripts/hiit/actor.mjs';
import { colors } from '../../../scripts/hiit/props.mjs';
export function partners() {
  const kou = studio('kou', { model: true }),
    dang = studio('dang', { model: true });
  function mat(st, x, y, r, h) {
    const { oval, blank } = st;
    oval(x, y, r, h, '#D8D6CD', blank);
    oval(x, y, r * 0.7, h * 0.6, '#C8C5BC', blank);
  }
  function stand(st) {
    const { group, at, path, flat, pen, ink, oval, blank } = st;
    mat(st, 973, 896, 247, 22);
    group('box', at(756, 689), () => {
      path('M4 52L119 6L437 22L438 172L337 224L4 203Z', '#CDA37C', ink, 4);
      path('M335 71L437 22L438 172L337 224Z', '#9F7051', ink, 4);
      path('M4 52L119 6L437 22L335 71Z', '#E3C29D', ink, 4);
      flat('M7 54L332 73V85L7 65Z', '#B98B62');
      flat('M338 72L435 25V37L338 84Z', '#825F49');
      pen('M40 47L326 63M128 15L399 28', '#EFD8B9', 3.5);
      pen('M130 120l66 4', '#E5BE96', 20);
      pen('M130 117l66 4', ink, 19);
      pen('M130 120l66 4', '#705340', 9);
      pen('M367 103L402 85', ink, 15);
      pen('M25 175L25 186L91 190M354 198L418 165V145', '#8F6143', 2.6);
      group('stamp', at(165, 170, -18), () => pen('M-14-7V8M0-13V9M13-6V10', '#835E46', 7.2));
      oval(246, 41, 124, 13, '#AC8461', blank);
      oval(247, 43, 82, 9, '#8B684E', blank);
    });
  }
  function highFive(st, x, y, flip) {
    const { group, at, pen, path, ink, flat, glint, p, puttyHi } = st;
    group('palm', at(x, y, flip > 0 ? 8 : -7, flip, 1), () => {
      path(
        'M-21 41Q-47 14-42-16C-43-33-45-66-29-70Q-15-77-10-57L-6-73C-1-99 20-92 19-68Q23-84 34-78Q48-71 40-41C38-23 36-17 37-9C53-36 64-22 56-5Q46 25 25 37Q4 50-21 41Z',
        p.hand,
        ink,
        4,
      );
      flat('M-37-45C-38-8-27 32 24 27L37 23Q8 53-19 40Q-42 17-37-45', p.handLo);
      pen('M-10-57L-15-20M19-68L13-22M37-9Q26 1 25 10', ink, 3);
      glint(-30, -48, 8, 3, p.light, -78);
    });
  }
  function cheer() {
    const st = kou,
      { group, at, pen, ink } = st;
    const b = actor(st, {
      top: [390, 397],
      lean: 6,
      spread: 0.89,
      hipSpread: 0.8,
      angle: -9,
      headAt: [395, 267],
      face: { turn: 'turn', wide: 0.96, look: 14 },
    });
    mat(st, 356, 889, 225, 22);
    b.leg(b.hipF, [441, 703], [499, 880, 1, 1], { back: true });
    b.arm(b.far, [602, 363], [652, 222], { back: true, hideHand: true });
    highFive(st, 661, 208, 1);
    b.leg(b.hipN, [277, 717], [243, 898, 0, -1]);
    b.chest();
    b.arm(b.near, [211, 519], [283, 581], { type: 'fist', flip: -1 });
    b.head();
    group('spark', at(709, 91, -6), () => {
      pen('M-8-1L-21-53M-44 16L-77-10M24 2L37-33', colors.trail, 12);
      pen('M52 28L85 6', colors.draft, 9);
    });
  }
  function bell() {
    const st = dang,
      { group, at, pen, ink } = st;
    stand(st);
    const b = actor(st, {
      top: [962, 350],
      lean: -11,
      spread: 0.86,
      hipSpread: 0.87,
      side: -1,
      angle: -12,
      headAt: [977, 219],
      face: { mood: 'smile', lever: -23, look: 2 },
    });
    b.arm(b.far, [770, 347], [764, 222], { back: true, hideHand: true });
    highFive(st, 756, 207, -1);
    b.leg(b.hipF, [983, 596], [988, 730, 0, -1], { back: true });
    b.chest();
    b.leg(b.hipN, [1120, 585], [1251, 563, -63, 1]);
    b.head();
    b.arm(b.near, [1154, 390], [1265, 324], { type: 'open', flip: -1 });
    group('motion', at(1204, 647, 11), () => {
      st.flat('M-42 0Q15-8 38-50Q55-63 52-42Q31-3-42 0', colors.trail);
      st.flat('M-22 18Q28 11 52-19Q63-26 61-12Q39 18-22 18', colors.draft);
    });
  }
  kou.inset('kou', '', cheer);
  dang.inset('dang', '', bell);
  const svg = kou
    .svg(1420, 970)
    .replaceAll(' id="', ' id="a-')
    .replace(
      '</svg>',
      dang.svg(1420, 970).split('\n').slice(1, -1).join('\n').replaceAll(' id="', ' id="c-'),
    );
  return svg;
}
