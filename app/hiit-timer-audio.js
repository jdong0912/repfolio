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

/**
 * A best-effort, foreground-only audio receiver for the timer.
 * Call unlock() directly in a start/resume/continue/试听 user gesture.
 * Do NOT wait for sound to start the timer. Emit only present live events;
 * a false result is deliberately dropped and must never be retried as a queue.
 * ready indicates Web Audio can accept a cue, not that the device makes it audible.
 */
export function createHiitTimerAudio({
  enabled = true,
  volume = .5,
  navigator: nav = globalThis.navigator,
  document: doc = globalThis.document,
  AudioContext: Context = globalThis.AudioContext ?? globalThis.webkitAudioContext
} = {}) {
  let on = Boolean(enabled), level = Number.isFinite(volume) ? bounded(volume) : .5;
  let context = null, session = null, previousType = null;
  let disposed = false, unlocked = false, intent = 0;
  const voices = new Set();
  let last = null;
  const visible = () => !doc || !doc.hidden;
  const safeSession = () => !session || (session.type === 'ambient' && session.state !== 'interrupted');
  const ready = () => {
    try {
      return !disposed && on && unlocked && visible() &&
        context?.state === 'running' && safeSession();
    } catch { return false; }
  };
  const stopVoice = (voice) => {
    voices.delete(voice);
    voice.osc.onended = null;
    try { voice.osc.stop(); } catch {}
    // Immediate disconnection also cancels future tones on a suspended render clock.
    try { voice.osc.disconnect(); } catch {}
    try { voice.gain.disconnect(); } catch {}
  };
  const stopVoices = () => { for (const voice of voices) stopVoice(voice); };
  function cancel() {
    intent++;
    last = null;
    stopVoices();
  }
  function invalidate() { unlocked = false; cancel(); }
  function contextChanged() { if (context?.state !== 'running') invalidate(); }
  function sessionChanged() {
    try { if (!safeSession()) invalidate(); } catch { invalidate(); }
  }
  function visibilityChanged() {
    if (!visible()) cancel();
  }
  // A page-level session is shared with all in-page audio. Claim only auto/ambient,
  // leave another explicitly configured mode untouched, and restore what we changed.
  function claimAmbient() {
    try {
      const next = nav?.audioSession;
      if (!next) return true; // Web Audio itself defaults to ambient; OS mixing is best-effort.
      if (session && session !== next) return false;
      if (next.type !== 'auto' && next.type !== 'ambient') return false;
      if (next.state === 'interrupted') return false;
      if (!session) {
        session = next;
        session.addEventListener?.('statechange', sessionChanged);
      }
      if (next.type === 'auto') {
        next.type = 'ambient';
        if (next.type !== 'ambient') return false;
        previousType = 'auto';
      }
      return safeSession();
    } catch { return false; }
  }
  function releaseAudio() {
    invalidate();
    const ctx = context, currentSession = session, savedType = previousType;
    context = null; session = null; previousType = null;
    ctx?.removeEventListener?.('statechange', contextChanged);
    currentSession?.removeEventListener?.('statechange', sessionChanged);
    try { if (ctx && ctx.state !== 'closed') void Promise.resolve(ctx.close()).catch(() => {}); } catch {}
    // Do not overwrite another component's newer policy.
    try { if (savedType && currentSession?.type === 'ambient') currentSession.type = savedType; } catch {}
  }
  async function unlock() {
    if (disposed || !on || !visible() || typeof Context !== 'function') return false;
    const token = ++intent;
    if (!claimAmbient()) { invalidate(); return false; }
    try {
      if (!context || context.state === 'closed') {
        context = new Context();
        context.addEventListener?.('statechange', contextChanged);
      }
      const ctx = context;
      if (ctx.state !== 'running') {
        unlocked = false;
        // resume() is called before the first await, within the trusted input event.
        await ctx.resume();
      }
      if (disposed || context !== ctx || token !== intent) return false;
      unlocked = ctx.state === 'running' && safeSession();
      return ready();
    } catch {
      // A denied activation must not promote the session to an exclusive type.
      if (token === intent) releaseAudio();
      return false;
    }
  }
  function emit(event) {
    const kind = event?.kind;
    if (!Object.hasOwn(pulses, kind) ||
        (kind === 'countdown' && ![3, 2, 1].includes(event.seconds))) return false;
    if (!ready() || !level) return false;
    const now = context.currentTime;
    const key = kind === 'countdown' ? kind + event.seconds : kind;
    // A repeat render or repeated input in the same fraction of a second is not a new cue.
    if (last?.key === key && now - last.time < .2) return false;
    // Latest event wins. Never accumulate a stack of delayed beeps.
    stopVoices();
    last = {key, time: now};
    try {
      const base = now + .008;
      for (const [offset, duration, f0, f1, relativePeak] of pulses[kind]) {
        const t = base + offset, end = t + duration;
        const osc = context.createOscillator();
        const gain = context.createGain();
        const voice = {osc, gain};
        voices.add(voice);
        osc.onended = () => {
          voices.delete(voice);
          osc.onended = null;
          osc.disconnect();
          gain.disconnect();
        };
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.linearRampToValueAtTime(f1, end);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(maxPeak * level * relativePeak, t + .009);
        gain.gain.setValueAtTime(maxPeak * level * relativePeak, end - .024);
        gain.gain.linearRampToValueAtTime(0, end);
        osc.connect(gain);
        gain.connect(context.destination);
        osc.start(t);
        osc.stop(end);
      }
      return true;
    } catch {
      // Unavailable device/backend is not a timer failure.
      invalidate();
      return false;
    }
  }
  function setEnabled(value) {
    if (disposed) return;
    on = Boolean(value);
    if (!on) releaseAudio();
  }
  function setVolume(value) {
    if (disposed || !Number.isFinite(value)) return;
    level = bounded(value);
    cancel(); // existing nodes cannot play at a previous, louder setting
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    doc?.removeEventListener?.('visibilitychange', visibilityChanged);
    releaseAudio();
  }
  doc?.addEventListener?.('visibilitychange', visibilityChanged);
  return {unlock, emit, cancel, setEnabled, setVolume, dispose,
    get ready() { return ready(); },
    get enabled() { return on; }
  };
}
