// Short, original, non-musical UI cues. No media elements, external assets, microphone,
// audio-focus escalation, speech synthesis, silent buffers, or background playback tricks.
// Each pulse: [offset seconds, duration seconds, initial Hz, final Hz, relative peak].
const pulses = {
  countdown: [[0, .064, 1120, 1120, .66]],
  work: [[0, .19, 780, 1450, 1]],
  halfway: Array.from({length:5},(_,i)=>[i*.085, .045, 900, 900, .57]),
  rest: [[0, .19, 900, 530, .9]],
  'stage-rest': [[0, .095, 820, 560, .85], [.135, .12, 820, 560, .85]],
  'cycle-rest': [[0, .14, 650, 400, .85], [.19, .14, 650, 400, .85]],
  'manual-rest': [[0, .13, 700, 500, .85], [.19, .19, 700, 500, .85]],
  complete: [[0, .16, 1250, 760, .9], [.22, .16, 760, 500, .9]]
};
const maxPeak = .35;
const bounded = (n) => Math.max(0, Math.min(1, n));
const activationDeadlineMs = 1500;
// A suspended render clock cannot retire its own oscillator. Use foreground wall
// time, allowing event dispatch to lag behind the longest scheduled pulse.
const cueLead = .008;
const completionSlackMs = 650;

/**
 * Best-effort foreground-only receiver. unlock() is called in a trusted gesture;
 * never delay the timer or replay an expired cue waiting on audio.
 * ready means the graph can accept a cue, not that the device makes it audible.
 */
export function createHiitTimerAudio({
  enabled = true,
  volume = .5,
  navigator: nav = globalThis.navigator,
  document: doc = globalThis.document,
  AudioContext: Context = globalThis.AudioContext ?? globalThis.webkitAudioContext,
  setTimeout: schedule = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: unschedule = id => globalThis.clearTimeout(id)
} = {}) {
  let on = Boolean(enabled), level = Number.isFinite(volume) ? bounded(volume) : .5;
  let context = null, session = null, previousType = null;
  let disposed = false, unlocked = false, attempt = null, cueRun = null;
  let problem = 'idle', rebuild = false, last = null;
  const voices = new Set();
  const visible = () => !doc || !doc.hidden;
  function sessionProblem() {
    try {
      if (session?.state === 'interrupted') return 'session-interrupted';
      if (session && session.type !== 'ambient') return 'session-policy';
      return null;
    } catch { return 'session-policy'; }
  }
  const ready = () => !disposed && on && unlocked && visible() &&
    context?.state === 'running' && !sessionProblem();
  function status() {
    if (disposed || !on) return 'off';
    if (!visible()) return 'hidden';
    if (typeof Context !== 'function') return 'unsupported';
    const blocked = sessionProblem();
    if (blocked) return blocked;
    if (ready()) return 'ready';
    if (context?.state === 'interrupted') return 'context-interrupted';
    if (attempt) return attempt.timedOut ? 'resume-timeout' : 'activating';
    if (context?.state === 'suspended' && ['ready','idle','activating'].includes(problem)) return 'context-suspended';
    return problem;
  }
  function settleCue(run, outcome) {
    if (!run || cueRun !== run) return;
    cueRun = null;
    unschedule(run.timer);
    run.done?.(outcome);
  }
  function stopVoices() {
    for (const voice of voices) {
      voice.osc.onended = null;
      try { voice.osc.stop(); } catch {}
      // Immediate disconnection also cancels future tones on a suspended render clock.
      try { voice.osc.disconnect(); } catch {}
      try { voice.gain.disconnect(); } catch {}
    }
    voices.clear();
    settleCue(cueRun,'cancelled');
  }
  // A phase boundary only discards audio nodes; it must NEVER revoke the
  // current user gesture while the system's asynchronous activation is pending.
  function cancelCue() { last = null; stopVoices(); }
  function abandonAttempt() {
    if (!attempt) return;
    const pending = attempt;
    attempt = null;
    unschedule(pending.timer);
    pending.resolve(false);
    // A cancelled in-flight resume may leave a wedged context. Rebuild once
    // on a later gesture only if it is still not running, never automatically.
    if (context?.state !== 'running') rebuild = true;
  }
  // Pause/hidden/mute/dispose are real lifecycle boundaries, not phase transitions.
  function cancel() {
    unlocked = false; abandonAttempt(); cancelCue();
    if (problem === 'idle' || problem === 'activating' || problem === 'ready') problem = 'idle';
  }
  function invalidate(reason) {
    cancel(); problem = reason;
  }
  function finishActivation(run, ok, reason) {
    if (attempt !== run || context !== run.ctx) return;
    attempt = null;
    unschedule(run.timer);
    unlocked = ok && !disposed && on && visible() &&
      context?.state === 'running' && !sessionProblem();
    if (unlocked) {
      problem = 'ready'; rebuild = false;
    } else {
      problem = reason ?? sessionProblem() ?? 'context-' + (context?.state ?? 'suspended');
      rebuild = true;
    }
    // If the deadline already resolved this Promise false, this late success
    // grants FUTURE cues only. No old start/countdown/试听 request is replayed.
    run.resolve(unlocked);
  }
  function contextChanged() {
    if (context?.state === 'running') {
      if (attempt) finishActivation(attempt,true);
      return;
    }
    // Some engines emit a suspended statechange during the pending resume.
    // It is not an interruption; cancelling here would recreate the same race.
    if (context?.state === 'suspended' && attempt) return;
    invalidate(context?.state === 'interrupted' ? 'context-interrupted' : 'context-suspended');
  }
  function sessionChanged() {
    const blocked = sessionProblem();
    if (blocked) invalidate(blocked);
  }
  function visibilityChanged() {
    if (!visible()) invalidate('hidden');
  }
  // Page-level audio is shared with other in-page media. Request ambient
  // only from auto/ambient, and restore what we changed. No exclusive fallback.
  function claimAmbient() {
    try {
      const next = nav?.audioSession;
      if (!next) return null; // Web Audio itself defaults to ambient
      if (session && session !== next) return 'session-policy';
      if (next.state === 'interrupted') return 'session-interrupted';
      if (next.type !== 'auto' && next.type !== 'ambient') return 'session-policy';
      if (!session) {
        session = next;
        session.addEventListener?.('statechange', sessionChanged);
      }
      if (next.type === 'auto') {
        next.type = 'ambient';
        if (next.type !== 'ambient') return 'session-policy';
        previousType = 'auto';
      }
      return sessionProblem();
    } catch { return 'session-policy'; }
  }
  function closeContext() {
    cancel();
    const ctx = context;
    context = null;
    ctx?.removeEventListener?.('statechange', contextChanged);
    try { if (ctx && ctx.state !== 'closed') void Promise.resolve(ctx.close()).catch(() => {}); } catch {}
  }
  function releaseAudio() {
    closeContext();
    const currentSession = session, savedType = previousType;
    session = null; previousType = null; rebuild = false;
    currentSession?.removeEventListener?.('statechange', sessionChanged);
    try { if (savedType && currentSession?.type === 'ambient') currentSession.type = savedType; } catch {}
  }
  function unlock() {
    if (disposed || !on || !visible() || typeof Context !== 'function') return Promise.resolve(false);
    const blocked = claimAmbient();
    if (blocked) { invalidate(blocked); return Promise.resolve(false); }
    if (ready()) return Promise.resolve(true);
    // Repeated taps during one bounded attempt share it. A timeout is not a
    // trigger to rebuild automatically; only this next trusted gesture is.
    if (attempt && !attempt.timedOut) return attempt.promise;
    if (rebuild || attempt?.timedOut || context?.state === 'closed') {
      closeContext(); rebuild = false;
    }
    try {
      if (!context) {
        context = new Context();
        context.addEventListener?.('statechange', contextChanged);
      }
      const ctx = context;
      if (ctx.state === 'running') {
        unlocked = true; problem = 'ready'; return Promise.resolve(ready());
      }
      unlocked = false; problem = 'activating'; cancelCue();
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      const run = {ctx,promise,resolve,timedOut:false,timer:null};
      attempt = run;
      run.timer = schedule(()=>{
        if (attempt !== run) return;
        run.timedOut = true; problem = 'resume-timeout'; rebuild = true;
        run.resolve(false);
      },activationDeadlineMs);
      // resume() is invoked synchronously within the input event.
      Promise.resolve(ctx.resume()).then(()=>{
        finishActivation(run,ctx.state==='running');
      },()=>{
        if (attempt !== run) return;
        releaseAudio();
        // Preserve the actual reason after settling the waiter and cleanup.
        problem = 'resume-failed';
      }).catch(()=>{});
      return promise;
    } catch {
      releaseAudio(); problem = 'resume-failed';
      return Promise.resolve(false);
    }
  }
  function startCue(event, done) {
    const kind = event?.kind;
    if (!Object.hasOwn(pulses,kind) ||
        (kind === 'countdown' && ![3,2,1].includes(event.seconds))) return false;
    if (!ready() || !level) return false;
    const now = context.currentTime;
    const key = kind === 'countdown' ? kind + event.seconds : kind;
    if (last?.key === key && now-last.time < .2) return false;
    // Latest event wins. Never accumulate delayed beeps.
    stopVoices();
    last = {key,time:now};
    const notes = pulses[kind];
    const endOffset = notes.reduce((max,[at,duration])=>Math.max(max,at+duration),0);
    let remaining = notes.length;
    const run = {done,timer:null};
    cueRun = run;
    run.timer = schedule(()=>{
      if (cueRun !== run) return;
      settleCue(run,'render-timeout');
      // Disconnect even if the context claims running: otherwise these stale
      // starts may sound later when the platform's render clock finally resumes.
      invalidate('render-timeout'); rebuild = true;
    },Math.ceil((cueLead+endOffset)*1000)+completionSlackMs);
    try {
      const base = now + cueLead;
      for (const [offset,duration,f0,f1,relativePeak] of notes) {
        const t = base+offset, end = t+duration;
        const osc = context.createOscillator(), gain = context.createGain();
        const voice = {osc,gain};
        voices.add(voice);
        osc.onended = () => {
          if (!voices.delete(voice)) return;
          osc.onended = null;
          osc.disconnect(); gain.disconnect();
          if (--remaining === 0) settleCue(run,'rendered');
        };
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0,t);
        osc.frequency.linearRampToValueAtTime(f1,end);
        gain.gain.setValueAtTime(0,t);
        gain.gain.linearRampToValueAtTime(maxPeak*level*relativePeak,t+.009);
        gain.gain.setValueAtTime(maxPeak*level*relativePeak,end-.024);
        gain.gain.linearRampToValueAtTime(0,end);
        osc.connect(gain); gain.connect(context.destination);
        osc.start(t); osc.stop(end);
      }
      return true;
    } catch {
      settleCue(run,'cue-failed');
      invalidate('cue-failed'); rebuild = true;
      return false;
    }
  }
  function emit(event) { return startCue(event); }
  // Preview and live cues exercise the same graph, completion guard and recovery.
  // A completed graph is evidence of rendering, not of physical speaker output.
  function audition(event = {kind:'work'}) {
    if (!on) return Promise.resolve('off');
    if (!level) return Promise.resolve('zero-volume');
    if (!ready()) return Promise.resolve(status());
    cancelCue();
    return new Promise(resolve=>{
      if (!startCue(event,resolve)) resolve('cue-failed');
    });
  }
  function setEnabled(value) {
    if (disposed) return;
    on = Boolean(value);
    if (!on) releaseAudio();
  }
  function setVolume(value) {
    if (disposed || !Number.isFinite(value)) return;
    level = bounded(value);
    cancelCue(); // do not revoke the current activation or play old louder nodes
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    doc?.removeEventListener?.('visibilitychange', visibilityChanged);
    releaseAudio();
  }
  doc?.addEventListener?.('visibilitychange', visibilityChanged);
  return {unlock,emit,audition,cancelCue,cancel,setEnabled,setVolume,dispose,
    get ready(){return ready();},
    get status(){return status();},
    get enabled(){return on;}
  };
}
