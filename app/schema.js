import { cardioTypes, cardioMetrics, maxDuration } from './cardio-model.js';
import { freeWeightTypes, parts, version } from './model.js';

const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,160}$' };
const text = { type: 'string', pattern: '\\S' };
const optional = { type: ['string', 'null'] };
const photo = {
  type: ['string', 'null'],
  pattern: '^media/[A-Za-z0-9_-]{1,160}\\.(jpg|png|webp)$',
};
const table = (required, properties, extra) => ({
  type: 'array',
  items: { type: 'object', required, properties, ...extra },
});
export const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Repfolio catalog v' + version,
  type: 'object',
  required: ['version', 'equipment', 'actions', 'gyms', 'gym_equipment'],
  properties: {
    version: { const: version },
    cardio: table(['id', 'type', 'date', 'created_at', 'duration_s'], {
      id, type: { enum: Object.keys(cardioTypes) },
      date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      created_at: { type: 'integer', minimum: 0 },
      duration_s: { type: 'integer', minimum: 1, maximum: maxDuration },
      brand: { ...text, maxLength: 80 }, gym_id: id, gym_name: text,
      ...Object.fromEntries(Object.entries(cardioMetrics).map(([key, m]) => [key, {
        type: m.decimals ? 'number' : 'integer', minimum: m.min ?? (m.negative ? -m.max : 0), maximum: m.max,
      }])),
    }),
    workouts: table(['id', 'name', 'date', 'created_at', 'gym_id', 'gym_name', 'elapsed_ms', 'running_since', 'actions'], {
      id, name: text, date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      created_at: { type: 'integer', minimum: 0 }, gym_id: { anyOf: [id, { type: 'null' }] },
      gym_name: { type: 'string' }, elapsed_ms: { type: 'integer', minimum: 0 },
      running_since: { type: ['integer', 'null'], minimum: 0 },
      actions: table(['id', 'equipment_id', 'action_id', 'cable_definition_id', 'name', 'use', 'image', 'unit', 'sets'], {
        id,
        equipment_id: { anyOf: [id, { type: 'null' }] },
        action_id: { anyOf: [id, { type: 'null' }] },
        cable_definition_id: { anyOf: [id, { type: 'null' }] },
        name: text, use: { type: 'string' }, image: photo,
        unit: { enum: ['kg', 'lb'] },
        sets: table(['id', 'weight', 'reps', 'unit', 'warmup', 'done'], {
          id, weight: { type: ['number', 'null'], minimum: 0, maximum: 99999 },
          reps: { type: ['integer', 'null'], minimum: 1, maximum: 9999 },
          unit: { enum: ['kg', 'lb'] }, warmup: { type: 'boolean' }, done: { type: 'boolean' },
        }),
      }),
    }),
    equipment: table(['id', 'name'], {
      id,
      name: text,
      brand: optional,
      model: optional,
      default_action_id: id,
      cable_station: { type: 'boolean' },
      free_weight: { enum: Object.keys(freeWeightTypes) },
      image: photo,
    }, {
      not: { required: ['cable_station', 'free_weight'], properties: { cable_station: { const: true } } },
    }),
    actions: table(['id', 'muscle_tags'], {
      id,
      equipment_id: { anyOf: [id, { type: 'null' }] },
      name: optional,
      variant: optional,
      archived: { type: 'boolean' },
      notes: optional,
      thumbnail: photo,
      muscle_tags: { type: 'array', minItems: 1, maxItems: 1, items: { enum: Object.keys(parts) } },
    }),
    gyms: table(['id', 'name'], {
      id,
      name: text,
      city: optional,
      cover_image: photo,
      notes: optional,
    }),
    gym_equipment: table(['equipment_id', 'gym_id'], { equipment_id: id, gym_id: id }),
    cable_definitions: table(['id', 'name', 'part'], {
      id, name: { type: 'string', minLength: 1, maxLength: 96 }, part: { enum: Object.keys(parts) },
    }),
    cable_notes: table(['equipment_id', 'definition_id', 'notes'], { equipment_id: id, definition_id: id, notes: text }),
  },
};

export const readme = `Repfolio · 私人完整备份
请仅保存在自己的文件夹。ZIP 使用 STORE 模式，打开 Repfolio 选择「备份与恢复」导入原包。
manifest.json 指定容器版本、UTC 导出时间、数量、完整性、数据版本和文件 SHA-256。
将 data/catalog.json 和 data/ 下四个文件按文件名合并成对象，对照 schema.json 校验。
equipment 为器械，name 必填，brand 和 model 可空。actions 为动作，equipment_id 关联器械，
无器械时用独立的 name。variant 是具体用法，notes 是这个动作自己的原文备注。
default_action_id 是该器械默认用法的动作 ID。旧备份可没有此字段。
free_weight 是普通器械的可选归类：dumbbell（哑铃）、barbell（杠铃）、ez_bar（EZ 杆）、
landmine（地雷杆）。省略表示不归类；不用于 Cable Station，也不表示器械品牌或场馆关联。
archived 标记不再使用的器械用法，仍保留其 ID、备注和图片。
muscle_tags 仅一个主力部位。gyms 为健身房，gym_equipment 为健身房与器械的关联。
记录 ID 稳定且在对应表内唯一。image、thumbnail、cover_image 为 media/ 下原图的相对路径。
未设图片时显示占位；旧缩略图随备份保留，但不再显示。其余字段可包含来源资料或附加属性。
cable_station 标识 Cable Station，自动继承应用目录，不存为单独动作，也没有默认用法。
data/catalog.json 可含 cable_definitions（自建共享用法）和 cable_notes（器械 ID + 用法定义 ID 的独立备注）。
内置用法由应用提供，不是用户记录。
data/catalog.json 的 workouts 是私人的训练记录；旧版没有此字段，按无记录处理。
训练日期是本地日历日期（没有时区）；计时保存手动启停；每组原始重量和单位不转换。
历史引用允许库中原器械、用法或场馆已删除，名称及图片作为快照保留。
data/catalog.json 的 cardio 是有氧记录，type 是应用内置项目的稳定标识；
duration_s 按秒保存。可选指标省略时表示未填写；距离 km、坡度 %，楼梯机速度档位是原始机读数，
楼层/步数分别保存，累计爬升 m、平均功率 W、平均心率 bpm，配速和速度不写入备份。
brand 是设备品牌原文，gym_id 和 gym_name 为可选的场馆及名称快照。
训练记录只进入个人完整备份，不能进入初始资源包。包内没有账户凭据。
校验和用于发现损坏，不能证明发送者身份。`;
