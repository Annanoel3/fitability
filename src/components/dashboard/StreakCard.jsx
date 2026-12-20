import React, { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Flame, ChevronRight, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { computeStreak, daysAgoLocal, workoutDay } from "@/components/shared/dates";

/**
 * Streak and "last 7 days" on the Home screen.
 *
 * The Home screen only passes workouts that are NOT archived, so this card loads every
 * finished workout itself (archived ones too). Archiving a finished workout must not
 * take away the credit for doing it.
 *
 * Streak = local calendar days in a row, ending today or yesterday, with at least one
 * finished workout. A missed day ends it.
 *
 * `workouts` (from the Home screen) is only used to know when to load again, and as a
 * fallback if the full history cannot be loaded.
 */
export default function StreakCard({ workouts = [] }) {
  const [finished, setFinished] = useState(null); // null = not loaded yet
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  // Changes whenever a workout on the Home screen is added, finished or removed.
  const refreshKey = workouts.map(w => `${w.id}:${w.completed ? 1 : 0}`).join(",");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const rows = await base44.entities.WorkoutPlan.filter({ completed: true }, "-date", 500);
      setFinished(rows);
    } catch (e) {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  // Full history when it loaded; otherwise what the Home screen has.
  const source = finished || workouts.filter(w => w.completed);
  const days = new Set(source.filter(w => w.completed).map(workoutDay).filter(Boolean));

  const streak = computeStreak(days);
  let activeDays = 0;
  for (let i = 0; i < 7; i++) if (days.has(daysAgoLocal(i))) activeDays += 1;

  const firstLoad = loading && finished === null;

  return (
    <section aria-labelledby="streak-heading" className="simplified-hide bg-card rounded-2xl border border-border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 id="streak-heading" className="font-heading font-bold text-lg text-foreground">Your progress</h2>
        <Flame className="w-6 h-6 text-accent" aria-hidden="true" />
      </div>

      {firstLoad ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground min-h-[2.75rem]">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading your streak…
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <p className="bg-secondary rounded-xl p-4 text-center">
            <span className="block text-3xl font-bold text-foreground">{streak}</span>
            <span className="block text-xs text-muted-foreground mt-1">{streak === 1 ? "day streak" : "days in a row"}</span>
          </p>
          <p className="bg-secondary rounded-xl p-4 text-center">
            <span className="block text-3xl font-bold text-foreground">{activeDays}</span>
            <span className="block text-xs text-muted-foreground mt-1">
              active {activeDays === 1 ? "day" : "days"} in the last 7
            </span>
          </p>
        </div>
      )}

      {!firstLoad && (
        <p className="mt-4 text-sm text-muted-foreground">
          {streak > 0
            ? "A streak counts days in a row with at least one finished workout."
            : "Finish a workout today to start a streak."}
        </p>
      )}

      {loadFailed && (
        <div role="alert" className="mt-3 text-sm text-foreground">
          <p>Your full workout history did not load, so these numbers may be low. Check your connection, then tap Try again.</p>
          <button
            type="button"
            onClick={load}
            className="mt-2 min-h-[2.75rem] px-4 rounded-lg border border-border bg-background font-medium"
          >
            Try again
          </button>
        </div>
      )}

      <Link
        to="/progress"
        className="mt-4 flex min-h-[2.75rem] items-center justify-between gap-2 rounded-lg border border-border px-4 text-sm font-medium text-foreground hover:bg-muted transition-colors"
      >
        See all your progress
        <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </section>
  );
}
