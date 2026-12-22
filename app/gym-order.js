const collation = new Intl.Collator('zh-Hans-u-co-pinyin', { sensitivity: 'base', numeric: true });
const label = (text) => (text ?? '').trim().normalize('NFC');
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
export function sortGyms(gyms) {
  return [...gyms].sort((a, b) => {
    const cityA = label(a.city), cityB = label(b.city);
    return Number(!cityA) - Number(!cityB) || collation.compare(cityA, cityB)
      || collation.compare(label(a.name), label(b.name)) || byId(a, b);
  });
}

// Project the personal stable-ID order without changing stored gyms or links.
export function gymDisplayOrder(data) {
  const ordered = sortGyms(data.gyms);
  if (!data.gym_order) return ordered;
  const remaining = new Map(ordered.map(gym => [gym.id, gym]));
  const result = [];
  for (const id of data.gym_order.ids) {
    if (remaining.has(id)) result.push(remaining.get(id));
    remaining.delete(id);
  }
  return result.concat([...remaining.values()]);
}
