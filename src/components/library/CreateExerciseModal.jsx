import React, { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { X, Loader2, Check } from "lucide-react";
import TapIndicator from "@/components/onboarding/TapIndicator";
import { scrollIntoScrollableParent } from "@/lib/tourScroll";
import { isOwnKey, trapTabKey } from "@/lib/dialogFocus";

const CATEGORIES = ["Warmup", "Strength", "Cardio", "Balance", "Flexibility", "Cooldown", "Breathing", "Recovery"];
const POSITIONS = ["Seated", "Standing", "Wheelchair", "Lying down"];
const DIFFICULTIES = ["Beginner", "Easy", "Moderate", "Advanced"];

export default function CreateExerciseModal({ onClose, onSuccess }) {
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [tourFilling, setTourFilling] = useState(false);
  const [demoPressing, setDemoPressing] = useState(false);
  const [tapTarget, setTapTarget] = useState(null);
  const bodyRef = useRef(null);

  // Refs for each field the demo "taps" during the tour
  const fieldRefs = {
    name: useRef(null),
    description: useRef(null),
    instructions: useRef(null),
    category: useRef(null),
    position: useRef(null),
    difficulty: useRef(null),
    sets: useRef(null),
    reps: useRef(null),
    seconds: useRef(null),
    muscles: useRef(null),
    create: useRef(null),
  };
  const [form, setForm] = useState({
    name: "",
    description: "",
    instructions: "",
    category: "",
    position: "",
    difficulty: "Easy",
    default_reps: "",
    default_sets: "",
    default_duration_seconds: "",
    muscles_used: ""
  });

  // When the pop-up opens, focus moves to its title (a screen reader reads it).
  // When it closes, focus goes back to the button that opened it.
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    titleRef.current?.focus();
    return () => {
      try { if (opener && document.contains(opener)) opener.focus(); } catch { /* the button is gone */ }
    };
  }, []);

  // Escape closes the pop-up (not while the tour is filling it in), and Tab stays inside it.
  const handleKeyDown = (e) => {
    // (An open drop-down list uses Escape for itself first.)
    if (e.key === "Escape" && isOwnKey(e, dialogRef.current) && window.fitabilityTourStep !== "create_exercise") { e.stopPropagation(); onClose(); return; }
    trapTabKey(e, dialogRef.current);
  };

  useEffect(() => {
    if (window.fitabilityTourStep !== "create_exercise") return;
    setTourFilling(true);
    // The tour hides its bar while this form fills itself in, so nothing covers it.
    window.dispatchEvent(new CustomEvent("fitability-tour-demo", { detail: true }));

    // Helper: flash tap indicator on a field for 900ms
    const flashTap = (key, at) => setTimeout(() => {
      setTapTarget(key);
      scrollIntoScrollableParent(fieldRefs[key]?.current);
      setTimeout(() => setTapTarget(null), 900);
    }, at);

    const steps = [
      [500,  () => setForm(f => ({ ...f, name: "Seated Marches" }))],
      [1800, () => setForm(f => ({ ...f, description: "Gentle warm-up — march in place at your own pace." }))],
      [3100, () => setForm(f => ({ ...f, instructions: "1. Sit tall in your chair.\n2. Lift one knee, then the other, as if marching.\n3. Keep a steady rhythm for 30 seconds." }))],
      [4400, () => setForm(f => ({ ...f, category: "Cardio" }))],
      [5700, () => setForm(f => ({ ...f, position: "Seated" }))],
      [7000, () => setForm(f => ({ ...f, difficulty: "Easy" }))],
      [8300, () => setForm(f => ({ ...f, default_sets: 3 }))],
      [9600, () => setForm(f => ({ ...f, default_reps: 12 }))],
      [10900, () => setForm(f => ({ ...f, default_duration_seconds: 30 }))],
      [12200, () => setForm(f => ({ ...f, muscles_used: "quads, hip flexors, core" }))],
      [13500, () => {
        setDemoPressing(true);
      }],
      [15200, () => {
        setTourFilling(false);
        setDemoPressing(false);
        onClose();
        window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "create_exercise_filled" }));
      }],
    ];
    // Tap indicators fire slightly before each field is filled
    const taps = [
      flashTap("name", 400),
      flashTap("description", 1700),
      flashTap("instructions", 3000),
      flashTap("category", 4300),
      flashTap("position", 5600),
      flashTap("difficulty", 6900),
      flashTap("sets", 8200),
      flashTap("reps", 9500),
      flashTap("seconds", 10800),
      flashTap("muscles", 12100),
      flashTap("create", 13400),
    ];
    const timers = steps.map(([delay, fn]) => setTimeout(fn, delay));
    return () => { timers.forEach(clearTimeout); taps.forEach(clearTimeout); };
  }, []);

  const handleSubmit = async () => {
    if (!form.name || !form.category || !form.position) {
      setFormError("Please fill in the exercise name, the category and the position.");
      return;
    }
    setLoading(true);
    setFormError("");
    try {
      const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? undefined : Math.max(0, Math.round(Number(v))));
      await base44.entities.Exercise.create({
        name: form.name.trim(),
        description: form.description.trim(),
        instructions: form.instructions.trim(),
        category: form.category,
        position: form.position,
        difficulty: form.difficulty || "Easy",
        default_sets: num(form.default_sets),
        default_reps: num(form.default_reps),
        default_duration_seconds: num(form.default_duration_seconds),
        is_custom: true,
        retired: false,
        audience: [],
        restriction_tags: [],
        suitable_for_tags: [],
        equipment_tags: [],
        muscles_used: form.muscles_used ? form.muscles_used.split(",").map(m => m.trim()).filter(Boolean) : []
      });
      onSuccess();
    } catch {
      setFormError("The exercise could not be saved. Check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={dialogRef} onKeyDown={handleKeyDown} className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="ce-title">
      {tourFilling && <div className="absolute inset-0 z-[60]" aria-hidden="true" />}
      <div className="bg-card rounded-2xl border border-border w-full max-w-md shadow-xl flex flex-col max-h-[90vh]">
        {tourFilling && (
          <div className="tour-demo-label px-5 pt-4">DEMO</div>
        )}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 flex-shrink-0">
          <div>
            <h2 id="ce-title" ref={titleRef} tabIndex={-1} className="font-heading font-bold text-lg outline-none">Create Exercise</h2>
            {tourFilling && <p className="text-xs text-primary font-medium mt-0.5">Filling this in for you...</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 min-w-[2.75rem] min-h-[2.75rem] flex items-center justify-center rounded-full hover:bg-muted text-muted-foreground">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div ref={bodyRef} className="overflow-y-auto flex-1 px-5 space-y-3">
          <div ref={fieldRefs.name}>
            <label htmlFor="ce-name" className="text-sm font-semibold text-foreground">Exercise name *</label>
            <Input
              id="ce-name"
              value={form.name}
              onChange={e => setForm({...form, name: e.target.value})}
              placeholder="For example: Wall Sits"
              className="mt-1"
            />
          </div>

          <div ref={fieldRefs.description}>
            <label htmlFor="ce-desc" className="text-sm font-semibold text-foreground">Description</label>
            <Textarea
              id="ce-desc"
              value={form.description}
              onChange={e => setForm({...form, description: e.target.value})}
              placeholder="What does this exercise do?"
              className="mt-1 h-20"
            />
          </div>

          <div ref={fieldRefs.instructions}>
            <label htmlFor="ce-inst" className="text-sm font-semibold text-foreground">Instructions</label>
            <Textarea
              id="ce-inst"
              value={form.instructions}
              onChange={e => setForm({...form, instructions: e.target.value})}
              placeholder="Step-by-step how to perform this exercise"
              className="mt-1 h-20"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div ref={fieldRefs.category}>
              <label htmlFor="ce-cat" className="text-sm font-semibold text-foreground">Category *</label>
              <Select value={form.category} onValueChange={v => setForm({...form, category: v})}>
                <SelectTrigger id="ce-cat" aria-label="Category" className="mt-1 h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div ref={fieldRefs.position}>
              <label htmlFor="ce-pos" className="text-sm font-semibold text-foreground">Position *</label>
              <Select value={form.position} onValueChange={v => setForm({...form, position: v})}>
                <SelectTrigger id="ce-pos" aria-label="Position" className="mt-1 h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {POSITIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div ref={fieldRefs.difficulty}>
            <label htmlFor="ce-diff" className="text-sm font-semibold text-foreground">Difficulty</label>
            <Select value={form.difficulty} onValueChange={v => setForm({...form, difficulty: v})}>
              <SelectTrigger id="ce-diff" aria-label="Difficulty" className="mt-1 h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIFFICULTIES.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div ref={fieldRefs.sets}>
              <label htmlFor="ce-sets" className="text-xs font-semibold text-foreground">Sets</label>
              <Input
                id="ce-sets"
                type="number"
                inputMode="numeric"
                value={form.default_sets}
                onChange={e => setForm({...form, default_sets: e.target.value ? parseInt(e.target.value) : ""})}
                placeholder="3"
                className="mt-1 text-sm"
              />
            </div>
            <div ref={fieldRefs.reps}>
              <label htmlFor="ce-reps" className="text-xs font-semibold text-foreground">Reps</label>
              <Input
                id="ce-reps"
                type="number"
                inputMode="numeric"
                value={form.default_reps}
                onChange={e => setForm({...form, default_reps: e.target.value ? parseInt(e.target.value) : ""})}
                placeholder="10"
                className="mt-1 text-sm"
              />
            </div>
            <div ref={fieldRefs.seconds}>
              <label htmlFor="ce-secs" className="text-xs font-semibold text-foreground">Seconds</label>
              <Input
                id="ce-secs"
                type="number"
                inputMode="numeric"
                value={form.default_duration_seconds}
                onChange={e => setForm({...form, default_duration_seconds: e.target.value ? parseInt(e.target.value) : ""})}
                placeholder="30"
                className="mt-1 text-sm"
              />
            </div>
          </div>

          <div ref={fieldRefs.muscles}>
            <label htmlFor="ce-muscles" className="text-sm font-semibold text-foreground">Muscles (comma-separated)</label>
            <Input
              id="ce-muscles"
              value={form.muscles_used}
              onChange={e => setForm({...form, muscles_used: e.target.value})}
              placeholder="For example: thighs, hips, stomach"
              className="mt-1"
            />
          </div>
        </div>

        <div className="px-5 pt-2 flex-shrink-0">
          <p className="text-xs text-muted-foreground">Exercises you add are only for you. The app does not check them against the limits in your profile, so add only moves you know are safe for you.</p>
          {formError && <p className="text-sm text-destructive dark:text-red-300 mt-2" role="alert">{formError}</p>}
        </div>
        <div ref={fieldRefs.create} className="px-5 pb-5 pt-3 border-t border-border flex-shrink-0 flex gap-2">
          <Button variant="outline" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={loading || demoPressing} className={demoPressing ? "flex-1 bg-green-700 text-white hover:bg-green-700" : "flex-1"}>
            {demoPressing ? (
              <>
                <Check className="w-4 h-4 mr-2" />
                Saved!
              </>
            ) : loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Saving…
              </>
            ) : (
              "Create"
            )}
          </Button>
        </div>
      </div>

      {/* Tap indicators — rendered above everything during demo */}
      {tourFilling && (
        <>
          <TapIndicator targetRef={fieldRefs.name} active={tapTarget === "name"} />
          <TapIndicator targetRef={fieldRefs.description} active={tapTarget === "description"} />
          <TapIndicator targetRef={fieldRefs.instructions} active={tapTarget === "instructions"} />
          <TapIndicator targetRef={fieldRefs.category} active={tapTarget === "category"} />
          <TapIndicator targetRef={fieldRefs.position} active={tapTarget === "position"} />
          <TapIndicator targetRef={fieldRefs.difficulty} active={tapTarget === "difficulty"} />
          <TapIndicator targetRef={fieldRefs.sets} active={tapTarget === "sets"} />
          <TapIndicator targetRef={fieldRefs.reps} active={tapTarget === "reps"} />
          <TapIndicator targetRef={fieldRefs.seconds} active={tapTarget === "seconds"} />
          <TapIndicator targetRef={fieldRefs.muscles} active={tapTarget === "muscles"} />
          <TapIndicator targetRef={fieldRefs.create} active={tapTarget === "create"} />
        </>
      )}
    </div>
  );
}