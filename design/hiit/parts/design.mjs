// Measured in the same scene units as the Repfolio HIIT drawing modules.
// Reuse the production vocabulary, including the thicker small-scale ink.
import { studio } from '../../../scripts/hiit/characters.mjs';
import { actor } from '../../../scripts/hiit/actor.mjs';
import { props } from '../../../scripts/hiit/props.mjs';
import { draw } from '../../../scripts/hiit/library.mjs';
import { framing } from '../../../scripts/hiit/framing.mjs';
import assert from 'node:assert/strict';
const clean = (x) => Number(x.toFixed(2));
const anchor = (name, x, y) => [name, clean(x), clean(y)];
// Read just a named group from the deterministic one-element-per-line SVG
// grammar. Preserve nested transforms. The surrounding scene can change freely.
function groupBody(raw, name) {
  const lines = raw.trim().split('\n');
  const i = lines.findIndex((q) => q.trim().startsWith('<g id="' + name + '"'));
  assert(i >= 0, name);
  const indent = lines[i].indexOf('<g');
  const j = lines.indexOf(' '.repeat(indent) + '</g>', i + 1);
  assert(j > i, name);
  return lines
    .slice(i + 1, j)
    .map((line) => line.slice(indent + 2))
    .join('\n');
}
function partBody(st) {
  return st
    .svg(1, 1)
    .trim()
    .split('\n')
    .slice(1, -1)
    .map((x) => x.slice(2))
    .join('\n');
}
function assembled(id, w, h, dx, dy, raw) {
  const lines = raw.replaceAll(/ id="([^"]+)"/g, (_, n) => ' id="' + id + '-' + n + '"').split('\n');
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" stroke-linejoin="round" stroke-linecap="round">',
    '  <g id="' + id + '" transform="translate(' + dx + ' ' + dy + ')">',
    ...lines.map((x) => '    ' + x),
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}
export function build() {
  const assets = [];
  let owner = 'kou';
  const add = (group, id, title, box, points, note, paint) => {
    const [w, h, x = 0, y = 0] = box;
    const st = studio(owner === 'common' ? 'kou' : owner);
    const text = typeof paint === 'function' ? (paint(st), partBody(st)) : paint;
    const slug = owner + '-' + id;
    const svg = assembled(slug, w, h, x, y, text);
    const sockets = points.map(([m, i, j]) => anchor(m, i + x, j + y));
    assert(sockets.length);
    for (const [m, i, j] of sockets) assert(i >= 0 && i <= w && j >= 0 && j <= h, slug + ' ' + m);
    assert(!/NaN|undefined|Infinity|<image|<script|href=|url\(/i.test(svg));
    assert(!assets.some((a) => a.slug === slug));
    assets.push({ owner, group, slug, title, width: w, height: h, sockets, note, svg });
  };
  for (const c of ['kou', 'dang']) {
    owner = c;
    const K = owner === 'kou';
    const faces = [
      [
        'front',
        '正脸',
        0,
        { turn: 'front' },
        K ? '双铰链同高，提手向后折。' : '脸收在帽檐下。两只眼睛之间留白。',
      ],
      [
        'turn',
        '微侧',
        0,
        { turn: 'turn' },
        K ? '用外侧圆铰链带出转向。' : '用帽壁和面板两侧的宽度差带出转向。',
      ],
      [
        'profile',
        '侧脸',
        0,
        { turn: 'profile' },
        K ? '保留单眼、弧形嘴角和近侧圆铰链。' : '帽檐在前，眼睛靠近前缘。',
      ],
      [
        'back',
        '背面',
        0,
        { turn: 'back' },
        K ? '检修盖和折回的提手一起交代背面。' : '用帽檐下的暗面提示转身。',
      ],
      [
        'lift',
        '向上看',
        -21,
        {
          turn: K ? 'chase' : 'turn',
          look: 9,
          wide: K ? 0.848 : 0.94,
          lever: 10,
          mood: K ? 'wonder' : 'salute',
        },
        '药球投掷的仰头角度。接到身体上时不要再叠加同一角度。',
      ],
      [
        'smile',
        '笑起来',
        K ? -8 : 6,
        { look: 6, lever: -16, mood: 'smile' },
        K ? '闭眼时两道弧仍要分开，小嘴保留。' : '闭眼时两道弧仍要分开。继续留白，不加嘴。',
      ],
      [
        'lean',
        '看向下方',
        17,
        { look: 7, lever: 13, mood: K ? 'listen' : 'shy' },
        '头朝手的位置轻轻偏转，适合低位支撑或落地。',
      ],
      [
        'check',
        K ? '咦？' : '听令',
        -9,
        { look: 3, lever: -6, mood: K ? 'wonder' : 'salute' },
        K ? '小圆口配合轻微歪头。' : '用拨片的角度呼应头部的转动。',
      ],
    ];
    for (const [key, name, a, info, note] of faces)
      add(
        'head',
        'face-' + key,
        name,
        K ? [452, 348, 226, 190] : [432, 408, 216, 244],
        [['头部转轴', 0, 0]],
        note,
        (st) => st.face([0, 0], a, info),
      );
    for (const [view, name, amount] of [
      ['front', '正面', 1],
      ['turn', '微侧', 0.81],
      ['profile', '侧面', 0.25],
      ['back', '背面', 1],
    ]) {
      const w = studio(c);
      const body = actor(w, { top: [0, 0], view, spread: amount, hipSpread: amount });
      const sockets = [
        ['颈根', 0, 0],
        ['近肩', ...body.near],
        ['远肩', ...body.far],
        ['近髋', ...body.hipN],
        ['远髋', ...body.hipF],
      ];
      add(
        'body',
        'torso-' + view,
        name + '机身',
        [284, 288, 142, 27],
        sockets,
        '以领口中心为原点。图中示例的肩、髋投影系数为 ' + amount + '，转体时可单独改变。',
        (st) => st.torso(0, 0, 0, view),
      );
    }
    const st = studio(c);
    actor(st, { top: [0, 0] }).chest();
    add(
      'body',
      'neck',
      K ? '短轴颈' : '风箱颈',
      [128, 134, 64, 108],
      [
        ['领口', 0, 0],
        ['上端', 3, -86],
      ],
      '先覆盖机身上缘，再让头壳遮住上端。',
      groupBody(st.svg(1, 1), 'neck-joint'),
    );
    const upper = K ? 134 : 112,
      lower = K ? 119 : 102;
    add(
      'arm',
      'upper-arm',
      '上臂与肩轴',
      [112, upper + 72, 56, 47],
      [
        ['肩轴', 0, 0],
        ['肘轴', 0, upper],
      ],
      '圆肩轴的中心压在机身外轮廓内。用肘轴连接前臂。',
      (st) => {
        st.disc(0, 0, K ? 35 : 29, st.putty);
        st.disc(0, 0, K ? 26 : 20, K ? st.puttyLo : st.joint);
        if (K) st.tube([0, 0], [0, upper], 1, 'plain', st.p.main, st.p.dark, st.p.light);
        else st.tube([0, 0], [0, upper], 0.95);
      },
    );
    add(
      'arm',
      'forearm',
      '前臂套筒',
      [108, lower + 66, 54, 28],
      [
        ['肘轴', 0, 0],
        ['腕口', 0, lower],
      ],
      '腕口和手套相叠。握持中心在腕口前约 24 个单位。',
      (st) => st.forearm([0, 0], [0, lower], 1.04, st.p, K ? 'socket' : 'bell'),
    );
    const poses = [
      ['grip', '握柄', '手心', '器械的握柄先穿过手心，最后盖上手套。'],
      ['fist', '握拳', '拳心', '用于摆臂时的松拳。手指朝运动方向的内侧。'],
      ['open', '开掌', '掌心', '掌根遮住腕口，拇指指向内侧。'],
      ['reach', '前伸', '掌心', '张开指端，适合球刚刚离手的一刻。'],
      ['flat', '撑地', '手心', '掌底横向贴地。注意掌心与接触面之间还有手套厚度。'],
    ];
    for (const [type, name, l, note] of poses) {
      const grip = [
        [l, 0, 0],
        ['腕口', 0, type === 'open' ? -38 : type === 'flat' ? -32 : -24],
      ];
      if (type === 'flat') grip.push(['接触线', 0, K ? 16 : 15]);
      add('hand', 'hand-' + type, name, [170, 162, 80, 74], grip, note, (st) =>
        actor(st, { top: [0, 0] }).hand([0, 0], 0, { type }),
      );
    }
    const thigh = K ? 133 : 98,
      shin = K ? 117 : 86;
    add(
      'leg',
      'thigh',
      '大腿套筒',
      [104, thigh + 58, 52, 28],
      [
        ['髋轴', 0, 0],
        ['膝轴', 0, thigh],
      ],
      '上端靠近壳体，下端接膝轴。后侧腿可以缩窄和压暗。',
      (st) => st.tube([0, 0], [0, thigh], 1, 'thigh'),
    );
    add(
      'leg',
      'shin',
      '小腿套筒',
      [104, shin + 58, 52, 26],
      [
        ['膝轴', 0, 0],
        ['踝轴', 0, shin],
      ],
      '向靴口一侧轻轻放宽。大幅屈膝时保留一截浅色。',
      (st) => st.tube([0, 0], [0, shin], 1, 'shin'),
    );
    for (const side of [1, -1]) {
      const size = K ? 0.99 : 0.96;
      add(
        'leg',
        'boot-' + (side > 0 ? 'right' : 'left'),
        side > 0 ? '靴尖向右' : '靴尖向左',
        [196, 148, side > 0 ? 84 : 112, 128],
        [
          ['鞋底基准', 0, 0],
          ['踝轴', 0, -(K ? 70 : 56) * size],
        ],
        '先将鞋底对齐支撑面，再围绕鞋底基准调整角度。',
        (st) => st.boot(0, 0, st.p, side, 0, size),
      );
    }
  }
  owner = 'common';
  for (const [key, title, r] of [
    ['hip', '髋轴', 34],
    ['elbow', '肘轴', 23],
    ['knee', '膝轴', 26.5],
  ])
    add(
      'joint',
      key,
      title,
      [108, 108, 54, 54],
      [['中心', 0, 0]],
      '两段套筒共享同一个轴心。必要时调整关节的前后层级。',
      (st) => st.pin(0, 0, r),
    );
  add(
    'weight',
    'bell',
    '壶铃',
    [232, 282, 116, 37],
    [
      ['握柄中点', 0, 0],
      ['铃底', 0, 223],
    ],
    '单手盖住中心。双手分列中心两侧，留出中间握孔。',
    (st) => props(st).bell(0, 0),
  );
  add(
    'weight',
    'dumbbell',
    '哑铃',
    [284, 148, 142, 74],
    [['握柄中点', 0, 0]],
    '握柄从手套下方穿过，两侧配重片保留完整轮廓。',
    (st) => props(st).dumbbell(0, 0),
  );
  const grab = (key, id) => groupBody(draw('kou', key, framing[key].kou), id);
  add(
    'weight',
    'ball',
    '药球',
    [236, 236, 118, 118],
    [
      ['球心', 0, 0],
      ['落点', 0, 100.5],
    ],
    '抛球和砸地使用同一面板。两道缝线与三划印记一起旋转。',
    grab('wall-ball', 'medicine-ball'),
  );
  add(
    'weight',
    'bar',
    '杠铃',
    [736, 224, 368, 112],
    [
      ['中点', 0, 0],
      ['左握点', -172, 0],
      ['右握点', 172, 0],
    ],
    '杠铃落在肩后，双手握住配重片内侧。示例握距为 344。',
    grab('weighted-lunge', 'barbell'),
  );
  add(
    'field',
    'box',
    '跳箱',
    [486, 336, 23, 20],
    [
      ['上表面', 220, 46],
      ['前棱左端', 1, 61],
      ['前棱右端', 320, 93],
    ],
    '先对齐箱面透视，再放脚。侧面的把孔帮助辨认箱体。',
    grab('box-jump', 'plyo-box'),
  );
  add(
    'field',
    'ladder',
    '软梯',
    [674, 490, 25, -420],
    [
      ['前格', 247, 781],
      ['次格', 384, 675],
    ],
    '缩短远处梯格。保留两处脚下投影，移动脚时同步移动。',
    grab('ladder-drill', 'agility-ladder'),
  );
  add(
    'field',
    'target',
    '高靶',
    [220, 914, 110, 158],
    [
      ['靶心', -18, 0],
      ['底座', 1, 716],
    ],
    '靶心在人物头顶上方，靶架放在球运动方向的远端。',
    grab('wall-ball', 'high-target'),
  );
  add(
    'field',
    'contact',
    '接触阴影',
    [364, 62, 182, 31],
    [['接触中心', 0, 0]],
    '承重处内深外浅。跳起时可去掉深色内层。',
    (st) => props(st).shade(0, 0, 156),
  );
  add(
    'field',
    'sweep',
    '向上动势',
    [236, 224, 23, 190],
    [
      ['起点', 0, 0],
      ['箭尖', 174, -163],
    ],
    '沿真实运动轨迹放置。不要跨过面板、握点或相邻肢段。',
    (st) => props(st).sweep('M0 0Q129-37 174-163', [174, -163], -69),
  );
  return assets;
}
