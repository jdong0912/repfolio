// Bundled illustration identity is independent of catalog names, IDs and
// HIIT preset membership. Add vetted drawings here; build and offline use
// precisely this allowlist. The hiit-* URL prefix is retained for compatibility.
const registry = [
  ['rower', '划船机'],
  ['ski-erg', '滑雪机'],
  ['bike', '单车'],
  ['assault-bike', 'Assault Bike'],
  ['sprint', '冲刺'],
  ['kettlebell-swing', '壶铃摇摆'],
  ['burpee-broad-jump', 'Burpee 跳远'],
  ['ladder-drill', 'Ladder Drill'],
  ['wall-ball', '药球投掷'],
  ['single-arm-kettlebell-sit-up', '壶铃单手仰卧起坐'],
  ['kettlebell-plank-pull-through', '壶铃 Plank Pull-through'],
  ['kettlebell-russian-twist', '壶铃俄罗斯转体'],
  ['skater-jump', 'Skater Jump'],
  ['farmers-walk', '农夫行走'],
  ['box-jump', 'Box Jump'],
  ['weighted-lunge', '负重箭步蹲'],
  ['medicine-ball-slam', '药球砸地'],
];

export const illustrations = Object.freeze(registry.map(([key, name]) =>
  Object.freeze({ key, name, src: `/hiit-${key}.svg` })
));
const byKey = new Map(illustrations.map(art => [art.key, art]));
export const illustrationSource = key => typeof key === 'string' ? byKey.get(key)?.src ?? null : null;

// Opaque unknown keys can survive backups and unrelated edits. Neither an
// unknown key nor a name can become an arbitrary image URL.
export const boundIllustration = (row, fallbackKey) =>
  illustrationSource(row?.illustration_key) ?? illustrationSource(fallbackKey);

// Only explicit user edits create/clear a binding. An old/future extension
// stays intact on unrelated edits. Never infer a binding from names.
export function applyIllustrationBinding(row, key) {
  if (key === undefined) return row;
  if (key === null) delete row.illustration_key;
  else {
    if (!illustrationSource(key)) throw new Error('内置插画不存在');
    row.illustration_key = key;
  }
  return row;
}
