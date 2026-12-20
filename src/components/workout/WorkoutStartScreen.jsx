import React, { useEffect, useRef } from "react";
import { Headphones, Play, RotateCcw, Timer, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The screen before a workout starts. Large buttons only:
 * start (or continue / start over), turn audio coaching on or off, go back.
 *
 * `preferAudio` is true for a person who chose to answer the setup questions by voice.
 * For them the audio coaching button comes first, with a line that says why.
 */
export default function WorkoutStartScreen({
  title, minutes, level, exerciseCount,
  savedDoneCount, hasSavedProgress, isRestart,
  audioOn, voiceOn, preferAudio,
  onStart, onContinue, onStartOver, onAudioOn, onAudioOff, onBack,
}) {
  const audioFirst = !!preferAudio && !audioOn;
  // When audio coaching is offered first it is the filled button, and the start buttons are outlined.
  const startVariant = audioFirst ? "outline" : "default";
  const headingRef = useRef(null);
  useEffect(() => {
    if (headingRef.current) headingRef.current.focus({ preventScroll: true });
  }, []);

  const details = [
    minutes ? `${minutes} minutes` : null,
    level || null,
    exerciseCount ? `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}` : null,
  ].filter(Boolean).join(", ");

  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-sm flex-col items-center justify-center gap-5 px-4 py-6 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-primary/10">
        <Timer className="h-10 w-10 text-primary" aria-hidden="true" />
      </div>
      <div className="w-full">
        <h1 ref={headingRef} tabIndex={-1} className="font-heading text-2xl font-bold text-foreground focus:outline-none">
          {title || "Your workout"}
        </h1>
        {details ? <p className="mt-2 text-base text-muted-foreground">{details}</p> : null}

        {hasSavedProgress && !isRestart && (
          <div className="mt-4 rounded-xl border-2 border-primary/40 bg-primary/5 p-4 text-left">
            <p className="text-base font-semibold text-foreground">You stopped part way through this workout.</p>
            <p className="mt-1 text-base text-foreground">
              {savedDoneCount} of {exerciseCount} exercises are done. You can carry on from there or start again.
            </p>
          </div>
        )}
        {isRestart && (
          <div className="mt-4 rounded-xl border-2 border-foreground/50 bg-muted p-4 text-left">
            <p className="text-base font-semibold text-foreground">You are doing this workout again.</p>
            <p className="mt-1 text-base text-foreground">You already finished it once. Your count starts again from zero.</p>
          </div>
        )}
      </div>

      <div className="flex w-full flex-col gap-3">
        {audioFirst ? (
          <div className="rounded-xl border-2 border-primary bg-card p-3 text-left">
            <p className="text-base text-foreground">
              You answered the setup questions by voice. Turn on audio coaching to hear this workout read out loud.
            </p>
            <Button type="button" className="mt-2 min-h-14 h-auto w-full whitespace-normal py-3 text-lg" onClick={onAudioOn}>
              <Headphones className="h-5 w-5" aria-hidden="true" />
              Turn on audio coaching
            </Button>
          </div>
        ) : null}

        {hasSavedProgress && !isRestart ? (
          <>
            <Button type="button" variant={startVariant} className="min-h-14 h-auto w-full whitespace-normal py-3 text-lg" onClick={onContinue}>
              <Play className="h-5 w-5" aria-hidden="true" />
              Continue where I stopped
            </Button>
            <Button type="button" variant="outline" className="min-h-14 h-auto w-full whitespace-normal py-3 text-lg" onClick={onStartOver}>
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              Start again from the beginning
            </Button>
          </>
        ) : (
          <Button type="button" variant={startVariant} className="min-h-14 h-auto w-full whitespace-normal py-3 text-lg" onClick={onStart}>
            <Play className="h-5 w-5" aria-hidden="true" />
            {isRestart ? "Start this workout again" : "Start workout"}
          </Button>
        )}

        {audioOn ? (
          <div className="rounded-xl border-2 border-primary bg-card p-3 text-left">
            <p className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Headphones className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              Audio coaching is on{voiceOn ? ", with voice commands" : ""}.
            </p>
            <Button type="button" variant="outline" className="mt-2 min-h-11 h-auto w-full whitespace-normal py-2 text-base" onClick={onAudioOff}>
              <VolumeX className="h-5 w-5" aria-hidden="true" />
              Turn off audio coaching
            </Button>
          </div>
        ) : audioFirst ? null : (
          <Button type="button" variant="outline" className="min-h-14 h-auto w-full whitespace-normal py-3 text-lg" onClick={onAudioOn}>
            <Headphones className="h-5 w-5" aria-hidden="true" />
            Turn on audio coaching
          </Button>
        )}

        <Button type="button" variant="ghost" className="min-h-11 h-auto w-full whitespace-normal py-2 text-base" onClick={onBack}>
          Go back to Home
        </Button>
      </div>
    </div>
  );
}
