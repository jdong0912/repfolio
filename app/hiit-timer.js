import { el, button, image, sheet, field, input } from './ui.js';
import { photoURLs } from './photos.js';
import { hiitExercises, exerciseIcon } from './hiit-model.js';
import { gymDisplayOrder } from './gym-order.js';
import { gymTitle } from './model.js';
import { parseCardioMetric, formatCardioTime } from './cardio-model.js';
import {
  snapshotWod, createRun, phaseDuration, phaseSeconds, phaseIdentity, referenceAt, workAfter,
  startRun, pauseRun, resumeRun, finishRun, continueCycle, sampleRun, restoredRun,
  matchingRecordedRun, saveHiitRecord,
} from './hiit-timer-model.js';

const planKey = 'repfolio.hiit-timer.plan.v1';
const progressKey = 'repfolio.hiit-timer.progress.v1';
const soundKey = 'repfolio.hiit-timer.sound.v1';
const defaultSound = () => ({enabled:true,volume:.5});
const stageName = i => 'Stage ' + (i < 26 ? String.fromCharCode(65+i) : i+1);
const phaseCopy = {
  prepare:['READY','准备开始'],work:['ON','动作时间'],rest:['OFF','动作间休息'],
  'stage-rest':['Stage 间休息','REST'],'cycle-rest':['循环间恢复','REST'],
  'manual-rest':['循环间恢复','手动继续'],
};
const noopAudio = () => ({enabled:true,ready:false,unlock:async()=>false,emit:()=>false,
  cancel(){},setEnabled(){},setVolume(){},dispose(){}});
const mono = () => Math.floor(performance.now());
// Device-only preference; it does not modify a WOD or any history. Keep
// a validated in-memory fallback if the browser denies localStorage.
function readSoundPreference() {
  try {
    const value = JSON.parse(localStorage.getItem(soundKey) ?? 'null');
    return {enabled:typeof value?.enabled === 'boolean' ? value.enabled : true,
      volume:Number.isFinite(value?.volume) ? Math.max(0,Math.min(1,value.volume)) : .5};
  } catch { return defaultSound(); }
}
const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
const named = (node,label) => { node.setAttribute('aria-label',label); return node; };
const setHidden = (node, hidden) => { node.hidden = hidden; };
const timerTime = seconds => seconds >= 3600
  ? Math.floor(seconds/3600) + ':' + String(Math.floor(seconds/60)%60).padStart(2,'0') + ':' + String(seconds%60).padStart(2,'0')
  : Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');

function speakerGlyph() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  for (const [cls,d] of [['','M4 9v6h4l5 4V5L8 9H4Z'],['tone-waves','M16 9a4.3 4.3 0 0 1 0 6m2.6-8.6a8 8 0 0 1 0 11.2'],['tone-slash','m4 3 16 18']]) {
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d',d); if (cls) path.setAttribute('class',cls); svg.append(path);
  }
  return svg;
}

// Screen Wake Lock is a best-effort enhancement, never evidence that the
// timer or its cues can execute with the document hidden.
function stayAwake(onChange) {
  let sentinel = null, generation = 0, wanted = false, state = 'idle';
  function publish(next) { state = next; onChange(); }
  async function request() {
    wanted = true;
    const ticket = ++generation;
    if (!navigator.wakeLock?.request || document.hidden) return publish('failed');
    publish('pending');
    try {
      const lease = await navigator.wakeLock.request('screen');
      if (!wanted || ticket !== generation || document.hidden) {
        await lease.release().catch(()=>{}); return;
      }
      sentinel = lease;
      if (lease.released) { sentinel = null; publish('failed'); return; }
      publish('held');
      lease.addEventListener('release', () => {
        if (sentinel !== lease) return;
        sentinel = null; if (wanted) publish('failed');
      }, { once:true });
    } catch { if (wanted && ticket === generation) publish('failed'); }
  }
  function release() {
    ++generation; wanted = false;
    const lease = sentinel; sentinel = null;
    lease?.release().catch(()=>{});
    if (state !== 'idle') publish('idle');
  }
  return { request, release, get state(){return state;} };
}

// One recoverable per-tab execution draft. These checkpoints are not personal
// training records; no IndexedDB write occurs until the user explicitly saves.
export function mountHiitTimer({current, commit, onChange = ()=>{}, createAudio = noopAudio}) {
  let active = null, pending = null, storedId = null, checkpointFailed = false;
  let soundPreference = readSoundPreference();
  function saveSoundPreference(enabled,volume) {
    soundPreference = {enabled,volume};
    try { localStorage.setItem(soundKey,JSON.stringify(soundPreference)); } catch {}
  }
  function removeCheckpoint() {
    storedId = null;
    try { sessionStorage.removeItem(progressKey); sessionStorage.removeItem(planKey); } catch {}
  }
  function clear() {
    pending = null; removeCheckpoint();
    onChange();
  }
  function restoreCheckpoint() {
    try {
      const stored = JSON.parse(sessionStorage.getItem(planKey) ?? 'null');
      const progress = JSON.parse(sessionStorage.getItem(progressKey) ?? 'null');
      if (!stored || !progress || stored.run_id !== progress.id) return removeCheckpoint();
      const run = restoredRun(stored.wod,progress);
      if (!run || matchingRecordedRun(current().data,stored.wod,run)) return removeCheckpoint();
      pending = {wod:stored.wod,run};
      storedId = run.id;
    } catch { removeCheckpoint(); }
  }
  restoreCheckpoint();
  function checkpoint(wod, run) {
    if (run.status === 'ready') return;
    pending = {wod,run};
    try {
      if (storedId !== run.id) {
        sessionStorage.setItem(planKey,JSON.stringify({run_id:run.id,wod}));
        storedId = run.id;
      }
      sessionStorage.setItem(progressKey,JSON.stringify(run));
      checkpointFailed = false;
    } catch { checkpointFailed = true; }
  }
  function reset() {
    soundPreference = defaultSound();
    try { localStorage.removeItem(soundKey); } catch {}
    if (active) active.discard();
    else clear();
  }
  function open(wod = null) {
    if (active) return;
    if (pending && matchingRecordedRun(current().data,pending.wod,pending.run)) clear();
    // A second plan never silently replaces an unfinished execution.
    if (pending && wod && pending.wod.id !== wod.id) {
      const p = sheet('还有未保存的 HIIT', '取消');
      p.body.append(el('p','hint','请先处理「'+pending.wod.name+'」的计时'),
        button('返回计时',()=>{p.dialog.close();open();},'primary'));
      return;
    }
    if (!pending && !wod) return;
    const source = pending ?? {wod:snapshotWod(wod,current().data), run:null};
    const plan = source.wod;
    let run = source.run ?? createRun(plan);
    let disposed = false, discardOnClose = false, saving = false, overlayOpen = false, result = false;
    let interruption = source.run?.status === 'paused' ? '已恢复未保存的计时，请手动继续' : '';
    let lastTick = 0, lastWall = 0, lastCheckpoint = '', interval = null;
    let audio;
    try { audio = createAudio(soundPreference); }
    catch { audio = noopAudio(); }
    let {enabled,volume} = soundPreference;
    let cueGeneration = 0;
    const scope = new AbortController();
    const listen = {signal:scope.signal};
    const {data,media} = current(), lookup = new Map(hiitExercises(data).map(ex=>[ex.id,ex]));
    const urls = photoURLs();
    const p = sheet(plan.name,'取消');
    p.dialog.classList.add('hiit-timer');
    p.heading.title = plan.name;
    p.dialog.setAttribute('closedby','none');
    p.dialog.setAttribute('data-timer-state',run.status);
    const closeControl = p.dialog.querySelector('.bar-tools button');
    closeControl.onclick = leave;
    p.dialog.addEventListener('cancel', e=>{
      e.preventDefault(); if (!saving && !overlayOpen) leave();
    });
    active = {
      discard() {
        discardOnClose = true; clear(); if (p.dialog.open) p.dialog.close();
      },
    };
    const wake = stayAwake(()=>{ if (!disposed && !result) renderNotice(); });
    const speaker = named(button(speakerGlyph(),()=>run.status==='running'?toggleAudio():soundSettings(),'timer-sound-button'),'提示音与试听');
    p.dialog.querySelector('.bar-tools').prepend(speaker);
    const cycle = el('span','timer-cycle');
    const stage = el('span','timer-stage');
    const position = el('div','timer-position',cycle,stage);
    const phaseLabel = el('strong','timer-phase-label');
    const phaseDetail = el('span','timer-phase-detail');
        const digits = el('div','timer-digits','00:03');
    digits.setAttribute('role','timer'); digits.setAttribute('aria-label','当前阶段时间');
    const timeCaption = el('span','timer-time-caption');
    const track = el('div','timer-track',el('i'));
    track.setAttribute('aria-hidden','true');
    const currentLabel = el('span','timer-exercise-label');
    const exerciseName = el('h3','timer-exercise-name');
    const hero = el('div','timer-artwork');
    const nextLabel = el('span','timer-next-label');
    const nextName = el('strong','timer-next-name');
    const nextArt = el('span','timer-next-art');
    const nextTiming = el('span','timer-next-timing');
    const next = el('div','timer-next',nextArt,el('div','timer-next-copy',nextLabel,nextName),nextTiming);
    const face = el('section','timer-face',
      el('div','timer-phase',phaseLabel,phaseDetail),digits,timeCaption,track,
      el('div','timer-exercise',currentLabel,exerciseName,hero));
    const primary = button('开始训练',mainAction,'primary timer-primary');
    const alternate = button('暂停恢复',()=>pause(''),'timer-secondary');
    const live = el('p','timer-live');
    live.role = 'status';
    const notice = el('p','timer-notice');
    const controls = el('div','timer-controls',next,el('div','timer-buttons',primary,alternate),notice,live);
    p.body.append(position,face,controls);
    let paintedHero = null, paintedNext = null, paintedPhase = null, paintedStatus = null;
    const updateArtwork = (host,ref,last)=>{
      const key = ref?.exercise_id ?? null;
      if (last === key) return key;
      if (!ref) { host.replaceChildren(); return key; }
      const exercise = lookup.get(ref.exercise_id);
      const fallback = exercise ? exerciseIcon(exercise) : '/icon-hiit.svg';
      const src = exercise && urls.get(media.get(exercise.image));
      const art = image(src || fallback);
      const placeholder = el('span','timer-placeholder-copy','暂无动作插画');
      function state(missing) {
        const isHero = host===hero;
        host.classList.toggle('is-placeholder',missing && isHero);
        if (isHero) placeholder.hidden = !missing;
      }
      if (src) art.addEventListener('error',()=>{art.src=fallback;state(fallback==='/icon-hiit.svg');},{once:true});
      host.replaceChildren(art,...(host===hero?[placeholder]:[]));
      state(!src && fallback==='/icon-hiit.svg');
      return key;
    };
    const cue = payload => {
      if (!disposed && !document.hidden && enabled) audio.emit(payload);
    };
    function cancelCues() {
      ++cueGeneration;
      audio.cancel();
    }
    function startCue() {
      const kind = run.phase.kind;
      if (kind === 'prepare') return {kind:'countdown',seconds:phaseSeconds(plan,run)};
      return {kind};
    }
    function gestureCue(payload, test = false) {
      // Unlock synchronously within the trusted click. Never delay the clock
      // on audio; emit its boundary only if asynchronous setup is still fresh.
      const g = ++cueGeneration, identity = phaseIdentity(run), status = run.status, at = mono();
      let unlocked;
      try { unlocked = audio.unlock(); }
      catch { return renderNotice(); }
      Promise.resolve(unlocked).then(ok=>{
        if (disposed || g !== cueGeneration || !ok || document.hidden ||
            phaseIdentity(run) !== identity || run.status !== status || mono()-at > 300) return;
        if (payload && (test || status === 'running')) cue(payload);
      }).catch(()=>{}).finally(()=>{if (!disposed && !result) renderNotice();});
    }
    function toggleAudio() {
      if (!enabled) {
        enabled = true; audio.setEnabled(true);
        gestureCue(null);
      } else {
        enabled = false; cancelCues(); audio.setEnabled(false);
      }
      saveSoundPreference(enabled,volume);
      renderAudio();
      if (!result) renderNotice();
    }
    function renderAudio() {
      speaker.classList.toggle('is-muted',!enabled);
      speaker.setAttribute('aria-pressed',String(enabled));
      speaker.setAttribute('aria-label',run.status==='running'?(enabled?'关闭提示音':'开启提示音'):'提示音与试听');
      speaker.title = enabled ? '提示音 '+Math.round(volume*100)+'%' : '提示音已关闭';
    }
    function soundSettings() {
      if (run.status === 'running' || result || overlayOpen) return;
      const setting = sheet('提示音','完成');
      overlayOpen = true;
      const enable = button(enabled?'已开启':'已关闭',()=>{
        toggleAudio(); text(enable,enabled?'已开启':'已关闭'); enable.setAttribute('aria-pressed',String(enabled));
        level.disabled = listenTone.disabled = !enabled;
      },'timer-sound-toggle');
      enable.setAttribute('aria-pressed',String(enabled));
      const level = input('提示音音量',Math.round(volume*100));
      level.type = 'range'; level.min = '0'; level.max = '100'; level.step = '5'; level.disabled = !enabled;
      const pct = el('span','timer-volume-value',Math.round(volume*100)+'%');
      const listenTone = button('试听提示音',()=>gestureCue({kind:'work'},true),'primary');
      listenTone.disabled = !enabled;
      level.oninput = () => {
        volume = level.valueAsNumber/100; audio.setVolume(volume); saveSoundPreference(enabled,volume);
        text(pct,level.value+'%'); renderAudio();
      };
      setting.body.append(el('div','timer-sound-row',el('span','','提示音'),enable),
        el('div','timer-sound-row',level,pct),listenTone,
        el('p','hint','建议训练前试听。静音模式可能听不到提示音，后台音乐由系统管理'));
      setting.dialog.addEventListener('close',()=>{overlayOpen=false;renderAudio();renderNotice();},{once:true});
    }
    function renderNotice() {
      const parts = [];
      if (interruption) parts.push(interruption);
      else if (run.status === 'ready') parts.push('保持前台与亮屏 · 点扬声器试听');
      else if (run.status === 'running' && wake.state !== 'held') parts.push('请保持屏幕点亮');
      else if (run.status === 'running') parts.push('保持亮屏中 · 切到后台会暂停');
      else parts.push('暂停时间不计入记录');
      if (enabled && run.status === 'running' && !audio.ready) parts.push('提示音未就绪，仅视觉提示');
      if (checkpointFailed) parts.push('暂不能恢复关闭后的计时');
      text(notice,parts.join(' · '));
    }
    function render() {
      if (disposed || result) return;
      if (run.status === 'finished') return renderResult();
      const phase = run.phase;
      const identity = phaseIdentity(run);
      const work = phase.kind === 'prepare' ? workAfter(plan,phase) : phase.kind === 'work' ? phase : workAfter(plan,phase);
      const ref = referenceAt(plan,work);
      const isWork = phase.kind === 'work';
      const followingPhase = isWork ? workAfter(plan,phase) : null;
      const following = referenceAt(plan,followingPhase);
      const positionPhase = work ?? phase;
      const changed = identity !== paintedPhase || run.status !== paintedStatus;
      if (changed) {
        p.dialog.dataset.timerState = run.status;
        p.dialog.dataset.timerPhase = phase.kind;
        text(cycle,(phase.kind==='cycle-rest'||phase.kind==='manual-rest'?'下一循环 ':'循环 ')+(positionPhase.cycle+1)+(plan.cycles == null?'':' / '+plan.cycles));
        text(stage,stageName(positionPhase.stage)+' · '+(isWork?'动作 ':'下一动作 ')+(positionPhase.action+1)+' / '+plan.stages[positionPhase.stage].exercises.length);
        text(phaseLabel,run.status==='paused'?'已暂停':phaseCopy[phase.kind][0]);
        text(phaseDetail,run.status==='paused'?phaseCopy[phase.kind][0]+' · '+phaseCopy[phase.kind][1]:run.status==='ready'?'准备就绪':phaseCopy[phase.kind][1]);
        text(currentLabel,isWork?'当前动作':(phase.kind==='prepare'?'首个动作':'下一动作')+' · ON '+plan.stages[positionPhase.stage].on_s+'s');
        text(exerciseName,ref?.name ?? '');
        exerciseName.classList.toggle('timer-name-long',(ref?.name.length ?? 0)>32);
        exerciseName.classList.toggle('timer-name-very-long',(ref?.name.length ?? 0)>70);
        text(timeCaption,run.status==='ready'?'首个动作时长 · 启动后准备 3 秒':run.status==='paused'?'训练计时已暂停':phase.kind==='manual-rest'?'已恢复':isWork?'本动作剩余':'剩余时间');
        paintedHero = updateArtwork(hero,ref,paintedHero);
        const paused = run.status === 'paused';
        let nextCaption;
        if (following) nextCaption = '接下来 · '+stageName(followingPhase.stage);
        else if (isWork) nextCaption = '最后一个动作';
        else if (phase.kind==='manual-rest') nextCaption = paused?'继续后手动开始下一循环':'恢复完成后开始下一循环';
        else if (phase.kind==='prepare') nextCaption = run.status==='ready'
          ? plan.stages.length+' 个 Stage · '+(plan.cycles===null?'循环至手动结束':'循环 '+plan.cycles+' 次')
          : paused?'继续后恢复准备倒计时':'准备结束即开始';
        else nextCaption = paused?'继续后恢复倒计时':'休息结束即开始';
        text(nextLabel,nextCaption);
        text(nextName,following?.name ?? '');
        text(nextTiming,following?'ON '+plan.stages[followingPhase.stage].on_s+'s':'');
        setHidden(nextTiming,!following);
        paintedNext = updateArtwork(nextArt,following,paintedNext);
        setHidden(nextArt,!following);
        setHidden(nextName,!following);
        next.classList.toggle('timer-next-simple',!following);
        text(primary,run.status==='ready'?'开始训练':run.status==='paused'?'继续训练':phase.kind==='manual-rest'?'开始下一循环':'暂停');
        setHidden(alternate,run.status!=='running'||phase.kind!=='manual-rest');
        text(closeControl,run.status==='ready'?'取消':'结束');
        renderAudio();
        // Speak phase/name changes only; do not announce every timer tick.
        text(live, run.status === 'paused' ? '已暂停' : run.status === 'running' ? phaseCopy[phase.kind].join(' ')+' · '+ref?.name : '');
        paintedPhase = identity; paintedStatus = run.status;
      }
      const displayed = timerTime(run.status==='ready'?plan.stages[0].on_s:phaseSeconds(plan,run));
      text(digits,displayed);
      digits.classList.toggle('timer-long-digits',displayed.length>5);
      const duration = phaseDuration(plan,phase);
      track.classList.toggle('is-indeterminate',duration===null);
      if (duration) track.firstElementChild.style.transform = 'scaleX(' + Math.max(0, 1-run.phase_ms/duration) + ')';
      renderNotice();
    }
    function check(force=false) {
      const key = phaseIdentity(run)+':'+run.status+':'+Math.floor(run.phase_ms/1000);
      if (force || key !== lastCheckpoint) {
        lastCheckpoint = key; checkpoint(plan,run);
      }
    }
    function stopTick() {
      clearInterval(interval); interval = null;
      wake.release();
    }
    function tick(quiet = false) {
      if (run.status !== 'running') return;
      if (document.hidden) {
        // Defensive fallback if the browser suppresses/delays visibilitychange.
        run = pauseRun(run); stopTick(); cancelCues(); interruption='应用离开前台，已暂停';
        check(true); render(); return;
      }
      const old = run, oldId = phaseIdentity(old), oldSecond = phaseSeconds(plan,old);
      const now = mono(), wall = Date.now();
      const sample = sampleRun(plan,run,lastTick,now,wall-lastWall);
      lastTick = now; lastWall = wall; run = sample.run;
      if (sample.interrupted) {
        stopTick(); cancelCues(); interruption='计时中断，已暂停在最近确认的位置';
      } else if (run.status === 'finished') {
        stopTick(); cancelCues();
        if (!quiet && run.ended === 'complete') cue({kind:'complete'});
      } else {
        const changed = oldId !== phaseIdentity(run);
        const second = phaseSeconds(plan,run);
        if (!quiet && changed) { cancelCues(); cue({kind:run.phase.kind}); }
        else if (!quiet && oldSecond !== second && second >= 1 && second <= 3 &&
          phaseDuration(plan,run.phase)!==null) cue({kind:'countdown',seconds:second});
      }
      check(); render();
    }
    function beginTick() {
      lastTick = mono(); lastWall = Date.now(); interruption='';
      interval = setInterval(tick,125);
      wake.request();
      check(true); render();
    }
    function mainAction() {
      if (run.status === 'ready') {
        run = startRun(run); gestureCue(startCue()); beginTick();
      } else if (run.status === 'paused') {
        run = resumeRun(run); gestureCue(startCue()); beginTick();
      } else if (run.phase.kind === 'manual-rest') {
        tick();
        if (run.status !== 'running') return;
        cancelCues();
        run = continueCycle(plan,run);
        gestureCue(startCue()); if (wake.state !== 'held') wake.request(); check(true);render();
      } else pause('');
    }
    function pause(reason) {
      if (run.status !== 'running') return;
      // Count only the last small, observable interval. On hide, cancel
      // audio first and do not emit a transition even if exactly at deadline.
      cancelCues();
      const now = mono();
      const sample = sampleRun(plan,run,lastTick,now,Date.now()-lastWall);
      run = pauseRun(sample.run);
      stopTick();
      interruption = sample.interrupted?'计时中断，已暂停在最近确认的位置':reason;
      check(true);render();
    }
    function hide() {
      if (run.status === 'running') pause('应用离开前台，已暂停');
      else cancelCues();
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();},listen);
    window.addEventListener('pagehide',hide,listen);

    function confirmDiscard() {
      if (overlayOpen) return;
      overlayOpen = true;
      const confirm = sheet('不保存这次 HIIT？','返回');
      confirm.body.append(el('p','hint','本次计时不会写入训练记录'),
        button('不保存',()=>{
          discardOnClose = true; clear(); confirm.dialog.close(); p.dialog.close();
        },'menu danger'));
      confirm.dialog.addEventListener('close',()=>{overlayOpen=false;},{once:true});
    }
    function leave() {
      if (saving || overlayOpen) return;
      if (run.status === 'ready') {
        discardOnClose = true; clear(); p.dialog.close(); return;
      }
      if (result) return confirmDiscard();
      pause('');
      if (run.status === 'finished') return;
      overlayOpen = true;
      const confirm = sheet('结束本次 HIIT？','返回计时');
      confirm.body.append(el('p','hint','已暂停，结束后可选择保存实际计时时长'),
        button('结束训练',()=>{
          run = finishRun(run); check(true); confirm.dialog.close(); render();
        },'menu danger'));
      confirm.dialog.addEventListener('close',()=>{overlayOpen=false;},{once:true});
    }
    function renderResult() {
      result = true; stopTick();
      p.dialog.dataset.timerState = 'finished';
      p.dialog.dataset.timerPhase = 'finished';
      text(closeControl,'关闭');
      speaker.hidden = true;
      const duration_s = Math.floor(run.elapsed_ms/1000);
      const sub = run.ended === 'complete' ? 'WOD 已完成' : run.ended === 'limit' ? '已达到有氧计时上限' : '本次训练已结束';
      const resultTitle = el('h3','timer-result-title',sub);
      const headline = el('div','timer-result',resultTitle,el('span','timer-result-label','实际计时时长'),
        el('strong','timer-result-time',formatCardioTime(duration_s)),
        el('p','timer-result-explanation','含实际恢复时间，不含准备倒计时和暂停'),
        el('dl','timer-result-counts',
          el('div','',el('dt','','完整循环'),el('dd','',String(run.completed_cycles))),
          el('div','',el('dt','','完整动作'),el('dd','',String(run.completed_actions)))));
      const gyms = gymDisplayOrder(current().data);
      const gym = el('select'); named(gym,'健身房（可选）'); gym.add(new Option('未选择',''));
      for (const g of gyms) gym.add(new Option(gymTitle(g),g.id));
      const hr = input('平均心率（可选）');
      hr.type='text'; hr.inputMode='numeric'; hr.maxLength=3; hr.placeholder='bpm';
      const save = button('保存训练记录',()=>{
        if (!duration_s || saving) return;
        let avgHr;
        // Report input validation before sheet.run makes its fields inert.
        try { avgHr = parseCardioMetric(hr.value,'avg_hr_bpm'); }
        catch (e) { hr.setCustomValidity(e.message); hr.reportValidity(); return; }
        hr.setCustomValidity('');
        const selectedId = gym.value;
        return p.run(async()=>{
          saving=true;
          try {
            // The commit owns actual local persistence/conflict handling.
            // Resolve the optional gym again within the write; do not attach
            // a stale ID or fabricate a replacement from its name.
            await commit(draft=>{
              const selected = selectedId ? draft.gyms.find(g=>g.id===selectedId) : null;
              if (selectedId && !selected) throw new Error('所选健身房已不存在，请重新选择');
              saveHiitRecord(draft,plan,run,{gym:selected,avgHr});
            });
            discardOnClose = true; clear();
            if (p.dialog.open) p.dialog.close();
          } finally { saving=false; }
        });
      },'primary timer-primary');
      hr.oninput = ()=>{hr.setCustomValidity('');};
      save.disabled = !duration_s;
      const note = el('p','timer-notice',duration_s?'将保存到训练记录 · HIIT':'不足 1 秒，尚无可保存的计时时长');
      p.body.replaceChildren(headline,
        el('div','timer-result-fields',
          ...(gyms.length ? [field('健身房（可选）',gym)] : []),field('平均心率（可选）',hr)),
        el('div','timer-result-actions',save,button('不保存',confirmDiscard,'timer-secondary danger'),note));
      resultTitle.tabIndex = -1;
      resultTitle.focus({preventScroll:true});
    }
    p.dialog.addEventListener('close',()=>{
      disposed = true;
      scope.abort(); stopTick();
      cancelCues(); audio.dispose();
      urls.release();
      if (!discardOnClose && !saving && run.status!=='ready') {
        run = pauseRun(run); checkpoint(plan,run);
      }
      active = null;
      onChange();
    },{once:true});
    render();
  }
  return {
    open, reset,
    get pending(){return pending;},
    get checkpointFailed(){return checkpointFailed;},
  };
}
