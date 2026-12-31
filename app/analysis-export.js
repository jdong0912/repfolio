import { catalogEquipment, cableDirectory } from './cable-catalog.js';
import { hiitExercises } from './hiit-model.js';
import { hiitSessionMeta } from './hiit-timer-model.js';
import { primaryIdea, pinnedIdea, planParts, timedPlanKinds } from './plan-model.js';
import { cardioMetrics, cardioTypes } from './cardio-model.js';
import { catalogTypes, check, collections, parts, version } from './model.js';
import { orderedSessions, sessionRef } from './day-order.js';

// Explicit field projection: a future unknown extension is not implicitly
// authorized for sharing. Add training fields here with their semantics.
const fields = (row, keys) => Object.fromEntries(keys.split(' ').filter(k =>
  Object.hasOwn(row, k)).map(k => [k, row[k]]));
const rows = (items = [], keys) => items.map(row => fields(row, keys));
const entryKeys = 'id equipment_id action_id cable_definition_id type name use';
const setKeys = 'id weight reps unit warmup done';
const workout = row => ({
  ...fields(row, 'id name date created_at gym_id gym_name elapsed_ms running_since'),
  actions: row.actions.map(action => ({
    ...fields(action, entryKeys + ' kind source_label unit'),
    sets: rows(action.sets, setKeys),
  })),
});
const cardio = row => {
  const meta = hiitSessionMeta(row);
  return {
    ...fields(row, 'id type date created_at duration_s brand gym_id gym_name ' + Object.keys(cardioMetrics).join(' ')),
    ...(meta ? { hiit_session: fields(meta, 'format wod_id wod_name completed_cycles completed_actions ended') } : {}),
  };
};
function sessionOrder(data) {
  const byDate = new Map();
  for (const [records, isCardio] of [[data.workouts, false], [data.cardio, true]]) {
    for (const row of records ?? []) {
      if (!byDate.has(row.date)) byDate.set(row.date, []);
      byDate.get(row.date).push({ id: row.id, date: row.date, created_at: row.created_at, cardio: isCardio });
    }
  }
  return Object.fromEntries([...byDate].sort(([a], [b]) => a.localeCompare(b))
    .map(([date, sessions]) => [date, orderedSessions(sessions, data.session_day_order?.[date]).map(sessionRef)]));
}

export function buildAnalysisExport({data, revision}, now = new Date()) {
  check(data?.version === version && collections.every(k => Array.isArray(data[k])),
    '本机资料版本不兼容，无法导出训练数据');
  return {
    format: 'repfolio/training-analysis@1',
    schema_version: 1,
    exported_at_utc: now.toISOString(),
    source: { data_version: data.version, revision },
    dictionary: {
      purpose: '训练分析专用，非恢复备份；涵盖全部已保存训练、计划和动作资料，不包含媒体资源及瞬间',
      dates: 'date 为训练记录中的本地日历日期 YYYY-MM-DD，不从 UTC 时间重新推断；created_at、running_since 为 Unix 毫秒时间戳',
      identity: '按稳定 ID 关联，不按名称归并。历史 name/use/gym_name 为保存时的名称快照；目录名称、主力部位及备注为当前值，不代表历史值。找不到 ID 表示当前目录无法解析，不应猜测',
      order: 'actions、sets、days、items、directions、candidates、stages、exercises 数组顺序有意义；session_day_order 为当前每日有效显示顺序，strength:ID 与 cardio:ID 分属不同表，跨类型 ID 可能重复',
      strength: 'sets 为原始记录，weight 保留数值及原始 unit（kg/lb）；null 表示未填，0 为实际填写零；done 表示已标记完成，warmup 表示热身组，勿将未完成或热身组默认计入正式训练量。elapsed_ms 为已累积时长，running_since 非 null 表示仍运行；不能把导出前的时间全部视为有效训练',
      calendar_plans: 'planning.calendar_plans 是按本地 date（YYYY-MM-DD）保存的意向，每日最多一项；theme 为自由文本，gym_id 对应 catalog.gyms.id，gym_name 为选定该场馆时的名称快照，删除场馆后仍保留；gym_id=null 且 gym_name 为空字符串表示未指定场馆。与实际训练无自动关联，不能计入训练次数、训练日或完成率',
      plans: 'training_ideas 为训练思路，training_plans 为场馆具体方案。每个场馆训练项的 warmup_sets、work_sets 由所有候选共享（候选为择一执行，并非各做一遍）；timed item.minutes 为分钟；有效当前与置顶思路 ID 为 preferences 中的值',
      cardio: 'duration_s 和各 zone*_s 为秒；缺失的指标表示未记录，而非零。speed_level 为器械档位，不是速度。平均心率和区间时长使用用户记录值，非推算',
      hiit: 'hiit_session 为已保存且可识别的计时器执行摘要，不是逐动作完成记录；当前 WOD 配方可能已修改或删除。cycles=null 表示不预设循环次数；cycle_rest_s=null 表示手动结束循环间休息',
      catalog: '内置 Generic Cable Station 为虚拟站点，不代表一台实体器械。cable_definitions 与 hiit_exercises 为当前有效目录（含内置预置）；绳索共享备注按 definition_id 关联，站点备注按 equipment_id + definition_id 关联。肌群为当前主力部位，不表示所有参与肌肉',
      omissions: '省略图片/视频内容及引用、插画和外观设置、瞬间、未知扩展；备注仍保留原文，可能含私人信息',
      catalog_types: catalogTypes,
      muscle_parts: parts,
      plan_parts: planParts,
      timed_plan_kinds: timedPlanKinds,
      cardio_types: cardioTypes,
      cardio_metrics: Object.fromEntries(Object.entries(cardioMetrics).map(([k, m]) => [k, {
        label: m.label, unit: k.startsWith('zone') ? 's' : m.unit || 'level',
      }])),
    },
    catalog: {
      equipment: rows(catalogEquipment(data), 'id name type brand model default_action_id'),
      actions: rows(data.actions, 'id equipment_id name type variant archived notes muscle_tags'),
      gyms: rows(data.gyms, 'id name city notes'),
      gym_equipment: rows(data.gym_equipment, 'equipment_id gym_id'),
      cable_definitions: rows(cableDirectory(data), 'id name part isPreset'),
      cable_metadata: rows(data.cable_metadata, 'definition_id notes'),
      cable_station_notes: rows(data.cable_station_notes, 'equipment_id definition_id notes'),
      hiit_exercises: rows(hiitExercises(data), 'id name'),
    },
    history: {
      workouts: (data.workouts ?? []).map(workout),
      cardio: (data.cardio ?? []).map(cardio),
      session_day_order: sessionOrder(data),
    },
    planning: {
      calendar_plans: rows(data.calendar_plans, 'date theme gym_id gym_name').sort((a, b) => a.date.localeCompare(b.date)),
      training_ideas: (data.training_ideas ?? []).map(idea => ({
        ...fields(idea, 'id name cycle_days'),
        days: idea.days.map(day => ({
          ...fields(day, 'id name'),
          items: day.items.map(item => ({
            ...fields(item, 'id kind name minutes warmup_sets work_sets'),
            ...(item.kind === 'strength' ? { directions: rows(item.directions, 'id name part') } : {}),
          })),
        })),
      })),
      training_plans: (data.training_plans ?? []).map(plan => ({
        ...fields(plan, 'id name gym_id gym_name'),
        items: plan.items.map(item => ({
          ...fields(item, 'id warmup_sets work_sets'),
          candidates: rows(item.candidates, entryKeys),
        })),
      })),
      hiit_wods: (data.hiit_wods ?? []).map(wod => ({
        ...fields(wod, 'id name stage_rest_s cycles cycle_rest_s'),
        stages: wod.stages.map(stage => ({
          ...fields(stage, 'id on_s off_s'),
          exercises: rows(stage.exercises, 'id exercise_id name'),
        })),
      })),
      preferences: {
        current_training_idea_id: primaryIdea(data)?.id ?? null,
        pinned_training_idea_id: pinnedIdea(data)?.id ?? null,
      },
    },
  };
}
