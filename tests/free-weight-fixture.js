import { fixture } from './fixture.js';

export function freeWeightFixture() {
  const source = fixture(2);
  for (const [id, name, type, part] of [
    ['solo-push', '俯卧撑', 'other', 'chest'],
    ['bench', '山羊挺身', 'other', 'back'],
    ['fw-land', '地雷杆斜推', 'other', 'shoulders'],
    ['fw-ez', 'EZ 杆弯举', 'barbell', 'biceps'],
    ['fw-bar', '杠铃推举', 'barbell', 'shoulders'],
    ['fw-db', '哑铃双臂卧推', 'dumbbell', 'chest'],
    ['smith', '史密斯卧推', 'smith', 'chest'],
  ]) source.data.actions.push({ id, name, type, equipment_id: null, muscle_tags: [part], notes: '合成备注' });
  source.data.equipment.push({ id: 'cs', name: 'Cable Station', brand: 'Atlantis', type: 'cable' });
  return source;
}
