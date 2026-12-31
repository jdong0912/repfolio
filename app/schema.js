import { timedPlanKinds, planParts, planSelectionKey, planPinKey } from './plan-model.js';
import { genericCableStation } from './cable-catalog.js';
import { cardioTypes, cardioMetrics, cardioZoneFields, maxDuration } from './cardio-model.js';
import { historicalOrphanKind } from './workout-model.js';
import { equipmentTypes, standaloneTypes, parts, version } from './model.js';

const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,160}$' };
const text = { type: 'string', pattern: '\\S' };
const optional = { type: ['string', 'null'] };
const photo = {
  type: ['string', 'null'],
  pattern: '^media/[A-Za-z0-9_-]{1,160}\\.(jpg|png|webp)$',
};
// Forward extensions are retained even if this reader cannot display them.
// UI writes are restricted to vetted string keys in the bundled registry.
const illustrationBinding = { description: 'Optional registered illustration key; missing means default; unknown values are retained and displayed using the default. Personal image takes priority.' };
const table = (required, properties, extra) => ({
  type: 'array',
  items: { type: 'object', required, properties, ...extra },
});
const workoutSets = table(['id', 'weight', 'reps', 'unit', 'warmup', 'done'], {
  id, weight: { type: ['number', 'null'], minimum: 0, maximum: 99999 },
  reps: { type: ['integer', 'null'], minimum: 1, maximum: 9999 },
  unit: { enum: ['kg', 'lb'] }, warmup: { type: 'boolean' }, done: { type: 'boolean' },
});
const catalogWorkoutEntries = table(['id', 'equipment_id', 'action_id', 'cable_definition_id', 'type', 'name', 'use', 'image', 'unit', 'sets'], {
  id, kind: false, source_label: false,
  equipment_id: { anyOf: [id, { type: 'null' }] },
  action_id: { anyOf: [id, { type: 'null' }] },
  cable_definition_id: { anyOf: [id, { type: 'null' }] }, type: { enum: [...equipmentTypes, ...standaloneTypes] },
  name: text, use: { type: 'string' }, image: photo, illustration_key: illustrationBinding,
  unit: { enum: ['kg', 'lb'] },
  sets: workoutSets,
});
const historyOnlyEntries = table(['kind', 'id', 'name', 'source_label', 'sets'], {
  kind: { const: historicalOrphanKind }, id,
  name: { ...text, maxLength: 720 }, source_label: { ...text, maxLength: 720 },
  sets: workoutSets,
}, { additionalProperties: false });

const planName = { ...text, maxLength:160 };
const amount = minimum => ({ type:'integer', minimum, maximum:9999 });
const directions = { ...table(['id','name','part'], { id, name:planName, part:{ enum:Object.keys(planParts) } }), minItems:1 };
const planItems = { type:'array', items:{ oneOf:[
  { type:'object', required:['id','name','kind','minutes'], properties:{ id,name:planName,kind:{enum:Object.keys(timedPlanKinds)},minutes:amount(1),directions:false,warmup_sets:false,work_sets:false } },
  { type:'object', required:['id','kind','warmup_sets','work_sets','directions'], properties:{ id,kind:{const:'strength'},minutes:false,warmup_sets:amount(0),work_sets:amount(0),directions } },
] } };

// An action target can become stale; IDs and snapshots remain recoverable.
const nullableId = { anyOf:[id,{type:'null'}] };
const nullId = {type:'null'};
const venueCandidates = {...table(['id','equipment_id','action_id','cable_definition_id','type','name','use'], {
  id, equipment_id:nullableId, action_id:nullableId, cable_definition_id:nullableId,
  type:{ enum:[...equipmentTypes,...standaloneTypes] }, name:text, use:{type:'string'},
}, { oneOf:[
  {properties:{type:{const:'equipment'},equipment_id:id,action_id:id,cable_definition_id:nullId}},
  {properties:{type:{const:'cable'},equipment_id:id,action_id:nullId,cable_definition_id:id}},
  {properties:{type:{enum:standaloneTypes},equipment_id:nullId,action_id:id,cable_definition_id:nullId}},
] }),minItems:1};
const venueItems = table(['id','warmup_sets','work_sets','candidates'], {
  id,warmup_sets:amount(0),work_sets:amount(0),candidates:venueCandidates,
});
const venuePlans = table(['id','name','gym_id','gym_name','items'], {
  id,name:planName,gym_id:nullableId,gym_name:{type:'string'},items:venueItems,
}, {if:{properties:{gym_id:nullId}},then:{properties:{gym_name:{const:''}}},else:{properties:{gym_name:text}}});

const seconds = minimum => ({ type:'integer', minimum, maximum:3600 });
const nullableSeconds = minimum => ({ type:['integer','null'], minimum, maximum:3600 });
const repeatCount = { type:'integer', minimum:1, maximum:99 };
const wodStages = { ...table(['id','on_s','off_s','exercises'], {
  id, on_s:seconds(1), off_s:seconds(0),
  exercises:{ ...table(['id','exercise_id','name'], { id, exercise_id:id, name:planName }), minItems:1, maxItems:99 },
}, {not:{anyOf:[{required:['repeats']},{required:['work_s']},{required:['rest_s']}]}}), minItems:1, maxItems:99 };
const wods = table(['id','name','stage_rest_s','cycles','cycle_rest_s','stages'], {
  id, name:planName, stage_rest_s:seconds(0),
  cycles:{ ...repeatCount, type:['integer','null'] }, cycle_rest_s:nullableSeconds(0), stages:wodStages,
}, {not:{anyOf:[{required:['work_s']},{required:['rest_s']}]}});

export const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Repfolio catalog v' + version,
  type: 'object',
  required: ['version', 'equipment', 'actions', 'gyms', 'gym_equipment'],
  dependencies: { hiit_exercise_preset_revision: ['hiit_exercises'] },
  properties: {
    version: { const: version },
    cardio: table(['id', 'type', 'date', 'created_at', 'duration_s'], {
      id, type: { enum: Object.keys(cardioTypes) },
      date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      created_at: { type: 'integer', minimum: 0 },
      duration_s: { type: 'integer', minimum: 1, maximum: maxDuration },
      brand: { ...text, maxLength: 80 }, gym_id: id, gym_name: text,
      'x-repfolio-hiit-session-v1': { description:'Optional HIIT timer provenance; recognized repfolio/hiit-session@1 includes WOD id/name, completed_cycles, completed_actions, ended complete/manual/limit. Unknown shapes are preserved.' },
      ...Object.fromEntries(Object.entries(cardioMetrics).map(([key, m]) => [key, {
        type: m.decimals ? 'number' : 'integer', minimum: m.min ?? (m.negative ? -m.max : 0), maximum: m.max,
      }])),
    }, { if: { properties: { type: { const: 'hiit' } } },
      else: { properties: Object.fromEntries(cardioZoneFields.map(key => [key, false])) } }),
    [planPinKey]: { description:'Optional namespaced pinned-idea preference; missing or stale means no pin.' },
    [planSelectionKey]: { description:'Optional namespaced current-idea preference; unknown extension shapes are preserved.' },
    moments: { ...table(['id','date','gym_id','gym_name','city','items'], {
      id, date: {type:'string', pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},
      gym_id: {anyOf:[id,{type:'null'}]}, gym_name:{type:'string'},city:{type:'string'},
      items: {...table(['path','thumb','width','height'], {
        path:{type:'string',pattern:'^moments/[A-Za-z0-9_-]{1,160}\\.(jpg|png|webp|heic|heif|avif|mp4|mov|webm)$'},
        thumb:{type:'string',pattern:'^moments/[A-Za-z0-9_-]{1,160}\\.jpg$'},
        width:{type:'integer',minimum:1},height:{type:'integer',minimum:1},
      }),minItems:1},
    }),minItems:1},
    hiit_exercise_preset_revision: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    hiit_exercises: table(['id', 'name', 'icon_key', 'image'], {
      id, name: { ...text, maxLength: 160 }, icon_key: id, image: photo, illustration_key: illustrationBinding,
    }),
    hiit_wods: wods,
    calendar_plans: table(['date','theme','gym_id','gym_name'], {
      date:{type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'}, theme:{...text,maxLength:120}, gym_id:nullableId, gym_name:{type:'string'},
    }, {if:{properties:{gym_id:nullId}},then:{properties:{gym_name:{const:''}}},else:{properties:{gym_name:text}}}),
    training_plans: venuePlans,
    training_ideas: table(['id','name','days'], {
      id, name:planName, cycle_days:amount(1), days:table(['id','name','items'], { id,name:planName,items:planItems }),
    }),
    session_day_order: {
      type: 'object',
      propertyNames: { pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', type: 'string', minLength: 10, maxLength: 10 },
      additionalProperties: {
        type: 'array', uniqueItems: true,
        items: { type: 'string', pattern: '^(strength|cardio):[A-Za-z0-9_-]{1,160}(?![\\s\\S])' },
      },
    },
    calendar_color_rules: table(['id', 'pattern', 'color'], { id, pattern: { ...text, maxLength: 120 }, color: text }),
    workouts: table(['id', 'name', 'date', 'created_at', 'gym_id', 'gym_name', 'elapsed_ms', 'running_since', 'actions'], {
      id, name: text, date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      created_at: { type: 'integer', minimum: 0 }, gym_id: { anyOf: [id, { type: 'null' }] },
      gym_name: { type: 'string' }, elapsed_ms: { type: 'integer', minimum: 0 },
      calendar_color: { description: 'Optional strength calendar palette key; unknown values are retained and displayed with default blue.' },
      running_since: { type: ['integer', 'null'], minimum: 0 },
      actions: { type: 'array', items: { oneOf: [catalogWorkoutEntries.items, historyOnlyEntries.items] } },
    }),
    equipment: table(['id', 'name', 'type'], {
      id: { ...id, not: { const: genericCableStation.id } }, name: text, type: { enum: equipmentTypes },
      brand: optional, model: optional, default_action_id: id, image: photo,
      cable_station: false, free_weight: false,
    }, {
      if: { properties: { type: { const: 'equipment' } } },
      then: { required: ['default_action_id'] },
      else: { properties: { default_action_id: false } },
    }),
    actions: table(['id', 'equipment_id', 'muscle_tags'], {
      id, equipment_id: { anyOf: [id, { type: 'null' }] },
      type: { enum: standaloneTypes }, name: text, variant: optional,
      archived: { type: 'boolean' }, notes: optional, image: photo, thumbnail: false,
      muscle_tags: { type: 'array', minItems: 1, maxItems: 1, items: { enum: Object.keys(parts) } },
    }, {
      if: { properties: { equipment_id: { type: 'null' } } },
      then: { required: ['type', 'name'], properties: { variant: false, archived: false, brand: false, model: false, illustration_key: illustrationBinding } },
      else: { properties: { name: false, type: false } },
    }),
    gyms: table(['id', 'name'], {
      id,
      name: text,
      city: optional,
      cover_image: photo,
      notes: optional,
    }),
    gym_order: {
      type: 'object', required: ['version', 'ids'], additionalProperties: false,
      properties: { version: { const: 1 }, ids: { type: 'array', items: id, uniqueItems: true } },
    },
    gym_equipment: table(['equipment_id', 'gym_id'], { equipment_id: id, gym_id: id }),
    cable_definitions: table(['id', 'name', 'part'], {
      id, name: { type: 'string', minLength: 1, maxLength: 96 }, part: { enum: Object.keys(parts) },
    }),
    cable_notes: false,
    cable_station_notes: table(['equipment_id', 'definition_id', 'notes'], {
      equipment_id: { ...id, not: { const: genericCableStation.id } }, definition_id: id, notes: text,
    }),
    cable_metadata: table(['definition_id', 'notes', 'image'], {
      definition_id: id, notes: { type: 'string' }, image: photo,
    }, { additionalProperties: false, anyOf: [
      { properties: { notes: text } }, { properties: { image: { type: 'string' } } },
    ] }),
  },
};

export const readme = `Repfolio · 私人完整备份
请仅保存在自己的文件夹。仅支持当前数据版本。ZIP 使用 STORE 模式，打开 Repfolio 选择「备份与恢复」导入原包。
manifest.json 指定容器版本、UTC 导出时间、数量、完整性、数据版本和文件 SHA-256。
将 data/catalog.json 和 data/ 下四个文件按文件名合并成对象，对照 schema.json 校验。
equipment 仅保存两种实体：type=equipment（器械）或 type=cable（绳索站）。
两者 name 必填，可有 brand、model 和 image。普通器械必须有 default_action_id；
其用法的 equipment_id 指向器械，variant 是变式，不重复存 type 或 name。
Cable Station 不设置默认用法，各站自动继承同一动作目录，不为各站写入普通动作行。
actions 中 equipment_id=null 代表独立动作，必须有 name 和 type；
type 为 dumbbell（哑铃）、barbell（杠铃）、smith（史密斯）或 other（其他），
不记录品牌、型号或变式。所有动作各有一个 muscle_tags 主力部位、可选 notes 和独立的 image。
archived 仅用于停用的器械用法，仍保留 ID 和备注。
gyms 为健身房，gym_equipment 关联健身房与动作库器械（含内置 Generic Cable Station，ID 为 equipment-cable-station-unbranded），不关联独立动作。内置站不写入 equipment 表，关联仅表示场馆具备通用绳索，不代表同一台实体器械。
data/catalog.json 可含 gym_order（version=1，ids 是个人排序后的场馆 ID）。
未设置时按城市和名称排序；本字段只进入私人完整备份，不进入初始资源包。
记录 ID 稳定且在对应表内唯一。image、cover_image 为 media/ 下原图的相对路径。
独立动作可有 illustration_key，表示显式绑定的内置插画稳定键（不是图片路径）。
个人 image 优先；未设照片时显示已知插画；缺失或未知 illustration_key 时显示原默认图标。
未知值仍原样保留。器械及绳索的原图规则不变；动作和器械图片各自随备份保留。内置插画文件不写入 ZIP。
其余字段可包含来源资料或附加属性。
data/catalog.json 可含 cable_definitions（自建共享用法）和 cable_metadata（按定义 ID 共用的备注与图片）。
可选 cable_station_notes 是私人器械调节备注：由 equipment_id 和 definition_id 共同标识，notes 保存原文。
更名不改变备注归属；删除后保留原始 ID，不按同名器械或动作重新匹配。初始资源包不含此表。
通用绳索站与预置用法均由应用提供，不是用户记录；绳索训练按站点与定义 ID 记录。
data/catalog.json 可含私人 hiit_exercises 数组：id 为独立稳定标识，name 为名称，icon_key 为应用内置图标标识。
image 为可空的 media/ 原图路径；自定义照片优先。
无照片时优先显示已知 illustration_key 的内置插画，次选 icon_key（未知 icon_key 使用默认图标）。
illustration_key 为可选独立绑定，不改变 icon_key、预设 ID 或名称；恢复默认会移除此字段并保留个人照片。
缺失 hiit_exercises 时显示应用当前预置动作，不是私人记录。已有数组但缺失 hiit_exercise_preset_revision（或为 1）时，仅补充第 2 批新增预置动作，不恢复首批被删除的动作，保留同 ID 或规范化同名的私人动作；仅对名称、ID 及 icon_key 均与原 Wall Ball 预设一致的条目将名称改为药球投掷，保留照片及其他字段。
首次 HIIT 编辑时保存目录及 hiit_exercise_preset_revision=2；修订号为 2 或更高的数组（包括空数组）不会重新添加此批预置动作。
私人 HIIT 目录及预设修订号仅进入完整备份，manifest.counts.hiit_exercises 为存储数组长度。与力量动作库无关。
data/catalog.json 可含私人 hiit_wods 数组：每套 WOD 含稳定 id、name、stage_rest_s (0–3600 秒)、cycles (1–99 或 null 手动结束)、cycle_rest_s (0–3600 秒或 null 手动继续) 及有序 stages。
每个 Stage 含稳定 id、on_s（1–3600 整数秒）、off_s（0–3600 整数秒）、有序 exercises（1–99 个，每个实例按顺序执行一次）。每个 WOD 包含 1–99 个 Stage。实验性旧 WOD 格式已经所有者授权停用，不再支持读取；不影响其他 catalog v8 内容与历史无 WOD 的备份。
每个动作实例含独立 id、exercise_id（关联 HIIT 动作稳定 ID）、name 名称快照；实时按 ID 解析名称与插画或图片，失效引用保留快照、不按名称重绑，不保存任何新媒体路径。同一动作可在多个实例出现。
仅在同一 Stage 的连续动作之间应用 off_s；Stage 之间仅应用 stage_rest_s；循环之间仅应用 cycle_rest_s，末次循环结束后无休息。WOD 是方案而非训练记录。
私人 WOD 仅进入完整备份，manifest.counts.hiit_wods 为存储数组长度；旧 v8 写入者可能保留字段而省略该数量。
data/catalog.json 可含 training_plans（独立训练方案，非训练记录或思路）。gym_id=null 且 gym_name='' 表示未指定健身房；非空 gym_id 与名称快照可保留已删除的场馆。
items 为有序训练项，warmup_sets、work_sets 为非负整数，candidates 为非空平级择一候选，共用组数。
候选 action_id、equipment_id、cable_definition_id 区分独立动作、器械用法和具体绳索站用法；name/use 为名称快照，保留已失效引用，不含媒体。
data/catalog.json 的 workouts 是私人的训练记录。
新独立动作快照可有 illustration_key：字符串表示当时的绑定标识，null 表示当时没有绑定。
历史快照缺失此字段时仅可借助相同动作 ID 和类型显示现有插画，不写回历史；原始图片优先，已删动作回退默认。
可选 calendar_color 仅属于该次力量训练：未设置时按 calendar_color_rules 列表自上而下取首个匹配，未匹配时默认蓝；blue 明确指定蓝色；violet、rose、orange、gold、aqua 分别为藤紫、玫瑰粉、杏橙、麦黄、湖青。未知值保留，显示按默认蓝处理。
calendar_color_rules 可选，仅存于完整备份：有序的 {id, pattern, color} 列表。名称忽略首尾空白和大小写，只有 * 表示任意文本（包括空文本），有氧不应用规则。
可选 session_day_order 以本地日期 YYYY-MM-DD 为键，值为有序训练引用数组：strength:<训练 ID> 或 cardio:<有氧 ID>。
两种记录的 ID 空间相互独立。缺失或空排序按默认显示：力量优先，各自按创建时间倒序；未列出的新训练按默认顺序追加。
已删除或换日训练的旧引用不显示，仍可从旧版备份恢复。非空排序仅存于私人完整备份，manifest.counts.session_day_order 表示非空排序日期数。
可选 calendar_plans 保存本地日期 date、训练主题 theme、场馆 ID gym_id 与选定时名称 gym_name；gym_id=null 且 gym_name='' 表示未指定场馆。每日本地日期最多一项，不计为实际训练；日期经过或场馆删除不会移除计划。
可选 training_ideas 存放私人训练思路：可选 cycle_days 为循环天数，未设置时省略，不影响容量。顶层可选 x-repfolio-plan-selection-v1 以 {format:"repfolio/current-training-idea@1",id} 标记当前思路，无有效引用时取第一条；同名扩展值保持不变，必要时为键追加下划线。可选 x-repfolio-plan-pin-v1 以 {format:"repfolio/pinned-training-idea@1",id} 单独记录置顶；缺失或引用失效表示无置顶，同名扩展遵循相同避让规则。days 为可自由命名的训练日，不是日程。items 是有序训练项；力量项整项共享 warmup_sets 和 work_sets，从有序 directions 中选择一个动作（id、name、part），力量项自身不设名称；有氧（cardio）和心肺训练（conditioning）分别记录名称与正整数分钟 minutes，不计入正式组容量。所有层级均保留稳定 ID。
训练日期是本地日历日期（没有时区）；计时保存手动启停；每组原始重量和单位不转换。
历史引用允许库中原器械、用法或场馆已删除，名称及图片作为快照保留。
仅历史用法使用 kind=historical_orphan，保存 id、name、source_label、sets，不含目录 ID；不参与动作历史统计。
data/catalog.json 的 cardio 是有氧记录，type 是应用内置项目的稳定标识；
HIIT Timer 保存普通 type=hiit 记录，可选 x-repfolio-hiit-session-v1={format:"repfolio/hiit-session@1",wod_id,wod_name,completed_cycles,completed_actions,ended}。结束方式为 complete（按计划）、manual（手动）或 limit（达到有氧时长上限），名称与 ID 为计时开始时的快照；不引用媒体。duration_s 是实际确认推进的秒数（向下取整，含实际恢复、不含准备与暂停）；计时草稿不进入备份。
duration_s 按秒保存。可选指标省略时表示未填写；距离 km、坡度 %，楼梯机速度档位是原始机读数，
楼层/步数分别保存，累计爬升 m、平均功率 W、平均心率 bpm，配速和速度不写入备份。
HIIT 可另记 zone5_s、zone4_s、zone3_s（整数秒，可选且允许 0）。未填写省略；各区间为外部设备测量原值，不限定区间阈值，不要求各区间之和与训练时长相同。其他有氧不支持这三项。
brand 是设备品牌原文，gym_id 和 gym_name 为可选的场馆及名称快照。
训练记录只进入个人完整备份，不能进入初始资源包。包内没有账户凭据。
瞬间可选保存在 data/catalog.json 的 moments；moments/ 下为登记时保存的媒体与 JPEG 预览。新添加的大照片可能是最长边 2560 px 的 JPEG 副本，不保留原始元数据或 HDR；其余保留选取文件。导出和恢复不再转码，地点为登记时的场馆快照。仅可包含在私人备份中。
校验和用于发现损坏，不能证明发送者身份。`;
