import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Archive, Trash2, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { announce } from "@/components/shared/announce";
import { formatDay } from "@/components/shared/dates";

/**
 * A workout from an earlier day that is still on Home.
 *  - Archive: one tap. It can be undone from "Archived workouts" lower on Home.
 *  - Delete: always asks first, because it cannot be undone.
 */
export default function StaleWorkoutCard({ workout, onDone }) {
  const [action, setAction] = useState(null); // "archive" | "delete" | null
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const saving = action !== null;

  const handleArchive = async () => {
    setAction("archive");
    setError("");
    try {
      await base44.entities.WorkoutPlan.update(workout.id, { archived: true });
    } catch {
      setAction(null);
      setError("This workout was not archived. Check your connection, then tap Archive again.");
      return;
    }
    announce(`${workout.title} was moved to Archived workouts. You can move it back from there.`);
    window.dispatchEvent(new CustomEvent("fitability-workouts-changed"));
    onDone?.();
  };

  const handleDelete = async () => {
    setConfirmDelete(false);
    setAction("delete");
    setError("");
    try {
      await base44.entities.WorkoutPlan.delete(workout.id);
    } catch {
      setAction(null);
      setError("This workout was not deleted. Check your connection, then tap Delete again.");
      return;
    }
    // The progress kept on this device for this workout goes with it (the key the workout page writes).
    try { window.localStorage.removeItem("workout_progress_" + workout.id); } catch { /* storage is not available */ }
    announce(`${workout.title} was deleted.`);
    window.dispatchEvent(new CustomEvent("fitability-workouts-changed"));
    onDone?.();
  };

  const dateLabel = formatDay(workout.date, { weekday: "long", month: "short", day: "numeric" });
  const details = [
    workout.total_duration_minutes ? `${workout.total_duration_minutes} minutes` : null,
    workout.difficulty_level || null,
  ].filter(Boolean).join(" · ");

  return (
    <section
      aria-label={`Earlier workout: ${workout.title}`}
      className="simplified-hide bg-muted border border-border rounded-2xl p-5 space-y-4"
    >
      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-1">
          Earlier workout{dateLabel ? `, ${dateLabel}` : ""}
        </p>
        <h2 className="font-heading font-bold text-foreground">{workout.title}</h2>
        {details && <p className="text-sm text-muted-foreground mt-0.5">{details}</p>}
        <p className="flex items-center gap-1.5 text-sm text-foreground mt-1">
          {workout.completed && <CheckCircle2 className="w-4 h-4 text-primary" aria-hidden="true" />}
          {workout.completed ? "Finished" : "Not finished"}
        </p>
      </div>

      <div className="flex gap-2">
        <Button onClick={handleArchive} disabled={saving} className="flex-1 min-h-[2.75rem] gap-2">
          {action === "archive" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Archive className="w-4 h-4" aria-hidden="true" />}
          {action === "archive" ? "Archiving…" : "Archive"}
        </Button>
        <Button
          variant="outline"
          onClick={() => setConfirmDelete(true)}
          disabled={saving}
          className="flex-1 min-h-[2.75rem] gap-2 bg-background text-destructive dark:text-red-300 border-destructive"
        >
          {action === "delete" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Trash2 className="w-4 h-4" aria-hidden="true" />}
          {action === "delete" ? "Deleting…" : "Delete"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Archive keeps this workout in Archived workouts lower on this screen. You can move it back or do it again from there.
      </p>

      {error && <p role="alert" className="text-sm font-medium text-destructive dark:text-red-300">{error}</p>}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this workout?"
        description={`"${workout.title}" will be deleted for good. This cannot be undone. If you only want it off this screen, choose Archive instead.`}
        confirmLabel="Yes, delete it"
        cancelLabel="No, keep it"
        onConfirm={handleDelete}
      />
    </section>
  );
}
