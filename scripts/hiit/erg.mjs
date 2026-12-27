import { actor } from './actor.mjs';
import { props, colors as q } from './props.mjs';

function hardware(st) {
  const { group, at, disc, pen, dot, path, flat, ink, blank } = st;
  function tube(d, w = 29) {
    pen(d, ink, w + 7);
    pen(d, q.shadow, w - 4);
    pen(d, q.steel, w * 0.26);
  }
  function bar(x, y, width) {
    group('foot', at(x, y), () => {
      const u = width * 0.5 - 12;
      tube('M-' + u + ' 0H' + u, 22);
      for (const s of [-1, 1]) pen('M' + s * u + ' -6v12', ink, 21);
    });
  }
  function monitor(x, y, angle) {
    group('monitor', at(x, y, angle), () => {
      path('M-34-34H32Q44-34 44-21V26Q44 35 35 35H-34Q-44 35-44 25V-24Q-44-34-34-34', q.rubber);
      path('M-33-24H32V15H-33Z', q.mint, ink, 4);
      flat('M-30 10L-30-20H-3Z', q.bright);
      pen('M-16 25H4', q.jade, 6);
      dot(20, 25, 4, q.honey);
    });
  }
  function fan(x, y, r, n = 9, guard = false) {
    group('fan', at(x, y, 0, r / 100), () => {
      disc(0, 0, 97, q.rubber, ink, 6);
      disc(0, 0, 86, guard ? '#E8EBE5' : '#D2D8D4', ink, 5);
      for (let i = 0; i < n; i++)
        group('', 'rotate(' + st.f((i * 360) / n) + ')', () => {
          if (guard) {
            path('M-7-16Q-32-29-32-73Q-11-86 9-81Q-7-53 8-17Z', q.jade, ink, 3.2);
            flat('M-29-70Q-21-72-13-73Q-20-54-9-27Q-30-46-29-70', q.mint);
          } else {
            path('M-6-12Q-29-48-24-76Q-9-83 4-81Q-4-47 11-14Z', q.shadow, ink, 3.2);
            flat('M-21-74Q-11-60 1-22Q-15-51-21-74', q.steel);
          }
        });
      if (guard) disc(0, 0, 60, blank, q.rubber, 3.5);
      disc(0, 0, 22, q.rubber, ink, 5);
      disc(0, 0, 11, q.mint, ink, 3);
    });
  }
  return { tube, bar, monitor, fan };
}

function rower(st) {
  const { isKou: K, pen, at, group, disc, ink, path } = st;
  const { shade, flick } = props(st);
  const { tube, bar, monitor, fan } = hardware(st);
  const b = actor(st, {
    top: [173, 292],
    lean: -13,
    spread: 0.49,
    hipSpread: 0.56,
    angle: 4,
    headAt: K ? [161, 164] : [181, 148],
    face: { turn: K ? 'chase' : 'turn', look: 7, wide: K ? 0.92 : 0.98, lever: 7 },
  });
  const dx = K ? 0 : -49;
  shade(451 + dx / 2, 664, 389 + dx / 2, 17);
  tube('M91 648L72 575', 31);
  bar(98, 649, 127);
  tube('M41 584H' + (696 + dx), 35);
  pen('M43 574H' + (654 + dx), q.bright, 7);
  group('drive', at(dx, 0), () => {
    tube('M662 649L555 492L745 542L788 651', 29);
    bar(722, 650, 212);
    tube('M732 423L685 277L596 249', 19);
    monitor(613, 253, 15);
    fan(737, 498, 119);
    tube('M500 581L573 428', 36);
  });
  group('slide', at(228, 537), () => {
    path('M-79-19Q-102-18-96 2L-88 14H79Q94 12 99 0Q103-14 83-17Z', q.rubber);
    pen('M-79-7H71', q.shadow, 6);
    for (const x of [-56, 54]) disc(x, 22, 17, q.shadow);
  });
  const front = K ? [374, 342] : [358, 340],
    other = K ? [430, 261] : [416, 257];
  b.leg(b.hipF, K ? [440, 441] : [410, 437], [555 + dx, 511, -65, 1], { back: true });
  b.arm(b.far, K ? [309, 295] : [304, 289], other, { back: true, hideHand: true });
  b.chest();
  b.leg(b.hipN, K ? [346, 477] : [320, 484], [511 + dx, 537, -65, 1]);
  pen('M' + (483 + dx) + ' 471l44 22', q.pine, 22);
  pen('M' + (483 + dx) + ' 468l44 22', q.mint, 7);
  b.head();
  pen('M' + (K ? 402 : 386) + ' 301L' + (719 + dx) + ' 383', ink, 12);
  pen(K ? 'M340 390L463 212' : 'M326 389L450 209', ink, 24);
  b.hand(other, -95, { flip: -1, scale: 0.94 });
  b.arm(b.near, K ? [239, 344] : [236, 344], front);
  flick('M-1 435L56 419Q77 423 59 435Z');
  flick('M-10 476L54 458Q75 462 57 474Z', true);
}

function ski(st) {
  const { isKou: K, pen, path, at, group, ink, disc } = st;
  const { shade, flick } = props(st);
  const { tube, bar, monitor, fan } = hardware(st);
  const b = actor(st, {
    top: [326, 311],
    lean: 44,
    spread: 0.64,
    hipSpread: 0.93,
    angle: K ? 29 : 25,
    headAt: K ? [391, 191] : [383, 173],
    face: { wide: K ? 0.874 : 0.91, look: 10, lever: -26 },
  });
  const y = K ? 711 : 652;
  shade(474, y + 18, 434, 15);
  bar(449, y + 12, 848);
  path('M700 ' + (y - 7) + 'L809 31H853L863 ' + (y + 2) + 'Z', q.steel, ink, 10);
  tube('M832 22L845 ' + y, 23);
  pen('M823 59L759 ' + (y - 52), q.bright, 9);
  tube('M768-43L835 36L922-29M768-43L922-29', 28);
  const front = K ? [446, 517] : [431, 503],
    other = K ? [602, 430] : [587, 415];
  for (const [x, t, [u, v]] of [
    [768, -43, front],
    [922, -29, other],
  ]) {
    pen('M' + x + ' ' + t + 'L' + u + ' ' + v, ink, 11);
    disc(x, t, 36, q.shadow, ink, 9);
    disc(x, t, 17, q.mint);
    group('handle', at(u, v, 32), () => {
      pen('M0 -56V46', ink, 24);
      pen('M0 -50V45', q.jade, 10);
      pen('M-17 45H16', ink, 18);
    });
  }
  fan(760, y - 127, 130);
  monitor(820, 307, 6);
  b.leg(b.hipF, K ? [330, 573] : [293, 556], [K ? 302 : 280, y - 3, 0], { back: true });
  b.leg(b.hipN, K ? [184, 542] : [167, 516], [K ? 98 : 112, y, 0]);
  b.arm(b.far, K ? [482, 399] : [477, 377], other, { back: true, flip: -1 });
  pen('M768-43L' + front[0] + ' ' + front[1], ink, 11);
  disc(768, -43, 17, q.mint);
  b.chest();
  b.head();
  b.arm(b.near, K ? [311, 442] : [305, 422], front);
  flick('M542 536Q526 588 449 618Q493 576 525 527Q544 513 542 536');
  flick('M575 552Q557 597 497 628Q535 595 557 549Q575 537 575 552', true);
}

export const ergs = { rower: rower, 'ski-erg': ski };
export { hardware };
