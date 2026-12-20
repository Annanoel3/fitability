// Tells the rest of the app whether sound is playing or the microphone is in
// use right now. Ads read this so they never cut into spoken coaching or a
// voice feature.

let micUsers = 0;
let watching = false;
const playingElements = new Set();

/** Call when a recording starts. Always pair with micStopped(). */
export function micStarted() {
  micUsers += 1;
}

export function micStopped() {
  micUsers = Math.max(0, micUsers - 1);
}

export function isMicOn() {
  return micUsers > 0;
}

function track(el) {
  if (!el || playingElements.has(el)) return;
  playingElements.add(el);
  const forget = () => {
    playingElements.delete(el);
    el.removeEventListener("pause", forget);
    el.removeEventListener("ended", forget);
    el.removeEventListener("error", forget);
    el.removeEventListener("emptied", forget);
  };
  el.addEventListener("pause", forget);
  el.addEventListener("ended", forget);
  el.addEventListener("error", forget);
  el.addEventListener("emptied", forget);
}

/**
 * Start noticing every sound or video the app plays (including Audio objects
 * that are not on the page). Safe to call more than once.
 */
export function watchMediaPlayback() {
  if (watching || typeof window === "undefined") return;
  const proto = window.HTMLMediaElement && window.HTMLMediaElement.prototype;
  if (!proto || typeof proto.play !== "function") return;
  watching = true;
  const originalPlay = proto.play;
  proto.play = function play() {
    try { track(this); } catch (e) { /* ignore */ }
    return originalPlay.apply(this, arguments);
  };
}

export function isAudioPlaying() {
  playingElements.forEach((el) => {
    if (el.paused || el.ended) playingElements.delete(el);
  });
  if (playingElements.size > 0) return true;
  try {
    if (typeof window !== "undefined" && window.speechSynthesis && window.speechSynthesis.speaking) return true;
  } catch (e) { /* ignore */ }
  return false;
}
