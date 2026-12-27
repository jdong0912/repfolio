// Shared material and movement vocabulary. All coordinates are local to the drawing.
export const colors = {
  rubber: '#414342',
  steel: '#A8B1AE',
  bright: '#D9DFD8',
  shadow: '#697575',
  jade: '#548982',
  mint: '#91B4AA',
  pine: '#345E5A',
  clay: '#B67F54',
  honey: '#D7AC7D',
  tan: '#E2BA90',
  umber: '#865942',
  trail: '#527F82',
  draft: '#8B9E9C',
  ground: '#D3D1CA',
  contact: '#B8B6AF',
};

export function props(st) {
  const { pen, flat, path, oval, group, at, blank, ink } = st;
  const q = colors;
  function shade(x, y, r, h = 13, inner = 0.72) {
    group('ground', at(x, y), () => {
      oval(0, 0, r, h, q.ground, blank);
      if (inner) oval(0, 0, r * inner, h * 0.57, q.contact, blank);
    });
  }
  function flick(d, secondary = false) {
    flat(d, secondary ? q.draft : q.trail);
  }
  function sweep(d, tip, angle, scale = 1) {
    group('direction', '', () => {
      pen(d, q.trail, 13 * scale);
      group('', at(...tip, angle, scale), () => {
        flat('M-41-27Q-54-29-48-17L-38 0L-48 17Q-54 29-41 27L2 6Q14 0 2-6Z', q.trail);
      });
    });
  }
  // (x,y) sits on the middle of the handle, so a bell follows the hands.
  function bell(x, y, angle = 0, scale = 1) {
    group('kettlebell', at(x, y, angle, scale), () => {
      // The opening has to survive a two-handed grip at 48 CSS pixels.
      const handle = 'M-46 108C-53 73-90 38-71 10C-58-10 58-10 71 10C90 38 53 73 46 108';
      pen(handle, ink, 31);
      pen(handle, q.rubber, 15);
      pen('M-72 32Q-79 6-47 3L14 2', q.shadow, 6);
      path('M-46 94C-94 109-113 176-57 216H57C111 179 92 108 46 94Q4 83-46 94Z', q.pine, ink, 8);
      flat('M-74 129Q-53 90-5 96Q52 84 70 138Q85 181 18 198Q-61 210-78 166Q-82 149-74 129Z', q.jade);
      flat('M-70 162Q-72 119-27 106Q-56 126-55 157Z', q.mint);
      pen('M-51 215H51', ink, 17);
      pen('M-44 96Q-4 85 44 96', q.rubber, 13);
      group('cast-mark', at(0, 153, -21), () => pen('M-20 -9V9M0 -17V17M20 -8V10', q.pine, 10));
    });
  }
  function dumbbell(x, y, angle = 0, scale = 1) {
    group('dumbbell', at(x, y, angle, scale), () => {
      pen('M-78 0H78', ink, 28);
      pen('M-78 0H78', q.steel, 15);
      for (const side of [-1, 1])
        group('', at(0, 0, 0, side, 1), () => {
          path('M49-42L58-54H90L103-36V36L90 54H58L49 42Z', q.rubber, ink, 7);
          flat('M55-37L63-49H89L97-37Z', q.shadow);
          flat('M53 35L96 34L89 50H62Z', '#383938');
          pen('M81-49L71-34V34L81 49', ink, 5);
          path('M73-32L84-49H102L114-34V34L102 49H84L73 32Z', q.shadow, ink, 6);
          flat('M77-33L86-46H101L110-33Z', q.steel);
          oval(96, 0, 13, 23, q.rubber, ink, 4);
          oval(99, -1, 6, 13, q.steel, blank);
        });
    });
  }
  return { shade, flick, sweep, bell, dumbbell };
}
