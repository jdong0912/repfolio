// Feedback only. DOM state, focus and persistence never wait for a frame.
// Settle our own effects on the next input without touching gestures or HIIT.
const active = new Set();
let listeners;

export function supportsAnimation() {
  return !!Element.prototype.animate;
}

export function animate(node, frames, duration, delay = 0, cleanup) {
  return play(node, frames, { duration, delay }, cleanup);
}

// A first selection already changes the control's color. Only cue changes
// between visible numbers, never the initial render or a rebuilt search list.
export function updatePickerNumber(node, value) {
  const previous = Number(node.textContent);
  if (value === previous) return;
  node.textContent = value || '';
  if (!previous || !value) return;
  const from = value > previous ? '.4em' : '-.4em';
  play(node, { opacity: [.3, 1], top: [from, '0'] }, { duration: 200, easing: 'ease-out' });
}

export function animateSurface(node, frames, duration, delay = 0) {
  // Older engines may ignore pseudoElement and animate the actual button.
  if (!globalThis.KeyframeEffect || !('pseudoElement' in KeyframeEffect.prototype)) return;
  return play(node, frames, { duration, delay, pseudoElement: '::before' });
}

// The two-way header switches share a painted surface. Plans rebuilds its
// header, so take both positions from the current pair of buttons.
export function slideSegment(group) {
  const current = group?.querySelector('button[aria-pressed=true]');
  const previous = group?.querySelector('button[aria-pressed=false]');
  if (!current || !previous) return;
  const dx = previous.offsetLeft - current.offsetLeft;
  animateSurface(current, { transform: ['translateX(' + dx + 'px)', 'none'] }, 220);
}

function play(node, frames, timing, cleanup) {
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
    fill: 'backwards', easing: 'cubic-bezier(.22,.74,.24,1)', ...timing,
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
