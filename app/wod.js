import { el, button, primaryCreate, sheet, confirmChange, image, input } from './ui.js';
import { photoURLs } from './photos.js';
import { exerciseIcon, hiitExercises, filteredExercises } from './hiit-model.js';
import { catalogSearch, bindCatalogSearch } from './list.js';
import { allWods, newWod, newStage, makeExerciseRef, effectiveStageTiming,
  summarizeWod, saveWod, deleteWod, cloneWod } from './wod-model.js';

const stageLetter = i => i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
const duration = seconds => [Math.floor(seconds / 60), String(seconds % 60).padStart(2, '0')].join(':');
const tap = (label, fn, cls = '') => button(label, fn, cls);
const named = (node, label) => { node.setAttribute('aria-label', label); return node; };
const arrow = () => el('i', 'arrow');
const meta = text => el('span', 'wod-meta', text);
function thumb(exercise, media, urls) {
  const fallback = exercise ? exerciseIcon(exercise) : '/icon-hiit.svg';
  const src = exercise && urls.get(media.get(exercise.image));
  const img = image(src || fallback);
  if (src) img.addEventListener('error', () => { img.src = fallback; }, { once: true });
  return el('span', 'wod-thumb', img);
}
function displayName(ref, lookup) { return lookup.get(ref.exercise_id)?.name ?? ref.name; }
function exerciseMap(data) { return new Map(hiitExercises(data).map(ex => [ex.id, ex])); }
function cue(tag, value) { return el('span', 'wod-metric', el('small', '', tag), el('strong', '', value)); }
function more(label, fn) {
  // A glyph rather than typographic bullets: no font-dependent letter spacing.
  const dots = el('span', 'wod-dots', el('i'), el('i'), el('i'));
  dots.setAttribute('aria-hidden', 'true');
  return named(button(dots, fn, 'plan-more wod-more'), label);
}
function finish(panel, label, fn) {
  const control = tap(label, () => panel.run(fn), 'link-picker-done');
  panel.dialog.querySelector('.bar-tools').append(control);
  return control;
}
function reorder(list, index, by) {
  const [item] = list.splice(index, 1);
  list.splice(index + by, 0, item);
}
function chooseOrder(list, index, fn, noun) {
  return [-1, 1].map(by => {
    const b = button(by < 0 ? '上移' + noun : '下移' + noun, () => {
      reorder(list, index, by); fn();
    }, 'menu');
    b.disabled = index + by < 0 || index + by >= list.length;
    return b;
  });
}
function lengthSummary(w) {
  const s = summarizeWod(w);
  return s.total_s == null ? '单轮 ' + duration(s.cycle_s) : '全程 ' + duration(s.total_s);
}
export function mountWods(root, current, commit) {
  const list = el('section', 'wod-library');
  list.id = 'hiit-wod-rows';
  const add = primaryCreate('新建 WoD', () => edit(newWod(), '新建 WoD'));
  add.id = 'hiit-wod-add';
  root.querySelector('.heading').append(add);
  root.append(list);
  let urls = photoURLs(), previousData = null, previousMedia = null;
  function show(visible) {
    add.hidden = list.hidden = !visible;
    if (visible) render();
  }
  function edit(w, title = '编辑 WoD', existing = null) {
    editWod({ w, title, current, save: () => commit(data => {
      // Never re-create a record silently if it disappeared while its editor was open.
      if (existing && JSON.stringify(allWods(data).find(row => row.id === existing.id)) !== JSON.stringify(existing))
        throw new Error('这个 WoD 已有更改，请退出后重新打开');
      saveWod(data, w);
    }) });
  }
  function menu(record) {
    const panel = sheet(record.name, '关闭', 'menu');
    panel.body.append(
      button('编辑 WoD', () => { panel.dialog.close(); edit(structuredClone(record), '编辑 WoD', record); }, 'menu'),
      button('复制 WoD', () => { panel.dialog.close(); edit(cloneWod(record), '复制 WoD'); }, 'menu'),
      button('删除 WoD', () => confirmChange('删除「' + record.name + '」？动作库中的动作会保留。', '删除 WoD',
        () => commit(data => deleteWod(data, record.id))), 'menu danger'));
  }
  function render() {
    const { data, media } = current();
    if (previousData === data && previousMedia === media) return;
    previousData = data; previousMedia = media;
    list.replaceChildren(); urls.release();
    const all = allWods(data);
    if (!all.length) {
      const bands = el('div', 'wod-empty-art');
      bands.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 3; i++) bands.append(el('i'), el('b'), el('i'));
      list.append(el('section', 'wod-empty', bands, el('h2', '', '创建第一个 WoD'),
        el('p', '', '把动作排成 Stage，保存自己的间歇节奏'),
        button('新建 WoD', () => edit(newWod(), '新建 WoD'), 'accent')));
      return;
    }
    const lookup = exerciseMap(data);
    const heading = el('div', 'wod-group-title', el('h2', '', '我的 WoD'), el('span', 'wod-count', String(all.length)));
    list.append(heading);
    for (const record of all) {
      const s = summarizeWod(record);
      const tile = el('article', 'wod-card');
      const title = el('strong', 'wod-card-name', record.name);
      const nameButton = tap('', () => edit(structuredClone(record), '编辑 WoD', record), 'wod-card-open');
      nameButton.dataset.wodId = record.id;
      nameButton.append(title, meta(record.stages.length + ' 个 Stage · 每轮 ' + s.segment_count + ' 段 · ' + record.work_s + 's / ' + record.rest_s + 's'));
      const overflow = more(record.name + '的操作', () => menu(record));
      overflow.dataset.wodMenu = record.id;
      tile.append(el('div', 'wod-card-head', nameButton, overflow));
      // Show each Stage's actual sequence, not stock category art. Long plans stay compact.
      const preview = tap('', nameButton.onclick, 'wod-preview');
      named(preview, '查看' + record.name + '的 Stage');
      for (const [i, stage] of record.stages.slice(0, 3).entries()) {
        const strip = el('span', 'wod-strip');
        for (const ref of stage.exercises.slice(0, 4)) strip.append(thumb(lookup.get(ref.exercise_id), media, urls));
        if (stage.exercises.length > 4) strip.append(meta('+' + (stage.exercises.length - 4)));
        if (stage.exercises.length === 1) strip.append(el('span', 'wod-single', displayName(stage.exercises[0], lookup)));
        preview.append(el('span', 'wod-preview-row', el('span', 'wod-stage-mark', stageLetter(i)),
          strip, meta(stage.exercises.length * stage.repeats + ' 段')));
      }
      if (record.stages.length > 3) preview.append(meta('另有 ' + (record.stages.length - 3) + ' 个 Stage'));
      tile.append(preview, el('div', 'wod-card-foot',
        meta(record.cycles == null ? '手动结束' : record.cycles + ' 轮循环'),
        meta(lengthSummary(record))));
      list.append(tile);
    }
  }
  return { show, render };
}

function editWod({ w, title, current, save }) {
  const initial = JSON.stringify(w);
  const panel = sheet(title, '取消');
  panel.dialog.classList.add('wod-editor');
  function leave() {
    if (initial === JSON.stringify(w)) return panel.dialog.close();
    const check = sheet('放弃修改？', '继续编辑');
    check.body.append(button('放弃修改', () => { check.dialog.close(); panel.dialog.close(); }, 'menu danger'));
  }
  panel.dialog.querySelector('.bar-tools button').onclick = leave;
  panel.dialog.addEventListener('cancel', event => { event.preventDefault(); if (panel.dialog.ariaBusy !== 'true') leave(); });
  const saveButton = finish(panel, '保存', () => {
    if (!w.name.trim()) { name.focus(); throw new Error('请填写 WoD 名称'); }
    if (!w.stages.length || w.stages.some(s => !s.exercises.length)) throw new Error('每个 Stage 至少需要一个动作');
    return save();
  });
  saveButton.id = 'wod-save';
  const name = input('WoD 名称', w.name);
  name.id = 'hiit-wod-name'; name.maxLength = 160; name.placeholder = '为 WoD 命名';
  name.autocomplete = 'off'; name.enterKeyHint = 'done';
  name.oninput = () => { w.name = name.value; };
  const summary = meta('');
  const overview = el('div', 'wod-identity', el('label', 'wod-kicker', 'WoD 名称'), name, summary);
  overview.querySelector('label').htmlFor = name.id;
  const rhythm = button('', () => timingSettings(w, repaint), 'wod-rhythm');
  rhythm.id = 'wod-rhythm'; named(rhythm, '修改默认节奏');
  const cycle = button('', () => cycleSettings(w, repaint), 'wod-cycle');
  cycle.id = 'wod-cycle'; named(cycle, '设置循环');
  const stages = el('div', 'wod-stage-list');
  const count = el('span', 'wod-count');
  const addStage = button('＋ 添加 Stage', () => {
    const s = newStage(); w.stages.push(s); openStage = s.id; repaint();
    stages.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, 'wod-add-stage');
  addStage.id = 'wod-add-stage';
  panel.body.append(overview, el('div', 'wod-timing-group', rhythm, cycle),
    el('div', 'wod-group-title', el('h3', '', 'Stages'), count), stages, addStage);
  const urls = photoURLs();
  panel.dialog.addEventListener('close', () => urls.release(), { once: true });
  let openStage = w.stages[0]?.id;
  function repaint() {
    addStage.disabled = w.stages.length >= 99;
    urls.release();
    const { data, media } = current(), lookup = exerciseMap(data);
    const summaryValue = summarizeWod(w);
    summary.textContent = summaryValue.segment_count ? '每轮 ' + summaryValue.segment_count + ' 段 · ' + lengthSummary(w) : '尚未添加动作';
    rhythm.replaceChildren(cue('工作', w.work_s + 's'), cue('段间休息', w.rest_s + 's'), cue('Stage 间', w.stage_rest_s + 's'), arrow());
    cycle.replaceChildren(el('span', '', '循环'), meta(w.cycles == null ? '手动结束' : w.cycles + ' 轮'),
      ...(w.cycles === 1 ? [] : [meta(w.cycle_rest_s == null ? '手动继续' : '轮间 ' + w.cycle_rest_s + 's')]), arrow());
    count.textContent = w.stages.length;
    const cards = w.stages.map((stage, i) => {
      const isOpen = openStage === stage.id;
      const card = el('section', 'wod-stage'); card.dataset.stageId = stage.id;
      const total = stage.exercises.length * stage.repeats;
      const tog = tap('', () => { openStage = isOpen ? null : stage.id; repaint(); }, 'wod-stage-toggle');
      tog.setAttribute('aria-expanded', String(isOpen));
      tog.append(el('strong', '', 'Stage ' + stageLetter(i)),
        meta(total + ' 段'), arrow());
      card.append(tog);
      if (isOpen) {
        const timing = effectiveStageTiming(w, stage);
        const settings = tap('', () => stageSettings(w, stage, i, repaint), 'wod-stage-setup');
        named(settings, 'Stage 设置');
        settings.append(el('span', '', '顺序 × ' + stage.repeats),
          meta(stage.work_s == null && stage.rest_s == null ? '默认节奏' : timing.work_s + 's / ' + timing.rest_s + 's'), arrow());
        card.append(settings);
        stage.exercises.forEach((ref, j) => {
          const ex = lookup.get(ref.exercise_id);
          const main = tap('', () => pickExercise(current, chosen => {
            const next = makeExerciseRef(chosen[0]); stage.exercises[j] = { ...ref, exercise_id: next.exercise_id, name: next.name }; repaint();
          }, true), 'wod-exercise-main');
          named(main, '更换' + displayName(ref, lookup));
          main.append(thumb(ex, media, urls), el('span', '', displayName(ref, lookup)), ...(!ex ? [meta('已删除')] : []));
          const opts = more(displayName(ref, lookup) + '的操作', () => {
            const p = sheet(displayName(ref, lookup), '关闭', 'menu');
            const close = () => { p.dialog.close(); repaint(); };
            p.body.append(...chooseOrder(stage.exercises, j, close, '动作'),
              button('移除动作', () => { stage.exercises.splice(j, 1); close(); }, 'menu danger'));
          });
          const row = el('div', 'wod-picked-exercise', main, opts); row.dataset.wodExerciseId = ref.exercise_id;
          card.append(row);
        });
        const append = tap('＋ 添加动作', () => pickExercise(current, chosen => {
          if (stage.exercises.length + chosen.length > 99) throw new Error('每个 Stage 最多可添加 99 个动作');
          stage.exercises.push(...chosen.map(makeExerciseRef)); repaint();
        }), 'wod-add-exercise');
        append.disabled = stage.exercises.length >= 99;
        card.append(append);
      } else {
        const strip = el('span', 'wod-collapsed-strip');
        for (const ref of stage.exercises.slice(0, 4)) strip.append(thumb(lookup.get(ref.exercise_id), media, urls));
        if (stage.exercises.length > 4) strip.append(meta('+' + (stage.exercises.length - 4)));
        if (stage.exercises.length) card.append(strip);
      }
      return card;
    });
    stages.replaceChildren(...cards);
  }
  repaint();
}

function numeric(label, v, min, max, unit) {
  const n = input(label, v);
  n.type = 'number'; n.inputMode = 'numeric'; n.min = min; n.max = max; n.step = 1; n.required = true;
  const row = el('label', 'wod-field', el('span', '', label), n, meta(unit));
  return { n, row, read() {
    if (!n.checkValidity()) { n.focus(); throw new Error(label + '应为 ' + min + '–' + max + ' 的整数'); }
    return n.valueAsNumber;
  } };
}
function selectMode(label, pairs, initial, update) {
  const sel = el('select');
  for (const [value, title] of pairs) sel.add(new Option(title, value));
  sel.value = initial;
  named(sel, label);
  sel.onchange = () => update(sel.value);
  return el('label', 'wod-field wod-select', el('span', '', label), sel);
}
function timingSettings(w, repaint) {
  const p = sheet('默认节奏');
  const work = numeric('工作', w.work_s, 1, 3600, '秒');
  const rest = numeric('段间休息', w.rest_s, 0, 3600, '秒');
  const gap = numeric('Stage 间休息', w.stage_rest_s, 0, 3600, '秒');
  p.body.append(el('div', 'wod-fields', work.row, rest.row, gap.row),
    el('p', 'wod-note', 'Stage 结束后只计 Stage 间休息；最后一个 Stage 后只计轮间休息，不叠加'));
  finish(p, '完成', () => {
    const values = { work_s: work.read(), rest_s: rest.read(), stage_rest_s: gap.read() };
    Object.assign(w, values); p.dialog.close(); repaint();
  });
}
function cycleSettings(w, repaint) {
  const p = sheet('循环设置');
  const times = numeric('轮数', w.cycles ?? 2, 1, 99, '轮');
  const gap = numeric('轮间休息', w.cycle_rest_s ?? 60, 0, 3600, '秒');
  let manual = w.cycles == null, wait = w.cycle_rest_s == null;
  function visibility() {
    const single = !manual && times.n.valueAsNumber === 1;
    times.row.hidden = manual; gapMode.hidden = single; gap.row.hidden = single || wait;
  }
  const loops = selectMode('循环次数', [['manual', '手动结束'], ['fixed', '固定轮数']],
    manual ? 'manual' : 'fixed', v => { manual = v === 'manual'; visibility(); });
  const gapMode = selectMode('轮间恢复', [['manual', '手动继续'], ['fixed', '定时休息']],
    wait ? 'manual' : 'fixed', v => { wait = v === 'manual'; visibility(); });
  times.n.oninput = visibility; visibility();
  p.body.append(el('div', 'wod-fields', loops, times.row, gapMode, gap.row));
  finish(p, '完成', () => {
    const cycles = manual ? null : times.read();
    const gapSeconds = cycles === 1 ? w.cycle_rest_s : wait ? null : gap.read();
    w.cycles = cycles; w.cycle_rest_s = gapSeconds; p.dialog.close(); repaint();
  });
}
function stageSettings(w, stage, index, repaint) {
  const p = sheet('Stage ' + stageLetter(index) + ' 设置');
  const times = numeric('顺序重复', stage.repeats, 1, 99, '次'); times.n.id = 'wod-repeats';
  const t = effectiveStageTiming(w, stage);
  const work = numeric('工作', t.work_s, 1, 3600, '秒'), rest = numeric('段间休息', t.rest_s, 0, 3600, '秒');
  let inherit = stage.work_s == null && stage.rest_s == null;
  const mode = selectMode('节奏', [['default', '使用默认节奏'], ['custom', '自定义']],
    inherit ? 'default' : 'custom', value => {
      inherit = value === 'default'; work.row.hidden = rest.row.hidden = inherit;
    });
  work.row.hidden = rest.row.hidden = inherit;
  p.body.append(el('div', 'wod-fields', times.row, mode, work.row, rest.row),
    el('p', 'wod-note', '按所选动作的顺序完成一遍，再重复整个序列'));
  function back() { p.dialog.close(); repaint(); }
  finish(p, '完成', () => {
    const v = { repeats: times.read(), work_s: inherit ? null : work.read(), rest_s: inherit ? null : rest.read() };
    Object.assign(stage, v); back();
  });
  if (w.stages.length > 1) p.body.append(...chooseOrder(w.stages, index, back, ' Stage'));
  p.body.append(tap('移除 Stage', () => {
    const c = sheet('移除 Stage ' + stageLetter(index) + '？', '取消');
    c.body.append(button('移除 Stage', () => { w.stages.splice(index, 1); c.dialog.close(); back(); }, 'menu danger'));
  }, 'menu danger'));
}

function pickExercise(current, apply, replace = false) {
  const p = sheet(replace ? '更换动作' : '选择动作');
  p.dialog.classList.add('wod-picker');
  const { data, media } = current(), urls = photoURLs(), chosen = new Map();
  p.dialog.addEventListener('close', () => urls.release(), { once: true });
  const { search, erase, view } = catalogSearch('搜索 HIIT 动作');
  const rows = el('div', 'wod-pick-list');
  const done = finish(p, '完成', () => {
    if (!chosen.size) return;
    apply([...chosen.values()]); p.dialog.close();
  });
  done.disabled = true;
  const status = meta(''); status.role = 'status';
  p.body.append(view, status, rows);
  function selection() {
    status.textContent = replace ? '选择一个替代动作' : chosen.size ? '已选 ' + chosen.size + ' 项 · 按选择顺序添加' : '可多选，按选择顺序添加';
    done.disabled = !chosen.size;
    for (const b of rows.children) {
      if (!b.dataset.exerciseId) continue;
      const pos = [...chosen.keys()].indexOf(b.dataset.exerciseId);
      b.setAttribute('aria-pressed', String(pos >= 0));
      b.lastElementChild.textContent = pos < 0 ? '' : String(pos + 1);
    }
  }
  function show() {
    erase.hidden = !search.value.trim(); urls.release();
    rows.replaceChildren(...filteredExercises(data, search.value).map(ex => {
      const b = button('', () => {
        if (chosen.has(ex.id)) chosen.delete(ex.id);
        else { if (replace) chosen.clear(); chosen.set(ex.id, ex); }
        selection();
      }, 'wod-pick-option');
      b.dataset.exerciseId = ex.id;
      b.append(thumb(ex, media, urls), el('strong', '', ex.name), el('span', 'wod-check'));
      return b;
    }));
    if (!rows.children.length) rows.append(el('p', 'wod-note', '没有匹配的动作'));
    selection();
  }
  bindCatalogSearch(search, erase, show);
  show();
}
