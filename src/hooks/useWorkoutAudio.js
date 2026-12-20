import { useState, useEffect, useRef } from "react";
import { isSpeechSupported, createSpeechRecognizer } from "@/lib/speechEngine";
import { matchVoiceCommand, matchInterruptCommand } from "@/lib/voiceCommands";
import { speakText, stopDeviceVoice } from "@/lib/deviceVoice";

/**
 * Spoken coaching and voice commands for the workout player.
 *
 * How it fits together:
 * - speak(lines) plays the coach's voice AND publishes the same lines as a
 *   caption, so everything said is also shown as text at the same time.
 * - speak() always finishes with "played", "interrupted" or "failed". It can
 *   never leave a caller waiting, so stopping the audio can never leave a
 *   button stuck.
 * - Voice commands are matched as whole phrases (see src/lib/voiceCommands.js)
 *   and handed to onCommand(id, heardText). The page decides what each does.
 * - The microphone is only started when voice commands are turned on.
 * - The voice is the phone's own (see src/lib/deviceVoice.js). It needs no
 *   internet and has no daily limit.
 * - Everything stops when the page is left: audio, microphone and timers.
 */

// Long text is spoken in parts of at most this many characters. Phone voices
// refuse a single line over 4000 characters.
const MAX_TTS_CHARS = 1400;

const MSG_AUDIO_FAILED = "The coach's voice could not be played. The words are shown here instead. Turn your phone's volume up, then tap Hear it again. If there is still no sound, open your phone's Settings, search for text-to-speech, and install a voice.";
const MSG_MIC_DENIED = "The microphone is turned off for FitAbility, so voice commands are off. To use them, allow the microphone in your phone's settings, then turn voice commands on again. You can keep using the buttons on the screen.";
const MSG_MIC_FAILED = "The microphone could not be started, so voice commands are off. Close other apps that use the microphone, then turn voice commands on again. You can keep using the buttons on the screen.";
const MSG_VOICE_LIMIT = "Voice commands have reached today's limit, so they are off. They work again tomorrow. Use the buttons on the screen to keep going.";
const MSG_VOICE_OFFLINE = "Voice commands need an internet connection. Check your connection. Until then, use the buttons on the screen.";

/**
 * Should the microphone keep listening WHILE the coach is talking, so that
 * saying "stop" can cut the coach off mid-sentence?
 *
 * This is switched OFF. Every 2.8 seconds of sound the microphone hears is
 * one call to the transcribeAudio function, and that function allows a fixed
 * number of calls per person per day. With the phone's speaker playing the
 * coach's voice into its own microphone, every clip would count, and one
 * workout could use up the whole day's voice commands. With it off, the
 * microphone rests while the coach talks, "stop" is heard as soon as the coach
 * is quiet, and the large Stop audio button stops the voice at once.
 *
 * To switch it on later (after raising the daily limit and testing on a
 * phone), set LISTEN_WHILE_COACH_SPEAKS to true. It is limited to Android,
 * where recording and playing at the same time is known to work. The echo
 * protection for it is matchInterruptCommand in src/lib/voiceCommands.js.
 */
const LISTEN_WHILE_COACH_SPEAKS = false;

export function canListenWhileSpeaking() {
  if (!LISTEN_WHILE_COACH_SPEAKS) return false;
  try {
    return typeof window !== "undefined" && window.Capacitor?.getPlatform?.() === "android";
  } catch { return false; }
}

// string | string[] | string[][]  ->  string[][] (each inner list is one audio clip)
function toBlocks(input) {
  let blocks = [];
  if (typeof input === "string") blocks = [[input]];
  else if (Array.isArray(input)) blocks = input.some(Array.isArray) ? input.map((b) => (Array.isArray(b) ? b : [b])) : [input];
  const out = [];
  blocks.forEach((block) => {
    const lines = block.map((l) => String(l == null ? "" : l).trim()).filter(Boolean);
    let current = [];
    let size = 0;
    lines.forEach((line) => {
      if (current.length && size + line.length + 1 > MAX_TTS_CHARS) { out.push(current); current = []; size = 0; }
      current.push(line.slice(0, MAX_TTS_CHARS));
      size += line.length + 1;
    });
    if (current.length) out.push(current);
  });
  return out;
}

function createEngine(ui, voiceSupported, emitCommand) {
  let mounted = true;
  let audioMode = false;
  let voiceOn = false;
  let speaking = false;
  let speakId = 0;
  let spokenText = "";
  let recognition = null;
  let listenMode = "off";
  let restartTimer = null;
  let micBlocked = false;
  let voiceErrorKind = null;
  let feedbackStop = null;
  let lastCommand = { id: null, at: 0 };

  const set = (setter, value) => { if (mounted) setter(value); };

  // The phone's voice needs nothing loaded ahead of time. Kept so callers need no change.
  function prefetch() {}

  // Stops whatever is playing or loading. Any speak() in progress ends as "interrupted".
  function interrupt() {
    speakId += 1;
    stopDeviceVoice();
  }

  function stopAudio() {
    interrupt();
    set(ui.setPreparing, false);
    if (speaking) {
      speaking = false;
      set(ui.setSpeaking, false);
      syncListening(300);
    }
  }

  async function speak(input) {
    const blocks = toBlocks(input);
    if (blocks.length === 0) return "played";
    if (!mounted) return "interrupted";
    // A new line replaces whatever is being said (speakText ends the old one as "interrupted").
    const myId = ++speakId;
    const isCurrent = () => mounted && speakId === myId;
    const texts = blocks.map((b) => b.join(" "));
    const allLines = [];
    blocks.forEach((b) => b.forEach((l) => allLines.push(l)));
    spokenText = texts.join(" ");
    set(ui.setCaption, { id: myId, lines: allLines, index: 0, showAll: false });
    set(ui.setAudioError, null);
    set(ui.setPreparing, false);
    if (!speaking) {
      speaking = true;
      set(ui.setSpeaking, true);
      syncListening(0);
    }

    let result = "played";
    let lineOffset = 0;
    for (let i = 0; i < blocks.length; i++) {
      if (!isCurrent()) return "interrupted";
      const lengths = blocks[i].map((l) => l.length + 1);
      const totalLength = lengths.reduce((a, b) => a + b, 0);
      const offset = lineOffset;
      const onProgress = (fraction) => {
        let seen = 0;
        let lineInBlock = lengths.length - 1;
        for (let j = 0; j < lengths.length; j++) {
          seen += lengths[j];
          if (fraction * totalLength < seen) { lineInBlock = j; break; }
        }
        const index = offset + lineInBlock;
        if (mounted && speakId === myId) ui.setCaption((prev) => (prev && prev.id === myId && prev.index !== index ? { ...prev, index } : prev));
      };
      onProgress(0);

      const played = await speakText(texts[i], { onProgress });
      if (!isCurrent() || played === "interrupted") return "interrupted";
      if (played === "failed") { result = "failed"; break; }
      lineOffset += blocks[i].length;
    }

    if (!isCurrent()) return "interrupted";
    speaking = false;
    set(ui.setSpeaking, false);
    set(ui.setPreparing, false);
    if (result === "failed") {
      if (mounted) ui.setCaption((prev) => (prev && prev.id === myId ? { ...prev, showAll: true } : prev));
      set(ui.setAudioError, MSG_AUDIO_FAILED);
    }
    syncListening(500);
    return result;
  }

  // ---- Voice commands -------------------------------------------------------

  function desiredMode() {
    if (!mounted || !audioMode || !voiceOn || !voiceSupported || micBlocked || feedbackStop) return "off";
    if (speaking) return canListenWhileSpeaking() ? "interrupt" : "off";
    return "commands";
  }

  function stopRecognition() {
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    const r = recognition;
    recognition = null;
    listenMode = "off";
    if (r) {
      r.onstart = null; r.onresult = null; r.onerror = null; r.onend = null;
      try { r.abort(); } catch { /* ignore */ }
    }
    set(ui.setListening, false);
  }

  // Make the microphone match what is needed right now. Switching between
  // "the coach is talking" and "the coach is quiet" always starts a fresh
  // recording, so a clip that still holds the coach's own voice is thrown away
  // and can never be mistaken for a command.
  function syncListening(delayMs) {
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    const want = desiredMode();
    if (want === listenMode && (want === "off" || recognition)) return;
    stopRecognition();
    if (want === "off") return;
    restartTimer = setTimeout(() => { restartTimer = null; startRecognition(); }, delayMs || 0);
  }

  function handleTranscript(transcript, mode) {
    const whileSpeaking = mode === "interrupt" || speaking;
    const match = whileSpeaking ? matchInterruptCommand(transcript, spokenText) : matchVoiceCommand(transcript);
    if (!whileSpeaking || match) set(ui.setLastHeard, transcript);
    if (voiceErrorKind === "offline") { voiceErrorKind = null; set(ui.setVoiceError, null); }
    if (!match) return;
    const now = Date.now();
    if (lastCommand.id === match.id && now - lastCommand.at < 1500) return;
    lastCommand = { id: match.id, at: now };
    try { emitCommand(match.id, transcript); } catch { /* the page handles its own errors */ }
  }

  function startRecognition() {
    const mode = desiredMode();
    if (mode === "off") return;
    const rec = createSpeechRecognizer();
    if (!rec) return;
    recognition = rec;
    listenMode = mode;
    let fatal = false;

    rec.onstart = () => { if (recognition === rec) set(ui.setListening, true); };
    rec.onresult = (event) => {
      if (recognition !== rec) return;
      let heard = "";
      try { heard = String(event.results[0][0].transcript || "").trim(); } catch { heard = ""; }
      if (heard) handleTranscript(heard, mode);
    };
    rec.onerror = (e) => {
      if (recognition !== rec) return;
      const code = e && e.error;
      if (code === "not-allowed" || code === "service-not-allowed") {
        fatal = true; micBlocked = true; voiceOn = false; voiceErrorKind = "blocked";
        set(ui.setVoiceOn, false);
        set(ui.setVoiceError, MSG_MIC_DENIED);
      } else if (code === "audio-capture") {
        fatal = true; voiceOn = false; voiceErrorKind = "failed";
        set(ui.setVoiceOn, false);
        set(ui.setVoiceError, MSG_MIC_FAILED);
      } else if (code === "limit-reached") {
        fatal = true; voiceOn = false; voiceErrorKind = "limit";
        set(ui.setVoiceOn, false);
        set(ui.setVoiceError, MSG_VOICE_LIMIT);
      } else if (code === "network") {
        voiceErrorKind = "offline";
        set(ui.setVoiceError, MSG_VOICE_OFFLINE);
      }
    };
    rec.onend = () => {
      if (recognition !== rec) return;
      recognition = null;
      listenMode = "off";
      set(ui.setListening, false);
      if (fatal) return;
      restartTimer = setTimeout(() => { restartTimer = null; startRecognition(); }, 800);
    };
    try {
      const p = rec.start();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      recognition = null;
      listenMode = "off";
    }
  }

  // Listen for a spoken answer (the end-of-workout rating). Ends after a
  // pause, after maxMs, or when stopFeedbackListening() is called. Resolves
  // with the words heard, or null.
  function listenForFeedback(maxMs) {
    return new Promise((resolve) => {
      if (!mounted || !voiceSupported || !voiceOn || micBlocked) { resolve(null); return; }
      stopRecognition();
      const rec = createSpeechRecognizer();
      if (!rec) { resolve(null); return; }
      const parts = [];
      let done = false;
      let pauseTimer = null;
      let maxTimer = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (pauseTimer) clearTimeout(pauseTimer);
        if (maxTimer) clearTimeout(maxTimer);
        if (feedbackStop === finish) feedbackStop = null;
        rec.onstart = null; rec.onresult = null; rec.onerror = null; rec.onend = null;
        try { rec.abort(); } catch { /* ignore */ }
        set(ui.setFeedbackListening, false);
        const heard = parts.join(" ").trim();
        syncListening(300); // go back to listening for commands (if voice commands are still on)
        resolve(heard || null);
      };
      feedbackStop = finish;
      maxTimer = setTimeout(finish, maxMs || 30000);
      pauseTimer = setTimeout(finish, 12000); // nothing said at all
      rec.onstart = () => set(ui.setFeedbackListening, true);
      rec.onresult = (event) => {
        try { parts.push(String(event.results[0][0].transcript || "").trim()); } catch { /* ignore */ }
        if (pauseTimer) clearTimeout(pauseTimer);
        pauseTimer = setTimeout(finish, 6000);
      };
      rec.onerror = (e) => {
        const code = e && e.error;
        if (code === "not-allowed" || code === "service-not-allowed" || code === "audio-capture" || code === "limit-reached") finish();
      };
      rec.onend = finish;
      try {
        const p = rec.start();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch { finish(); }
    });
  }

  function stopFeedbackListening() {
    if (feedbackStop) feedbackStop();
  }

  // ---- Turning things on and off -------------------------------------------

  function enableAudioMode(options) {
    audioMode = true;
    voiceOn = !!(options && options.voice) && voiceSupported;
    micBlocked = false;
    voiceErrorKind = null;
    set(ui.setAudioMode, true);
    set(ui.setVoiceOn, voiceOn);
    set(ui.setVoiceError, null);
    set(ui.setAudioError, null);
    syncListening(300); // the microphone is asked for here, and only if voice commands were chosen
  }

  function setVoice(on) {
    voiceOn = !!on && voiceSupported && audioMode;
    if (voiceOn) micBlocked = false;
    voiceErrorKind = null;
    set(ui.setVoiceOn, voiceOn);
    set(ui.setVoiceError, null);
    syncListening(0);
  }

  function disableAudioMode() {
    interrupt();
    speaking = false;
    audioMode = false;
    voiceOn = false;
    stopFeedbackListening();
    stopRecognition();
    set(ui.setAudioMode, false);
    set(ui.setVoiceOn, false);
    set(ui.setSpeaking, false);
    set(ui.setPreparing, false);
    set(ui.setCaption, null);
    set(ui.setAudioError, null);
    set(ui.setVoiceError, null);
    set(ui.setLastHeard, "");
  }

  function revive() {
    mounted = true;
  }

  // Leaving the page: stop the voice, the microphone and every timer.
  function destroy() {
    mounted = false;
    interrupt();
    speaking = false;
    audioMode = false;
    voiceOn = false;
    stopFeedbackListening();
    stopRecognition();
  }

  return {
    speak, stopAudio, prefetch,
    enableAudioMode, disableAudioMode, setVoice,
    listenForFeedback, stopFeedbackListening,
    revive, destroy,
  };
}

// Exported so the engine can be checked on its own, without a screen.
export { createEngine as createWorkoutAudioEngine };

export function useWorkoutAudio({ onCommand } = {}) {
  const [audioMode, setAudioMode] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [listening, setListening] = useState(false);
  const [feedbackListening, setFeedbackListening] = useState(false);
  const [caption, setCaption] = useState(null); // { id, lines, index, showAll }
  const [audioError, setAudioError] = useState(null);
  const [voiceError, setVoiceError] = useState(null);
  const [lastHeard, setLastHeard] = useState("");
  const [voiceSupported] = useState(() => {
    try { return isSpeechSupported(); } catch { return false; }
  });

  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const engineRef = useRef(null);
  if (!engineRef.current) {
    engineRef.current = createEngine(
      { setAudioMode, setVoiceOn, setSpeaking, setPreparing, setListening, setFeedbackListening, setCaption, setAudioError, setVoiceError, setLastHeard },
      voiceSupported,
      (id, heard) => { if (onCommandRef.current) onCommandRef.current(id, heard); }
    );
  }
  const engine = engineRef.current;

  useEffect(() => {
    engine.revive();
    return () => { engine.destroy(); };
  }, [engine]);

  return {
    audioMode,
    voiceOn,
    voiceSupported,
    canInterruptByVoice: voiceSupported && canListenWhileSpeaking(),
    speaking,
    preparing,
    listening,
    feedbackListening,
    caption,
    audioError,
    voiceError,
    lastHeard,
    speak: engine.speak,
    stopAudio: engine.stopAudio,
    prefetch: engine.prefetch,
    enableAudioMode: engine.enableAudioMode,
    disableAudioMode: engine.disableAudioMode,
    setVoiceOn: engine.setVoice,
    listenForFeedback: engine.listenForFeedback,
    stopFeedbackListening: engine.stopFeedbackListening,
  };
}
