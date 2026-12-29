// Feedback only. DOM state, focus and persistence never wait for a frame.
// Settle our own effects on the next input without touching gestures or HIIT.
const active = new Set();
let listeners;

export function supportsAnimation() {
  return !!Element.prototype.animate;
}

export function animate(node, frames, duration, delay = 0, cleanup) {
  if (!node || !supportsAnimation()) return;
  if (!active.size) {
    listeners = new AbortController();
    const settle = () => {
      for (const effect of active) effect.cancel();
    };
    const options = { capture: true, signal: listeners.signal };
    for (const type of ['pointerdown', 'keydown', 'resize', 'visibilitychange']) {
      window.addEventListener(type, settle, options);
    }
  }
  const effect = node.animate(frames, {
    duration, delay, fill: 'backwards', easing: 'cubic-bezier(.22,.74,.24,1)',
  });
  active.add(effect);
  const done = () => {
    cleanup?.();
    active.delete(effect);
    if (!active.size) listeners.abort();
  };
  // Cancellation rejects finished. Remove temporary paint before the next frame.
  effect.finished.then(done, done);
  return effect;
}
