import React, { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Dumbbell, Loader2, Shield, Plus, Trash2, EyeOff, ChevronDown, ChevronUp, AlertTriangle } from "lucide-react";
import CreateExerciseModal from "@/components/library/CreateExerciseModal";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { announce } from "@/components/shared/announce";
import { buildContext } from "@/lib/workoutBuilder";
import { exerciseAllowed, restrictionWords, equipmentWords, AUDIENCE_LABELS } from "@/lib/exerciseTags";
import { shownName } from "@/lib/workoutData";

const CATEGORIES = ["All", "Warmup", "Strength", "Cardio", "Balance", "Flexibility", "Cooldown", "Breathing", "Recovery"];
const POSITIONS = ["All", "Seated", "Standing", "Wheelchair", "Lying down"];
const FILTERS = ["All", "Created by me", "Library"];
const SORT_OPTIONS = ["Name", "Difficulty", "Category"];
const MUSCLE_GROUPS = ["All", "Chest", "Back", "Shoulders", "Arms", "Forearms", "Wrists", "Core", "Abs", "Obliques", "Glutes", "Quads", "Hamstrings", "Calves", "Legs", "Full body"];

const DIFFICULTY_STYLE = {
  Beginner: "bg-emerald-100 text-emerald-900",
  Easy: "bg-lime-100 text-lime-900",
  Moderate: "bg-amber-100 text-amber-900",
  Advanced: "bg-red-100 text-red-900",
};

async function loadLibrary() {
  const first = await base44.entities.Exercise.list("name", 500, 0);
  if (!Array.isArray(first) || first.length < 500) return first || [];
  const second = await base44.entities.Exercise.list("name", 500, 500).catch(() => []);
  return [...first, ...(Array.isArray(second) ? second : [])];
}

function FilterSelect({ id, label, value, onChange, options }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-muted-foreground mb-1">{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} aria-label={label} className="h-11">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function ExerciseLibrary() {
  const [exercises, setExercises] = useState([]);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [position, setPosition] = useState("All");
  const [filter, setFilter] = useState("All");
  const [sortBy, setSortBy] = useState("Name");
  const [muscleGroup, setMuscleGroup] = useState("All");
  const [openId, setOpenId] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [tourStep, setTourStep] = useState(() => window.fitabilityTourStep || null);
  const firstExerciseRef = useRef(null);
  const mountedRef = useRef(true);

  const loadExercises = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const profiles = await base44.entities.UserProfile.filter({});
      const profile = profiles[0];
      if (!profile) { if (mountedRef.current) { setExercises([]); setLoading(false); } return; }
      const [deletedRecs, all] = await Promise.all([
        base44.entities.DeletedExercise.filter({}).catch(() => []),
        loadLibrary(),
      ]);
      const hiddenIds = new Set(deletedRecs.map((d) => d.exercise_id).filter(Boolean));
      const ctx = buildContext(profile, { hiddenIds });
      // Same rule the workout builder uses: nothing that conflicts with the person's limits,
      // their equipment or the level that is safe for them.
      // Versions written for one group ("AKA: ..." for above-knee amputation, "PD: ..." for
      // Parkinson's) are listed only for people in that group, as in their workouts.
      const forThem = (ex) => {
        const audience = Array.isArray(ex.audience) ? ex.audience : [];
        return ex.is_custom === true || audience.length === 0 || audience.some((a) => ctx.conditions.has(a));
      };
      const fits = all.filter((ex) => exerciseAllowed(ex, ctx) && forThem(ex));
      if (!mountedRef.current) return;
      setExercises(fits);
      setHiddenCount(all.filter((ex) => ex.retired !== true).length - fits.length);
    } catch {
      if (mountedRef.current) setLoadError("The exercise library could not load. Check your internet connection and try again.");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    loadExercises();
    const handler = (e) => {
      const step = e.detail?.tourStep;
      setTourStep(step);
      // Coming Back to this step: close the exercise, so tapping it opens it again.
      if (step === "library_exercise") setOpenId(null);
      if (step === "create_exercise") window.scrollTo({ top: 0 });
    };
    window.addEventListener("fitability-tour-step-change", handler);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("fitability-tour-step-change", handler);
    };
  }, [loadExercises]);

  // Tour: the first exercise sits below the filters, under the bottom menu on a phone. Bring it into
  // view once the list is there, so the glowing exercise the tour points at can be seen and tapped.
  useEffect(() => {
    if (tourStep !== "library_exercise" || loading || !exercises.length) return undefined;
    const t = setTimeout(() => {
      const el = document.querySelector('[data-tour-first-exercise="true"]');
      if (el) el.scrollIntoView({ block: "center", behavior: "auto" });
    }, 300);
    return () => clearTimeout(t);
  }, [tourStep, loading, exercises.length]);

  const filtered = exercises.filter((ex) => {
    const q = search.trim().toLowerCase();
    if (q && !ex.name?.toLowerCase().includes(q) && !ex.description?.toLowerCase().includes(q)) return false;
    if (category !== "All" && ex.category !== category) return false;
    if (position !== "All" && ex.position !== position && ex.position !== "Any") return false;
    if (filter === "Created by me" && !ex.is_custom) return false;
    if (filter === "Library" && ex.is_custom) return false;
    if (muscleGroup !== "All" && !(ex.muscles_used || []).some((m) => String(m).toLowerCase() === muscleGroup.toLowerCase())) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "Difficulty") {
      const order = ["Beginner", "Easy", "Moderate", "Advanced"];
      return order.indexOf(a.difficulty) - order.indexOf(b.difficulty) || shownName(a.name).localeCompare(shownName(b.name));
    }
    if (sortBy === "Category") return String(a.category).localeCompare(String(b.category)) || shownName(a.name).localeCompare(shownName(b.name));
    return shownName(a.name).localeCompare(shownName(b.name));
  });

  const removeExercise = async () => {
    const ex = confirmRemove;
    if (!ex || removing) return;
    setRemoving(true);
    setActionError("");
    try {
      if (ex.is_custom) {
        await base44.entities.Exercise.delete(ex.id);
      } else {
        await base44.entities.DeletedExercise.create({ exercise_id: ex.id, exercise_name: ex.name });
      }
      setExercises((prev) => prev.filter((e) => e.id !== ex.id));
      setOpenId(null);
      announce(ex.is_custom ? shownName(ex.name) + " was deleted." : shownName(ex.name) + " is now hidden from your library and your workouts.");
      setConfirmRemove(null);
    } catch {
      setActionError("That did not work. Check your internet connection and try again.");
    } finally {
      setRemoving(false);
    }
  };

  const toggleOpen = (ex, index) => {
    const opening = openId !== ex.id;
    setOpenId(opening ? ex.id : null);
    if (opening && index === 0 && window.fitabilityTourStep === "library_exercise") {
      window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "first_exercise_clicked" }));
      setTimeout(() => {
        if (firstExerciseRef.current) {
          firstExerciseRef.current.style.scrollMarginTop = "100px";
          firstExerciseRef.current.scrollIntoView({ block: "start" });
        }
      }, 100);
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "exercise_read_done" }));
      }, 3000);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4" role="status" aria-live="polite">
        <Loader2 className="w-8 h-8 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Loading your exercise library…</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-md mx-auto mt-12 bg-card rounded-2xl border border-border p-6 text-center space-y-4" role="alert">
        <AlertTriangle className="w-8 h-8 mx-auto text-destructive dark:text-red-300" aria-hidden="true" />
        <p className="text-base text-foreground">{loadError}</p>
        <Button className="w-full h-12" onClick={loadExercises}>Try again</Button>
      </div>
    );
  }

  return (
    <div>
      {showCreateModal && (
        <CreateExerciseModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => { setShowCreateModal(false); loadExercises(); }}
        />
      )}
      <ConfirmDialog
        open={!!confirmRemove}
        onOpenChange={(isOpen) => { if (!isOpen && !removing) setConfirmRemove(null); }}
        title={confirmRemove?.is_custom ? "Delete this exercise?" : "Hide this exercise?"}
        description={confirmRemove?.is_custom
          ? "\"" + shownName(confirmRemove?.name || "") + "\" will be deleted for good."
          : "\"" + shownName(confirmRemove?.name || "") + "\" will no longer show in your library or be used in your workouts."}
        confirmLabel={confirmRemove?.is_custom ? "Yes, delete it" : "Yes, hide it"}
        cancelLabel="No, keep it"
        onConfirm={removeExercise}
      />
      {actionError && <p className="mb-4 text-sm text-destructive dark:text-red-300" role="alert">{actionError}</p>}

      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-heading font-bold text-foreground">Exercise Library</h1>
          <p className="text-muted-foreground mt-1" role="status">
            {sorted.length} {sorted.length === 1 ? "exercise fits" : "exercises fit"} your profile and equipment.
          </p>
        </div>
        <Button
          onClick={() => setShowCreateModal(true)}
          className="gap-2 flex-shrink-0 h-11"
          data-tour-create-exercise={tourStep === "create_exercise" && !showCreateModal ? "true" : undefined}
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Create Exercise
        </Button>
      </div>

      {hiddenCount > 0 && (
        <p className="mb-4 text-sm text-muted-foreground bg-secondary/50 rounded-xl p-3">
          {hiddenCount} other {hiddenCount === 1 ? "exercise is" : "exercises are"} left out because of the limits or equipment in your profile.
          If your body or your equipment changes, update your profile in Settings.
        </p>
      )}

      <div className="space-y-3 mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search exercises"
            aria-label="Search exercises"
            className="pl-10 h-12"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <FilterSelect id="lib-category" label="Category" value={category} onChange={setCategory} options={CATEGORIES} />
          <FilterSelect id="lib-position" label="Position" value={position} onChange={setPosition} options={POSITIONS} />
          <FilterSelect id="lib-filter" label="Show" value={filter} onChange={setFilter} options={FILTERS} />
          <FilterSelect id="lib-muscle" label="Muscle group" value={muscleGroup} onChange={setMuscleGroup} options={MUSCLE_GROUPS} />
          <FilterSelect id="lib-sort" label="Sort by" value={sortBy} onChange={setSortBy} options={SORT_OPTIONS} />
        </div>
      </div>

      <ul className="space-y-3">
        {sorted.map((ex, i) => {
          const open = openId === ex.id;
          const notFor = restrictionWords(ex);
          const needs = equipmentWords(ex);
          const audience = (ex.audience || []).map((a) => AUDIENCE_LABELS[a]).filter(Boolean);
          const panelId = "exercise-panel-" + ex.id;
          return (
            <li key={ex.id || i} className="bg-card rounded-xl border border-border">
              <button
                type="button"
                ref={i === 0 ? firstExerciseRef : null}
                onClick={() => toggleOpen(ex, i)}
                aria-expanded={open}
                aria-controls={panelId}
                data-tour-first-exercise={i === 0 && window.fitabilityTourStep === "library_exercise" ? "true" : undefined}
                className="w-full text-left p-4 flex items-center gap-3 rounded-xl hover:bg-secondary/40 transition-colors min-h-[4rem]"
              >
                <span className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                  <Dumbbell className="w-5 h-5 text-primary" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-foreground text-sm">{shownName(ex.name)}</span>
                  <span className="flex flex-wrap items-center gap-2 mt-1">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${DIFFICULTY_STYLE[ex.difficulty] || "bg-muted text-foreground"}`}>
                      {ex.difficulty || "Level not set"}
                    </span>
                    <span className="text-xs text-muted-foreground">{ex.position}</span>
                    <span className="text-xs text-muted-foreground">{ex.category}</span>
                    {ex.is_custom && <span className="text-xs font-medium text-foreground">Added by you</span>}
                  </span>
                </span>
                {open ? <ChevronUp className="w-5 h-5 text-muted-foreground flex-shrink-0" aria-hidden="true" /> : <ChevronDown className="w-5 h-5 text-muted-foreground flex-shrink-0" aria-hidden="true" />}
              </button>

              {open && (
                <div id={panelId} className="px-4 pb-4 space-y-3 border-t border-border pt-4">
                  {ex.is_custom && (
                    <p className="text-sm text-foreground bg-secondary/50 rounded-lg p-3">
                      You added this exercise yourself. It has not been checked against the limits in your profile.
                    </p>
                  )}
                  {ex.description && <p className="text-sm text-muted-foreground">{ex.description}</p>}
                  {audience.length > 0 && <p className="text-sm text-muted-foreground">A version written for {audience.join(" and ")}.</p>}

                  {ex.instructions && (
                    <div>
                      <h3 className="text-xs font-semibold text-foreground uppercase mb-1">How to do it</h3>
                      <p className="text-sm text-foreground whitespace-pre-line">{ex.instructions}</p>
                    </div>
                  )}

                  <p className="text-sm text-muted-foreground">
                    {ex.default_sets ? <>Sets: <strong className="text-foreground">{ex.default_sets}</strong>{" "}</> : null}
                    {ex.default_reps ? <>Reps: <strong className="text-foreground">{ex.default_reps}</strong>{" "}</> : null}
                    {ex.default_duration_seconds ? <>Time: <strong className="text-foreground">{ex.default_duration_seconds} seconds</strong></> : null}
                  </p>

                  {needs.length > 0 && <p className="text-sm text-foreground"><span className="font-semibold">You will need: </span>{needs.join(", ")}</p>}

                  {Array.isArray(ex.muscles_used) && ex.muscles_used.length > 0 && (
                    <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Works: </span>{ex.muscles_used.join(", ")}</p>
                  )}

                  {ex.modifications && (
                    <div>
                      <h3 className="text-xs font-semibold text-foreground uppercase mb-1">Easier or harder options</h3>
                      <p className="text-sm text-foreground whitespace-pre-line">{ex.modifications}</p>
                    </div>
                  )}

                  {ex.safety_notes && (
                    <div className="flex items-start gap-2 bg-secondary/50 p-3 rounded-lg">
                      <Shield className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" aria-hidden="true" />
                      <p className="text-sm text-foreground"><span className="font-semibold">Safety: </span>{ex.safety_notes}</p>
                    </div>
                  )}

                  {notFor.length > 0 && (
                    <p className="text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground">Not for people who: </span>{notFor.join("; ")}.
                    </p>
                  )}

                  <Button variant="outline" className="h-11 gap-2" onClick={() => { setActionError(""); setConfirmRemove(ex); }}>
                    {ex.is_custom ? <Trash2 className="w-4 h-4" aria-hidden="true" /> : <EyeOff className="w-4 h-4" aria-hidden="true" />}
                    {ex.is_custom ? "Delete this exercise" : "Hide from my library"}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {sorted.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <Dumbbell className="w-12 h-12 mx-auto mb-3 opacity-30" aria-hidden="true" />
          <p>{exercises.length === 0
            ? "No exercises fit your profile and equipment yet. Adding equipment in Settings can open up more."
            : "No exercises match these filters. Try clearing the search or choosing All."}</p>
        </div>
      )}
    </div>
  );
}
