import React, { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { useNavigate } from "react-router-dom";
import { Archive, ChevronDown, ChevronUp, Dumbbell, RotateCcw, Star, Undo2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDay, todayLocal } from "@/components/shared/dates";
import { announce } from "@/components/shared/announce";

/**
 * The list of archived workouts on Home.
 *  - "Do again" makes a COPY of the workout for today and opens the copy.
 *    The archived workout itself is never changed, so its history stays as it was.
 *  - "Move back to Home" undoes an archive.
 * It reloads itself when another card archives or deletes a workout
 * (window event "fitability-workouts-changed"), and sends the same event when it
 * moves a workout back, so Home shows the workout again without loading the whole page.
 */
export default function ArchivedWorkouts() {
  const navigate = useNavigate();
  const [archived, setArchived] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(null); // { id, action: "again" | "restore" }
  const [error, setError] = useState(null); // { id, text }

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const rows = await base44.entities.WorkoutPlan.filter({ archived: true }, "-date", 50);
      setArchived(rows);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    window.addEventListener("fitability-workouts-changed", load);
    return () => window.removeEventListener("fitability-workouts-changed", load);
  }, [load]);

  const handleDoAgain = async (workout) => {
    setBusy({ id: workout.id, action: "again" });
    setError(null);
    try {
      // A fresh copy dated today. Finishing it updates the copy, not the archived workout.
      const copy = {
        title: workout.title,
        date: todayLocal(),
        plan_type: workout.plan_type || "Daily",
        archived: false,
        completed: false,
        exercises_completed: 0,
      };
      ["description", "total_duration_minutes", "difficulty_level", "safety_validated", "safety_notes", "exercises_total", "workout_data"]
        .forEach(field => {
          if (workout[field] !== undefined && workout[field] !== null) copy[field] = workout[field];
        });
      const created = await base44.entities.WorkoutPlan.create(copy);
      navigate("/workout", { state: { workout: { ...copy, ...created } } });
    } catch {
      setBusy(null);
      setError({ id: workout.id, text: "This workout could not be opened. Check your connection, then tap Do again." });
    }
  };

  const handleRestore = async (workout) => {
    setBusy({ id: workout.id, action: "restore" });
    setError(null);
    try {
      await base44.entities.WorkoutPlan.update(workout.id, { archived: false });
    } catch {
      setBusy(null);
      setError({ id: workout.id, text: "This workout was not moved back. Check your connection, then tap Move back to Home again." });
      return;
    }
    setBusy(null);
    // Said out loud for screen readers, because the row leaves this list.
    announce(`${workout.title} was moved back to Home. It is higher up on this screen.`);
    // Home and this list both load again (see the note at the top of this file).
    window.dispatchEvent(new CustomEvent("fitability-workouts-changed"));
  };

  if (loading) return null;

  if (loadFailed) {
    return (
      <section role="alert" className="simplified-hide bg-card border border-border rounded-2xl p-5 space-y-3">
        <p className="text-sm text-foreground">
          Your archived workouts did not load. Check your connection, then tap Try again.
        </p>
        <Button variant="outline" onClick={load} className="min-h-[2.75rem]">Try again</Button>
      </section>
    );
  }

  if (archived.length === 0) return null;

  return (
    <section aria-labelledby="archived-heading" className="simplified-hide bg-card border border-border rounded-2xl overflow-hidden">
      <h2 id="archived-heading" className="m-0">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="archived-list"
          className="w-full min-h-[2.75rem] flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-muted transition-colors"
          onClick={() => setExpanded(v => !v)}
        >
          <span className="flex items-center gap-3">
            <Archive className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
            <span className="font-semibold text-foreground">Archived workouts</span>
            <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              {archived.length}<span className="sr-only"> {archived.length === 1 ? "workout" : "workouts"}</span>
            </span>
          </span>
          {expanded
            ? <ChevronUp className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            : <ChevronDown className="w-4 h-4 text-muted-foreground" aria-hidden="true" />}
        </button>
      </h2>

      {expanded && (
        <ul id="archived-list" className="border-t border-border divide-y divide-border">
          {archived.map(w => {
            const dateLabel = formatDay(w.date, { month: "short", day: "numeric", year: "numeric" });
            const isBusy = busy?.id === w.id;
            const details = [
              dateLabel || null,
              w.total_duration_minutes ? `${w.total_duration_minutes} minutes` : null,
              w.difficulty_level || null,
              w.completed ? "Finished" : null,
            ].filter(Boolean);
            return (
              <li key={w.id} className="px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Dumbbell className="w-5 h-5 text-primary" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-sm text-foreground">{w.title}</h3>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground mt-0.5">
                      {details.map((d, i) => (
                        <span key={i}>{d}</span>
                      ))}
                      {w.user_rating ? (
                        <span className="flex items-center gap-1">
                          <Star className="w-3 h-3" aria-hidden="true" />
                          You rated it {w.user_rating} out of 5
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 mt-3">
                  <Button
                    variant="outline"
                    className="flex-1 min-h-[2.75rem] gap-1.5"
                    disabled={!!busy}
                    onClick={() => handleDoAgain(w)}
                  >
                    {isBusy && busy.action === "again"
                      ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      : <RotateCcw className="w-4 h-4" aria-hidden="true" />}
                    {isBusy && busy.action === "again" ? "Opening a copy for today…" : "Do again"}
                    <span className="sr-only">: {w.title}</span>
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 min-h-[2.75rem] gap-1.5"
                    disabled={!!busy}
                    onClick={() => handleRestore(w)}
                  >
                    {isBusy && busy.action === "restore"
                      ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      : <Undo2 className="w-4 h-4" aria-hidden="true" />}
                    {isBusy && busy.action === "restore" ? "Moving it back…" : "Move back to Home"}
                    <span className="sr-only">: {w.title}</span>
                  </Button>
                </div>
                {error?.id === w.id && (
                  <p role="alert" className="text-sm font-medium text-destructive dark:text-red-300 mt-2">{error.text}</p>
                )}
              </li>
            );
          })}
          <li className="px-5 py-3 text-xs text-muted-foreground">
            Do again makes a copy of the workout for today. The archived workout stays as it is.
          </li>
        </ul>
      )}
    </section>
  );
}
