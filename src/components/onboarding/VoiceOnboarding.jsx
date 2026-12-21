import React, { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { isSpeechSupported, captureAnswer, stopCapture, isSpeechServiceError, SPEECH_SERVICE_PROBLEM } from "@/lib/speechEngine";
import { Mic, Keyboard } from "lucide-react";
import { withTimeout } from "@/components/onboarding/onboardingData";
import { forSpeech, parseCommand } from "@/components/onboarding/voiceScript";
import { runVoiceStep, VOICE_LINES } from "@/components/onboarding/voiceEngine";
import { vibrate } from "@/lib/workoutSignals";
import { startThinkingSound } from "@/lib/thinkingSound";
import { trapTabKey } from "@/lib/dialogFocus";
import { speakText, stopDeviceVoice } from "@/lib/deviceVoice";
import { readVoiceChoice as readStoredMode, storeVoiceChoice as storeMode } from "@/lib/voiceChoice";

// Voice onboarding: every question is spoken AND shown as text, the answer that was
// understood is read back, and it can be corrected by voice ("no", "go back", "repeat").
// The questions and the way answers become data live in voiceScript.js; the
// conversation rules (ask again, read back, skip or type) live in voiceEngine.js.

// The voice-or-typing choice is kept by src/lib/voiceChoice.js, so the workout screen reads the same one.

const PHASE_LABELS = {
  speaking: "Speaking…",
  listening: "Listening… Just talk. I'll carry on when you stop.",
  thinking: "Working on your answer…",
  paused: "Paused.",
  idle: "",
};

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
// Played the moment the person stops talking, so they know their words are being worked on.
function workingChime() { beep(523, 0, 0.09); beep(784, 0.1, 0.14); }

export default function VoiceOnboarding({
  stepKey,
  isFirstStep,
  isLastStep,
  isEditing, // true when answers are being changed from Settings (not the first-time setup)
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
  propsRef.current = { stepKey, isFirstStep, isLastStep, isEditing, getData, onChange, onAdvance, onBack, onRetrySave };
  const voiceModeRef = useRef(voiceMode);
  const mountedRef = useRef(true);
  const tokenRef = useRef(0);
  const speakIdRef = useRef(0);
  const pauseResolveRef = useRef(null);
  const saveTriesRef = useRef(0);
  const introSpokenRef = useRef(false);
  const directionRef = useRef("forward");
  const holdTimerRef = useRef(null);
  const holdFiredRef = useRef(false);
  const promptedRef = useRef(false);
  const promptYesRef = useRef(null);
  const promptRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const alive = (token) => mountedRef.current && voiceModeRef.current && token === tokenRef.current;

  // The soft "still working on it" sound, from the moment they stop talking until the next line.
  const working = voiceMode && phase === "thinking";
  useEffect(() => (working ? startThinkingSound() : undefined), [working]);

  /* ───────────── speaking ───────────── */

  const stopAudio = useCallback(() => {
    speakIdRef.current += 1;
    stopDeviceVoice();
  }, []);

  // Says a line with the phone's own voice. Returns false if no sound could be made.
  const speak = async (text) => {
    const line = forSpeech(text);
    const myId = ++speakIdRef.current;
    const result = await speakText(line);
    if (speakIdRef.current !== myId) return true;
    const played = result !== "failed";
    if (mountedRef.current) setSoundProblem(!played);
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

  // How long a pause ends an answer: longer for questions that invite a long answer.
  const pauseFor = (maxMs) => (maxMs >= 40000 ? 3000 : maxMs >= 20000 ? 2500 : maxMs >= 12000 ? 2000 : 1400);

  const hear = async (maxMs, token, pauseMs) => {
    if (!alive(token)) return "";
    setPhase("listening");
    // Listening has started: a beep, a short buzz, and the word "Listening" on the screen.
    listenChime();
    vibrate(60);
    let transcript = "";
    let serviceDown = false;
    let chimed = false;
    try {
      transcript = await captureAnswer(maxMs, {
        minMs: 900,
        pauseMs: pauseMs || pauseFor(maxMs || 8000),
        // The recording has stopped: make a sound at once and show that the answer is being worked on.
        onStopped: (heardSomething) => {
          chimed = true;
          if (!alive(token)) return;
          if (heardSomething) { workingChime(); vibrate(30); } else stopChime();
          setPhase("thinking");
        },
      });
    } catch (e) {
      console.error("Listening failed:", e);
      transcript = "";
      serviceDown = isSpeechServiceError(e);
    }
    if (serviceDown) await say(SPEECH_SERVICE_PROBLEM, token);
    if (!chimed && alive(token)) stopChime();
    if (alive(token)) setPhase("thinking");
    return String(transcript || "").trim();
  };

  const finishRecording = () => {
    try { stopCapture(); } catch { /* nothing was recording */ }
  };

  const askAi = async (prompt, schema, timeoutMs) => {
    try {
      const res = await withTimeout(base44.functions.invoke("openaiChat", { prompt, response_json_schema: schema }), timeoutMs || 20000);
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

  // Stops and waits for "try again", "skip" or "type", said out loud or by its button (nobody in
  // talking mode is ever told to tap; owner's request, Dec 21, 2026). Resolves "retry", "skip", "type" or "cancelled".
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
      const waiting = () => alive(token) && pauseResolveRef.current === resolve;
      (async () => {
        for (let i = 0; i < 10 && waiting(); i++) {
          listenChime();
          let words = "";
          try {
            words = await captureAnswer(30000, { minMs: 600, pauseMs: 1400 });
          } catch {
            await new Promise((r) => setTimeout(r, 15000)); // the speech service is down: wait, then listen again
          }
          if (!waiting()) return;
          if (!words) continue;
          const command = parseCommand(words);
          resolvePause(command === "type" ? "type" : command === "skip" && kind !== "save" ? "skip" : "retry");
          return;
        }
      })();
    });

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

  // Runs the questions of the current step with the rules in voiceEngine.js.
  const runStep = async (token) => {
    const io = {
      alive: () => alive(token),
      say: (text) => say(text, token),
      hear: (maxMs, pauseMs) => hear(maxMs, token, pauseMs),
      askAi,
      pause: (message, kind) => pause(message, kind, token),
      getData: () => propsRef.current.getData(),
      onChange: (updates) => propsRef.current.onChange(updates),
      show: (view) => {
        if (!alive(token)) return;
        setShown(view.shown || null);
        setHint(view.hint || "");
        setHeard(view.heard || "");
      },
      // A step is finished: two rising beeps and two short buzzes. The next step also shows on screen.
      chime: () => { gotItChime(); vibrate([40, 60, 40]); },
    };
    const cameBack = directionRef.current === "back";
    directionRef.current = "forward";
    const sayIntro = !introSpokenRef.current;
    introSpokenRef.current = true;
    const outcome = await runVoiceStep(io, {
      stepKey: propsRef.current.stepKey,
      isFirstStep: propsRef.current.isFirstStep,
      isLastStep: propsRef.current.isLastStep,
      cameBack,
      sayIntro,
      lastLine: propsRef.current.isEditing ? undefined : VOICE_LINES.lastQuestionFirstTime,
    });
    if (outcome === "cancelled" || !alive(token)) return;
    if (outcome === "type") {
      switchToTyping();
      return;
    }
    setPhase("idle");
    if (outcome === "back") {
      directionRef.current = "back";
      propsRef.current.onBack();
      return;
    }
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
        "Something went wrong with the voice questions. When you are ready, say “try again”.",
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
  }, [voiceMode, stepKey, supported, runNonce]);

  // A failed save is spoken too, and the app tries again by itself a few times.
  useEffect(() => {
    if (!voiceMode || !supported || !saveError) return undefined;
    const token = tokenRef.current;
    let cancelled = false;
    (async () => {
      saveTriesRef.current += 1;
      if (saveTriesRef.current <= 3) {
        await say("Your answers could not be saved just now. They are kept on this phone. I will try again by myself in a moment.", token);
        await new Promise((r) => setTimeout(r, 12000));
        if (!cancelled && alive(token)) propsRef.current.onRetrySave();
        return;
      }
      const line = "Your answers still could not be saved. They are kept on this phone. Check your internet connection, then say “try again”.";
      await say(line, token);
      if (cancelled || !alive(token)) return;
      const result = await pause(line, "save", token);
      if (result === "retry" && !cancelled) propsRef.current.onRetrySave();
    })();
    return () => { cancelled = true; };
  }, [saveError, voiceMode, supported]);

  useEffect(() => {
    if (onVoiceModeChange) onVoiceModeChange(voiceMode && supported);
  }, [voiceMode, supported]);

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
            ref={promptRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="hf-title"
            aria-describedby="hf-text"
            // The Tab key stays on the two buttons. Escape answers "No, I will tap".
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.stopPropagation(); switchToTyping(); return; }
              trapTabKey(e, promptRef.current);
            }}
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
                // Easy to see, so nobody does the whole setup by voice without meaning to.
                className={
                  "inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-full text-sm font-semibold border-2 border-primary select-none " +
                  (holding ? "bg-primary/80 text-primary-foreground" : "bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/30 animate-pulse motion-reduce:animate-none")
                }
              >
                <Keyboard className="w-4 h-4" aria-hidden="true" />
                {holding ? "Keep holding…" : "Switch to typing"}
              </button>
            </div>
            <p role="status" aria-live="polite" className="text-sm font-semibold text-primary min-h-5">
              {PHASE_LABELS[phase] || ""}
            </p>
            {/* The words are not announced to screen readers while the app's own voice says them.
                If the voice cannot play, they are announced instead, so nothing is missed. */}
            {spoken && <p aria-live={soundProblem ? "polite" : "off"} className="text-base text-foreground leading-relaxed">{spoken}</p>}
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
              <p role="alert" className="text-sm font-medium text-destructive">
                The voice could not play. Each question is shown here as text. Check that your sound is on, or use Switch to typing.
              </p>
            )}
          </section>

          {phase === "listening" && (
            <div className="fixed inset-0 z-40 flex flex-col bg-background/95">
              <div className="flex justify-end p-4">
                <button
                  type="button"
                  onClick={switchToTyping}
                  className="inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-full text-sm font-semibold border-2 border-primary bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/30 animate-pulse motion-reduce:animate-none select-none"
                >
                  <Keyboard className="w-4 h-4" aria-hidden="true" /> Switch to typing
                </button>
              </div>
              <button
                type="button"
                onClick={finishRecording}
                className="flex-1 flex flex-col items-center justify-center p-6 text-center"
              >
                <Mic className="w-20 h-20 text-primary animate-pulse" aria-hidden="true" />
                <span className="mt-6 text-xl font-bold text-foreground">Listening…</span>
                {spoken && <span className="mt-3 text-base text-foreground">{spoken}</span>}
                <span className="mt-4 text-base text-muted-foreground">Just talk. I'll carry on when you stop.</span>
              </button>
            </div>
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
                <span className="mt-4 text-base font-semibold text-primary">Say “try again”</span>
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
