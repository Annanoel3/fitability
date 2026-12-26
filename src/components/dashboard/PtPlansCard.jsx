import React, { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { ClipboardList, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import SimpleDialog from "@/components/workout/SimpleDialog";
import PtPlanModal from "@/components/pt/PtPlanModal";
import { withTimeout } from "@/lib/workoutData";
import { PT_LABEL, ptExercisesOf } from "@/lib/ptPlan";

/**
 * "My PT plan" on Home (owner's request, Dec 24, 2026): the plans from a person's therapist stay
 * pinned here, so they are one tap away every day. Anyone can add one at any time; people who
 * said they are in therapy see the full card, everyone else a small link.
 * onStart(plan) makes today's workout from the plan and opens it (Dashboard).
 */
export default function PtPlansCard({ inTherapy, lostMovement, onStart, starting }) {
  const [plans, setPlans] = useState(null); // null = still loading
  const [editing, setEditing] = useState(null); // null | "new" | a plan
  const [removing, setRemoving] = useState(null);
  const [problem, setProblem] = useState("");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const list = await withTimeout(base44.entities.SavedWorkout.filter({ plan_type: "PT" }, "-updated_date", 20), 20000);
        if (mountedRef.current) setPlans(Array.isArray(list) ? list : []);
      } catch {
        if (mountedRef.current) setPlans([]);
      }
    })();
    return () => { mountedRef.current = false; };
  }, []);

  const saved = (plan) => {
    setPlans((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      return list.some((p) => p.id === plan.id) ? list.map((p) => (p.id === plan.id ? plan : p)) : [plan, ...list];
    });
    setEditing(null);
  };

  const remove = async () => {
    const plan = removing;
    setProblem("");
    try {
      await withTimeout(base44.entities.SavedWorkout.delete(plan.id), 20000);
      setPlans((prev) => (prev || []).filter((p) => p.id !== plan.id));
      setRemoving(null);
    } catch {
      setProblem("This plan could not be deleted. Check your internet connection and try again.");
    }
  };

  if (plans === null) return null;
  const modal = editing ? <PtPlanModal plan={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} /> : null;

  if (plans.length === 0 && !inTherapy && !lostMovement) {
    return (
      <>
        {modal}
        <button type="button" onClick={() => setEditing("new")} className="w-full min-h-11 text-sm text-muted-foreground underline">
          In physical therapy? Add your therapist's exercises
        </button>
      </>
    );
  }

  return (
    <section className="bg-card rounded-2xl border-2 border-primary/40 p-5 space-y-3" aria-labelledby="pt-plans-title">
      {modal}
      <div className="flex items-start gap-3">
        <ClipboardList className="w-6 h-6 text-primary flex-shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <h2 id="pt-plans-title" className="font-heading font-bold text-lg text-foreground">My PT plan</h2>
          <p className="text-sm text-muted-foreground">
            {plans.length
              ? "Your therapist's exercises, exactly as given. Start them any day."
              : lostMovement
                ? "For a side that has lost movement, your therapist's exercises fit best. Add them here and they become your workout. Type them, say them, or take a photo of the sheet."
                : "Add the exercises your therapist gave you. Type them, say them, or take a photo of the sheet."}
          </p>
        </div>
      </div>

      {plans.map((plan) => {
        const count = ptExercisesOf(plan).length;
        return (
          <div key={plan.id} className="rounded-xl border border-border p-3 space-y-2">
            <p className="font-semibold text-foreground">{plan.title}</p>
            <p className="text-sm text-muted-foreground">{PT_LABEL}. {count} {count === 1 ? "exercise" : "exercises"}{plan.total_duration_minutes ? `, about ${plan.total_duration_minutes} minutes` : ""}.</p>
            <Button type="button" className="w-full min-h-12" disabled={!!starting || count === 0} onClick={() => onStart(plan)}>
              <Play className="h-5 w-5 mr-2" aria-hidden="true" /> {starting === plan.id ? "Opening…" : "Start my PT plan"}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1 min-h-11" onClick={() => setEditing(plan)}>Change</Button>
              <Button type="button" variant="ghost" className="flex-1 min-h-11" onClick={() => { setProblem(""); setRemoving(plan); }}>Delete</Button>
            </div>
          </div>
        );
      })}

      <Button type="button" variant={plans.length ? "outline" : "default"} className="w-full min-h-12 h-auto whitespace-normal py-2" onClick={() => setEditing("new")}>
        {plans.length ? "Add another plan from my therapist" : "Add my therapist's exercises"}
      </Button>

      <SimpleDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Delete this PT plan?"
        description={removing ? `"${removing.title}" will be removed from Home. Workouts you already did stay in your history.` : ""}
      >
        <div className="space-y-2">
          {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
          <Button type="button" variant="outline" className="w-full min-h-12" onClick={() => setRemoving(null)}>No, keep it</Button>
          <Button type="button" variant="destructive" className="w-full min-h-12" onClick={remove}>Yes, delete it</Button>
        </div>
      </SimpleDialog>
    </section>
  );
}
