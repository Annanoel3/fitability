import React from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import WorkoutNotice from "@/components/workout/WorkoutNotice";

/**
 * The "Complete workout" bar. It sticks to the bottom of the screen, ABOVE the
 * app's bottom navigation: its offset is the navigation's real height, which
 * AppLayout publishes as --app-bottom-nav-height. Because it is part of the
 * page (not laid over it), it never covers content and it grows with large text.
 */
export default function WorkoutFinishBar({ canFinish, finishing, error, doneCount, skippedCount, total, onFinish }) {
  const left = Math.max(0, total - doneCount - skippedCount);
  let helper = "";
  if (!canFinish) {
    helper = `Go through the exercises first. When the last one is done or skipped, you can complete the workout. ${left} ${left === 1 ? "exercise is" : "exercises are"} left.`;
  }
  return (
    <div
      className="sticky z-40 -mx-4 mt-6 border-t-2 border-border bg-background px-4 py-3"
      style={{ bottom: "var(--app-bottom-nav-height, 0px)" }}
    >
      <WorkoutNotice message={error} className="mb-3" />
      {helper ? <p id="finish-helper" className="mb-2 text-base text-foreground">{helper}</p> : null}
      <Button
        type="button"
        className="min-h-14 h-auto w-full whitespace-normal py-3 text-lg"
        onClick={onFinish}
        disabled={finishing || !canFinish}
        aria-describedby={helper ? "finish-helper" : undefined}
      >
        {finishing
          ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          : <Check className="h-5 w-5" aria-hidden="true" />}
        {finishing ? "Saving your workout" : error ? "Try again" : "Complete workout"}
      </Button>
      <p className="mt-2 text-center text-base text-muted-foreground">
        {doneCount} of {total} done{skippedCount > 0 ? `, ${skippedCount} skipped` : ""}
      </p>
    </div>
  );
}
