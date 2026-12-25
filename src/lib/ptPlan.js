// "My PT plan" (owner's request, Dec 24, 2026): the exercises a physical or occupational
// therapist gave someone, kept exactly as given and run as a workout.
// The therapist's plan wins: these exercises are never filtered by the profile, never changed
// by the app and never mixed with library exercises. They are stored as SavedWorkout records
// with plan_type "PT"; starting one makes today's WorkoutPlan from it.
// No React here, so it can be tested on its own.

export const PT_LABEL = "From your therapist";
export const PT_NOT_CHECKED = "These exercises are from your therapist. FitAbility has not checked or changed them.";
export const MAX_PT_EXERCISES = 30;
export const MAX_PT_PHOTOS = 3;

const str = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");
const num = (v, max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

/** One exercise in the shape the review screen edits. Anything odd is dropped. */
export function cleanPtExercise(e) {
  const x = e && typeof e === "object" ? e : {};
  return {
    name: str(x.name, 120).replace(/\s+/g, " "),
    instructions: str(x.instructions, 2000),
    sets: num(x.sets, 20),
    reps: num(x.reps, 200),
    hold_seconds: num(x.hold_seconds, 600),
    duration_seconds: num(x.duration_seconds, 7200),
    per_day: num(x.per_day, 12),
    side: ["left", "right", "both"].includes(x.side) ? x.side : "",
    position: ["Seated", "Standing", "Lying down"].includes(x.position) ? x.position : "",
    equipment: (Array.isArray(x.equipment) ? x.equipment : []).map((s) => str(s, 60)).filter(Boolean).slice(0, 6),
    notes: str(x.notes, 600).replace(/\s+/g, " "),
  };
}

/** The ptPlan function's answer, checked again on this side. */
export function cleanPtAnswer(answer) {
  const a = answer && typeof answer === "object" ? answer : {};
  return {
    title: str(a.title, 60).replace(/\s+/g, " "),
    exercises: (Array.isArray(a.exercises) ? a.exercises : []).map(cleanPtExercise).filter((e) => e.name || e.instructions).slice(0, MAX_PT_EXERCISES),
    unclear: (Array.isArray(a.unclear) ? a.unclear : []).map((s) => str(s, 240)).filter(Boolean).slice(0, 12),
  };
}

export const blankPtExercise = () => cleanPtExercise({});

/** An exercise can be saved once it has a name. */
export function ptProblem(title, exercises) {
  const list = Array.isArray(exercises) ? exercises : [];
  if (!list.length) return "Add at least one exercise.";
  if (list.some((e) => !str(e.name, 120))) return "Give every exercise a name, or remove the empty one.";
  if (!str(title, 60)) return "Give this plan a name.";
  return "";
}

// "3 sets of 10, hold each for 5 seconds" is shown by the workout screen from these fields.
function toItem(e) {
  const x = cleanPtExercise(e);
  const side = x.side === "both" ? "Both sides." : x.side ? "The " + x.side + " side." : "";
  const often = x.per_day ? "Your therapist said: " + x.per_day + (x.per_day === 1 ? " time a day." : " times a day.") : "";
  // A hold with repetitions reads as "10, holding each for 5 seconds"; a hold alone is timed.
  const timed = x.duration_seconds || (!x.reps && x.hold_seconds ? x.hold_seconds : 0);
  const reps = x.reps && x.hold_seconds ? x.reps + " reps, holding each for " + x.hold_seconds + " seconds" : x.reps;
  return {
    name: x.name,
    description: [side, often].filter(Boolean).join(" "),
    instructions: x.instructions,
    sets: x.sets || (x.reps || timed ? 1 : 0),
    reps: timed && !x.reps ? 0 : reps,
    duration_seconds: timed && !x.reps ? timed : 0,
    position: x.position,
    equipment: x.equipment,
    safety_notes: x.notes,
    muscles_used: [],
    from_therapist: true,
  };
}

function minutesFor(items) {
  let secs = 0;
  items.forEach((it) => {
    const sets = it.sets || 1;
    const work = it.duration_seconds ? it.duration_seconds : (typeof it.reps === "number" ? it.reps : parseInt(it.reps, 10) || 10) * 5;
    secs += sets * (work + 30);
  });
  return Math.max(1, Math.round(secs / 60));
}

/** The workout the workout screen runs. No warm-up or cool-down is added: the plan is the therapist's. */
export function ptWorkoutData(title, exercises) {
  const items = (Array.isArray(exercises) ? exercises : []).map(toItem).filter((it) => it.name);
  return {
    title: str(title, 60) || "My PT exercises",
    description: PT_NOT_CHECKED,
    total_duration_minutes: minutesFor(items),
    exercises: items,
    warmup: null,
    cooldown: null,
    from_therapist: true,
  };
}

/** What is written to the SavedWorkout record. `exercises` keeps the editable form. */
export function ptRecord(title, exercises) {
  const list = (Array.isArray(exercises) ? exercises : []).map(cleanPtExercise).filter((e) => e.name).slice(0, MAX_PT_EXERCISES);
  const data = ptWorkoutData(title, list);
  return {
    title: data.title,
    description: PT_NOT_CHECKED,
    plan_type: "PT",
    total_duration_minutes: data.total_duration_minutes,
    exercises: JSON.stringify(list),
    workout_data: JSON.stringify(data),
  };
}

/** The editable exercises of a saved plan. Never throws. */
export function ptExercisesOf(record) {
  try {
    const list = JSON.parse((record && record.exercises) || "[]");
    return Array.isArray(list) ? list.map(cleanPtExercise).filter((e) => e.name) : [];
  } catch {
    return [];
  }
}

/** Today's workout made from a saved plan (a WorkoutPlan record to create). */
export function ptTodayWorkout(record, today) {
  const exercises = ptExercisesOf(record);
  const data = ptWorkoutData(record && record.title, exercises);
  return {
    title: data.title,
    description: PT_NOT_CHECKED,
    plan_type: "Daily",
    date: today,
    total_duration_minutes: data.total_duration_minutes,
    safety_validated: false,
    safety_notes: PT_NOT_CHECKED,
    exercises_total: data.exercises.length,
    workout_data: JSON.stringify(data),
    saved_workout_id: record.id,
  };
}

/**
 * A photo from the camera or the gallery, made small enough to send: longest side 1600 px, JPEG.
 * Answers a data URL. Browser only.
 */
export function photoForSending(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type || "")) { reject(new Error("not a picture")); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("could not open the picture")); };
    img.src = url;
  });
}
