import React from "react";
import { Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronUp, Circle, PlayCircle, RotateCcw, Shield, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import ExercisePicture from "@/components/workout/ExercisePicture";
import ExerciseTimer from "@/components/workout/ExerciseTimer";
import { exerciseCountText, instructionSteps, shownName } from "@/lib/workoutData";

/**
 * One exercise in the workout player.
 * The heading can take focus (the page moves focus here when the exercise
 * changes, so a screen reader reads it). The state (current, done, skipped)
 * is written in words and shown with an icon, not by colour alone.
 * All controls are large buttons with plain names.
 */
export default function ExerciseCard({
  exercise, index, total, status, isCurrent, expanded,
  headingRef, cardRef, scrollClass,
  onHeaderTap,
  picture, onShowPicture, onPictureBroken,
  timer, onTimerStart, onTimerPause, onTimerResume,
  audioOn, onRepeat, onBack, onSkip, onDone, onCannot,
}) {
  const done = status === "done";
  const skipped = status === "skipped";
  const countText = exerciseCountText(exercise);
  const steps = instructionSteps(exercise.instructions);
  const timed = !!exercise.duration_seconds && !exercise.reps;
  const bodyId = `exercise-body-${index}`;

  let StatusIcon = Circle;
  let statusText = "Not started";
  if (skipped) { StatusIcon = SkipForward; statusText = "Skipped"; }
  else if (done) { StatusIcon = CheckCircle2; statusText = "Done"; }
  else if (isCurrent) { StatusIcon = PlayCircle; statusText = "Current exercise"; }

  let frame = "border-border bg-card";
  if (isCurrent) frame = "border-primary bg-primary/5";
  else if (done) frame = "border-primary/40 bg-card";
  else if (skipped) frame = "border-dashed border-muted-foreground/60 bg-muted/40";

  return (
    <div ref={cardRef} className={`rounded-xl border-2 ${frame} ${scrollClass || ""}`}>
      <h2 ref={headingRef} tabIndex={-1} className="m-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <button
          type="button"
          className="flex min-h-14 w-full items-center gap-3 rounded-xl p-4 text-left"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={onHeaderTap}
        >
          <StatusIcon className={`h-7 w-7 shrink-0 ${isCurrent || done ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-muted-foreground">Exercise {index + 1} of {total}</span>
            <span className={`block text-lg font-semibold text-foreground ${skipped ? "line-through" : ""}`}>{shownName(exercise.name)}</span>
            {countText ? <span className="block text-base text-foreground">{countText}</span> : null}
            {exercise.added_by_you ? <span className="block text-sm font-medium text-foreground">Added by you</span> : null}
            {exercise.from_therapist ? <span className="block text-sm font-medium text-foreground">From your therapist</span> : null}
            <span className="mt-1 inline-block rounded-full border border-border bg-background px-2 py-0.5 text-sm font-semibold text-foreground">{statusText}</span>
          </span>
          {expanded
            ? <ChevronUp className="h-6 w-6 shrink-0 text-muted-foreground" aria-hidden="true" />
            : <ChevronDown className="h-6 w-6 shrink-0 text-muted-foreground" aria-hidden="true" />}
        </button>
      </h2>

      {expanded && (
        <div id={bodyId} className="space-y-4 border-t border-border px-4 pb-4 pt-4">
          <ExercisePicture name={shownName(exercise.name)} picture={picture} onShow={onShowPicture} onBroken={onPictureBroken} />

          {timed ? (
            <ExerciseTimer
              seconds={exercise.duration_seconds}
              sets={exercise.sets}
              timer={timer}
              onStart={onTimerStart}
              onPause={onTimerPause}
              onResume={onTimerResume}
            />
          ) : countText ? (
            <p className="rounded-xl border-2 border-primary/50 bg-card p-4 text-2xl font-bold text-foreground">{countText}</p>
          ) : null}

          {exercise.added_by_you ? (
            <p className="rounded-xl border-2 border-foreground/60 bg-background p-3 text-base text-foreground">
              You added this exercise yourself. It has not been checked against the limits in your profile.
            </p>
          ) : null}

          {exercise.description ? <p className="text-base text-foreground">{exercise.description}</p> : null}

          {steps.length > 0 && (
            <div>
              <h3 className="mb-2 text-base font-bold text-foreground">Steps</h3>
              {steps.length > 1 ? (
                <ol className="list-decimal space-y-2 pl-6 text-base leading-relaxed text-foreground">
                  {steps.map((step, i) => <li key={i}>{step}</li>)}
                </ol>
              ) : (
                <p className="text-base leading-relaxed text-foreground">{steps[0]}</p>
              )}
            </div>
          )}

          {exercise.modifications.length > 0 && (
            <div>
              <h3 className="mb-2 text-base font-bold text-foreground">Easier or harder options</h3>
              <ul className="list-disc space-y-2 pl-6 text-base leading-relaxed text-foreground">
                {exercise.modifications.map((line, i) => <li key={i}>{line}</li>)}
              </ul>
            </div>
          )}

          {exercise.equipment.length > 0 && (
            <p className="text-base text-foreground"><span className="font-bold">You will need: </span>{exercise.equipment.join(", ")}</p>
          )}
          {exercise.position ? (
            <p className="text-base text-foreground"><span className="font-bold">Position: </span>{exercise.position}</p>
          ) : null}
          {exercise.muscles_used.length > 0 && (
            <p className="text-base text-foreground"><span className="font-bold">Muscles used: </span>{exercise.muscles_used.join(", ")}</p>
          )}

          {exercise.safety_notes ? (
            <div className="flex items-start gap-3 rounded-xl border-2 border-foreground/60 bg-background p-4">
              <Shield className="mt-0.5 h-6 w-6 shrink-0 text-foreground" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-foreground">Safety note</h3>
                <p className="text-base leading-relaxed text-foreground">{exercise.safety_notes}</p>
              </div>
            </div>
          ) : null}

          {audioOn && (
            <Button type="button" variant="outline" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={onRepeat}>
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              Hear this exercise again
            </Button>
          )}

          <div className="flex flex-wrap gap-2">
            {index > 0 && (
              <Button
                type="button"
                variant="outline"
                className="min-h-14 h-auto flex-1 whitespace-normal py-3 text-base"
                aria-label="Back. Go to the exercise before this one."
                onClick={onBack}
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                Back
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="min-h-14 h-auto flex-1 whitespace-normal py-3 text-base"
              aria-label="Skip. Move on without counting this exercise."
              onClick={onSkip}
            >
              <SkipForward className="h-5 w-5" aria-hidden="true" />
              Skip
            </Button>
            <Button
              type="button"
              className="min-h-14 h-auto flex-1 whitespace-normal py-3 text-base"
              aria-label={index < total - 1 ? "Done. Mark this exercise as done and go to the next one." : "Done. Mark the last exercise as done."}
              onClick={onDone}
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              Done
            </Button>
          </div>
          {onCannot ? (
            <button
              type="button"
              onClick={onCannot}
              aria-label="I can't do this one. Skip it and leave it out of my future workouts."
              className="w-full min-h-11 text-base font-medium text-foreground underline underline-offset-4"
            >
              I can't do this one. Don't give it to me again.
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
