// Helpers for reading a workout's saved data safely and turning it into
// plain words. Nothing here ever returns an internal tag name.

function text(value) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join("\n");
  return "";
}

function positiveNumber(value) {
  const n = typeof value === "string" ? parseFloat(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

/** "resistance_bands" -> "resistance bands". Used for anything shown or spoken. */
export function plainWords(value) {
  return text(value).replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
}

function wordList(value) {
  const list = Array.isArray(value) ? value : (typeof value === "string" && value.trim() ? value.split(",") : []);
  return list.map(plainWords).filter(Boolean);
}

function webAddress(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value.trim()) ? value.trim() : "";
}

/** Turn "modifications" (text, list, or object) into plain lines. */
export function modificationLines(mod) {
  if (!mod) return [];
  if (typeof mod === "string") {
    return mod.split(/\n+/).map((l) => l.replace(/^[-*•\s]+/, "").trim()).filter(Boolean);
  }
  if (Array.isArray(mod)) {
    const out = [];
    mod.forEach((item) => {
      if (typeof item === "string") { if (item.trim()) out.push(item.trim()); return; }
      if (item && typeof item === "object") {
        const label = plainWords(item.label || item.name || item.type || item.level || "");
        const body = text(item.description || item.text || item.instructions || item.value || "");
        if (label && body) out.push(label.charAt(0).toUpperCase() + label.slice(1) + ": " + body);
        else if (body || label) out.push(body || label);
      }
    });
    return out;
  }
  if (typeof mod === "object") {
    const out = [];
    Object.keys(mod).forEach((key) => {
      const body = text(mod[key]);
      if (!body) return;
      const label = plainWords(key);
      out.push(label.charAt(0).toUpperCase() + label.slice(1) + ": " + body.replace(/\n+/g, " "));
    });
    return out;
  }
  return [];
}

function normalizeSection(section) {
  // Workouts saved long ago kept the warm-up and cool-down as one line of text.
  if (typeof section === "string") {
    const words = section.trim();
    return words ? { name: "", instructions: words, duration_minutes: null } : null;
  }
  if (!section || typeof section !== "object" || Array.isArray(section)) return null;
  const name = text(section.name);
  const instructions = text(section.instructions) || text(section.description);
  const minutes = positiveNumber(section.duration_minutes);
  if (!name && !instructions && !minutes) return null;
  return { name, instructions, duration_minutes: minutes };
}

function normalizeExercise(ex, index) {
  const repsNumber = positiveNumber(ex.reps);
  const repsText = typeof ex.reps === "string" && ex.reps.trim() && !/^\d+(\.\d+)?$/.test(ex.reps.trim()) ? ex.reps.trim() : "";
  return {
    name: text(ex.name) || "Exercise " + (index + 1),
    description: text(ex.description),
    instructions: text(ex.instructions),
    sets: positiveNumber(ex.sets),
    reps: repsText || repsNumber,
    duration_seconds: positiveNumber(ex.duration_seconds) ? Math.round(positiveNumber(ex.duration_seconds)) : null,
    position: plainWords(ex.position),
    muscles_used: wordList(ex.muscles_used),
    safety_notes: text(ex.safety_notes).replace(/\n+/g, " "),
    modifications: modificationLines(ex.modifications),
    equipment: wordList(ex.equipment),
    exercise_id: typeof ex.exercise_id === "string" ? ex.exercise_id : "",
    diagram_url: webAddress(ex.diagram_url),
    // True for an exercise the person made themselves. It was not checked against their profile.
    added_by_you: ex.added_by_you === true,
    // True for an exercise copied from the person's therapist. The app did not check or change it.
    from_therapist: ex.from_therapist === true,
  };
}

/** Read workout_data (a JSON string or object). Never throws; missing parts come back empty. */
export function parseWorkoutData(raw) {
  let data = raw;
  if (typeof raw === "string") {
    try { data = JSON.parse(raw || "{}"); } catch { data = {}; }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) data = {};
  const list = Array.isArray(data.exercises) ? data.exercises : [];
  return {
    title: text(data.title),
    description: text(data.description),
    warmup: normalizeSection(data.warmup),
    exercises: list.filter((e) => e && typeof e === "object" && !Array.isArray(e)).map(normalizeExercise),
    cooldown: normalizeSection(data.cooldown),
    side_note: text(data.side_note).replace(/\s+/g, " ").slice(0, 400),
    from_therapist: data.from_therapist === true,
    place: ["chair", "bed", "standing", "floor"].includes(data.place) ? data.place : "",
  };
}

/** 95 -> "1 minute 35 seconds" */
export function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.round(totalSeconds || 0));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  const parts = [];
  if (m > 0) parts.push(m + (m === 1 ? " minute" : " minutes"));
  if (s > 0 || m === 0) parts.push(s + (s === 1 ? " second" : " seconds"));
  return parts.join(" ");
}

/** 95 -> "01:35" */
export function clockTime(totalSeconds) {
  const secs = Math.max(0, Math.round(totalSeconds || 0));
  const m = Math.floor(secs / 60).toString().padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return m + ":" + s;
}

/** "3 sets of 10 reps", "30 seconds", "3 rounds of 30 seconds", or "". */
export function exerciseCountText(ex) {
  if (!ex) return "";
  const sets = ex.sets;
  const repsPart = ex.reps
    ? (typeof ex.reps === "number" ? ex.reps + (ex.reps === 1 ? " rep" : " reps") : String(ex.reps))
    : "";
  if (repsPart) {
    return sets ? sets + (sets === 1 ? " set of " : " sets of ") + repsPart : repsPart;
  }
  if (ex.duration_seconds) {
    const time = formatDuration(ex.duration_seconds);
    return sets && sets > 1 ? sets + " rounds of " + time : time;
  }
  if (sets) return sets + (sets === 1 ? " set" : " sets");
  return "";
}

/** Split instructions into separate steps (by line, or by "1. 2. 3." numbering). */
export function instructionSteps(instructions) {
  const raw = text(instructions);
  if (!raw) return [];
  let parts = raw.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) {
    const numbered = parts[0].split(/\s+(?=\d{1,2}[.)]\s)/).map((p) => p.trim()).filter(Boolean);
    if (numbered.length > 1) parts = numbered;
  }
  return parts
    .map((p) => p.replace(/^(step\s*)?\d{1,2}[.):]\s*/i, "").replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

/**
 * The name a person sees or hears. Library versions written for one group carry a short code
 * in front ("STR: Heel Raise", "BAA: Sit to Stand"); the code means nothing to the person, so it
 * is left off. The saved name, and the picture key below, keep it.
 */
export function shownName(name) {
  const raw = text(name);
  return raw.replace(/^[A-Z]{2,4}:\s+/, "").trim() || raw;
}

/** Key used to look up a saved picture for an exercise. */
export function exercisePictureKey(name) {
  return text(name).toLowerCase().trim();
}

/** Reject if a request takes too long, so no screen is left waiting forever. */
export function withTimeout(promise, ms) {
  const limit = ms || 20000;
  return new Promise((resolve, reject) => {
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      reject(new Error("timeout"));
    }, limit);
    Promise.resolve(promise).then(
      (value) => { if (finished) return; finished = true; clearTimeout(timer); resolve(value); },
      (error) => { if (finished) return; finished = true; clearTimeout(timer); reject(error); }
    );
  });
}
