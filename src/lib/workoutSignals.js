// Short beeps and phone vibration for the workout player.
// Sound is never the only signal: every beep is paired with text on screen.

let sharedContext = null;

function audioContext() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!sharedContext || sharedContext.state === "closed") sharedContext = new AC();
  return sharedContext;
}

/** Play short beeps. count 1 = a command was heard, count 3 = a timer ended. */
export function playBeeps(count, frequency) {
  try {
    const ctx = audioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const total = Math.max(1, Math.min(count || 1, 5));
    for (let i = 0; i < total; i++) {
      const startAt = ctx.currentTime + i * 0.3;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency || 880;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.25, startAt + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.2);
    }
  } catch (e) { /* sound is optional */ }
}

/** Vibrate the phone when the device supports it. Returns true if it was asked to vibrate. */
export function vibrate(pattern) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      return navigator.vibrate(pattern || 200) !== false;
    }
  } catch (e) { /* vibration is optional */ }
  return false;
}
