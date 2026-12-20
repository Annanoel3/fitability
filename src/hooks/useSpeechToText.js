import { useState, useRef, useCallback, useEffect } from "react";
import { micStarted, micStopped } from "@/lib/mediaActivity";

/**
 * Browser-based speech-to-text using the Web Speech API (SpeechRecognition).
 * Uses non-continuous (one-shot) mode for Android/WKWebView compatibility.
 * Returns: { supported, listening, error, start, stop, toggle }
 * Pass `onResult(transcript)` to receive final transcripts.
 *
 * The microphone is only used after start() or toggle() is called, and it is
 * always switched off when the screen that uses this hook is left.
 */
export function useSpeechToText({ onResult } = {}) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const recognitionRef = useRef(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const shouldListenRef = useRef(false); // true = user wants mic on, keep restarting
  const restartTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const micMarkedRef = useRef(false);

  const supported = !!(
    (typeof window !== "undefined") &&
    (window.SpeechRecognition || window.webkitSpeechRecognition)
  );

  // Keep the shared "microphone is on" signal correct (ads wait while it is on).
  const markMic = useCallback((on) => {
    if (on && !micMarkedRef.current) { micMarkedRef.current = true; micStarted(); }
    else if (!on && micMarkedRef.current) { micMarkedRef.current = false; micStopped(); }
  }, []);

  const startOneShot = useCallback(() => {
    if (!shouldListenRef.current || !mountedRef.current) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    const rec = new SR();
    rec.continuous = false;       // CRITICAL: must be false on Android/WKWebView
    rec.interimResults = false;
    rec.lang = "en-US";
    rec.maxAlternatives = 1;

    rec.onstart = () => { if (mountedRef.current) setListening(true); };

    rec.onresult = (event) => {
      let transcript = "";
      try { transcript = event.results[0][0].transcript; } catch (e) { transcript = ""; }
      if (transcript && onResultRef.current) {
        onResultRef.current(transcript.trim());
      }
    };

    rec.onerror = (e) => {
      if (!mountedRef.current) return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        shouldListenRef.current = false;
        setError("The microphone is turned off for FitAbility. To speak your message, allow the microphone in your phone's settings, then tap the microphone button again. You can also type your message.");
      } else if (e.error === "audio-capture") {
        shouldListenRef.current = false;
        setError("No microphone was found. Check that a microphone is connected, then tap the microphone button again. You can also type your message.");
      } else if (e.error === "network") {
        shouldListenRef.current = false;
        setError("Speaking your message needs an internet connection. Check your connection, then tap the microphone button again. You can also type your message.");
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        shouldListenRef.current = false;
        setError("The microphone stopped working. Tap the microphone button to try again, or type your message.");
      }
      // no-speech / aborted are normal — onend will restart
    };

    rec.onend = () => {
      if (recognitionRef.current === rec) recognitionRef.current = null;
      if (!mountedRef.current) { markMic(false); return; }
      setListening(false);
      // Auto-restart if user still wants the mic on
      if (shouldListenRef.current) {
        restartTimerRef.current = setTimeout(() => {
          restartTimerRef.current = null;
          if (shouldListenRef.current) startOneShot();
          else markMic(false);
        }, 250);
      } else {
        markMic(false);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      markMic(true);
    } catch (e) {
      recognitionRef.current = null;
      shouldListenRef.current = false;
      markMic(false);
      setListening(false);
      setError("The microphone could not be started. Tap the microphone button to try again, or type your message.");
    }
  }, [markMic]);

  const stop = useCallback(() => {
    shouldListenRef.current = false;
    if (restartTimerRef.current) { clearTimeout(restartTimerRef.current); restartTimerRef.current = null; }
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.abort(); } catch (e) { /* ignore */ }
    }
    markMic(false);
    if (mountedRef.current) setListening(false);
  }, [markMic]);

  const start = useCallback(() => {
    if (shouldListenRef.current && recognitionRef.current) return; // already on: a second tap must not start a second recording
    setError(null);
    shouldListenRef.current = true;
    startOneShot();
  }, [startOneShot]);

  const toggle = useCallback(() => {
    if (shouldListenRef.current) stop();
    else start();
  }, [start, stop]);

  // Leaving the screen: switch the microphone off and cancel any restart.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stop();
    };
  }, [stop]);

  return { supported, listening, error, start, stop, toggle };
}
