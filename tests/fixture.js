import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pack } from '../app/archive.js';
import { empty } from '../app/model.js';

export function fixture(size = 4) {
  const data = {
    ...empty(),
    future: { value: '保持' },
    gyms: [{ id: 'g', name: '测试馆', city: '北区' }],
  };
  for (let i = 0; i < size; i++) {
    const id = 'e' + i;
    data.equipment.push({
      id, type: 'equipment', default_action_id: 'a' + i,
      brand: i % 2 ? 'B' : 'A',
      name: '测试器械' + i,
      model: 'X',
      image: 'media/sample.png',
      future: 42,
    });
    data.actions.push({
      id: 'a' + i,
      equipment_id: id,
      variant: '正握',
      notes: '',
      future: [1, 2],
      muscle_tags: [['chest', 'shoulders', 'back', 'lower_body'][i % 4]],
    });
    if (i % 3 !== 2) data.gym_equipment.push({ equipment_id: id, gym_id: 'g', extra: true });
  }
  data.actions.push({
    id: 'b',
    equipment_id: 'e0',
    variant: '对握',
    notes: '另一个动作',
    muscle_tags: ['back'],
  });
  return {
    data,
    media: new Map([
      ['media/sample.png', new Blob([readFileSync('dist/icon-192.png')], { type: 'image/png' })],
    ]),
    manifest: { extension: { ok: true } },
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = await pack(fixture(Number(process.argv[3] || 4)));
  writeFileSync(process.argv[2], new Uint8Array(await file.arrayBuffer()));
}
