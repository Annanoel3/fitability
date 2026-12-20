// The phone's own voice (the text-to-speech engine built into Android).
//
// Read-aloud used OpenAI's tts-1 voice until Dec 20, 2026. OpenAI shuts that
// model down on Jan 6, 2027, so the owner chose the phone's own voice: it
// works with no internet, costs nothing and has no daily limit.
//
// In the Android app this uses the @capacitor-community/text-to-speech
// plugin. In a web browser the same plugin uses the browser's built-in voice.
//
// speakText() always ends with "played", "interrupted" or "failed". It never
// leaves a caller waiting:
// - stopDeviceVoice() ends the current line as "interrupted" at once. (After a
//   stop the plugin itself never answers, so this file answers for it.)
// - A line that the engine never finishes ends as "failed" after a safety wait.
import { Capacitor } from "@capacitor/core";
import { TextToSpeech, QueueStrategy } from "@capacitor-community/text-to-speech";
import { setDeviceVoiceActive } from "@/lib/mediaActivity";

// Normal speed. The phone's own speech-rate setting is not read by the plugin.
const RATE = 1.0;
// About how fast a phone voice speaks at normal speed, used to move the
// caption along when the engine does not say which word it is on.
const CHARS_PER_SECOND = 14;

let current = null; // { id, finish }
let nextId = 0;
let workingLang = null;

function isNative() {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

export function isDeviceVoiceSupported() {
  if (isNative()) return true;
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
}

// English voices to try, the phone's own English first.
function languagesToTry() {
  const list = [];
  if (workingLang) list.push(workingLang);
  try {
    const own = typeof navigator !== "undefined" ? String(navigator.language || "") : "";
    if (/^en(-|$)/i.test(own)) list.push(own);
  } catch { /* no language known */ }
  list.push("en-US", "en");
  return [...new Set(list)];
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function errorText(error) {
  return String((error && (error.message || error.code)) || "");
}

/** Stops the phone's voice. Any line being spoken ends as "interrupted". */
export function stopDeviceVoice() {
  if (current) current.finish("interrupted");
  try {
    const p = TextToSpeech.stop();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } catch { /* nothing was speaking */ }
}

/**
 * Says text with the phone's voice.
 * onProgress(fraction) is called with how far through the text the voice is (0 to 1).
 */
export function speakText(text, { onProgress } = {}) {
  const words = String(text == null ? "" : text).trim();
  if (!words) return Promise.resolve("played");
  if (current) current.finish("interrupted");
  if (!isDeviceVoiceSupported()) return Promise.resolve("failed");

  const id = ++nextId;
  return new Promise((resolve) => {
    let settled = false;
    let safetyTimer = null;
    let guessTimer = null;
    let rangeHandle = null;
    let heardRange = false;
    let startedAt = 0;

    const report = (fraction) => {
      if (settled || !onProgress) return;
      try { onProgress(Math.max(0, Math.min(1, fraction))); } catch { /* the caller handles its own errors */ }
    };

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (safetyTimer) clearTimeout(safetyTimer);
      if (guessTimer) clearInterval(guessTimer);
      if (rangeHandle) {
        try { rangeHandle.remove(); } catch { /* already removed */ }
      }
      if (current && current.id === id) {
        current = null;
        setDeviceVoiceActive(false);
      }
      resolve(result);
    };
    current = { id, finish };
    setDeviceVoiceActive(true);

    // A line that never ends (an engine that stops answering) still ends.
    safetyTimer = setTimeout(() => {
      finish("failed");
      try { TextToSpeech.stop().catch(() => {}); } catch { /* ignore */ }
    }, 15000 + words.length * 150);

    // The engine says which word it is on (Android 8 and newer, most voices).
    if (isNative()) {
      try {
        const p = TextToSpeech.addListener("onRangeStart", (info) => {
          if (settled || !info || typeof info.start !== "number") return;
          heardRange = true;
          report(info.start / words.length);
        });
        Promise.resolve(p).then((handle) => {
          if (settled) { try { handle.remove(); } catch { /* ignore */ } } else rangeHandle = handle;
        }).catch(() => {});
      } catch { /* no word updates: the guess below is used */ }
    }

    // Until the engine says which word it is on, guess from the time.
    guessTimer = setInterval(() => {
      if (heardRange || !startedAt) return;
      report(((Date.now() - startedAt) / 1000) * CHARS_PER_SECOND / words.length);
    }, 250);

    (async () => {
      const langs = languagesToTry();
      for (let attempt = 0; attempt < langs.length + 1; attempt++) {
        if (settled) return;
        const lang = langs[Math.min(attempt, langs.length - 1)];
        try {
          startedAt = Date.now();
          await TextToSpeech.speak({ text: words, lang, rate: RATE, pitch: 1.0, volume: 1.0, queueStrategy: QueueStrategy.Flush });
          if (!settled) workingLang = lang;
          report(1);
          finish("played");
          return;
        } catch (error) {
          if (settled) return; // stopped on purpose
          const why = errorText(error);
          if (/not yet initialized|unavailable/i.test(why) && attempt === 0) {
            // The phone's voice is still starting up (the first line after the app opens). Try once more.
            await wait(900);
            attempt -= 1;
            langs.unshift(lang);
            continue;
          }
          if (/language is not supported/i.test(why) && attempt < langs.length - 1) continue;
          finish("failed");
          return;
        }
      }
      finish("failed");
    })();
  });
}
