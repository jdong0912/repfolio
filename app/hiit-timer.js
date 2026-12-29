import { el, button, image, sheet, field, input } from './ui.js';
import { photoURLs } from './photos.js';
import { hiitExercises, exerciseIcon } from './hiit-model.js';
import { gymDisplayOrder } from './gym-order.js';
import { gymTitle } from './model.js';
import { formatCardioTime } from './cardio-model.js';
import { hiitHeartRateFields } from './hiit-heart-rate.js';
import { createAudioProbe } from './hiit-audio-probe.js';
import {
  snapshotWod, createRun, phaseDuration, phaseSeconds, phaseIdentity, referenceAt, workAfter,
  startRun, pauseRun, resumeRun, finishRun, continueCycle, sampleRun, restoredRun, reopenManualRun,
  matchingRecordedRun, saveHiitRecord, crossedWorkHalfway,
} from './hiit-timer-model.js';

const planKey = 'repfolio.hiit-timer.plan.v1';
const progressKey = 'repfolio.hiit-timer.progress.v1';
const soundKey = 'repfolio.hiit-timer.sound.v1';
const defaultSound = () => ({enabled:true,volume:.5});
const stageName = i => 'Stage ' + (i < 26 ? String.fromCharCode(65+i) : i+1);
const phaseCopy = {
  prepare:'准备开始',work:'ON',rest:'OFF',
  'stage-rest':'Stage 间休息','cycle-rest':'循环间恢复',
  'manual-rest':'循环间恢复',
};
const noopAudio = () => ({enabled:true,ready:false,status:'unsupported',unlock:async()=>false,emit:()=>false,
  audition:async()=>'unsupported',cancelCue(){},cancel(){},setEnabled(){},setVolume(){},dispose(){},whenReleased:async()=>true});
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
const artBounds = new Map();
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
export function mountHiitTimer({current, commit, onChange = ()=>{}, onSaved = ()=>{}, createAudio = noopAudio}) {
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
    let resultForm = null, reviewReturn = null;
    let interruption = source.run?.status === 'paused' ? '已恢复未保存的计时，请手动继续' : '';
    let lastTick = 0, lastWall = 0, lastCheckpoint = '', interval = null;
    let audio;
    try { audio = createAudio(soundPreference); }
    catch { audio = noopAudio(); }
    let {enabled,volume} = soundPreference;
    // The comparison is lazy and belongs only to this open timer. In particular
    // its direct gesture must not overlap the ordinary receiver's audio graph.
    let probe = null, probePending = false, probeRefresh = null;
    const probeUnavailable = ()=>probePending || Boolean(probe?.busy || probe?.blocked);
    const stopProbe = ()=>probe?.cancel();
    let cueGeneration = 0;
    const scope = new AbortController();
    const listen = {signal:scope.signal};
    scope.signal.addEventListener('abort',()=>probe?.dispose(),{once:true});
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
      el('div','timer-phase',phaseLabel,phaseDetail),digits,track,
      el('div','timer-exercise',currentLabel,exerciseName,hero));
    const primary = button('开始训练',mainAction,'primary timer-primary');
    const alternate = button('暂停恢复',()=>pause(''),'timer-secondary');
    const live = el('p','timer-live');
    live.role = 'status';
    const notice = el('p','timer-notice');
    notice.role = 'status';
    const controls = el('div','timer-controls',next,notice,el('div','timer-buttons',primary,alternate),live);
    p.body.append(position,face,controls);
    let paintedHero = null, paintedNext = null, paintedPhase = null, paintedStatus = null;
    let lastCountdownBeat = null, alternateBeat = false;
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
      // Only packaged, same-origin illustrations have an intentional transparent
      // canvas. Measure its occupied vertical extent at display scale, then
      // shift/scale the intact SVG within the timer. Personal photos always
      // use ordinary contain; no pixels or stored references are modified.
      if (host === hero) {
        art.addEventListener('load',()=> {
          if (hero.firstElementChild !== art) return;
          hero.style.removeProperty('--art-top');
          hero.style.removeProperty('--art-height');
          if (art.getAttribute('src') !== fallback || fallback === '/icon-hiit.svg') return;
          const apply = ({top,height})=>{
            hero.style.setProperty('--art-top',String(top));
            hero.style.setProperty('--art-height',String(height));
          };
          if (artBounds.has(fallback)) return apply(artBounds.get(fallback));
          try {
            const size = 128, canvas = document.createElement('canvas');
            canvas.width = canvas.height = size;
            const ctx = canvas.getContext('2d',{willReadFrequently:true});
            if (!ctx) return;
            ctx.drawImage(art,0,0,size,size);
            const pixels = ctx.getImageData(0,0,size,size).data;
            let top = size, bottom = 0;
            for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
              if (pixels[(y*size+x)*4+3]) { top=Math.min(top,y);bottom=Math.max(bottom,y+1); }
            }
            if (bottom <= top) return;
            // Preserve an extra sample pixel around bounding edges.
            top=Math.max(0,top-1);bottom=Math.min(size,bottom+1);
            const bounds = {top:top/size,height:(bottom-top)/size};
            artBounds.set(fallback,bounds);
            apply(bounds);
          } catch { /* unsupported image readback: intact square contain fallback */ }
        });
      }
      if (src) art.addEventListener('error',()=>{art.src=fallback;state(fallback==='/icon-hiit.svg');},{once:true});
      if (host === hero) {
        host.style.removeProperty('--art-top');host.style.removeProperty('--art-height');
      }
      host.replaceChildren(art,...(host===hero?[placeholder]:[]));
      state(!src && fallback==='/icon-hiit.svg');
      return key;
    };
    const cue = payload => {
      if (!disposed && !document.hidden && enabled) audio.emit(payload);
    };
    function cancelCues(phaseOnly = false) {
      ++cueGeneration;
      if (phaseOnly) audio.cancelCue();
      else audio.cancel();
    }
    function startCue() {
      const kind = run.phase.kind;
      if (kind === 'prepare') return {kind:'countdown',seconds:phaseSeconds(plan,run)};
      return {kind};
    }
    function gestureCue(payload) {
      if (probeUnavailable()) return;
      // Unlock synchronously within the trusted click. Never delay the clock
      // on audio; emit its boundary only if asynchronous setup is still fresh.
      const g = ++cueGeneration, identity = phaseIdentity(run), status = run.status, at = mono();
      let unlocked;
      try { unlocked = audio.unlock(); }
      catch { return renderNotice(); }
      Promise.resolve(unlocked).then(ok=>{
        if (disposed || g !== cueGeneration || !ok || document.hidden ||
            phaseIdentity(run) !== identity || run.status !== status || mono()-at > 300) return;
        if (payload && status === 'running') cue(payload);
      }).catch(()=>{}).finally(()=>{if (!disposed && !result) renderNotice();});
    }
    function toggleAudio() {
      if (!enabled) {
        enabled = true; audio.setEnabled(!probeUnavailable());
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
        resetAudition();
        toggleAudio(); text(enable,enabled?'已开启':'已关闭'); enable.setAttribute('aria-pressed',String(enabled));
        refreshControls();
      },'timer-sound-toggle');
      enable.setAttribute('aria-pressed',String(enabled));
      const level = input('提示音音量',Math.round(volume*100));
      level.type = 'range'; level.min = '0'; level.max = '100'; level.step = '5'; level.disabled = !enabled;
      const pct = el('span','timer-volume-value',Math.round(volume*100)+'%');
      const auditionStatus = el('p','hint');
      auditionStatus.setAttribute('role','status');
      setHidden(auditionStatus,true);
      const auditionDetail = el('p','hint timer-audio-diagnostic');
      setHidden(auditionDetail,true);
      const auditionCopy = {
        rendered:'试听已完成，请确认是否听到。若无声音，可关闭再开启提示音重试',
        'zero-volume':'提示音音量为 0',
        'resume-timeout':'提示音启动超时，再点试听可重试',
        'render-timeout':'提示音未完成播放，再点试听可重试',
        'session-interrupted':'系统音频暂时被中断，请稍后重试',
        'context-interrupted':'系统音频暂时被中断，请重试',
        'session-policy':'当前无法与系统音频安全混播，请稍后重试',
        'context-suspended':'系统音频未启动，请重试',
        'resume-failed':'提示音启动失败，请重试',
        'cue-failed':'提示音播放请求失败，请重试',
        unsupported:'当前浏览器不支持提示音',
        cancelled:'试听已取消，请重新试听'
      };
      const comparisons = el('section','timer-audio-compare',el('strong','','对比试听'),
        el('p','hint','请先暂停其他音乐，依次试听同一种短音（音量 50%），标记是否听到'));
      setHidden(comparisons,true);
      const comparePreparation = el('p','hint'); comparePreparation.role='status';
      const prepareComparison=button('准备对比试听',()=>void prepareComparisons(true),'timer-audio-compare-play');
      setHidden(comparePreparation,true); setHidden(prepareComparison,true);
      comparisons.append(comparePreparation,prepareComparison);
      const rows = [];
      let compareGeneration = 0, compareReady = false;
      function refreshControls() {
        const pending = probePending || Boolean(probe?.busy);
        enable.disabled = pending;
        prepareComparison.disabled = !enabled || pending || auditionPending;
        level.disabled = !enabled || pending;
        listenTone.disabled = !enabled || probeUnavailable() || auditionPending;
        for (const row of rows) {
          row.play.disabled = !enabled || probeUnavailable() || auditionPending || !compareReady;
          row.yes.disabled = row.no.disabled = pending;
        }
      }
      function clearComparisons() {
        ++compareGeneration; compareReady=false;
        setHidden(comparisons,true); setHidden(comparePreparation,true); setHidden(prepareComparison,true);
        for (const row of rows) {
          row.result = null; row.heard = null;
          text(row.output,''); setHidden(row.output,true); setHidden(row.answers,true);
          row.yes.setAttribute('aria-pressed','false'); row.no.setAttribute('aria-pressed','false');
        }
      }
      function resultCopy(r,heard) {
        const status = {rendered:'已完成声音处理',rejected:'启动/播放失败',timeout:'超时',
          blocked:'无法测试',skipped:'系统不支持',unsupported:'系统不支持',cancelled:'已取消','cleanup-failed':'音频资源未释放'}[r.status] ?? '测试未完成';
        const result = [status+' · '+r.phase,
          r.error ? r.error.name+(r.error.message?': '+r.error.message:'') : '',
          'Session: '+r.sessionBefore+(r.sessionBefore!==r.sessionDuring?' → '+r.sessionDuring:'')+
            (r.sessionAfter&&r.sessionAfter!==r.sessionDuring?' → '+r.sessionAfter:''),
          (r.contextBefore ? 'Context: '+r.contextBefore+(r.contextAfter&&r.contextAfter!==r.contextBefore?' → '+r.contextAfter:'')+' · ' : '')+
            'Tap: '+(r.userActivation===true?'yes':r.userActivation===false?'no':'n/a'),
          Number.isFinite(r.clockMs) ? '音频时钟 '+r.clockMs+'ms' : '',
          r.cleanup&&r.cleanup!=='released' ? '资源 '+r.cleanup : ''].filter(Boolean);
        if (heard!==null) result[0]+=' · '+(heard?'听到':'没听到');
        return result.join('\n');
      }
      function addComparison(mode,caption) {
        const output=el('p','hint timer-audio-compare-result');
        output.role='status';
        setHidden(output,true);
        const row={output,result:null,heard:null};
        function mark(heard) {
          if (!row.result || probePending) return;
          row.heard=heard;
          row.yes.setAttribute('aria-pressed',String(heard)); row.no.setAttribute('aria-pressed',String(!heard));
          text(output,resultCopy(row.result,heard));
        }
        row.yes=button('听到',()=>mark(true),'timer-audio-heard');
        row.no=button('没听到',()=>mark(false),'timer-audio-heard');
        row.yes.setAttribute('aria-label',caption+' · 听到');
        row.no.setAttribute('aria-label',caption+' · 没听到');
        row.yes.setAttribute('aria-pressed','false'); row.no.setAttribute('aria-pressed','false');
        row.answers=el('div','timer-audio-compare-answers',row.yes,row.no);
        setHidden(row.answers,true);
        row.play=button(caption,async event=>{
          if (!event.isTrusted || document.hidden || disposed || !setting.dialog.open || !enabled ||
              probeUnavailable() || !compareReady || auditionPending || run.status==='running') return;
          if ([...document.querySelectorAll('audio,video')].some(m=>!m.paused&&!m.ended)) {
            setHidden(output,false); text(output,'页面内已有媒体播放，请先暂停再对比'); return;
          }
          probe ??= createAudioProbe();
          // Synchronous isolation, then run the alternative native start
          // within this same trusted event (no awaited work before play/resume).
          audio.setEnabled(false);
          probePending=true;
          const ticket=++compareGeneration;
          const current=()=>!disposed && setting.dialog.open && ticket===compareGeneration;
          row.result=null; row.heard=null;
          row.yes.setAttribute('aria-pressed','false'); row.no.setAttribute('aria-pressed','false');
          setHidden(row.answers,true); setHidden(output,false); text(output,'正在试听…');
          refreshControls();
          try {
            const trial=await probe.run(mode,event.isTrusted);
            if (!current()) return;
            row.result=trial;
            text(output,resultCopy(trial,null));
            setHidden(row.answers,['skipped','blocked','unsupported','cancelled'].includes(trial.status));
          } catch {
            if(current()) text(output,'对比试听未完成');
          } finally {
            probePending=false;
            // Re-enable the original receiver without unlocking it. The next
            // normal training/preview gesture still chooses the ordinary policy.
            if(!disposed) audio.setEnabled(enabled && !probeUnavailable());
            probeRefresh?.();
          }
        },'timer-audio-compare-play');
        rows.push(row);
        comparisons.append(el('div','timer-audio-compare-row',row.play,output,row.answers));
      }
      addComparison('osc-auto','A · Web Audio（系统默认）');
      addComparison('osc-ambient','B · Web Audio（环境混音）');
      addComparison('media-ambient','C · 音频文件（环境混音）');
      function showComparisons() {
        setHidden(comparisons,false);
        // If the ordinary receiver still has an audio context (e.g. timeout),
        // don't close it merely because someone used the normal preview.
        // A separate preparation gesture is needed only in this branch.
        if(audio.hasContext) {
          setHidden(prepareComparison,false);
          refreshControls();
        } else void prepareComparisons(false);
      }
      async function prepareComparisons(release) {
        if(disposed || !setting.dialog.open || probeUnavailable()) return;
        const ticket=++compareGeneration;
        probePending=true; compareReady=false;
        if(release) audio.setEnabled(false);
        setHidden(prepareComparison,true);
        setHidden(comparePreparation,false); text(comparePreparation,'正在释放原提示音资源…');
        refreshControls();
        try {
          const released=await audio.whenReleased();
          if(disposed||!setting.dialog.open||ticket!==compareGeneration) return;
          compareReady=released; setHidden(comparePreparation,released);
          if(!released) text(comparePreparation,'原音频资源尚未释放，可关闭计时后重试');
        } finally {
          probePending=false;
          if(release&&!disposed) audio.setEnabled(enabled && !probeUnavailable());
          probeRefresh?.();
        }
      }
      function auditionFeedback(copy, diagnostic = '') {
        text(auditionStatus,copy);
        setHidden(auditionStatus,!copy);
        text(auditionDetail,diagnostic);
        setHidden(auditionDetail,!diagnostic);
      }
      let auditionGeneration = 0, auditionPending = false;
      probeRefresh = refreshControls;
      function resetAudition() {
        ++auditionGeneration;
        cancelCues(true);
        auditionFeedback('');
        auditionPending=false;
        stopProbe(); clearComparisons(); refreshControls();
      }
      // The 300ms staleness window for live timer cues does not apply to an
      // explicit audition while this sheet is open. Its own activation and
      // graph completion deadlines bound the wait.
      async function auditionTone() {
        if (!enabled || !setting.dialog.open || probeUnavailable() || auditionPending) return;
        const attempt = ++cueGeneration, request = ++auditionGeneration;
        const currentSheet = ()=>!disposed && setting.dialog.open && request === auditionGeneration;
        const currentAttempt = ()=>currentSheet() &&
          !document.hidden && enabled && attempt === cueGeneration;
        auditionPending=true; clearComparisons(); refreshControls();
        auditionFeedback('正在准备试听…');
        try {
          const unlocked = await audio.unlock();
          if (!currentAttempt()) return;
          if (!unlocked) {
            auditionFeedback(auditionCopy[audio.status] ?? '提示音未就绪，请重试',audio.diagnostic);
            if (['resume-failed','resume-timeout'].includes(audio.status)) showComparisons();
            return;
          }
          auditionFeedback('正在试听…');
          const outcome = await audio.audition({kind:'work'});
          if (currentAttempt()) {
            auditionFeedback(auditionCopy[outcome] ?? '提示音未就绪，请重试',
              ['render-timeout','cue-failed','session-interrupted','context-interrupted','session-policy','context-suspended'].includes(outcome) ? audio.diagnostic : '');
            if (['render-timeout','cue-failed'].includes(outcome)) showComparisons();
          }
        } catch {
          if (currentAttempt()) auditionFeedback('提示音播放请求失败，请重试');
        } finally {
          if (currentSheet()) {
            auditionPending=false; refreshControls();
            if (!currentAttempt() && enabled) auditionFeedback(auditionCopy.cancelled);
            renderNotice();
          }
        }
      }
      const listenTone = button('试听提示音',auditionTone,'primary');
      refreshControls();
      level.oninput = () => {
        resetAudition();
        volume = level.valueAsNumber/100; audio.setVolume(volume); saveSoundPreference(enabled,volume);
        text(pct,level.value+'%'); renderAudio();
      };
      setting.body.append(el('div','timer-sound-row',el('span','','提示音'),enable),
        el('div','timer-sound-row',level,pct),listenTone,auditionStatus,auditionDetail,comparisons,
        el('p','hint','建议训练前试听。静音模式可能听不到提示音，后台音乐由系统管理'));
      if (probe?.blocked) auditionFeedback('音频对比资源尚未释放，请关闭计时后重试');
      setting.dialog.addEventListener('close',()=>{
        if(probeRefresh===refreshControls) probeRefresh=null;
        resetAudition(); overlayOpen=false; renderAudio(); renderNotice();
      },{once:true});
    }
    function renderNotice() {
      const parts = [];
      if (interruption) parts.push(interruption);
      if (run.status === 'running' && wake.state === 'failed') parts.push('无法自动保持亮屏，请勿锁屏');
      if (enabled && run.status === 'running' && !audio.ready) {
        parts.push(audio.status === 'render-timeout' ? '提示音未完成播放，可暂停后试听重试'
          : audio.status === 'resume-timeout' ? '提示音启动超时，可暂停后试听重试' : '提示音未就绪，仅视觉提示');
      }
      if (checkpointFailed) parts.push('暂不能恢复关闭后的计时');
      text(notice,parts.join('\n'));
      setHidden(notice,!parts.length);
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
        text(phaseLabel,run.status==='paused'?'已暂停':run.status==='ready'?'准备就绪':phaseCopy[phase.kind]);
        const detail = run.status==='paused'?phaseCopy[phase.kind]:phase.kind==='manual-rest'?'已休息':'';
        text(phaseDetail,detail);
        setHidden(phaseDetail,!detail);
        digits.setAttribute('aria-label',run.status==='ready'?'首个动作时长':phase.kind==='manual-rest'?'已休息时间':'当前阶段剩余时间');
        text(currentLabel,isWork?'当前动作':(phase.kind==='prepare'?'首个动作':'下一动作')+' · ON '+plan.stages[positionPhase.stage].on_s+'s');
        text(exerciseName,ref?.name ?? '');
        exerciseName.classList.toggle('timer-name-long',(ref?.name.length ?? 0)>32);
        exerciseName.classList.toggle('timer-name-very-long',(ref?.name.length ?? 0)>70);
        paintedHero = updateArtwork(hero,ref,paintedHero);
        text(nextLabel,following?'接下来 · '+stageName(followingPhase.stage):'');
        setHidden(next,!following);
        text(nextName,following?.name ?? '');
        text(nextTiming,following?'ON '+plan.stages[followingPhase.stage].on_s+'s':'');
        setHidden(nextTiming,!following);
        paintedNext = updateArtwork(nextArt,following,paintedNext);
        setHidden(nextArt,!following);
        setHidden(nextName,!following);
        text(primary,run.status==='ready'?'开始训练':run.status==='paused'?'继续训练':phase.kind==='manual-rest'?'开始下一循环':'暂停');
        setHidden(alternate,run.status!=='running'||phase.kind!=='manual-rest');
        text(closeControl,run.status==='ready'?'取消':'结束');
        renderAudio();
        // Speak phase/name changes only; do not announce every timer tick.
        text(live, run.status === 'paused' ? '已暂停' : run.status === 'running' ? phaseCopy[phase.kind]+' · '+ref?.name : '');
        paintedPhase = identity; paintedStatus = run.status;
      }
      const second = run.status==='ready'?plan.stages[0].on_s:phaseSeconds(plan,run);
      const duration = phaseDuration(plan,phase);
      const finalSeconds = run.status!=='ready' && duration!==null && second>=1 && second<=3;
      digits.classList.toggle('timer-final-seconds',finalSeconds);
      // Render runs every 125ms. Emit at most one visual beat per displayed
      // second AND phase, independent of audio. Consuming a paused second
      // also prevents resume/recovery from replaying it.
      const beat = finalSeconds ? identity+':'+second : null;
      if (beat!==lastCountdownBeat) {
        lastCountdownBeat = beat;
        if (beat && run.status==='running' && !document.hidden) {
          alternateBeat = !alternateBeat;
          digits.dataset.countdownPulse = alternateBeat?'a':'b';
        }
      }
      if (!beat || run.status!=='running' || document.hidden) delete digits.dataset.countdownPulse;
      const displayed = timerTime(second);
      text(digits,displayed);
      digits.classList.toggle('timer-long-digits',displayed.length>5);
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
        stopTick();
        const completeCue = !quiet && run.ended === 'complete' && audio.ready;
        cancelCues(completeCue);
        if (completeCue) cue({kind:'complete'});
      } else {
        const changed = oldId !== phaseIdentity(run);
        const second = phaseSeconds(plan,run);
        if (!quiet && changed) { cancelCues(true); cue({kind:run.phase.kind}); }
        else if (!quiet && crossedWorkHalfway(plan,old,run)) cue({kind:'halfway'});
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
      stopProbe();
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
      if (result) return returnToTimer();
      pause('');
      if (run.status === 'finished') return;
      overlayOpen = true;
      const confirm = sheet('结束本次 HIIT？','取消');
      confirm.body.append(el('p','hint','已暂停，结束后可选择保存实际计时时长'),
        button('结束训练',()=>{
          run = finishRun(run); check(true); confirm.dialog.close(); render();
        },'menu danger'));
      confirm.dialog.addEventListener('close',()=>{overlayOpen=false;},{once:true});
    }
    function returnToTimer() {
      if (!result || !reviewReturn || saving || overlayOpen) return;
      run = reviewReturn; reviewReturn = null; result = false;
      // No result-sheet time, audio cues or countdown beats carry over.
      // The only way to resume the clock is the explicit Continue button.
      stopTick(); cancelCues(); interruption = '';
      closeControl.hidden = false; speaker.hidden = false;
      paintedStatus = null;
      p.dialog.querySelector('.error').textContent = '';
      p.body.replaceChildren(position,face,controls);
      p.dialog.scrollTop = 0; p.body.scrollTop = 0;
      check(true); render(); primary.focus({preventScroll:true});
    }
    function renderResult() {
      result = true; stopTick();
      reviewReturn = reopenManualRun(plan,run);
      p.dialog.dataset.timerState = 'finished';
      p.dialog.dataset.timerPhase = 'finished';
      closeControl.hidden = !reviewReturn;
      text(closeControl,'返回');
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
      if (!resultForm) {
        const gyms = gymDisplayOrder(current().data);
        const gym = el('select'); named(gym,'健身房（可选）'); gym.add(new Option('未选择',''));
        for (const g of gyms) gym.add(new Option(gymTitle(g),g.id));
        const heartRate=hiitHeartRateFields();
        resultForm = {gym,heartRate,fields:el('div','timer-result-fields',
          ...(gyms.length ? [field(el('span','hiit-section-caption','健身房',el('small','','可选')),gym)] : []),heartRate.control)};
      }
      // Reuse the controls, including unsubmitted/partially typed values.
      // This is only live dialog state, not a new persisted data structure.
      const {gym,heartRate,fields} = resultForm;
      const save = button('保存训练记录',()=>{
        if (!duration_s || saving) return;
        const values=heartRate.read();
        if (!values) return;
        const {avg_hr_bpm:avgHr,...zoneDetails}=values;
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
              saveHiitRecord(draft,plan,run,{gym:selected,avgHr,...zoneDetails});
            });
            discardOnClose = true; clear();
            if (p.dialog.open) p.dialog.close();
            onSaved(run.date, run.id);
          } finally { saving=false; }
        });
      },'primary timer-primary');
      save.disabled = !duration_s;
      const note = duration_s ? null : el('p','timer-notice','不足 1 秒，尚无可保存的计时时长');
      p.body.replaceChildren(headline,fields,
        el('div','timer-result-actions',save,button('不保存',confirmDiscard,'timer-secondary danger'),...(note?[note]:[])));
      p.dialog.scrollTop = 0; p.body.scrollTop = 0;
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
