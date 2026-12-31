import { localWorkoutDate, validWorkoutDate } from './workout-model.js';
import { gymTitle } from './model.js';
import { gymDisplayOrder } from './gym-order.js';
import { button, confirmChange, el, field, hint, input, sheet, submit } from './ui.js';

// One intent per civil date; only the user's two fields are mutable. Match the snapshot
// the sheet opened with so a stale editor never overwrites another edit.
export function writeCalendarPlan(data, date, previous, change, today = localWorkoutDate()) {
  const plans = data.calendar_plans ?? [];
  const row = plans.find(p => p.date === date);
  if (!validWorkoutDate(date) || (!row && date < today)) throw new Error('请选择今天或未来的日期');
  if (Boolean(row) !== Boolean(previous) || row && (row.theme !== previous.theme ||
    row.gym_id !== previous.gym_id || row.gym_name !== previous.gym_name)) throw new Error('计划已更新，请重新打开');
  if (!change) {
    if (!row) throw new Error('找不到要删除的计划');
    data.calendar_plans = plans.filter(p => p.date !== date);
    if (!data.calendar_plans.length) delete data.calendar_plans;
    return;
  }
  const theme = change.theme.trim();
  if (!theme || theme.length > 120) throw new Error('请填写 1 至 120 字的训练主题');
  const gym = data.gyms.find(g => g.id === change.gym_id);
  if (!gym && (!row || change.gym_id !== row.gym_id)) throw new Error('请选择已有健身房');
  const gym_name = row && row.gym_id === change.gym_id ? row.gym_name : gym.name;
  const values = { theme, gym_id: change.gym_id, gym_name };
  if (row) Object.assign(row, values);
  else (data.calendar_plans ??= []).push({ date, ...values });
}

export function editCalendarPlan({ date, previous, data, persist }) {
  const panel = sheet(previous ? '编辑计划' : '新建计划');
  const theme = input('训练主题', previous?.theme);
  theme.required = true; theme.maxLength = 120;
  const gym = input('健身房', '', 'select');
  gym.required = true;
  const option = (value, label) => Object.assign(el('option', '', label), { value });
  gym.append(option('', '选择健身房'));
  const gyms = gymDisplayOrder(data);
  if (previous && !gyms.some(g => g.id === previous.gym_id))
    gym.append(option(previous.gym_id, previous.gym_name + '（已删除）'));
  for (const g of gyms) gym.append(option(g.id, gymTitle(g)));
  gym.value = previous?.gym_id ?? '';
  panel.body.append(hint(date));
  const fields = [field('健身房', gym), field('训练主题', theme)];
  if (!gyms.length && !previous) fields.push(hint('先在「健身房」添加场馆，再来标记计划'));
  submit(panel, fields, async () => {
    await persist(draft => writeCalendarPlan(draft, date, previous, {theme:theme.value, gym_id:gym.value}));
    panel.dialog.close();
  });
  if (previous) panel.body.append(button('删除计划', () => confirmChange('仅删除这天的计划，不影响实际训练记录', '删除计划', async () => {
    const confirmation = document.querySelector('dialog[open]:last-of-type');
    await persist(draft => writeCalendarPlan(draft, date, previous, null));
    confirmation?.close(); panel.dialog.close();
  }), 'menu danger'));
}
