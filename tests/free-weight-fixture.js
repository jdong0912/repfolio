import { fixture } from './fixture.js';

export function freeWeightFixture() {
  const snapshot = fixture(2);
  const { data } = snapshot;
  data.equipment[0].name = '旧款哑铃训练器';
  data.equipment[1].name = '另一台山羊挺身凳';
  data.actions.push({ id: 'solo-push', name: '地面俯卧撑', muscle_tags: ['chest'] });
  data.equipment.push({
    id: 'equipment-back-extension-bench', name: '山羊挺身凳', brand: 'A',
    default_action_id: 'action-back-extension-bench-default',
  });
  data.actions.push({
    id: 'action-back-extension-bench-default', equipment_id: 'equipment-back-extension-bench',
    variant: '后链伸展', muscle_tags: ['back'],
  });
  data.gym_equipment.push({ gym_id: 'g', equipment_id: 'equipment-back-extension-bench' });
  // Deliberately reverse the source order. Only two devices are linked to g.
  for (const [id, name, free_weight, brand, variant, part] of [
    ['fw-land', '地雷杆', 'landmine', '', '斜推', 'shoulders'],
    ['fw-ez', 'EZ 杆', 'ez_bar', 'B', '弯举', 'biceps'],
    ['fw-bar', '杠铃', 'barbell', 'B', '站姿推举', 'shoulders'],
    ['fw-db', '哑铃', 'dumbbell', 'A', '双臂卧推', 'chest'],
  ]) {
    data.equipment.push({ id, name, free_weight, brand, default_action_id: id + '-main', source: 'synthetic' });
    data.actions.push({ id: id + '-main', equipment_id: id, variant, muscle_tags: [part], notes: '合成用法' });
  }
  data.actions.push(
    { id: 'fw-db-ext', equipment_id: 'fw-db', variant: '肘伸展', muscle_tags: ['triceps'] },
    { id: 'fw-db-old', equipment_id: 'fw-db', variant: '停用示例', muscle_tags: ['chest'], archived: true }
  );
  data.gym_equipment.push({ gym_id: 'g', equipment_id: 'fw-db', verified: 'synthetic' }, { gym_id: 'g', equipment_id: 'fw-ez' });
  return snapshot;
}
