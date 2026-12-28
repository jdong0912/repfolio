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
  let problem = 'idle', rebuild = false, last = null, diagnostic = '';
  let closing = Promise.resolve(true);
  const voices = new Set();
  const visible = () => !doc || !doc.hidden;
  // Only the bounded, latest failure details in memory. Never collect a stack,
  // route/device IDs, URL, user metadata, training data or telemetry.
  const read = (get) => { try { return get(); } catch { return undefined; } };
  const oneOf = (value, values, fallback = '?') => values.includes(value) ? value : fallback;
  function nativeState(ctx = context) {
    const audioSession = session ?? read(()=>nav?.audioSession);
    const active = read(()=>nav?.userActivation?.isActive);
    return {
      context: ctx ? oneOf(read(()=>ctx.state),['suspended','running','interrupted','closed']) : 'none',
      type: audioSession ? oneOf(read(()=>audioSession.type),['auto','ambient','playback','transient','transient-solo','play-and-record','none']) : 'n/a',
      session: audioSession ? oneOf(read(()=>audioSession.state),['active','inactive','interrupted']) : 'n/a',
      gesture: active === true ? 'yes' : active === false ? 'no' : 'n/a'
    };
  }
  function nativeError(error) {
    if (error == null) return null;
    const name = oneOf(read(()=>error.name),[
      'Error','TypeError','RangeError','NotAllowedError','NotSupportedError','InvalidStateError',
      'AbortError','OperationError','SecurityError','QuotaExceededError','UnknownError','InvalidAccessError',
      'NetworkError','NotFoundError','NotReadableError','EncodingError','IndexSizeError'
    ],'UnknownError');
    const raw = read(()=>error.message);
    // Native exception messages can occasionally contain URLs, file paths or
    // dynamic IDs. Keep the short first line only; elide identifying tokens.
    let message = typeof raw === 'string' ? raw.split(/\r?\n/u,1)[0].slice(0,400) : '';
    message = message.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,' ')
      .replace(/\S*(?::\/\/|@|[\/\\]|=)\S*/gu,'[redacted]')
      .replace(/\b(?:[A-Fa-f0-9]{8}-(?:[A-Fa-f0-9]{4}-){3}[A-Fa-f0-9]{12}|0x[A-Fa-f0-9]+|[0-9]{9,}|[A-Za-z0-9_-]{36,})\b/gu,'[redacted]')
      .replace(/\s+/gu,' ').trim();
    if (message.length>128) message = message.slice(0,127)+'…';
    return {name,message};
  }
  function recordFailure(step,before = nativeState(),error = null,ctx = context) {
    const after = nativeState(ctx), exception = nativeError(error);
    const transition = (a,b) => a===b ? a : a+' → '+b;
    diagnostic = [
      '音频诊断 · '+step+(exception ? ' · '+exception.name : ''),
      exception?.message,
      'Context: '+transition(before.context,after.context)+' · Tap: '+before.gesture,
      'Session: '+transition(before.type+'/'+before.session,after.type+'/'+after.session)
    ].filter(Boolean).join('\n');
  }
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
      problem = 'ready'; rebuild = false; diagnostic = '';
    } else {
      problem = reason ?? sessionProblem() ?? 'context-' + (context?.state ?? 'suspended');
      recordFailure('resume-state',run.before,null,run.ctx); rebuild = true;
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
    recordFailure('context-state',attempt?.before);
    invalidate(context?.state === 'interrupted' ? 'context-interrupted' : 'context-suspended');
  }
  function sessionChanged() {
    const blocked = sessionProblem();
    if (blocked) { recordFailure(blocked,attempt?.before); invalidate(blocked); }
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
    try { ctx?.removeEventListener?.('statechange', contextChanged); } catch {}
    try {
      if (ctx && ctx.state !== 'closed') {
        const result = Promise.resolve(ctx.close()).then(()=>ctx.state === 'closed',()=>false).catch(()=>false);
        // Normal receiver behavior remains nonblocking. Diagnostics must wait for
        // any requested close before attempting a different native output path.
        closing = Promise.all([closing,result]).then(flags=>flags.every(Boolean));
      }
    } catch { closing = Promise.resolve(false); }
  }
  function whenReleased() {
    const request = closing;
    return new Promise(resolve=>{
      const timer = schedule(()=>resolve(false),1000);
      request.then(released=>{unschedule(timer);resolve(released);});
    });
  }
  function releaseAudio() {
    closeContext();
    const currentSession = session, savedType = previousType;
    session = null; previousType = null; rebuild = false;
    try { currentSession?.removeEventListener?.('statechange', sessionChanged); } catch {}
    try { if (savedType && currentSession?.type === 'ambient') currentSession.type = savedType; } catch {}
  }
  function unlock() {
    if (disposed || !on || !visible() || typeof Context !== 'function') return Promise.resolve(false);
    const entry = nativeState();
    const blocked = claimAmbient();
    if (blocked) { recordFailure(blocked,entry); invalidate(blocked); return Promise.resolve(false); }
    if (ready()) { diagnostic = ''; return Promise.resolve(true); }
    // Repeated taps during one bounded attempt share it. A timeout is not a
    // trigger to rebuild automatically; only this next trusted gesture is.
    if (attempt && !attempt.timedOut) return attempt.promise;
    diagnostic = '';
    if (rebuild || attempt?.timedOut || context?.state === 'closed') {
      closeContext(); rebuild = false;
    }
    let step = 'context-state', before = nativeState();
    try {
      if (!context) {
        step = 'construct';
        before = nativeState();
        context = new Context();
        step = 'context-setup';
        context.addEventListener?.('statechange', contextChanged);
      }
      step = 'context-state';
      const ctx = context;
      if (ctx.state === 'running') {
        unlocked = true; problem = 'ready'; return Promise.resolve(ready());
      }
      unlocked = false; problem = 'activating'; cancelCue();
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      const run = {ctx,promise,resolve,timedOut:false,timer:null,before};
      attempt = run;
      run.timer = schedule(()=>{
        if (attempt !== run) return;
        run.timedOut = true; problem = 'resume-timeout'; rebuild = true;
        recordFailure('resume-timeout',run.before,null,ctx);
        run.resolve(false);
      },activationDeadlineMs);
      // resume() is invoked synchronously within the input event.
      step = 'resume-call';
      before = run.before = nativeState(ctx);
      Promise.resolve(ctx.resume()).then(()=>{
        finishActivation(run,ctx.state==='running');
      },(error)=>{
        if (attempt !== run) return;
        recordFailure('resume-reject',run.before,error,ctx);
        releaseAudio();
        // Preserve the actual reason after settling the waiter and cleanup.
        problem = 'resume-failed';
      }).catch(()=>{});
      return promise;
    } catch (error) {
      recordFailure(step,before,error);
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
    diagnostic = '';
    const before = nativeState();
    const notes = pulses[kind];
    const endOffset = notes.reduce((max,[at,duration])=>Math.max(max,at+duration),0);
    let remaining = notes.length;
    const run = {done,timer:null};
    cueRun = run;
    run.timer = schedule(()=>{
      if (cueRun !== run) return;
      recordFailure('render-timeout',before);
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
    } catch (error) {
      recordFailure('cue',before,error);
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
    if (!on) { releaseAudio(); diagnostic = ''; }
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
    releaseAudio(); diagnostic = '';
  }
  doc?.addEventListener?.('visibilitychange', visibilityChanged);
  return {unlock,emit,audition,cancelCue,cancel,setEnabled,setVolume,dispose,whenReleased,
    get ready(){return ready();},
    get status(){return status();},
    get diagnostic(){return diagnostic;},
    get hasContext(){return context!==null;},
    get enabled(){return on;}
  };
}
