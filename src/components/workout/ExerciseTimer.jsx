import React from "react";
import { BellRing, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clockTime, formatDuration } from "@/lib/workoutData";

/**
 * The countdown for a timed exercise.
 * - The time left is always shown in large numbers, with a bar that empties.
 * - The state is written in words (ready, running, paused, time is up), not shown by colour alone.
 * - When time is up the whole box changes and says "Time is up" in large text.
 *   The page also vibrates the phone and announces it.
 * - Nothing starts by itself: the person taps Start timer (or says "start").
 */
export default function ExerciseTimer({ seconds, sets, timer, onStart, onPause, onResume }) {
  const total = timer ? timer.total : seconds;
  const remaining = timer ? timer.remaining : seconds;
  const running = !!(timer && timer.running);
  const finished = !!(timer && timer.finished);
  const paused = !!timer && !running && !finished;
  const round = timer ? timer.round : 1;
  const percent = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0;

  let stateText = "Timer ready";
  if (finished) stateText = "Time is up";
  else if (running) stateText = "Timer running";
  else if (paused) stateText = "Timer paused";

  return (
    <div
      className={`rounded-xl p-4 ${finished ? "border-4 border-foreground bg-foreground text-background" : "border-2 border-primary/50 bg-card text-foreground"}`}
    >
      <div className="flex items-center gap-3">
        {finished
          ? <BellRing className="h-8 w-8 shrink-0" aria-hidden="true" />
          : <Timer className="h-8 w-8 shrink-0 text-primary" aria-hidden="true" />}
        <div className="min-w-0 flex-1">
          <p className={`font-semibold ${finished ? "text-2xl" : "text-base"}`}>{stateText}</p>
          {sets && sets > 1 ? (
            <p className="text-base">Round {Math.min(round, sets)} of {sets}</p>
          ) : null}
        </div>
        <p
          role="timer"
          aria-live="off"
          aria-label={finished ? "Time is up" : `${formatDuration(remaining)} left`}
          className="text-5xl font-bold tabular-nums leading-none"
        >
          {clockTime(remaining)}
        </p>
      </div>

      <div className={`mt-3 h-3 w-full rounded-full ${finished ? "bg-background/30" : "bg-muted"}`} aria-hidden="true">
        <div
          className={`h-3 rounded-full ${finished ? "bg-background" : "bg-primary"}`}
          style={{ width: `${finished ? 100 : percent}%` }}
        />
      </div>

      <div className="mt-3">
        {running ? (
          <Button type="button" variant="outline" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base text-foreground" onClick={onPause}>
            <Pause className="h-5 w-5" aria-hidden="true" />
            Pause timer
          </Button>
        ) : paused ? (
          <Button type="button" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={onResume}>
            <Play className="h-5 w-5" aria-hidden="true" />
            Resume timer
          </Button>
        ) : finished ? (
          <Button type="button" variant="secondary" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={onStart}>
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            Start timer again
          </Button>
        ) : (
          <Button type="button" className="min-h-12 h-auto w-full whitespace-normal py-3 text-base" onClick={onStart}>
            <Play className="h-5 w-5" aria-hidden="true" />
            Start timer, {formatDuration(seconds)}
          </Button>
        )}
      </div>
    </div>
  );
}
