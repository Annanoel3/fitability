// The answer to "Answer by voice?" from the setup questions.
// Kept on this device only: localStorage["fitability_voice_mode"] = "talk" or "tap".
// (Nothing is stored until the person has answered.)
//
// Who reads it:
// - the setup questions (VoiceOnboarding.jsx) start in voice or in typing;
// - the workout start screen offers audio coaching first to a person who chose voice.

export const VOICE_MODE_KEY = "fitability_voice_mode";

/** "talk", "tap", or null when the person has not been asked yet. */
export function readVoiceChoice() {
  try {
    const value = window.localStorage.getItem(VOICE_MODE_KEY);
    return value === "talk" || value === "tap" ? value : null;
  } catch {
    return null;
  }
}

export function storeVoiceChoice(mode) {
  try {
    window.localStorage.setItem(VOICE_MODE_KEY, mode === "talk" ? "talk" : "tap");
  } catch {
    // Storage is not available. The choice still holds for this visit.
  }
}

/** True when the person chose to answer the setup questions by voice. */
export function prefersVoice() {
  return readVoiceChoice() === "talk";
}
