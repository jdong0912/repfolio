import { forgetSessionPosition, deleteSessionRecord } from './day-order.js';
import { button, el, hint, field, confirmChange } from './ui.js';
import { gymTitle } from './model.js';
import { gymDisplayOrder } from './gym-order.js';
import { validWorkoutDate } from './workout-model.js';
import { cardioIcons } from './cardio-icons.js';
import { hiitSessionMeta } from './hiit-timer-model.js';
import { cardioTypes, cardioHistory, createCardio, cardioMetrics, parseCardioMetric,
  cardioDerived, formatCardioTime, cardioZoneFields, parseCardioZoneDuration, formatCardioZoneDuration } from './cardio-model.js';

export function cardioGlyph(type) {
  // Only fixed module assets can reach the parser; record data always uses text nodes.
  const svg = new DOMParser().parseFromString(cardioIcons[type], 'image/svg+xml').documentElement;
  return el('span', 'cardio-glyph', document.importNode(svg, true));
}

export function cardioDisplayName(record) {
  return cardioTypes[record.type].label;
}

function readableDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  return y + ' 年 ' + m + ' 月 ' + d + ' 日';
}

function metricValue(key, value) {
  if (cardioZoneFields.includes(key)) return formatCardioZoneDuration(value);
  return [value, cardioMetrics[key].unit].filter((v) => v !== '').join(' ');
}

export function mountCardio(root, { current, write, returnCalendar }) {
  const scroller = document.getElementById('content');
  const stack = [];
  let busy = false;
  const active = () => stack.length > 0;
  const top = () => stack.at(-1);

  let revealedInput, revealedHeight;
  document.addEventListener('repfolio-viewport-fit', () => {
    const input = document.activeElement;
    if (!document.documentElement.hasAttribute('data-soft-keyboard') ||
        !input?.matches('.cardio-form input') || !root.contains(input) || root.hidden) {
      revealedInput = null;
      return;
    }
    const area = scroller.getBoundingClientRect();
    if (input === revealedInput && area.height === revealedHeight) return;
    revealedInput = input;
    revealedHeight = area.height;
    const box = input.getBoundingClientRect();
    if (box.bottom > area.bottom - 8) scroller.scrollTop += box.bottom - area.bottom + 8;
    else if (box.top < area.top + 8) scroller.scrollTop += box.top - area.top - 8;
  });

  function render() {
    const page = top();
    if (!page) return;
    root.classList.add('workout-open');
    root.replaceChildren(page.node ??= page.build());
    page.node.querySelector('h1').focus({ preventScroll: true });
    scroller.scrollTop = page.scroll ?? 0;
  }
  function show(build) {
    if (top()) top().scroll = scroller.scrollTop;
    stack.push({ build });
    render();
  }
  function back() {
    if (busy) return;
    stack.pop();
    if (active()) render();
    else returnCalendar();
  }
  function close(date) {
    stack.length = 0;
    returnCalendar(date);
  }

  function page(title, backLabel, body, action = '', detailDate = null) {
    const heading = el('h1', '', title);
    heading.id = 'records-heading';
    heading.tabIndex = -1;
    const goBack = button('‹ ' + backLabel, back, 'cardio-back accent');
    let hero = heading;
    if (detailDate) {
      heading.classList.add('cardio-detail-title');
      const time = el('time', '', readableDate(detailDate));
      time.dateTime = detailDate;
      hero = el('div', 'cardio-detail-hero', heading, time);
    }
    return el('div', 'cardio-page', el('div', 'cardio-toolbar', goBack, action), hero, body);
  }
  function typeRow(type, onClick) {
    const b = button(el('span', 'cardio-row-label', cardioGlyph(type), cardioTypes[type].label), onClick, 'cardio-row');
    b.append(el('i', 'arrow'));
    return b;
  }
  function typeList(history) {
    show(() => page(history ? '有氧历史' : '选择有氧项目', '训练', el('div', 'cardio-list',
      ...Object.keys(cardioTypes).map((type) => typeRow(type, () => {
        if (history) showHistory(type, '有氧历史');
        else show(() => editor(createCardio(type), false));
      })))));
  }
  function showHistory(type, backLabel, exclude) {
    show(() => {
      const records = cardioHistory(current().data, type, exclude);
      const list = el('div', 'cardio-list');
      if (!records.length) list.append(hint('还没有这项运动的历史。'));
      for (const r of records) {
        const timed = hiitSessionMeta(r);
        const summary = [formatCardioTime(r.duration_s), ...(timed ? [timed.wod_name] : [])];
        const derived = cardioDerived(r);
        for (const key of cardioTypes[r.type].fields) {
          if (key === 'avg_hr_bpm' || cardioZoneFields.includes(key) || !Object.hasOwn(r, key)) continue;
          if (key === 'steps' && Object.hasOwn(r, 'floors')) continue;
          const value = metricValue(key, r[key]);
          summary.push(key === 'speed_level' ? '档位 ' + value : value);
        }
        if (derived) summary.push(derived[1]);
        const date = el('time', '', readableDate(r.date));
        date.dateTime = r.date;
        const b = button(el('span', 'cardio-history-copy',
          el('span', 'cardio-history-title', date, r.brand ? el('span', 'cardio-tag', r.brand) : ''),
          el('small', 'cardio-history-metrics', ...summary.map((value) => el('span', '', value)))),
        () => openDetail(r, '历史'), 'cardio-row cardio-history-row');
        b.append(el('i', 'arrow'));
        list.append(b);
      }
      return page(cardioTypes[type].label + '历史', backLabel, list);
    });
  }
  function openDetail(record, backLabel = '训练') {
    show(() => {
      const fresh = (current().data.cardio ?? []).find((r) => r.id === record.id);
      if (!fresh) return page('有氧记录', backLabel, hint('这条记录已删除。'));
      const r = fresh;
      const items = [['时长', formatCardioTime(r.duration_s)]];
      const timed = hiitSessionMeta(r);
      if (timed) items.push(['WOD', timed.wod_name], ['完整动作', timed.completed_actions + ' 个']);
      for (const key of cardioTypes[r.type].fields) {
        if (Object.hasOwn(r, key)) items.push([cardioMetrics[key].label, metricValue(key, r[key])]);
      }
      const derived = cardioDerived(r);
      if (derived) items.push(derived);
      const edit = button('编辑', () => show(() => editor(r, true)), 'accent cardio-history-link');
      const remove = button('删除这次有氧', () => {
        confirmChange('这次有氧记录将从本机删除。', '删除有氧', async () => {
          await write(data=>deleteSessionRecord(data,r,true));
          document.querySelector('dialog[open]')?.close();
          stack.pop();
          if (top()) {
            top().node = null;
            render();
          } else close();
        });
      }, 'danger cardio-delete');
      const facts = r.brand || r.gym_name ? el('div', 'cardio-facts',
        r.brand ? el('span', 'cardio-tag', r.brand) : '',
        r.gym_name ? el('span', 'cardio-tag', r.gym_name) : '') : '';
      const list = el('dl', 'cardio-metrics', ...items.map(([label, value]) =>
        el('div', '', el('dt', '', label), el('dd', '', value))));
      return page(cardioDisplayName(r), backLabel, el('div', '', facts, list, remove), edit, r.date);
    });
  }

  function editor(record, editing) {
    const form = el('form', 'cardio-form');
    const error = el('p', 'error cardio-error');
    error.role = 'alert';
    const control = (name, value, attributes = {}) => {
      const e = el('input');
      e.name = name;
      Object.assign(e, attributes);
      e.value = value ?? '';
      return e;
    };
    const durationLabel = 'cardio-duration-' + record.id;
    const minutes = control('minutes', editing ? Math.floor(record.duration_s / 60) : '',
      { inputMode: 'numeric', maxLength: 4 });
    const seconds = control('seconds', editing && record.duration_s % 60 ? record.duration_s % 60 : '',
      { inputMode: 'numeric', maxLength: 2 });
    const date = control('date', record.date, { type: 'date', required: true });
    const brand = control('brand', record.brand, { maxLength: 80 });
    const gym = el('select');
    gym.name = 'gym';
    const gyms = gymDisplayOrder(current().data);
    const option = (id, label) => gym.append(Object.assign(el('option', '', label), { value: id }));
    option('', '未选择');
    for (const g of gyms) option(g.id, gymTitle(g));
    if (record.gym_id && !gyms.some((g) => g.id === record.gym_id)) option(record.gym_id, record.gym_name);
    gym.value = record.gym_id ?? '';
    const metrics = cardioTypes[record.type].fields.filter(key => !cardioZoneFields.includes(key)).map((key) => [
      key, control(key, record[key], { inputMode: cardioMetrics[key].decimals ? 'decimal' : 'numeric' }),
    ]);
    const entry = (name, input) => field(name, input);
    const legend = el('legend', '', '时长（必填）');
    legend.id = durationLabel;
    minutes.setAttribute('aria-describedby', durationLabel);
    seconds.setAttribute('aria-describedby', durationLabel);
    // The two controls jointly form one required duration. Zero minutes and a
    // positive second count are valid, so don't require either field alone.
    for (const control of [minutes, seconds]) control.addEventListener('input', () => {
      minutes.setCustomValidity('');
      seconds.setCustomValidity('');
    });
    const duration = el('fieldset', 'cardio-duration', legend,
      el('div', 'cardio-duration-inputs', entry('分钟', minutes), entry('秒', seconds)));
    const zones = cardioTypes[record.type].fields.filter(key => cardioZoneFields.includes(key)).map(key => {
      const value = record[key];
      const label = cardioMetrics[key].label;
      const legend = el('legend', '', label + '（可选）');
      legend.id = 'cardio-zone-' + key + '-' + record.id;
      const minute = control(key + '_minutes', value === undefined ? '' : Math.floor(value / 60),
        { inputMode: 'numeric', maxLength: 4 });
      const second = control(key + '_seconds', value === undefined || value % 60 === 0 ? '' : value % 60,
        { inputMode: 'numeric', maxLength: 2 });
      for (const [node, unit] of [[minute, '分钟'], [second, '秒']]) {
        node.setAttribute('aria-label', label + ' ' + unit);
        node.setAttribute('aria-describedby', legend.id);
        // New typing clears the previous paired error, but validation runs
        // only at explicit submission, not every keystroke.
        node.addEventListener('input', () => {
          for (const item of [minute, second]) {
            item.setCustomValidity('');
            item.removeAttribute('aria-invalid');
          }
        });
      }
      const view = el('fieldset', 'cardio-duration', legend,
        el('div', 'cardio-duration-inputs', entry('分钟', minute), entry('秒', second)));
      return { key, minute, second, view };
    });
    const save = el('button', 'primary cardio-submit', '保存');
    save.type = 'submit';
    form.append(duration, ...metrics.map(([key, input]) => {
      const m = cardioMetrics[key];
      return entry(m.label + (m.unit ? '（' + m.unit + '）' : ''), input);
    }), ...zones.map(zone => zone.view), entry('设备品牌（可选）', brand), entry('日期', date),
    ...(gyms.length || record.gym_id ? [entry('健身房（可选）', gym)] : []), error, save);
    form.addEventListener('input', (ev) => {
      ev.target.setCustomValidity?.('');
      error.textContent = '';
    });
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (busy) return;
      function invalid(input, message) {
        input.setCustomValidity(message);
        input.reportValidity();
      }
      const badMinutes = minutes.value && !/^\d{1,4}$/.test(minutes.value);
      const badSeconds = seconds.value && !/^\d{1,2}$/.test(seconds.value);
      if (badMinutes || badSeconds) {
        invalid(badMinutes ? minutes : seconds, '请输入整数');
        return;
      }
      if (Number(seconds.value) > 59) { invalid(seconds, '秒数请输入 0–59'); return; }
      const duration_s = Number(minutes.value) * 60 + Number(seconds.value);
      if (!duration_s) { invalid(minutes, '时长必须大于 0'); return; }
      if (!validWorkoutDate(date.value)) { invalid(date, '请选择有效日期'); return; }
      const update = { ...record, duration_s, date: date.value };
      for (const [key, input] of metrics) {
        try {
          const value = parseCardioMetric(input.value, key);
          if (value === undefined) delete update[key];
          else update[key] = value;
        } catch (err) { invalid(input, err.message); return; }
      }
      for (const { key, minute, second } of zones) {
        try {
          const value = parseCardioZoneDuration(minute.value, second.value, key);
          if (value === undefined) delete update[key];
          else update[key] = value;
        } catch (err) {
          const input = err.part === 'seconds' ? second : minute;
          input.setAttribute('aria-invalid', 'true');
          invalid(input, err.message);
          return;
        }
      }
      if (brand.value.trim()) update.brand = brand.value.trim();
      else delete update.brand;
      if (gym.value) {
        update.gym_id = gym.value;
        update.gym_name = gyms.find((g) => g.id === gym.value)?.name ?? record.gym_name;
      } else { delete update.gym_id; delete update.gym_name; }
      // Keep the editor and all typed values intact if the transaction fails.
      busy = true;
      const screen = form.closest('.cardio-page');
      screen.inert = true;
      try {
        await write((data) => {
          data.cardio ??= [];
          if (!editing) data.cardio.push(update);
          else {
            const index = data.cardio.findIndex((r) => r.id === record.id);
            if (index < 0) throw new Error('这条有氧记录已删除');
            const oldDate = data.cardio[index].date;
            if (oldDate !== update.date) {
              forgetSessionPosition(data, oldDate, 'cardio:' + record.id);
              forgetSessionPosition(data, update.date, 'cardio:' + record.id);
            }
            data.cardio[index] = update;
          }
        });
      } catch (err) {
        error.textContent = err?.message || '保存失败，请重试';
        return;
      } finally {
        busy = false;
        screen.inert = false;
      }
      if (!editing || (stack.length === 2 && record.date !== update.date)) close(update.date);
      else {
        stack.pop();
        top().node = null;
        // If we arrived from history, refresh the ordering upon returning.
        if (stack.length > 1) stack.at(-2).node = null;
        render();
      }
    };
    const history = button('历史', () => showHistory(record.type, '记录', editing ? record.id : undefined),
      'accent cardio-history-link');
    return page(cardioDisplayName(record), editing ? '详情' : '项目', form, history);
  }

  return {
    active, render,
    create: () => typeList(false),
    history: () => typeList(true),
    detail: openDetail,
    reset: () => { stack.length = 0; },
  };
}
