import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import { Dumbbell, Clock, Target, ChevronRight, Archive, Trash2, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { announce } from "@/components/shared/announce";

/**
 * Today's workout on Home. One main action (open the workout) and two smaller ones:
 *  - Archive: one tap. It can be undone from "Archived workouts" lower on Home.
 *  - Delete: always asks first, because it cannot be undone.
 */
export default function TodayWorkoutCard({ workout, onArchived, onDeleted }) {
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
    onArchived?.();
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
    onDeleted?.();
  };

  return (
    <section aria-label={`Today's workout: ${workout.title}`} className="bg-card rounded-2xl border border-border p-6 space-y-4">
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center flex-shrink-0">
          <Dumbbell className="w-7 h-7 text-primary" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="font-heading font-bold text-foreground">{workout.title}</h2>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm text-muted-foreground">
            {workout.total_duration_minutes ? (
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {workout.total_duration_minutes} minutes
              </span>
            ) : null}
            {workout.difficulty_level ? (
              <span className="flex items-center gap-1">
                <Target className="w-3.5 h-3.5" aria-hidden="true" />
                {workout.difficulty_level}
              </span>
            ) : null}
          </p>
        </div>
      </div>

      {workout.completed && (
        <p className="flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-foreground">
          <CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
          You finished this workout today.
        </p>
      )}

      <Button asChild className="w-full h-12 gap-2">
        <Link to="/workout" state={{ workout }}>
          {workout.completed ? "Do this workout again" : "Open this workout"}
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </Button>

      <div className="simplified-hide space-y-2">
        <div className="flex gap-2">
          <Button onClick={handleArchive} disabled={saving} variant="outline" className="flex-1 min-h-[2.75rem] gap-1.5">
            {action === "archive" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Archive className="w-4 h-4" aria-hidden="true" />}
            {action === "archive" ? "Archiving…" : "Archive"}
          </Button>
          <Button
            onClick={() => setConfirmDelete(true)}
            disabled={saving}
            variant="outline"
            className="flex-1 min-h-[2.75rem] gap-1.5 text-destructive dark:text-red-300 border-destructive"
          >
            {action === "delete" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Trash2 className="w-4 h-4" aria-hidden="true" />}
            {action === "delete" ? "Deleting…" : "Delete"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Archive moves this workout to Archived workouts lower on this screen. You can move it back from there.
        </p>
      </div>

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
