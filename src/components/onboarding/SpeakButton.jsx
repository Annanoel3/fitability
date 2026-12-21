import React, { useEffect, useId, useRef, useState } from "react";
import { Mic, Square, Loader2 } from "lucide-react";
import { isSpeechSupported, captureOnce, stopCapture, isSpeechServiceError, SPEECH_SERVICE_PROBLEM } from "@/lib/speechEngine";

// Only one Speak button records at a time. This remembers which one.
let currentOwner = null;

// "Speak" button for a text box: tap to start, tap again to stop.
// What was heard is handed to onText. The state is shown as text and announced.
export default function SpeakButton({ about, onText }) {
  const id = useId();
  const [state, setState] = useState("idle"); // idle | recording | working
  const [message, setMessage] = useState("");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (currentOwner === id) {
        currentOwner = null;
        try { stopCapture(); } catch { /* nothing was recording */ }
      }
    };
  }, [id]);

  if (!isSpeechSupported()) return null;

  const toggle = async () => {
    if (state === "working") return;
    if (state === "recording") {
      // Tap to stop: the recording ends and the words are written down.
      setState("working");
      setMessage("Writing down what you said.");
      try { stopCapture(); } catch { /* nothing was recording */ }
      return;
    }
    currentOwner = id;
    setState("recording");
    setMessage("Recording. Tap Stop when you are done talking.");
    let transcript = "";
    let serviceDown = false;
    try {
      transcript = await captureOnce(120000);
    } catch (e) {
      transcript = "";
      serviceDown = isSpeechServiceError(e);
    }
    const replaced = currentOwner !== id; // another Speak button took over the microphone
    if (!replaced) currentOwner = null;
    if (!mountedRef.current) return;
    setState("idle");
    if (replaced) {
      setMessage("");
    } else if (transcript) {
      onText(transcript);
      setMessage("Added what you said to the box.");
    } else if (serviceDown) {
      setMessage(SPEECH_SERVICE_PROBLEM);
    } else {
      setMessage("I did not hear anything. Tap Speak and try again, or type in the box instead.");
    }
  };

  const recording = state === "recording";
  const working = state === "working";
  const label = recording ? "Stop" : working ? "Writing it down…" : "Speak";

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={toggle}
        disabled={working}
        aria-label={recording ? `Stop recording for ${about}` : working ? "Writing down what you said" : `Speak your answer for ${about}`}
        className={`inline-flex items-center gap-2 min-h-11 pr-3 text-sm font-medium transition-colors ${
          recording ? "text-destructive" : working ? "text-muted-foreground" : "text-primary"
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
            recording
              ? "bg-destructive text-destructive-foreground animate-pulse"
              : working
                ? "bg-muted text-muted-foreground"
                : "bg-primary text-primary-foreground"
          }`}
        >
          {recording ? <Square className="w-4 h-4" /> : working ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
        </span>
        {label}
      </button>
      <p role="status" aria-live="polite" className="text-xs text-muted-foreground mt-1 min-h-4">{message}</p>
    </div>
  );
}
