// Bundled illustration identity is independent of catalog names, IDs and
// HIIT preset membership. Add vetted drawings here; build and offline use
// precisely this allowlist. The hiit-* URL prefix is retained for compatibility.
// These drawings have a single master, used in every build. They do not
// create exercises or associate an illustration with an existing action.
const kouOnly = [
  ['dumbbell-bench-press', '哑铃平板卧推'],
  ['dumbbell-incline-press', '哑铃上斜卧推'],
  ['dumbbell-low-incline-press', '哑铃上斜卧推·15°'],
  ['dumbbell-neutral-bench-press', '哑铃对握卧推'],
  ['dumbbell-shoulder-press', '哑铃推肩'],
  ['dumbbell-neutral-shoulder-press', '哑铃对握推肩'],
  ['dumbbell-lateral-raise', '哑铃侧平举'],
  ['dumbbell-front-raise', '哑铃前平举'],
  ['dumbbell-alternating-curl', '哑铃交替弯举'],
  ['dumbbell-alternating-hammer-curl', '哑铃交替锤式弯举'],
  ['dumbbell-hammer-curl', '哑铃锤式弯举'],
  ['dumbbell-single-arm-triceps-extension', '哑铃单臂过头臂屈伸'],
  ['dumbbell-bulgarian-split-squat', '哑铃保加利亚分腿蹲'],
  ['barbell-bench-press', '杠铃卧推'],
  ['barbell-curl', '杠铃弯举'],
  ['ez-bar-curl', 'EZ 杆二头弯举'],
  ['barbell-squat', '杠铃深蹲'],
  ['barbell-lunge', '杠铃箭步蹲'],
  ['push-up', '俯卧撑'],
  ['back-extension', '山羊挺身'],
  ['hanging-leg-raise', '悬垂举腿'],
  ['sandbag-lunge', '沙包负重箭步蹲'],
  ['hex-bar-deadlift', '六角杠硬拉'],
  ['dumbbell-flat-fly', '平板哑铃飞鸟'],
  ['dumbbell-incline-fly', '上斜哑铃飞鸟'],
  ['dumbbell-single-arm-row', '单臂哑铃划船'],
  ['dumbbell-incline-row', '双臂上斜哑铃划船'],
  ['barbell-overhand-row', '俯身正手杠铃划船'],
  ['smith-seated-shoulder-press', '史密斯坐姿推肩'],
  ['smith-bench-press', '史密斯平板卧推'],
  ['smith-incline-press', '史密斯上斜卧推'],
  ['smith-low-incline-press', '史密斯上斜卧推·15°'],
  ['smith-bent-over-row', '史密斯俯身划船'],
  ['smith-squat', '史密斯杠铃深蹲'],
];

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
  ...kouOnly.map(([key, name]) => [key, name, 'kou']),
];

export const illustrations = Object.freeze(registry.map(([key, name, character]) =>
  Object.freeze({ key, name, character, src: `/hiit-${key}.svg` })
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
