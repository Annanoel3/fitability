// Tells when a person has finished talking, from how loud each short piece of sound is.
//
// The phone turns the microphone up by itself when it gets quiet, so the room's own hum can grow
// almost as loud as soft talking. Comparing with a fixed level (as before Dec 21, 2026) meant the
// app could think the hum was still talking and wait for a tap that a blind person never sees.
// So it compares with the person's own voice: once they have talked, they are quiet when the sound
// stays well under how loud they were.
const MIN_RMS = 0.012;      // quieter than this is never talking
const SETTLE_MS = 350;      // the start holds the app's own beep, so it is not judged
const WINDOW_MS = 1500;     // talking goes up and down inside this window; hum stays level
const TALK_SWING = 2.2;     // how much louder the loud parts are than the soft parts when talking
const STEADY_SWING = 1.9;   // sound that changes less than this for the whole pause is hum, not talking
const KEEP_MS = 6000;       // how much is remembered
const QUIET_SHARE = 0.28;   // under this share of the person's own loudness counts as quiet
const LEVEL_FADE_MS = 15000; // how slowly the remembered loudness fades

export function createTalkDetector() {
  const recent = []; // { at, rms }
  let spoke = false;
  let lastVoiceAt = 0;
  let level = 0;
  let loudRun = 0;
  let previousAt = 0;
  let loudest = 0;
  let spokeAt = 0;

  // The soft and the loud parts of the sound since a moment.
  function spread(since) {
    const sorted = recent.filter((r) => r.at >= since).map((r) => r.rms).sort((a, b) => a - b);
    return { soft: sorted[Math.floor(sorted.length * 0.15)] || 0, loud: sorted[Math.floor(sorted.length * 0.9)] || 0 };
  }

  return {
    // rms: loudness of this piece of sound. at: milliseconds since the recording started.
    push(rms, at) {
      if (rms > loudest) loudest = rms;
      if (at < SETTLE_MS) return;
      const gap = previousAt ? Math.max(0, at - previousAt) : 0;
      previousAt = at;
      recent.push({ at, rms });
      while (recent.length && at - recent[0].at > KEEP_MS) recent.shift();

      if (!spoke) {
        const { soft, loud } = spread(at - WINDOW_MS);
        loudRun = rms > MIN_RMS && rms >= loud * 0.5 ? loudRun + 1 : 0;
        if (loudRun >= 2 && loud > Math.max(soft, MIN_RMS / 3) * TALK_SWING) {
          spoke = true;
          spokeAt = at;
          level = loud;
          lastVoiceAt = at;
        }
        return;
      }
      level = Math.max(rms, level * Math.exp(-gap / LEVEL_FADE_MS));
      if (rms > Math.max(MIN_RMS, level * QUIET_SHARE)) {
        loudRun += 1;
        if (loudRun >= 2) lastVoiceAt = at; // one click or knock does not count as talking
      } else {
        loudRun = 0;
      }
    },
    spoke: () => spoke,
    loudest: () => loudest,
    // True once they have talked and then been quiet for quietMs.
    finished(at, quietMs) {
      if (!spoke) return false;
      if (at - lastVoiceAt >= quietMs) return true;
      // Hum that grew loud: as level as a fan for the whole pause, and softer than they were.
      if (at - spokeAt < quietMs || !recent.length || recent[0].at > at - quietMs - 200) return false;
      const { soft, loud } = spread(at - quietMs);
      // Never while the newest sound stands out: that is someone starting to talk again.
      const newest = Math.max(...recent.filter((r) => r.at > at - 450).map((r) => r.rms));
      if (newest > loud * 1.35) return false;
      return loud < level * 0.7 && loud < Math.max(soft, MIN_RMS / 3) * STEADY_SWING;
    },
  };
}

export function rmsOf(samples, from = 0, to = samples.length) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return to > from ? Math.sqrt(sum / (to - from)) : 0;
}
