import React, { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { shownName, withTimeout } from "@/lib/workoutData";

/**
 * Exercises the person took out of their workouts: "I can't do this one" during a workout, or
 * hidden in the Library. What someone cannot do can change (after a stroke, movement can come
 * back), so each one can be put back here (owner's request, Dec 25, 2026).
 */
export default function HiddenExercises() {
  const [rows, setRows] = useState(null);
  const [problem, setProblem] = useState("");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const list = await withTimeout(base44.entities.DeletedExercise.filter({}), 20000);
        if (mountedRef.current) setRows(Array.isArray(list) ? list : []);
      } catch {
        if (mountedRef.current) setRows([]);
      }
    })();
    return () => { mountedRef.current = false; };
  }, []);

  const putBack = async (row) => {
    setProblem("");
    try {
      await withTimeout(base44.entities.DeletedExercise.delete(row.id), 20000);
      setRows((prev) => (prev || []).filter((r) => r.id !== row.id));
    } catch {
      setProblem("That did not work. Check your internet connection and try again.");
    }
  };

  if (!rows || rows.length === 0) return null;
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3" aria-labelledby="hidden-exercises-title">
      <h3 id="hidden-exercises-title" className="font-semibold text-foreground">Exercises you took out</h3>
      <p className="text-sm text-muted-foreground">These are left out of your workouts. If you can do one now, put it back.</p>
      {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3">
            <span className="text-base text-foreground">{shownName(row.exercise_name)}</span>
            <Button type="button" variant="outline" className="min-h-11" aria-label={`Put ${shownName(row.exercise_name)} back in my workouts`} onClick={() => putBack(row)}>
              I can do this now
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
