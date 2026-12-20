import { parts, version } from './model.js';

const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,160}$' };
const text = { type: 'string', pattern: '\\S' };
const optional = { type: ['string', 'null'] };
const photo = {
  type: ['string', 'null'],
  pattern: '^media/[A-Za-z0-9_-]{1,160}\\.(jpg|png|webp)$',
};
const table = (required, properties) => ({
  type: 'array',
  items: { type: 'object', required, properties },
});
export const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Repfolio catalog v' + version,
  type: 'object',
  required: ['version', 'equipment', 'actions', 'gyms', 'gym_equipment'],
  properties: {
    version: { const: version },
    equipment: table(['id', 'name'], {
      id,
      name: text,
      brand: optional,
      model: optional,
      default_action_id: id,
      cable_station: { type: 'boolean' },
      image: photo,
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
archived 标记不再使用的器械用法，仍保留其 ID、备注和图片。
muscle_tags 仅一个主力部位。gyms 为健身房，gym_equipment 为健身房与器械的关联。
记录 ID 稳定且在对应表内唯一。image、thumbnail、cover_image 为 media/ 下原图的相对路径。
未设图片时显示占位；旧缩略图随备份保留，但不再显示。其余字段可包含来源资料或附加属性。
cable_station 标识 Cable Station，自动继承应用目录，不存为单独动作，也没有默认用法。
data/catalog.json 可含 cable_definitions（自建共享用法）和 cable_notes（器械 ID + 用法定义 ID 的独立备注）。
内置用法由应用提供，不是用户记录。
包内没有训练组数、重量、时间单位或账户凭据。校验和用于发现损坏，不能证明发送者身份。`;
