// A soft repeating sound while the app works on a spoken answer, so someone who cannot see the
// screen knows they were heard and the app has not stopped (owner's request, Dec 21, 2026).
const FIRST_MS = 650;   // lets the "got it" chime finish first
const EVERY_MS = 1500;
const VOLUME = 0.07;

let ctx = null;
let timer = null;

function note(freq, when) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + when;
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(VOLUME, t0 + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + 0.22);
}

function play() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    note(392, 0);
    note(494, 0.16);
  } catch {
    // No sound is possible here. The screen still says the answer is being worked on.
  }
}

export function stopThinkingSound() {
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Starts the sound. Returns the function that stops it. */
export function startThinkingSound() {
  stopThinkingSound();
  const tick = () => { play(); timer = setTimeout(tick, EVERY_MS); };
  timer = setTimeout(tick, FIRST_MS);
  return stopThinkingSound;
}
