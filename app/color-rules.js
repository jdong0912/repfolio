import { newId, check } from './model.js';
import { calendarColor, calendarPalette } from './workout-model.js';
import { button, el, field, hint, input, sheet, submit } from './ui.js';
import { gripIcon, orderGesture } from './list-order.js';

// Only preferences are edited. The normal revision-checked write path keeps
// the entire catalog intact (also when a second window has changed it).
export function openColorRules(current, commit) {
  const panel = sheet('日历颜色规则', '关闭', 'view');
  const list = el('ol', 'calendar-rule-list gym-locations');
  const empty = hint('还没有规则，未手动设色的训练显示为蓝色。');
  const rules = () => current().data.calendar_color_rules ?? [];
  panel.body.append(hint('从上往下取首个匹配。忽略大小写，* 可代替任意文字。手动颜色优先。'),
    list, empty, button('＋ 添加规则', () => editor(), 'accent menu'));
  async function save(fn) {
    await commit(fn);
    render();
  }
  function editor(rule) {
    const edit = sheet(rule ? '编辑规则' : '添加规则');
    const pattern = input('训练名称', rule?.pattern);
    pattern.maxLength = 120;
    pattern.required = true;
    pattern.placeholder = '例如 Push 或 Push*';
    let color = rule?.color ?? 'violet';
    const palette = el('div', 'workout-color-palette');
    function samples() {
      palette.replaceChildren(...Object.entries(calendarPalette).map(([key, label]) => {
        const sample = el('span', 'workout-color-sample', key === color ? '✓' : '');
        sample.dataset.workoutColor = key;
        sample.setAttribute('aria-hidden', 'true');
        const pick = button(sample, () => {
          color = key;
          for (const control of palette.children) {
            const chosen = control === pick;
            control.setAttribute('aria-pressed', String(chosen));
            control.firstElementChild.textContent = chosen ? '✓' : '';
          }
        }, 'workout-color-choice');
        pick.append(el('span', '', label));
        pick.setAttribute('aria-pressed', String(key === color));
        return pick;
      }));
    }
    samples();
    submit(edit, [field('训练名称', pattern), palette], async () => {
      const value = pattern.value.trim();
      check(value, '请填写训练名称或匹配规则');
      await save(data => {
        if (rule) {
          const row = data.calendar_color_rules?.find(r => r.id === rule.id);
          check(row, '规则已不存在');
          Object.assign(row, {pattern:value, color});
        } else (data.calendar_color_rules ??= []).push({id:newId(), pattern:value, color});
      });
      edit.dialog.close();
    });
    if (rule) edit.body.append(button('删除规则', () => {
      const confirm = sheet('确认删除规则');
      confirm.body.append(hint('删除后，该规则不再为训练设色。手动颜色不受影响。'),
        button('删除规则', () => confirm.run(async () => {
          await save(data => {
            data.calendar_color_rules = data.calendar_color_rules.filter(r => r.id !== rule.id);
            if (!data.calendar_color_rules.length) delete data.calendar_color_rules;
          });
          confirm.dialog.close();
          edit.dialog.close();
        }), 'primary danger'));
    }, 'menu danger'));
  }
  const move = (row, next, _handle, focus) => {
    if (row.nextElementSibling === next) return;
    const id = row.dataset.id, before = next?.dataset.id;
    panel.run(async () => {
      await save(data => {
        const a = data.calendar_color_rules;
        const from = a.findIndex(r => r.id === id);
        check(from >= 0);
        const [item] = a.splice(from, 1);
        const to = before == null ? a.length : a.findIndex(r => r.id === before);
        check(to >= 0);
        a.splice(to, 0, item);
      });
      const moved = [...list.children].find(r => r.dataset.id === id);
      moved.scrollIntoView({block:'nearest'});
      if (focus) moved.lastElementChild.focus({preventScroll:true});
    });
  };
  const gesture = orderGesture({list, header:panel.heading.closest('.bar'), scroller:panel.dialog, place:move,
    announce:() => {}, grip:'.gym-sort-grip', enabled:() => panel.dialog.ariaBusy !== 'true'});
  panel.dialog.addEventListener('close', () => gesture.dispose(), {once:true});
  function render() {
    const ordered = rules();
    empty.hidden = !!ordered.length;
    list.replaceChildren(...ordered.map(rule => {
      const color = calendarColor(rule.color);
      const dot = el('span', 'calendar-rule-dot');
      dot.dataset.workoutColor = color;
      const open = button('', () => editor(rule), 'calendar-rule-open');
      open.append(dot, el('span', '', rule.pattern));
      open.setAttribute('aria-label', rule.pattern + '，' + (Object.hasOwn(calendarPalette, rule.color) ? calendarPalette[rule.color] : '未知颜色'));
      const row = el('li', 'gym-sort-item', open);
      row.dataset.id = rule.id;
      if (ordered.length < 2) return row;
      const nudge = step => {
        const neighbor = step < 0 ? row.previousElementSibling : row.nextElementSibling;
        if (neighbor) move(row, step < 0 ? neighbor : neighbor.nextElementSibling, grip, true);
      };
      const grip = button(gripIcon(), () => {
        if (gesture.takeClick()) return;
        const menu = sheet('调整规则顺序', '取消', 'menu');
        for (const [step, label, neighbor] of [[-1, '向上移', row.previousElementSibling], [1, '向下移', row.nextElementSibling]]) {
          const b = button(label, () => { menu.dialog.close(); nudge(step); }, 'menu');
          b.disabled = !neighbor;
          menu.body.append(b);
        }
      }, 'gym-sort-grip');
      grip.setAttribute('aria-label', '调整 ' + rule.pattern + ' 的顺序');
      grip.onkeydown = event => {
        if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        nudge(event.key === 'ArrowUp' ? -1 : 1);
      };
      row.append(grip);
      return row;
    }));
  }
  render();
}
