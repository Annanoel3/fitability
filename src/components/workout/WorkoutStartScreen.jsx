import React, { useEffect, useRef } from "react";
import { Headphones, Play, RotateCcw, Timer, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exerciseCountText, shownName } from "@/lib/workoutData";
import { placeWords } from "@/lib/workoutPlace";

/**
 * The screen before a workout starts. Large buttons only:
 * start (or continue / start over), turn audio coaching on or off, go back.
 *
 * `preferAudio` is true for a person who chose to answer the setup questions by voice.
 * For them the audio coaching button comes first, with a line that says why.
 *
 * Under the buttons: what to have ready (equipment and positions) and the list of exercises,
 * so a person can set up, or decide to change something, before starting (asked for by a
 * tester, Dec 24 2026). Both are left out when the workout has no exercise list.
 */
export default function WorkoutStartScreen({
  title, minutes, level, exerciseCount,
  savedDoneCount, hasSavedProgress, isRestart,
  audioOn, voiceOn, preferAudio,
  onStart, onContinue, onStartOver, onAudioOn, onAudioOff, onBack,
  exercises, warmup, cooldown, sideNote, fromTherapist, place,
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

  const list = Array.isArray(exercises) ? exercises.filter((ex) => ex && ex.name) : [];
  const unique = (values) => {
    const seen = new Set();
    return values.filter((v) => {
      const key = String(v || "").trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const gear = unique(list.flatMap((ex) => (Array.isArray(ex.equipment) ? ex.equipment : [])));
  const positions = unique(list.map((ex) => ex.position));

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
        {fromTherapist ? (
          <p className="mt-3 rounded-xl border-2 border-foreground/60 bg-background p-3 text-left text-base text-foreground">
            These exercises are from your therapist. FitAbility has not checked or changed them. Do them the way your therapist showed you.
          </p>
        ) : null}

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

      {list.length > 0 && (
        <div className="w-full space-y-4 text-left">
          <section aria-labelledby="start-need-heading" className="rounded-xl border border-border bg-card p-4">
            <h2 id="start-need-heading" className="font-heading text-lg font-semibold text-foreground">What to have ready</h2>
            <p className="mt-1 text-base text-foreground">
              {gear.length > 0 ? `Equipment: ${gear.join(", ")}.` : "No equipment is needed."}
            </p>
            {placeWords(place) ? (
              <p className="mt-1 text-base text-foreground">Where: the whole workout is done {placeWords(place)}. Get settled there before you start.</p>
            ) : positions.length > 0 && (
              <p className="mt-1 text-base text-foreground">Positions: {positions.join(", ")}.</p>
            )}
          </section>
          {sideNote ? (
            <section aria-labelledby="start-side-heading" className="rounded-xl border border-border bg-card p-4">
              <h2 id="start-side-heading" className="font-heading text-lg font-semibold text-foreground">Your weaker side</h2>
              <p className="mt-1 text-base text-foreground">{sideNote}</p>
            </section>
          ) : null}
          <section aria-labelledby="start-list-heading" className="rounded-xl border border-border bg-card p-4">
            <h2 id="start-list-heading" className="font-heading text-lg font-semibold text-foreground">In this workout</h2>
            <ol className="mt-2 space-y-2">
              {warmup && (
                <li className="text-base text-foreground">
                  <span className="font-medium">Warm-up{warmup.name ? `: ${shownName(warmup.name)}` : ""}</span>
                </li>
              )}
              {list.map((ex, i) => {
                const amount = exerciseCountText(ex);
                const extra = [ex.position, amount].filter(Boolean).join(", ");
                return (
                  <li key={(ex.exercise_id || ex.name) + "-" + i} className="text-base text-foreground">
                    <span className="font-medium">{i + 1}. {shownName(ex.name)}</span>
                    {extra ? <span className="block text-sm text-muted-foreground">{extra}</span> : null}
                  </li>
                );
              })}
              {cooldown && (
                <li className="text-base text-foreground">
                  <span className="font-medium">Cool-down{cooldown.name ? `: ${shownName(cooldown.name)}` : ""}</span>
                </li>
              )}
            </ol>
            <p className="mt-3 text-sm text-muted-foreground">If an exercise does not suit you today, you can skip it during the workout.</p>
          </section>
        </div>
      )}
    </div>
  );
}
