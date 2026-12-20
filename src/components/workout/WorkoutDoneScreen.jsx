import React, { useEffect, useRef } from "react";
import { Star, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The last screen: what was finished, what was skipped, and one large button back to Home. */
export default function WorkoutDoneScreen({ doneCount, skippedCount, total, rating, onHome }) {
  const headingRef = useRef(null);
  useEffect(() => {
    if (headingRef.current) headingRef.current.focus({ preventScroll: true });
  }, []);

  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-sm flex-col items-center justify-center gap-5 px-4 py-6 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
        <Trophy className="h-10 w-10 text-primary" aria-hidden="true" />
      </div>
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="font-heading text-2xl font-bold text-foreground focus:outline-none">
          Workout complete
        </h1>
        <p className="mt-2 text-lg text-foreground">
          You finished {doneCount} of {total} {total === 1 ? "exercise" : "exercises"}.
        </p>
        {skippedCount > 0 ? (
          <p className="mt-1 text-base text-muted-foreground">
            You skipped {skippedCount}. That is fine. Listening to your body is part of the workout.
          </p>
        ) : null}
      </div>
      {rating ? (
        <div className="flex flex-col items-center gap-2">
          <p className="text-base text-foreground">You rated this workout {rating} out of 5 stars.</p>
          <div className="flex gap-1" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star key={s} className={`h-7 w-7 ${s <= rating ? "fill-primary text-primary" : "text-muted-foreground"}`} />
            ))}
          </div>
        </div>
      ) : null}
      <Button type="button" className="min-h-14 h-auto w-full whitespace-normal py-3 text-lg" onClick={onHome}>
        Back to Home
      </Button>
    </div>
  );
}
