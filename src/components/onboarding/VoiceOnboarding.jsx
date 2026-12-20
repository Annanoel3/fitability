import React, { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { isSpeechSupported, captureOnce, stopCapture } from "@/lib/speechEngine";
import { Mic, Keyboard } from "lucide-react";
import { withTimeout } from "@/components/onboarding/onboardingData";
import {
  buildParts,
  resolveAnswer,
  parseCommand,
  parseConfirm,
  forSpeech,
} from "@/components/onboarding/voiceScript";

// Voice onboarding: every question is spoken AND shown as text, the answer that was
// understood is read back, and it can be corrected by voice ("no", "go back", "repeat").
// The questions and the way answers become data live in voiceScript.js.

const VOICE_KEY = "fitability_voice_mode";
const _ttsCache = {};

const INTRO =
  "I will ask each question out loud. After the beep, say your answer. When you finish talking, tap anywhere on the screen, or just wait. " +
  "You can say “repeat” to hear a question again, or “go back” to change your last answer.";
const NOT_HEARD_OFFER =
  "I still did not hear an answer. Say “skip” to leave this question, say “type” to answer on the screen instead, or say your answer now.";
const NOT_UNDERSTOOD_OFFER =
  "I still could not understand the answer. Say “skip” to leave this question, say “type” to answer on the screen instead, or say your answer again.";
const STOPPED_LISTENING =
  "I did not hear anything, so I stopped listening. Tap anywhere on the screen to try this question again. " +
  "If this keeps happening, check that the app is allowed to use the microphone.";

const PHASE_LABELS = {
  speaking: "Speaking…",
  listening: "Listening… Tap anywhere on the screen when you are done talking.",
  thinking: "Working on your answer…",
  paused: "Paused.",
  idle: "",
};

function readStoredMode() {
  try {
    return localStorage.getItem(VOICE_KEY);
  } catch {
    return null;
  }
}

function storeMode(mode) {
  try {
    localStorage.setItem(VOICE_KEY, mode);
  } catch {
    // Storage is not available. The choice still holds for this visit.
  }
}

function beep(freq, when, dur) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = beep._ctx || (beep._ctx = new AC());
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    const t0 = ctx.currentTime + when;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  } catch {
    // No sound output. The listening state is also shown on screen.
  }
}
function listenChime() { beep(660, 0, 0.14); }
function gotItChime() { beep(880, 0, 0.1); beep(1150, 0.11, 0.12); }
function stopChime() { beep(520, 0, 0.16); }

export default function VoiceOnboarding({
  stepKey,
  isFirstStep,
  isLastStep,
  getData,
  onChange,
  onAdvance,
  onBack,
  onVoiceModeChange,
  saveError,
  onRetrySave,
}) {
  const supported = isSpeechSupported();
  const [voiceMode, setVoiceMode] = useState(() => readStoredMode() === "talk");
  const [decided, setDecided] = useState(() => !!readStoredMode());
  const [showPrompt, setShowPrompt] = useState(false);
  const [phase, setPhase] = useState("idle");
  const [spoken, setSpoken] = useState(""); // the last line said out loud, shown as text
  const [heard, setHeard] = useState("");
  const [shown, setShown] = useState(null); // the answer choices for the current question
  const [hint, setHint] = useState("");
  const [paused, setPaused] = useState(null); // { message, kind }
  const [soundProblem, setSoundProblem] = useState(false);
  const [holding, setHolding] = useState(false);
  const [runNonce, setRunNonce] = useState(0);

  const propsRef = useRef({});
  propsRef.current = { stepKey, isFirstStep, isLastStep, getData, onChange, onAdvance, onBack, onRetrySave };
  const voiceModeRef = useRef(voiceMode);
  const mountedRef = useRef(true);
  const tokenRef = useRef(0);
  const speakIdRef = useRef(0);
  const audioRef = useRef(null);
  const speakResolveRef = useRef(null);
  const pauseResolveRef = useRef(null);
  const introSpokenRef = useRef(false);
  const directionRef = useRef("forward");
  const holdTimerRef = useRef(null);
  const holdFiredRef = useRef(false);
  const promptedRef = useRef(false);
  const promptYesRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const alive = (token) => mountedRef.current && voiceModeRef.current && token === tokenRef.current;

  /* ───────────── speaking ───────────── */

  const stopAudio = useCallback(() => {
    speakIdRef.current += 1;
    if (audioRef.current) {
      try { audioRef.current.pause(); } catch { /* already stopped */ }
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch { /* no built-in voice */ }
    if (speakResolveRef.current) {
      const resolve = speakResolveRef.current;
      speakResolveRef.current = null;
      resolve();
    }
  }, []);

  const playUrl = (url) =>
    new Promise((resolve) => {
      const audio = new Audio(url);
      audioRef.current = audio;
      let finished = false;
      const done = (ok) => {
        if (finished) return;
        finished = true;
        if (audioRef.current === audio) audioRef.current = null;
        speakResolveRef.current = null;
        resolve(ok);
      };
      speakResolveRef.current = () => done(true);
      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      audio.play().catch(() => done(false));
    });

  // Backup voice built into the device, used when the app's own voice cannot be loaded or played.
  const deviceSpeak = (line) =>
    new Promise((resolve) => {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
      if (!synth || typeof window.SpeechSynthesisUtterance !== "function") {
        resolve(false);
        return;
      }
      let finished = false;
      let timer = null;
      const done = (ok) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        speakResolveRef.current = null;
        resolve(ok);
      };
      timer = setTimeout(() => done(true), 4000 + line.length * 90);
      speakResolveRef.current = () => done(true);
      try {
        const utterance = new window.SpeechSynthesisUtterance(line);
        utterance.onend = () => done(true);
        utterance.onerror = () => done(false);
        synth.speak(utterance);
      } catch {
        done(false);
      }
    });

  const speak = async (text) => {
    const line = forSpeech(text);
    const myId = ++speakIdRef.current;
    let url = _ttsCache[line];
    if (!url) {
      try {
        const res = await withTimeout(base44.functions.invoke("openaiTTS", { text: line, voice: "nova" }), 20000);
        url = res && res.data && res.data.url;
        if (url) _ttsCache[line] = url;
      } catch (e) {
        console.error("The voice for a question could not be loaded:", e);
      }
    }
    if (speakIdRef.current !== myId) return true;
    let played = false;
    if (url) played = await playUrl(url);
    if (!played && speakIdRef.current === myId) played = await deviceSpeak(line);
    if (speakIdRef.current === myId && mountedRef.current) setSoundProblem(!played);
    return played;
  };

  // Says a line out loud and shows the same words on screen.
  const say = async (text, token) => {
    if (!alive(token)) return;
    setSpoken(text);
    setPhase("speaking");
    const played = await speak(text);
    if (!played && alive(token)) {
      // No sound came out. Leave the words on screen long enough to read them.
      await new Promise((resolve) => setTimeout(resolve, Math.min(7000, 1500 + text.length * 45)));
    }
  };

  /* ───────────── listening ───────────── */

  const hear = async (maxMs, token) => {
    if (!alive(token)) return "";
    setPhase("listening");
    listenChime();
    let transcript = "";
    try {
      transcript = await captureOnce(maxMs, 900);
    } catch (e) {
      console.error("Listening failed:", e);
      transcript = "";
    }
    stopChime();
    if (alive(token)) setPhase("thinking");
    return String(transcript || "").trim();
  };

  const finishRecording = () => {
    try { stopCapture(); } catch { /* nothing was recording */ }
  };

  const askAi = async (prompt, schema) => {
    try {
      const res = await withTimeout(base44.functions.invoke("openaiChat", { prompt, response_json_schema: schema }), 20000);
      const data = res && res.data;
      return data && typeof data === "object" && !data.error ? data : null;
    } catch (e) {
      console.error("A spoken answer could not be read by the AI (using word rules instead):", e);
      return null;
    }
  };

  /* ───────────── pausing ───────────── */

  const resolvePause = useCallback((result) => {
    const resolve = pauseResolveRef.current;
    pauseResolveRef.current = null;
    if (mountedRef.current) setPaused(null);
    if (resolve) resolve(result);
  }, []);

  // Stops and waits for a tap. Resolves "retry", "skip", "type" or "cancelled".
  const pause = (message, kind, token) =>
    new Promise((resolve) => {
      if (!alive(token)) {
        resolve("cancelled");
        return;
      }
      pauseResolveRef.current = resolve;
      setSpoken(message);
      setPaused({ message, kind });
      setPhase("paused");
    });

  /* ───────────── one question ───────────── */

  // Reads the understood answer back. Silence keeps it; "no" asks the question again.
  const confirmAnswer = async (summary, token) => {
    let line = `I heard: ${summary}. Say “no” to change it, or stay quiet to keep it.`;
    for (let round = 0; round < 3; round++) {
      await say(line, token);
      if (!alive(token)) return "cancelled";
      const reply = await hear(4500, token);
      if (!alive(token)) return "cancelled";
      const verdict = parseConfirm(reply);
      if (verdict === "yes" || verdict === "no" || verdict === "back") return verdict;
      if (verdict === "unclear") line = "Say “yes” to keep it, or “no” to change it.";
    }
    return "yes";
  };

  // After two misses: offer to skip or to type. Returns a command, or { text } with a new answer.
  const offerSkipOrType = async (part, offerLine, token) => {
    for (let round = 0; round < 2; round++) {
      await say(offerLine, token);
      if (!alive(token)) return "cancelled";
      const reply = await hear(part.listenMs || 8000, token);
      if (!alive(token)) return "cancelled";
      if (!reply) continue;
      const command = parseCommand(reply);
      if (command === "repeat") return "retry";
      if (command) return command;
      return { text: reply };
    }
    await say(STOPPED_LISTENING, token);
    if (!alive(token)) return "cancelled";
    return pause(STOPPED_LISTENING, "question", token);
  };

  // Asks one question until it has an answer. Returns "ok", "skip", "back", "type" or "cancelled".
  const askPart = async (part, token) => {
    let lead = "";
    let misses = 0;
    let unclear = 0;
    let carried = null;
    for (;;) {
      if (!alive(token)) return "cancelled";
      let text = carried;
      carried = null;
      if (text === null) {
        setShown(part.shown || null);
        setHint(part.hint || "");
        setHeard("");
        await say(lead + part.question, token);
        if (!alive(token)) return "cancelled";
        text = await hear(part.listenMs || 8000, token);
        if (!alive(token)) return "cancelled";
      }
      lead = "";

      if (!text) {
        // Not heard: ask again. After two misses, offer to skip or type.
        misses += 1;
        if (misses < 2) {
          lead = "Sorry, I did not hear you. ";
          continue;
        }
        misses = 0;
        const offer = await offerSkipOrType(part, NOT_HEARD_OFFER, token);
        if (typeof offer === "string") {
          if (offer === "retry") continue;
          return offer;
        }
        carried = offer.text;
        continue;
      }

      const command = parseCommand(text);
      if (command === "repeat") continue;
      if (command) return command;

      setHeard(text);
      const value = await resolveAnswer(part, text, propsRef.current.getData(), askAi);
      if (!alive(token)) return "cancelled";
      if (value === undefined) {
        unclear += 1;
        if (unclear < 2) {
          lead = "Sorry, I did not understand that. ";
          continue;
        }
        unclear = 0;
        const offer = await offerSkipOrType(part, NOT_UNDERSTOOD_OFFER, token);
        if (typeof offer === "string") {
          if (offer === "retry") continue;
          return offer;
        }
        carried = offer.text;
        continue;
      }

      const verdict = await confirmAnswer(part.readBack(value, propsRef.current.getData()), token);
      if (verdict === "cancelled" || verdict === "back") return verdict;
      if (verdict === "no") {
        lead = "Okay, let's try that again. ";
        continue;
      }

      propsRef.current.onChange(part.apply(value, propsRef.current.getData()));
      const afterLine = part.after ? part.after(value) : "";
      if (afterLine) {
        await say(afterLine, token);
        if (!alive(token)) return "cancelled";
      }
      return "ok";
    }
  };

  /* ───────────── one step ───────────── */

  const switchToTyping = useCallback(() => {
    storeMode("tap");
    voiceModeRef.current = false;
    setVoiceMode(false);
    setShowPrompt(false);
    setDecided(true);
    setHolding(false);
  }, []);

  const startVoice = useCallback(() => {
    storeMode("talk");
    setShowPrompt(false);
    setDecided(true);
    voiceModeRef.current = true;
    setVoiceMode(true);
  }, []);

  const runStep = async (token) => {
    const key = propsRef.current.stepKey;
    if (!introSpokenRef.current) {
      introSpokenRef.current = true;
      await say(INTRO, token);
      if (!alive(token)) return;
    }

    if (key === "limitations") {
      // The spoken body question already collected a description for each area.
      if (directionRef.current === "back") propsRef.current.onBack();
      else propsRef.current.onAdvance();
      return;
    }

    const done = [];
    if (directionRef.current === "back") {
      // "Go back" from the next step lands on this step's last question.
      const before = buildParts(key, propsRef.current.getData());
      before.slice(0, -1).forEach((p) => done.push(p.id));
    }
    directionRef.current = "forward";

    for (;;) {
      const parts = buildParts(key, propsRef.current.getData());
      const part = parts.find((p) => !done.includes(p.id));
      if (!part) break;
      const result = await askPart(part, token);
      if (result === "cancelled") return;
      if (result === "type") {
        await say("Okay. Voice questions are off. You can answer on the screen now.", token);
        if (alive(token)) switchToTyping();
        return;
      }
      if (result === "back") {
        if (done.length) {
          done.pop();
          continue;
        }
        if (!propsRef.current.isFirstStep) {
          directionRef.current = "back";
          propsRef.current.onBack();
          return;
        }
        await say("This is the first question.", token);
        if (!alive(token)) return;
        continue;
      }
      if (result === "skip") {
        await say("Okay, skipped.", token);
        if (!alive(token)) return;
      }
      done.push(part.id);
    }

    setShown(null);
    setHint("");
    setHeard("");
    if (propsRef.current.isLastStep) {
      await say("That was the last question. Saving your answers now. You can change them later in Settings.", token);
      if (!alive(token)) return;
    } else {
      gotItChime();
    }
    setPhase("idle");
    propsRef.current.onAdvance();
  };

  // Start the questions for the current step. Changing step, turning voice off or
  // leaving the page cancels whatever was being said or recorded.
  useEffect(() => {
    if (!voiceMode || !supported) return undefined;
    const token = ++tokenRef.current;
    runStep(token).catch(async (e) => {
      console.error("Voice onboarding stopped:", e);
      if (!alive(token)) return;
      const result = await pause(
        "Something went wrong with the voice questions. Tap anywhere on the screen to try again.",
        "question",
        token
      );
      if (result === "type") switchToTyping();
      else if (result !== "cancelled" && mountedRef.current) setRunNonce((n) => n + 1);
    });
    return () => {
      tokenRef.current += 1;
      stopAudio();
      try { stopCapture(); } catch { /* nothing was recording */ }
      resolvePause("cancelled");
      setPhase("idle");
    };
  }, [voiceMode, stepKey, supported, runNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // A failed save is spoken too, and one tap anywhere tries again.
  useEffect(() => {
    if (!voiceMode || !supported || !saveError) return undefined;
    const token = tokenRef.current;
    let cancelled = false;
    (async () => {
      await say(saveError.replace("tap Try again", "tap anywhere on the screen to try again"), token);
      if (cancelled || !alive(token)) return;
      const result = await pause("Your answers could not be saved yet. Tap anywhere on the screen to try again.", "save", token);
      if (result === "retry" && !cancelled) propsRef.current.onRetrySave();
    })();
    return () => { cancelled = true; };
  }, [saveError, voiceMode, supported]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (onVoiceModeChange) onVoiceModeChange(voiceMode && supported);
  }, [voiceMode, supported]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ───────────── turning voice on and off ───────────── */

  // Offer voice once, on the first question of a first-time onboarding.
  useEffect(() => {
    if (!supported || promptedRef.current || decided) return;
    if (!(isFirstStep && stepKey === "veteran")) return;
    promptedRef.current = true;
    setShowPrompt(true);
  }, [supported, decided, isFirstStep, stepKey]);

  useEffect(() => {
    if (showPrompt) promptYesRef.current?.focus();
  }, [showPrompt]);

  useEffect(() => () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
  }, []);

  const toggleMode = () => {
    if (voiceModeRef.current) switchToTyping();
    else startVoice();
  };

  // A plain tap switches. Holding for 3 seconds still works as a shortcut.
  const startHold = () => {
    holdFiredRef.current = false;
    setHolding(true);
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      holdFiredRef.current = true;
      setHolding(false);
      toggleMode();
    }, 3000);
  };
  const cancelHold = () => {
    setHolding(false);
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };
  const handleToggleClick = () => {
    if (holdFiredRef.current) {
      // The hold already switched. Do not switch back on release.
      holdFiredRef.current = false;
      return;
    }
    toggleMode();
  };
  const holdHandlers = {
    onPointerDown: startHold,
    onPointerUp: cancelHold,
    onPointerLeave: cancelHold,
    onPointerCancel: cancelHold,
    onClick: handleToggleClick,
  };

  if (!supported) return null;

  return (
    <>
      {showPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hf-title"
            aria-describedby="hf-text"
            className="bg-card rounded-2xl p-6 max-w-sm w-full text-center shadow-xl border border-border"
          >
            <Mic className="w-10 h-10 mx-auto text-primary mb-3" aria-hidden="true" />
            <h2 id="hf-title" className="text-lg font-bold mb-2 text-foreground">Answer by voice?</h2>
            <p id="hf-text" className="text-sm text-muted-foreground mb-5">
              I can read each question out loud and you answer by speaking. Every question is also shown as text. You can switch to typing at any time.
            </p>
            <div className="flex gap-3">
              <button
                ref={promptYesRef}
                type="button"
                onClick={startVoice}
                className="flex-1 min-h-11 py-3 rounded-xl bg-primary text-primary-foreground font-semibold"
              >
                Yes, use my voice
              </button>
              <button
                type="button"
                onClick={switchToTyping}
                className="flex-1 min-h-11 py-3 rounded-xl border border-border font-semibold text-foreground"
              >
                No, I will tap
              </button>
            </div>
          </div>
        </div>
      )}

      {!voiceMode && (
        <div className="mb-4">
          <button
            type="button"
            {...holdHandlers}
            className={
              "inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-full text-sm font-medium border select-none " +
              (holding ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border")
            }
          >
            <Mic className="w-4 h-4" aria-hidden="true" />
            {holding ? "Keep holding…" : "Answer by voice instead"}
          </button>
        </div>
      )}

      {voiceMode && (
        <>
          <section aria-label="Voice questions" className="mb-5 rounded-2xl border-2 border-primary/40 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Mic className="w-4 h-4 text-primary" aria-hidden="true" /> Voice questions are on
              </p>
              <button
                type="button"
                {...holdHandlers}
                className={
                  "inline-flex items-center gap-2 min-h-11 px-3 py-2 rounded-full text-sm font-medium border select-none " +
                  (holding ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border")
                }
              >
                <Keyboard className="w-4 h-4" aria-hidden="true" />
                {holding ? "Keep holding…" : "Switch to typing"}
              </button>
            </div>
            <p role="status" aria-live="polite" className="text-sm font-semibold text-primary min-h-5">
              {PHASE_LABELS[phase] || ""}
            </p>
            {spoken && <p className="text-base text-foreground leading-relaxed">{spoken}</p>}
            {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
            {shown && shown.length > 0 && (
              <ul aria-label="Answers you can say" className="flex flex-wrap gap-2">
                {shown.map((option) => (
                  <li key={option} className="px-3 py-1 rounded-full border border-border text-sm text-foreground">{option}</li>
                ))}
              </ul>
            )}
            {heard && <p className="text-sm text-foreground">You said: “{heard}”</p>}
            {soundProblem && (
              <p role="alert" className="text-sm text-destructive">
                The voice could not play. Each question is shown here as text. Check that your sound is on, or tap “Switch to typing”.
              </p>
            )}
          </section>

          {phase === "listening" && (
            <button
              type="button"
              onClick={finishRecording}
              className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-background/95 p-6 text-center"
            >
              <Mic className="w-20 h-20 text-primary animate-pulse" aria-hidden="true" />
              <span className="mt-6 text-xl font-bold text-foreground">Listening…</span>
              {spoken && <span className="mt-3 text-base text-foreground">{spoken}</span>}
              <span className="mt-4 text-base text-muted-foreground">Tap anywhere on the screen when you are done talking.</span>
            </button>
          )}

          {paused && (
            <div className="fixed inset-0 z-40 flex flex-col bg-background/95">
              <button
                type="button"
                onClick={() => resolvePause("retry")}
                className="flex-1 flex flex-col items-center justify-center p-6 text-center"
              >
                <span className="text-xl font-bold text-foreground">Paused</span>
                <span className="mt-3 text-base text-foreground">{paused.message}</span>
                <span className="mt-4 text-base font-semibold text-primary">Tap here to try again</span>
              </button>
              {paused.kind !== "save" && (
                <div className="p-4 grid grid-cols-2 gap-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => resolvePause("skip")}
                    className="min-h-11 rounded-xl border border-border font-semibold text-sm text-foreground"
                  >
                    Skip this question
                  </button>
                  <button
                    type="button"
                    onClick={() => resolvePause("type")}
                    className="min-h-11 rounded-xl border border-border font-semibold text-sm text-foreground"
                  >
                    Type instead
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
