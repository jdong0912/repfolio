// Two ready positions assembled entirely from the individual SVG parts.
// The layer order is explicit. origin is the index of a socket inside a part.
// All positions are expressed in unscaled HIIT drawing units.
import assert from 'node:assert/strict';
const tidy = (n) => Number(n.toFixed(5));
const move = ([x, y], [u, v]) => [x + u, y + v];
const sub = ([x, y], [u, v]) => [x - u, y - v];
const rotate = ([x, y], a) => {
  const t = (a * Math.PI) / 180;
  return [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
};
const angle = ([x, y], [u, v]) => (Math.atan2(x - u, v - y) * 180) / Math.PI;
const gap = (a, b) => Math.hypot(...sub(a, b));
export function assemble(assets, owner, exploded = false) {
  const K = owner === 'kou';
  const library = new Map(
    assets
      .filter((q) => q.owner === owner || q.owner === 'common')
      .map((q) => [q.slug.split('-').slice(1).join('-'), q]),
  );
  const parts = [],
    sources = [],
    links = [];
  const id = 'kit-' + owner + '-' + (exploded ? 'study' : 'ready');
  function place(label, k, origin, target, a = 0, w = 1, h = w, shift = [0, 0]) {
    const item = library.get(k);
    assert(item, k);
    const key = id + '-' + label;
    const [x, y] = item.sockets[origin].slice(1);
    const explodeBy = exploded ? move(shift, [180, 180]) : [0, 0];
    const [X, Y] = move(target, explodeBy);
    const matrix =
      'translate(' +
      tidy(X) +
      ' ' +
      tidy(Y) +
      ') rotate(' +
      tidy(a) +
      ') scale(' +
      tidy(w) +
      ' ' +
      tidy(h) +
      ') translate(' +
      -x +
      ' ' +
      -y +
      ')';
    const body = item.svg
      .trim()
      .split('\n')
      .slice(1, -1)
      .map((l) => '  ' + l.replaceAll('id="', 'id="' + key + '-'))
      .join('\n');
    const sockets = item.sockets.map(([tag, i, j]) => move(target, rotate([(i - x) * w, (j - y) * h], a)));
    const positions = sockets.map((p) => move(p, explodeBy).map(tidy));
    const record = { id: label, slug: item.slug, matrix, origin, sockets: positions };
    sources.push('  <g id="' + key + '" transform="' + matrix + '">\n' + body + '\n  </g>');
    parts.push(record);
    return sockets;
  }
  function segment(label, k, from, to, nudge) {
    const item = library.get(k);
    const [a, b] = item.sockets.slice(0, 2).map((v) => v.slice(1));
    return place(label, k, 0, from, angle(from, to) - angle(a, b), 1, gap(from, to) / gap(a, b), nudge);
  }
  function connect(i, p, j, q) {
    const P = parts.find((t) => t.id === i).sockets[p],
      Q = parts.find((t) => t.id === j).sockets[q];
    const delta = gap(P, Q);
    links.push({ from: [i, p], to: [j, q], gap: tidy(delta) });
    if (!exploded) assert(delta < 0.001, i + ' -> ' + j);
  }
  const top = K ? [522, 349] : [520, 421];
  const torso = library.get('torso-turn');
  const at = (i) => move(top, sub(torso.sockets[i].slice(1), torso.sockets[0].slice(1)));
  const base = K ? 846 : 843;
  place('floor', 'contact', 0, [543, base + 1], 0, 1.08, 1, [0, 480]);
  function leg(near, knee, sole, side) {
    const name = near ? 'near' : 'far';
    const origin = at(near ? 3 : 4);
    const f = near ? -1 : 1;
    const foot = library.get('boot-' + side);
    const ankle = move(sole, sub(foot.sockets[1].slice(1), foot.sockets[0].slice(1)));
    place(name + '-hip', 'hip', 0, origin, 0, 1, 1, [f * 24, 107]);
    segment(name + '-thigh', 'thigh', origin, knee, [f * 45, 190]);
    segment(name + '-shin', 'shin', knee, ankle, [f * 84, 337]);
    place(name + '-knee', 'knee', 0, knee, 0, 1, 1, [f * 61, 267]);
    place(name + '-boot', 'boot-' + side, 0, sole, 0, 1, 1, [f * 106, 405]);
  }
  function arm(near, elbow, cuff) {
    const name = near ? 'near' : 'far';
    const type = near ? 'grip' : 'open';
    const phi = angle(elbow, cuff);
    const g = move(cuff, rotate([0, near ? 24 : 38], phi));
    segment(name + '-upper', 'upper-arm', at(near ? 1 : 2), elbow, near ? [-132, -50] : [100, -36]);
    place(name + '-elbow', 'elbow', 0, elbow, 0, 1, 1, near ? [-186, 10] : [177, -6]);
    segment(name + '-fore', 'forearm', elbow, cuff, near ? [-243, 65] : [261, -10]);
    if (near) place('held', 'bell', 0, g, 0, 0.84, 0.84, [-313, 215]);
    place(name + '-hand', 'hand-' + type, 0, g, phi, 1, 1, near ? [-286, 120] : [290, -90]);
  }
  arm(false, K ? [713, 444] : [690, 495], K ? [750, 332] : [730, 401]);
  leg(false, K ? [610, 664] : [604, 699], K ? [649, base] : [638, base], 'right');
  leg(true, K ? [462, 675] : [458, 713], K ? [453, base] : [452, base], 'left');
  place('chest', 'torso-turn', 0, top);
  place('collar', 'neck', 0, top, 0, 1, 1, [0, -64]);
  arm(true, K ? [360, 492] : [373, 529], K ? [289, 587] : [301, 602]);
  place('head', K ? 'face-turn' : 'face-smile', 0, K ? [527, 231] : [516, 277], K ? -8 : 2, 1, 1, [
    0,
    K ? -184 : -177,
  ]);
  for (const n of ['far', 'near']) {
    const a = n === 'near' ? 1 : 2;
    connect('chest', a, n + '-upper', 0);
    connect(n + '-upper', 1, n + '-elbow', 0);
    connect(n + '-elbow', 0, n + '-fore', 0);
    connect(n + '-fore', 1, n + '-hand', 1);
    connect('chest', a + 2, n + '-hip', 0);
    connect(n + '-hip', 0, n + '-thigh', 0);
    connect(n + '-thigh', 1, n + '-knee', 0);
    connect(n + '-knee', 0, n + '-shin', 0);
    connect(n + '-shin', 1, n + '-boot', 1);
  }
  connect('near-hand', 0, 'held', 0);
  connect('collar', 0, 'chest', 0);
  const width = exploded ? 1360 : 1000,
    height = exploded ? 1560 : 1000;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '" stroke-linejoin="round" stroke-linecap="round">\n' +
    sources.join('\n') +
    '\n</svg>\n';
  return { owner, id, exploded, width, height, parts, links, svg };
}
