import { el, button, primaryCreate, sheet, confirmChange, image, input } from './ui.js';
import { photoURLs } from './photos.js';
import { updatePickerNumber } from './motion.js';
import { exerciseIcon, hiitExercises, filteredExercises } from './hiit-model.js';
import { catalogSearch, bindCatalogSearch } from './list.js';
import { gripIcon, listEditIcon, orderGesture, sortIcon } from './list-order.js';
import { circleMinus, postDragTap } from './day-order-sheet.js';
import { mountHiitTimer } from './hiit-timer.js';
import { createHiitTimerAudio } from './hiit-timer-audio.js';
import { allWods, newWod, newStage, makeExerciseRef,
  summarizeWod, saveWod, deleteWod, cloneWod, stageSegments, stagePreview } from './wod-model.js';

const stageLetter = i => i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
const duration = seconds => [Math.floor(seconds / 60), String(seconds % 60).padStart(2, '0')].join(':');
const tap = (label, fn, cls = '') => button(label, fn, cls);
const named = (node, label) => { node.setAttribute('aria-label', label); return node; };
const arrow = () => el('i', 'arrow');
const meta = text => el('span', 'wod-meta', text);
const cycleCountLabel = cycles => cycles == null ? '循环至手动结束' : '循环 ' + cycles + ' 次';
const timingLabel = ({on_s,off_s}) => 'ON ' + on_s + 's / OFF ' + off_s + 's';
function thumb(exercise, media, urls) {
  const fallback = exercise ? exerciseIcon(exercise) : '/icon-hiit.svg';
  const src = exercise && urls.get(media.get(exercise.image));
  const img = image(src || fallback);
  if (src) img.addEventListener('error', () => { img.src = fallback; }, { once: true });
  return el('span', 'wod-thumb', img);
}
function displayName(ref, lookup) { return lookup.get(ref.exercise_id)?.name ?? ref.name; }
function exerciseMap(data) { return new Map(hiitExercises(data).map(ex => [ex.id, ex])); }
function settingsGlyph() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M4 8h3m5 0h8M4 16h8m5 0h3M12 8a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Zm5 8a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z');
  svg.append(path);
  return svg;
}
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
// WOD sheets own their explicitly raised validation errors. The common
// sheet still owns rendering and operational errors; input never clears a
// storage/conflict failure or an unresolved error from a different control.
function validationFeedback(panel) {
  const alert = panel.dialog.querySelector(':scope > .error');
  alert.id = 'wod-validation-' + crypto.randomUUID();
  let issue = null;
  function reset() {
    if (issue?.field) {
      issue.field.removeAttribute('aria-invalid');
      issue.field.removeAttribute('aria-describedby');
    }
    issue = null;
  }
  function refresh() {
    if (!issue || !issue.resolved()) return;
    if (alert.textContent === issue.message) alert.textContent = '';
    reset();
  }
  function fail(message, resolved, field = null) {
    issue = { message, resolved, field };
    if (field) {
      field.setAttribute('aria-invalid','true');
      field.setAttribute('aria-describedby',alert.id);
      // sheet.run holds the body inert while handling the error. Return
      // focus only after that synchronous validation failure has unwound.
      queueMicrotask(() => {
        if (issue?.field === field && panel.dialog.open && !panel.body.inert) field.focus({preventScroll:true});
      });
    }
    throw new Error(message);
  }
  return { reset, refresh, fail };
}
function lengthSummary(s) {
  const cycle = duration(s.cycle_s);
  return cycle + (s.total_s == null ? '' : ' · 全程 ' + duration(s.total_s));
}
export function mountWods(root, current, commit, {onSaved=()=>{}}={}) {
  const list = el('section', 'wod-library');
  list.id = 'hiit-wod-rows';
  list.setAttribute('aria-label','WOD');
  const add = primaryCreate('新建 WOD', () => edit(newWod()));
  add.id = 'hiit-wod-add';
  root.querySelector('.heading').append(add);
  const resume = el('div','wod-timer-resume');
  const resumeName = el('strong','');
  const resumeCaption = meta('');
  resume.append(el('div','',resumeName,resumeCaption),
    button('返回计时',()=>timer.open(),'accent'));
  root.append(resume,list);
  let visible = false;
  const timer = mountHiitTimer({current,commit,createAudio:createHiitTimerAudio,onChange:renderPending,onSaved});
  function openPicker(openManagement) {
    if (document.querySelector('dialog[open]')) return;
    const panel = sheet('选择 WOD','取消','picker');
    panel.dialog.classList.add('workout-picker','wod-launch-picker');
    const rows = el('div','workout-picker-list');
    const pending = timer.pending;
    if (pending) {
      rows.append(el('div','wod-timer-resume',
        el('div','',el('strong','',pending.wod.name),meta(pending.run.status === 'finished' ? '有待保存的计时' : '有未完成的计时')),
        button('返回计时',()=>{panel.dialog.close();timer.open();},'accent')));
    } else {
      const records = allWods(current().data);
      for (const record of records) {
        const s = summarizeWod(record);
        const row = button(el('span','wod-launch-copy',
          el('strong','',record.name),
          meta('每次循环 ' + record.stages.length + ' 个 Stage · ' + s.segment_count + ' 个动作 · ' + duration(s.cycle_s)),
          meta(cycleCountLabel(record.cycles) + (s.total_s==null?'':' · 全程 '+duration(s.total_s)))),
          ()=>{panel.dialog.close();timer.open(record);},'wod-launch-row');
        row.dataset.wodLaunch=record.id;
        row.append(arrow()); rows.append(row);
      }
      if (!records.length) rows.append(el('section','wod-empty',
        el('h2','','还没有 WOD'),
        button('前往 WOD',()=>{panel.dialog.close();openManagement();},'accent')));
    }
    panel.body.append(rows);
  }
  function renderPending() {
    const pending = timer.pending;
    resume.hidden = !visible || !pending;
    if (pending) {
      resumeName.textContent = pending.wod.name;
      resumeCaption.textContent = pending.run.status === 'finished' ? '有待保存的计时' : '有未完成的计时';
    }
  }
  let urls = photoURLs(), previousData = null, previousMedia = null;
  function show(next) {
    visible = next;
    add.hidden = list.hidden = !visible;
    renderPending();
    if (visible) render();
  }
  function edit(w, existing = null) {
    // A copy has a new ID and is a new draft, not an edit of its source.
    const title = existing ? '编辑 WOD' : '新建 WOD';
    editWod({ w, title, current, save: () => commit(data => {
      // Never re-create a record silently if it disappeared while its editor was open.
      if (existing && JSON.stringify(allWods(data).find(row => row.id === existing.id)) !== JSON.stringify(existing))
        throw new Error('这个 WOD 已有更改，请退出后重新打开');
      saveWod(data, w);
    }) });
  }
  function menu(record) {
    const panel = sheet(record.name, '关闭', 'menu');
    panel.body.append(
      button('编辑 WOD', () => { panel.dialog.close(); edit(structuredClone(record), record); }, 'menu'),
      button('复制 WOD', () => { panel.dialog.close(); edit(cloneWod(record)); }, 'menu'),
      button('删除 WOD', () => confirmChange('删除「' + record.name + '」？动作库中的动作会保留。', '删除 WOD',
        () => commit(data => deleteWod(data, record.id))), 'menu danger'));
  }
  function render() {
    renderPending();
    const { data, media } = current();
    if (previousData === data && previousMedia === media) return;
    previousData = data; previousMedia = media;
    list.replaceChildren(); urls.release();
    const all = allWods(data);
    if (!all.length) {
      const bands = el('div', 'wod-empty-art');
      bands.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 3; i++) bands.append(el('i'), el('b'), el('i'));
      list.append(el('section', 'wod-empty', bands, el('h2', '', '创建第一个 WOD'),
        button('新建 WOD', () => edit(newWod()), 'accent')));
      return;
    }
    const lookup = exerciseMap(data);
    for (const record of all) {
      const s = summarizeWod(record);
      const tile = el('article', 'wod-card');
      const title = el('strong', 'wod-card-name', record.name);
      const nameButton = tap('', () => edit(structuredClone(record), record), 'wod-card-open');
      nameButton.dataset.wodId = record.id;
      nameButton.append(title, meta('每次循环 ' + record.stages.length + ' 个 Stage · ' + s.segment_count + ' 个动作 · ' + duration(s.cycle_s)));
      const overflow = more(record.name + '的操作', () => menu(record));
      overflow.dataset.wodMenu = record.id;
      tile.append(el('div', 'wod-card-head', nameButton, overflow));
      // Preserve the complete ordered sequence, including repeated exercises.
      // The responsive strip wraps; the editor's collapsed preview stays compact.
      const preview = tap('', nameButton.onclick, 'wod-preview');
      named(preview, '查看' + record.name + '的 Stage');
      for (const [i, stage] of record.stages.entries()) {
        const strip = el('span', 'wod-strip');
        for (const ref of stage.exercises) {
          const art = thumb(lookup.get(ref.exercise_id), media, urls);
          art.firstElementChild.loading = 'lazy';
          strip.append(art);
        }
        if (stageSegments(stage) === 1) strip.append(el('span', 'wod-single', displayName(stage.exercises[0], lookup)));
        preview.append(el('span', 'wod-preview-row', el('span', 'wod-stage-mark', stageLetter(i)),
          strip, el('span','wod-preview-meta',meta(timingLabel(stage)),meta(stageSegments(stage) + ' 个动作'))));
      }
      const launch = named(button('开始',()=>timer.open(record),'wod-start-button'),'开始 '+record.name);
      launch.dataset.wodStart = record.id;
      tile.append(preview, el('div', 'wod-card-foot',
        meta(cycleCountLabel(record.cycles)),
        ...(s.total_s == null ? [] : [meta('全程 ' + duration(s.total_s))]),launch));
      list.append(tile);
    }
  }
  return { show, render, openPicker, resetTimer:timer.reset, get hasPendingTimer(){return Boolean(timer.pending);} };
}

function editWod({ w, title, current, save }) {
  const initial = JSON.stringify(w);
  const panel = sheet(title, '取消');
  panel.dialog.classList.add('wod-editor');
  const validation = validationFeedback(panel);
  const namedWod = () => Boolean(w.name.trim());
  const completeStages = () => w.stages.length > 0 && w.stages.every(s => s.exercises.length > 0);
  function leave() {
    if (initial === JSON.stringify(w)) return panel.dialog.close();
    const check = sheet('放弃修改？', '继续编辑');
    check.dialog.classList.add('wod-discard');
    const tools = check.dialog.querySelector('.bar-tools');
    const keep = tools.querySelector('button');
    check.body.append(el('div', 'wod-discard-choices', keep,
      button('放弃修改', () => { check.dialog.close(); panel.dialog.close(); }, 'danger')));
    tools.remove();
  }
  panel.dialog.querySelector('.bar-tools button').onclick = leave;
  panel.dialog.addEventListener('cancel', event => { event.preventDefault(); if (panel.dialog.ariaBusy !== 'true') leave(); });
  const saveButton = finish(panel, '保存', () => {
    validation.reset();
    if (!namedWod()) validation.fail('请填写 WOD 名称',namedWod,name);
    if (!completeStages()) validation.fail('每个 Stage 至少需要一个动作',completeStages);
    return save();
  });
  saveButton.id = 'wod-save';
  const name = input('WOD 名称', w.name);
  name.id = 'hiit-wod-name'; name.maxLength = 160; name.placeholder = '为 WOD 命名';
  name.autocomplete = 'off'; name.enterKeyHint = 'done';
  name.oninput = event => { w.name = name.value; if (!event.isComposing) validation.refresh(); };
  name.addEventListener('compositionend', () => { w.name = name.value; validation.refresh(); });
  const stageRest = el('dd', 'wod-config-value');
  const cycleCount = el('dd', 'wod-config-value');
  const cycleRecovery = el('dd', 'wod-config-value');
  const metric = (label,value) => el('div', 'wod-config-item', el('dt', 'wod-config-label', label), value);
  const config = el('dl', 'wod-config-grid', metric('Stage 间休息', stageRest),
    metric('循环次数', cycleCount), metric('循环间恢复', cycleRecovery));
  const summary = meta('');
  const settings = named(button(el('span', 'tool-face', settingsGlyph()),
    () => wodSettings(w, repaint), 'secondary-tool'), 'WOD 设置');
  const overview = el('div', 'wod-identity', name, settings, config, summary);
  const stages = el('div', 'wod-stage-list');
  stages.setAttribute('role', 'group');
  stages.setAttribute('aria-label', 'Stages');
  const addStage = button('＋ 添加 Stage', () => {
    const s = newStage(); w.stages.push(s); openStage = s.id; repaint();
    stages.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, 'wod-add-stage');
  addStage.id = 'wod-add-stage';
  const stageFooter = el('div', 'wod-sort-footer wod-stage-footer');
  const live = el('span', 'gym-order-live'); live.role = 'status';
  panel.body.append(overview, stages, stageFooter, live);
  const urls = photoURLs();
  let openStage = w.stages[0]?.id, sorting = null, gesture = null;
  const repairScope = new AbortController();
  const armTap = postDragTap(panel.dialog, { signal: repairScope.signal, oneShot:true });
  panel.dialog.addEventListener('close', () => {
    gesture?.dispose(); repairScope.abort(); urls.release();
  }, { once: true });
  const announce = text => { live.textContent = text; };
  function footer(container, add, option, active, permitted) {
    container.replaceChildren(add);
    container.classList.toggle('can-sort', permitted || active);
    if (permitted || active) {
      const actionManager = option.kind === 'actions';
      const control = named(button(active ? '完成' : actionManager ? listEditIcon() : sortIcon(), () => {
        sorting = active ? null : option;
        repaint();
      }, active ? 'wod-sort-done' : 'plan-sort-trigger'), active ? actionManager ? '完成动作管理' : '完成排序' : actionManager ? '管理动作' : '排序 Stage');
      container.append(control);
    }
  }
  function installOrder(list, items) {
    list.classList.add('gym-locations', 'wod-sort-list');
    let touchGrip = false;
    list.addEventListener('pointerdown', e => { if (e.isPrimary) touchGrip = e.pointerType === 'touch'; });
    function place(row, next, handle, focus) {
      if (row.nextElementSibling === next || !panel.dialog.open) return;
      list.insertBefore(row, next);
      const byId = new Map(items.map(item => [item.id,item]));
      const ordered = [...list.children].map(item => byId.get(item.dataset.sortId));
      items.splice(0, items.length, ...ordered);
      announce('移至第 ' + (items.findIndex(item => item.id === row.dataset.sortId) + 1) + ' 项');
      if (focus) { handle.focus({preventScroll:true}); row.scrollIntoView({block:'nearest'}); }
    }
    gesture = orderGesture({ list, header:panel.heading.closest('.bar'), scroller:panel.dialog,
      place:(...args) => { if(touchGrip)armTap(); place(...args); }, announce,
      grip:'.gym-sort-grip', singleTouch:true, enabled:() => Boolean(sorting) && panel.dialog.ariaBusy !== 'true' });
    for (const row of list.children) {
      const grip = row.querySelector('.gym-sort-grip');
      if (!grip) continue;
      grip.onkeydown = e => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const up = e.key === 'ArrowUp', adjacent = up ? row.previousElementSibling : row.nextElementSibling;
        if (adjacent) place(row, up ? adjacent : adjacent.nextElementSibling, grip, true);
      };
      grip.onclick = () => {
        // Clicking a handle is intentionally not a separate menu. Consume its
        // compatibility click after a drag; keyboard uses the arrow keys.
        gesture.takeClick();
      };
    }
  }
  function repaint() {
    validation.refresh();
    gesture?.dispose(); gesture = null;
    stages.classList.remove('gym-locations','wod-sort-list');
    addStage.disabled = Boolean(sorting) || w.stages.length >= 99;
    settings.disabled = Boolean(sorting);
    footer(stageFooter, addStage, {kind:'stages'}, sorting?.kind === 'stages',
      !sorting && w.stages.length > 1);
    urls.release();
    const { data, media } = current(), lookup = exerciseMap(data);
    stageRest.textContent = w.stage_rest_s + 's';
    cycleCount.textContent = w.cycles == null ? '不预设' : w.cycles + ' 次';
    cycleRecovery.textContent = w.cycles === 1 ? '不适用' : w.cycle_rest_s == null ? '手动继续' : w.cycle_rest_s + 's';
    const summaryValue = summarizeWod(w);
    summary.hidden = !summaryValue.segment_count;
    summary.textContent = summaryValue.segment_count ? '每次循环 ' + summaryValue.segment_count + ' 个动作' +
      (completeStages() ? ' · ' + lengthSummary(summaryValue) : '') : '';
    if (sorting?.kind === 'stages') {
      const cards = w.stages.map((stage,i) => {
        const strip = el('span','wod-collapsed-strip');
        for (const ref of stagePreview(stage)) strip.append(thumb(lookup.get(ref.exercise_id), media, urls));
        if (stageSegments(stage)>4) strip.append(meta('+'+(stageSegments(stage)-4)));
        const title = el('strong','', 'Stage '+stageLetter(i));
        const caption = el('div','wod-stage-sort-caption',title,meta(timingLabel(stage)+' · '+stageSegments(stage)+' 个动作'),strip);
        const grip = named(button(gripIcon(),null,'gym-sort-grip'),'调整 Stage '+stageLetter(i)+' 的顺序');
        const row = el('section','wod-stage gym-sort-item wod-stage-sort-row', caption, grip);
        row.dataset.stageId = row.dataset.sortId = stage.id;
        return row;
      });
      stages.replaceChildren(...cards); installOrder(stages,w.stages); return;
    }
    let activeList = null, activeItems = null;
    const cards = w.stages.map((stage, i) => {
      const isOpen = openStage === stage.id;
      const card = el('section', 'wod-stage'); card.dataset.stageId = stage.id;
      const total = stageSegments(stage);
      const tog = tap('', () => { openStage = isOpen ? null : stage.id; repaint(); }, 'wod-stage-toggle');
      tog.setAttribute('aria-expanded', String(isOpen));
      tog.disabled = Boolean(sorting);
      const details = [timingLabel(stage), total + ' 个动作'];
      tog.append(el('strong', '', 'Stage ' + stageLetter(i)), meta(details.join(' · ')), arrow());
      const settings = named(button(el('span', 'tool-face', settingsGlyph()),
        () => stageSettings(w, stage, i, repaint), 'secondary-tool wod-stage-setup'), 'Stage ' + stageLetter(i) + ' 设置');
      settings.disabled = Boolean(sorting);
      const header = el('div', 'wod-stage-head', tog, settings);
      header.classList.toggle('expanded', isOpen);
      card.append(header);
      if (isOpen) {
        const actionList = el('div','wod-action-list');
        const managingActions = sorting?.kind === 'actions' && sorting.id === stage.id;
        stage.exercises.forEach((ref, j) => {
          const ex = lookup.get(ref.exercise_id);
          const label = displayName(ref,lookup);
          if (managingActions) {
            const erase = named(button(circleMinus(), () => {
              // A prior drag reorders the draft without recreating these rows.
              // Delete by stable instance ID, never the captured render index.
              const index = stage.exercises.findIndex(item => item.id === ref.id);
              if (index === -1) return;
              const next = stage.exercises[index+1] ?? stage.exercises[index-1];
              const focused = document.activeElement === erase;
              stage.exercises.splice(index,1);
              if (!stage.exercises.length) sorting = null;
              repaint();
              announce('已移除 ' + label);
              if (focused) {
                const target = next ? stages.querySelector('[data-wod-instance-id="'+next.id+'"] .wod-action-remove') :
                  stages.querySelector('[data-stage-id="'+stage.id+'"] .wod-add-exercise');
                target?.focus({preventScroll:true});
              }
            }, 'wod-action-remove'), '移除' + label);
            const caption = el('div','wod-exercise-main',thumb(ex,media,urls),el('span','',label),...(!ex?[meta('已删除')]:[]));
            const row = el('div', 'wod-picked-exercise gym-sort-item wod-manage-row', erase, caption);
            if (total > 1) row.append(named(button(gripIcon(),null,'gym-sort-grip'),'调整 '+label+' 的顺序'));
            else row.classList.add('wod-manage-single');
            row.dataset.wodExerciseId = ref.exercise_id;
            row.dataset.wodInstanceId = row.dataset.sortId = ref.id;
            actionList.append(row); return;
          }
          const main = tap('', () => pickExercise(current, chosen => {
            const next = makeExerciseRef(chosen[0]); stage.exercises[j] = { ...ref, exercise_id: next.exercise_id, name: next.name }; repaint();
          }, true), 'wod-exercise-main');
          named(main, '更换' + label);
          main.append(thumb(ex, media, urls), el('span', '', label), ...(!ex ? [meta('已删除')] : []));
          const row = el('div', 'wod-picked-exercise', main); row.dataset.wodExerciseId = ref.exercise_id; row.dataset.wodInstanceId = ref.id;
          actionList.append(row);
        });
        card.append(actionList);
        if (managingActions && total > 1) { activeList = actionList; activeItems = stage.exercises; }
        const append = tap('＋ 添加动作', () => pickExercise(current, chosen => {
          stage.exercises.push(...chosen.map(makeExerciseRef)); repaint();
        }, false, 99-stage.exercises.length), 'wod-add-exercise');
        append.disabled = Boolean(sorting) || stage.exercises.length >= 99;
        const controls = el('div','wod-sort-footer wod-action-footer');
        footer(controls,append,{kind:'actions',id:stage.id},managingActions,!sorting && total>0);
        card.append(controls);
      } else {
        const strip = el('span', 'wod-collapsed-strip');
        for (const ref of stagePreview(stage)) strip.append(thumb(lookup.get(ref.exercise_id), media, urls));
        if (stageSegments(stage) > 4) strip.append(meta('+' + (stageSegments(stage) - 4)));
        if (stage.exercises.length) card.append(strip);
      }
      return card;
    });
    stages.replaceChildren(...cards);
    if (activeList) installOrder(activeList,activeItems);
  }
  repaint();
}

function numeric(validation, label, v, min, max, unit, showCaption = true) {
  const n = input(label, v);
  n.type = 'number'; n.inputMode = 'numeric'; n.min = min; n.max = max; n.step = 1; n.required = true;
  // Mode-dependent values already have a visible parent option above them.
  // Keep the separate numeric row and its own accessible input name.
  const row = el('label', 'wod-field', ...(showCaption ? [el('span', '', label)] : []), n, meta(unit));
  n.addEventListener('input', validation.refresh);
  n.addEventListener('change', validation.refresh);
  return { n, row, read() {
    if (!n.validity.valid) validation.fail(label + '应为 ' + min + '–' + max + ' 的整数', () => row.hidden || n.validity.valid, n);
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
function wodSettings(w, repaint) {
  const p = sheet('WOD 设置');
  p.dialog.classList.add('wod-settings');
  const validation = validationFeedback(p);
  const stageGap = numeric(validation, 'Stage 间休息', w.stage_rest_s, 0, 3600, '秒');
  const times = numeric(validation, '次数', w.cycles ?? 1, 1, 99, '次', false);
  const gap = numeric(validation, '循环间休息', w.cycle_rest_s ?? 60, 0, 3600, '秒', false);
  let manual = w.cycles == null, wait = w.cycle_rest_s == null;
  function visibility() {
    const single = !manual && times.n.valueAsNumber === 1;
    times.row.hidden = manual; gapMode.hidden = single; gap.row.hidden = single || wait;
    validation.refresh();
  }
  const loops = selectMode('循环次数', [['manual', '不预设'], ['fixed', '固定次数']],
    manual ? 'manual' : 'fixed', v => { manual = v === 'manual'; visibility(); });
  const gapMode = selectMode('循环间恢复', [['manual', '手动继续'], ['fixed', '定时休息']],
    wait ? 'manual' : 'fixed', v => { wait = v === 'manual'; visibility(); });
  times.n.oninput = visibility; visibility();
  p.body.append(el('div', 'wod-group-title', el('h3', '', 'Stage')),
    el('div', 'wod-fields', stageGap.row),
    el('div', 'wod-group-title', el('h3', '', '循环')),
    el('div', 'wod-fields', loops, times.row, gapMode, gap.row),
    el('p', 'wod-note', 'Stage 间与循环间仅计对应休息，不叠加'));
  finish(p, '完成', () => {
    validation.reset();
    const cycles = manual ? null : times.read();
    const values = { stage_rest_s: stageGap.read(),
      cycles, cycle_rest_s: cycles === 1 ? w.cycle_rest_s : wait ? null : gap.read() };
    Object.assign(w, values); p.dialog.close(); repaint();
  });
}
function stageSettings(w, stage, index, repaint) {
  const p = sheet('Stage ' + stageLetter(index) + ' 设置');
  const validation = validationFeedback(p);
  const work = numeric(validation, 'ON（工作）', stage.on_s, 1, 3600, '秒');
  const rest = numeric(validation, 'OFF（动作间休息）', stage.off_s, 0, 3600, '秒');
  p.body.append(el('div', 'wod-fields', work.row, rest.row));
  function back() { p.dialog.close(); repaint(); }
  finish(p, '完成', () => {
    validation.reset();
    const v = { on_s: work.read(), off_s: rest.read() };
    Object.assign(stage, v); back();
  });
  p.body.append(tap('移除 Stage', () => {
    const c = sheet('移除 Stage ' + stageLetter(index) + '？', '取消');
    c.body.append(button('移除 Stage', () => { w.stages.splice(index, 1); c.dialog.close(); back(); }, 'menu danger'));
  }, 'menu danger'));
}

function pickExercise(current, apply, replace = false, limit = 99) {
  const p = sheet(replace ? '更换动作' : '选择动作');
  p.dialog.classList.add('wod-picker');
  const validation = validationFeedback(p);
  const { data, media } = current(), urls = photoURLs(), chosen = new Map();
  p.dialog.addEventListener('close', () => urls.release(), { once: true });
  const { search, erase, view } = catalogSearch('搜索 HIIT 动作');
  const rows = el('div', 'wod-pick-list');
  const done = finish(p, '完成', () => {
    validation.reset();
    if (!chosen.size) return;
    if (chosen.size > limit) validation.fail('每个 Stage 最多可添加 99 个动作', () => chosen.size <= limit);
    apply([...chosen.values()]); p.dialog.close();
  });
  done.disabled = true;
  const status = meta(''); status.role = 'status';
  p.body.append(view, status, rows);
  function selection() {
    validation.refresh();
    status.textContent = replace ? '选择一个替代动作' : chosen.size ? '已选 ' + chosen.size + ' 项 · 按选择顺序添加' : '可多选，按选择顺序添加';
    done.disabled = !chosen.size;
    const order = [...chosen.keys()];
    for (const b of rows.children) {
      if (!b.dataset.exerciseId) continue;
      const pos = order.indexOf(b.dataset.exerciseId);
      b.setAttribute('aria-pressed', String(pos >= 0));
      updatePickerNumber(b.querySelector('.picker-number'), pos + 1);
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
      b.append(thumb(ex, media, urls), el('strong', '', ex.name), el('span', 'wod-check', el('span', 'picker-number')));
      return b;
    }));
    if (!rows.children.length) rows.append(el('p', 'wod-note', '没有匹配的动作'));
    selection();
  }
  bindCatalogSearch(search, erase, show);
  show();
}
