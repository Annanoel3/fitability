import React, { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Camera, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import SimpleDialog from "@/components/workout/SimpleDialog";
import SpeakButton from "@/components/onboarding/SpeakButton";
import { withTimeout } from "@/lib/workoutData";
import {
  MAX_PT_EXERCISES, MAX_PT_PHOTOS, PT_NOT_CHECKED,
  blankPtExercise, cleanPtAnswer, photoForSending, ptExercisesOf, ptProblem, ptRecord,
} from "@/lib/ptPlan";

/**
 * Add or change a plan from a therapist (owner's request, Dec 24, 2026).
 * Step 1: type it, say it, or add photos of the sheet. The ptPlan function copies the exercises out.
 * Step 2: the person checks every exercise and number, fixes anything misread, and saves.
 * Nothing is saved until they tap Save. Photos are sent once to be read and are not kept.
 * `plan` is a saved plan to change (it opens on step 2); without it a new one is made.
 */
const READ_FAILED = "Your exercises could not be read just now. Check your internet connection and try again, or type them in below.";
const LIMIT_REACHED = "You have reached today's limit for reading exercise sheets. You can still type your exercises in by hand below.";
const SAVE_FAILED = "Your plan could not be saved. It is still here. Check your internet connection, then tap Save again.";

const inputClass = "w-full min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground";

export default function PtPlanModal({ plan, onClose, onSaved }) {
  const editing = !!(plan && plan.id);
  const [step, setStep] = useState(editing ? "review" : "input"); // input | reading | review
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]); // data URLs
  const [title, setTitle] = useState(editing ? plan.title || "" : "");
  const [exercises, setExercises] = useState(() => (editing ? ptExercisesOf(plan) : []));
  const [unclear, setUnclear] = useState([]);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const cameraRef = useRef(null);

  const addPhotos = async (files) => {
    setProblem("");
    const room = MAX_PT_PHOTOS - photos.length;
    const chosen = Array.from(files || []).slice(0, Math.max(0, room));
    const added = [];
    for (const file of chosen) {
      try { added.push(await photoForSending(file)); } catch { setProblem("One photo could not be opened. Please take it again."); }
    }
    if (added.length) setPhotos((prev) => [...prev, ...added].slice(0, MAX_PT_PHOTOS));
    if (fileRef.current) fileRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
  };

  const read = async () => {
    if (!text.trim() && photos.length === 0) { setProblem("Type or say your exercises, or add a photo of the sheet."); return; }
    setProblem("");
    setStep("reading");
    try {
      const res = await withTimeout(base44.functions.invoke("ptPlan", { text: text.trim().slice(0, 8000), images: photos }), 130000);
      const data = (res && res.data) || {};
      if (data.error) throw new Error(String(data.error));
      const answer = cleanPtAnswer(data);
      setExercises(answer.exercises.length ? answer.exercises : [blankPtExercise()]);
      setUnclear(answer.exercises.length ? answer.unclear : ["No exercises could be found in what you sent. You can type them in below.", ...answer.unclear]);
      setTitle((prev) => prev || answer.title || "My PT exercises");
      setStep("review");
    } catch (e) {
      const status = e && (e.status || (e.response && e.response.status));
      setProblem(status === 429 ? LIMIT_REACHED : READ_FAILED);
      setStep("input");
    }
  };

  const typeByHand = () => {
    setProblem("");
    setExercises([blankPtExercise()]);
    setTitle((prev) => prev || "My PT exercises");
    setStep("review");
  };

  const change = (index, updates) => setExercises((prev) => prev.map((e, i) => (i === index ? { ...e, ...updates } : e)));
  const numberOf = (value, max) => Math.max(0, Math.min(max, Math.round(Number(String(value).replace(/[^\d]/g, "")) || 0)));

  const save = async () => {
    const wrong = ptProblem(title, exercises);
    if (wrong) { setProblem(wrong); return; }
    setProblem("");
    setSaving(true);
    try {
      const record = ptRecord(title, exercises);
      const saved = editing
        ? await withTimeout(base44.entities.SavedWorkout.update(plan.id, record), 20000)
        : await withTimeout(base44.entities.SavedWorkout.create(record), 20000);
      onSaved({ ...(plan || {}), ...record, ...(saved && typeof saved === "object" ? saved : {}) });
    } catch {
      setProblem(SAVE_FAILED);
    } finally {
      setSaving(false);
    }
  };

  if (step === "reading") {
    return (
      <SimpleDialog open onClose={() => {}} title="Reading your exercises" description="This can take up to a minute. Please keep the app open.">
        <div className="flex justify-center py-6" role="status" aria-live="polite">
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
          <span className="sr-only">Reading your exercises</span>
        </div>
      </SimpleDialog>
    );
  }

  if (step === "input") {
    return (
      <SimpleDialog
        open
        onClose={onClose}
        title="Add your therapist's exercises"
        description="Type them, say them, or take a photo of the sheet. We copy them exactly as your therapist gave them. You check them before anything is saved."
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="pt-text" className="block text-sm font-medium text-foreground mb-1">Your exercises</label>
            <Textarea
              id="pt-text"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 8000))}
              rows={5}
              placeholder="For example: heel slides, 3 sets of 10, twice a day."
              className="text-base"
            />
            <SpeakButton about="your therapist's exercises" onText={(heard) => setText((prev) => (prev ? prev + " " : "") + heard)} />
          </div>

          <div>
            <input
              ref={fileRef}
              id="pt-photos"
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => addPhotos(e.target.files)}
            />
            <input
              ref={cameraRef}
              id="pt-camera"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => addPhotos(e.target.files)}
            />
            {photos.length >= MAX_PT_PHOTOS ? (
              <p className="text-sm font-medium text-foreground">3 photos added.</p>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" className="flex-1 min-h-12 h-auto whitespace-normal py-2" onClick={() => cameraRef.current && cameraRef.current.click()}>
                  <Camera className="h-5 w-5 mr-2" aria-hidden="true" /> Take a photo of the sheet
                </Button>
                <Button type="button" variant="outline" className="flex-1 min-h-12 h-auto whitespace-normal py-2" onClick={() => fileRef.current && fileRef.current.click()}>
                  Choose a photo
                </Button>
              </div>
            )}
            {photos.length > 0 && (
              <ul className="mt-2 space-y-2">
                {photos.map((src, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-lg border border-border p-2">
                    <img src={src} alt={`Photo ${i + 1} of your exercise sheet`} className="h-14 w-14 rounded object-cover" />
                    <span className="flex-1 text-sm text-foreground">Photo {i + 1}</span>
                    <Button type="button" variant="ghost" className="min-h-11" onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}>Remove</Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-sm text-muted-foreground">Up to 3 photos. Photos are only used to read the exercises and are not kept. Names and other personal details on the sheet are not saved.</p>
          </div>

          {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
          <Button type="button" className="w-full min-h-12" onClick={read}>Read my exercises</Button>
          <Button type="button" variant="outline" className="w-full min-h-11" onClick={typeByHand}>Fill them in one by one instead</Button>
          <Button type="button" variant="ghost" className="w-full min-h-11" onClick={onClose}>Cancel</Button>
        </div>
      </SimpleDialog>
    );
  }

  return (
    <SimpleDialog
      open
      onClose={saving ? () => {} : onClose}
      title={editing ? "Change your PT plan" : "Check your exercises"}
      description="Make sure every exercise and number matches what your therapist gave you. Change anything that is wrong. A 0 means no number was given."
    >
      <div className="space-y-4">
        {unclear.length > 0 && (
          <div className="rounded-xl border-2 border-foreground/60 bg-background p-3" role="status">
            <p className="text-sm font-semibold text-foreground">Please check these:</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-foreground">
              {unclear.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </div>
        )}

        <div>
          <label htmlFor="pt-title" className="block text-sm font-medium text-foreground mb-1">Name of this plan</label>
          <input id="pt-title" className={inputClass} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <ol className="space-y-4">
          {exercises.map((ex, i) => (
            <li key={i} className="rounded-xl border border-border bg-card p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-foreground">Exercise {i + 1}</p>
                <Button type="button" variant="ghost" className="min-h-11" aria-label={`Remove exercise ${i + 1}`} onClick={() => setExercises((prev) => prev.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4 mr-1" aria-hidden="true" /> Remove
                </Button>
              </div>
              <div>
                <label htmlFor={`pt-name-${i}`} className="block text-sm font-medium text-foreground mb-1">Name</label>
                <input id={`pt-name-${i}`} className={inputClass} value={ex.name} maxLength={120} onChange={(e) => change(i, { name: e.target.value })} />
              </div>
              <div>
                <label htmlFor={`pt-steps-${i}`} className="block text-sm font-medium text-foreground mb-1">How to do it</label>
                <Textarea id={`pt-steps-${i}`} rows={3} className="text-base" value={ex.instructions} onChange={(e) => change(i, { instructions: e.target.value.slice(0, 2000) })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[["sets", "Sets", 20], ["reps", "Reps", 200], ["hold_seconds", "Hold (seconds)", 600], ["duration_seconds", "Timed (seconds)", 7200], ["per_day", "Times a day", 12]].map(([key, label, max]) => (
                  <div key={key}>
                    <label htmlFor={`pt-${key}-${i}`} className="block text-sm font-medium text-foreground mb-1">{label}</label>
                    <input id={`pt-${key}-${i}`} className={inputClass} inputMode="numeric" value={String(ex[key] || 0)} onChange={(e) => change(i, { [key]: numberOf(e.target.value, max) })} />
                  </div>
                ))}
              </div>
              <div>
                <label htmlFor={`pt-notes-${i}`} className="block text-sm font-medium text-foreground mb-1">Your therapist's notes</label>
                <input id={`pt-notes-${i}`} className={inputClass} value={ex.notes} maxLength={600} onChange={(e) => change(i, { notes: e.target.value })} />
              </div>
            </li>
          ))}
        </ol>

        {exercises.length < MAX_PT_EXERCISES && (
          <Button type="button" variant="outline" className="w-full min-h-11" onClick={() => setExercises((prev) => [...prev, blankPtExercise()])}>
            <Plus className="h-4 w-4 mr-2" aria-hidden="true" /> Add an exercise
          </Button>
        )}

        <p className="text-sm text-muted-foreground">{PT_NOT_CHECKED}</p>
        {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
        <Button type="button" className="w-full min-h-12" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save my PT plan"}</Button>
        <Button type="button" variant="ghost" className="w-full min-h-11" onClick={onClose} disabled={saving}>Cancel</Button>
      </div>
    </SimpleDialog>
  );
}
