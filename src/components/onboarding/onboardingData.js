import { cleanSideMoves, cleanSidePlan, cleanSideTight } from "@/lib/sidePlan";
// Shared rules for onboarding data. No React in this file.
// The tap flow, the voice flow, edit mode and the final save all use these
// functions, so every path cleans and shapes the profile in the same way.
import {
  ABILITIES_CHECKLIST_GRADED,
  ABILITIES_CHECKLIST_GRADED_SEATED,
  ALL_ACTIVITY_VALUES,
  EQUIPMENT_OPTIONS,
  RISK_FACTORS,
} from "@/lib/constants";
import { CONDITION_LABELS } from "@/lib/conditionList";

/* ───────────────────────── small helpers ───────────────────────── */

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const uniq = (list) => Array.from(new Set(list));
const strings = (list) => (Array.isArray(list) ? list.filter((v) => typeof v === "string" && v.trim()) : []);
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

// A real number, or undefined. Empty text boxes hold "" and must never be saved as a number.
export function num(value) {
  if (value === "" || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

// Rejects when a call takes too long, so a slow network never leaves a spinner on screen.
export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/* ───────────────────────── steps ───────────────────────── */

// "about" (tell us about you, in your own words) comes right after the basics and fills in the later
// steps from what the person wrote (added Dec 20, 2026). First-time setup normally starts as a chat
// (SetupChat.jsx); these steps are the step-by-step way, and how answers are changed from Settings.
export const STEP_KEYS = [
  "veteran", "basic", "about", "goals", "activity", "disabilities", "limitations", "risk", "abilities", "equipment",
];

// Which steps each edit link from Settings shows.
export const EDIT_STEP_KEYS = {
  all: STEP_KEYS.filter((key) => key !== "about"),
  goals: ["goals"],
  health: ["disabilities", "limitations", "risk", "abilities"],
};

// Reads ?edit=all | goals | health from the address. Returns null when there is no edit request.
export function readEditMode(search) {
  const value = new URLSearchParams(search || "").get("edit");
  if (value === null) return null;
  return EDIT_STEP_KEYS[value] ? value : "all";
}

/* ───────────────────────── body map zones ───────────────────────── */

const FRONT_W = 151.92;
const FRONT_H = 352.32;
const F = (tx, ty, w, h, s = 0.24) => [((tx + (w * s) / 2) / FRONT_W) * 100, ((ty + (h * s) / 2) / FRONT_H) * 100];

// Width of the body picture divided by its height.
export const BODY_PICTURE_RATIO = FRONT_W / FRONT_H;

// `front` / `back` are the dot positions (percent of the picture) on that view,
// or null when the zone does not show on that view.
export const ZONES = [
  { id: "head",           label: "Head / Neck",            front: [50, 8],   back: [50, 8]   },
  { id: "neck",           label: "Neck / Upper Back",      front: [50, 16],  back: [50, 16]  },
  { id: "left_shoulder",  label: "Left Shoulder",          front: [72, 22],  back: [28, 22]  },
  { id: "right_shoulder", label: "Right Shoulder",         front: [28, 22],  back: [72, 22]  },
  { id: "chest",          label: "Chest",                  front: [50, 26],  back: null      },
  { id: "upper_back",     label: "Upper Back",             front: null,      back: [50, 26]  },
  { id: "abdomen",        label: "Abdomen",                front: F(45.36, 113.04, 257, 127), back: null },
  { id: "lower_back",     label: "Lower Back",             front: null,      back: [50, 38]  },
  { id: "left_arm",       label: "Left Arm",               front: [83, 30],  back: [17, 30]  },
  { id: "right_arm",      label: "Right Arm",              front: [17, 30],  back: [83, 30]  },
  { id: "left_forearm",   label: "Left Forearm / Elbow",   front: [86, 41],  back: [14, 41]  },
  { id: "right_forearm",  label: "Right Forearm / Elbow",  front: [14, 41],  back: [86, 41]  },
  { id: "left_wrist",     label: "Left Wrist / Hand",      front: [89, 53],  back: [11, 53]  },
  { id: "right_wrist",    label: "Right Wrist / Hand",     front: [11, 53],  back: [89, 53]  },
  { id: "left_hip",       label: "Left Hip / Glute",       front: F(75.84, 143.28, 148, 148), back: [35, 48] },
  { id: "right_hip",      label: "Right Hip / Glute",      front: F(40.56, 143.28, 148, 146), back: [65, 48] },
  { id: "left_thigh",     label: "Left Thigh",             front: [64, 58],  back: [36, 60]  },
  { id: "right_thigh",    label: "Right Thigh",            front: [36, 58],  back: [64, 60]  },
  { id: "left_knee",      label: "Left Knee",              front: [64, 69],  back: [36, 69]  },
  { id: "right_knee",     label: "Right Knee",             front: [36, 69],  back: [64, 69]  },
  { id: "left_calf",      label: "Left Shin / Calf",       front: F(86.64, 259.92, 103, 204), back: [36, 79]  },
  { id: "right_calf",     label: "Right Shin / Calf",      front: F(40.8, 260.4, 103, 209),   back: [64, 79]  },
  { id: "left_foot",      label: "Left Foot / Ankle",      front: F(87.12, 308.64, 70, 85),   back: [36, 92]  },
  { id: "right_foot",     label: "Right Foot / Ankle",     front: F(48.24, 310.32, 69, 75),   back: [64, 92]  },
];

const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z]));
export const ZONE_IDS = ZONES.map((z) => z.id);

export function zoneLabel(id) {
  return ZONE_BY_ID[id] ? ZONE_BY_ID[id].label : String(id || "").replace(/_/g, " ");
}

// front_marked_zones / back_marked_zones live only in page state. They are always
// worked out from marked_zones with the ZONES table, so resume and edit never lose them.
export function deriveSideZones(marked) {
  const list = Array.isArray(marked) ? marked : [];
  return {
    front_marked_zones: list.filter((id) => ZONE_BY_ID[id] && ZONE_BY_ID[id].front),
    back_marked_zones: list.filter((id) => ZONE_BY_ID[id] && ZONE_BY_ID[id].back),
  };
}

// Marks one zone.
export function markZone(data, id) {
  if (!ZONE_BY_ID[id]) return {};
  const marked = uniq([...(data.marked_zones || []), id]);
  return { marked_zones: marked, ...deriveSideZones(marked), no_body_areas: false };
}

// Un-marks one zone and clears that zone's pain rating and description with it.
export function unmarkZone(data, id) {
  const marked = (data.marked_zones || []).filter((z) => z !== id);
  const pain = { ...(data.pain_areas || {}) };
  delete pain[id];
  const descriptions = { ...(data.zone_descriptions || {}) };
  delete descriptions[id];
  return { marked_zones: marked, ...deriveSideZones(marked), pain_areas: pain, zone_descriptions: descriptions };
}

// "No affected areas": clears every zone, every pain rating and every zone description.
// The free "Additional notes" text is not tied to a zone, so it stays.
export function clearAllZones(data) {
  const descriptions = {};
  const extra = data.zone_descriptions && data.zone_descriptions._extra;
  if (typeof extra === "string" && extra.trim()) descriptions._extra = extra;
  return {
    marked_zones: [],
    front_marked_zones: [],
    back_marked_zones: [],
    pain_areas: {},
    zone_descriptions: descriptions,
  };
}

// The body-map fields exactly as they are saved on the profile:
//   marked_zones:      ["left_knee", ...]            (only ids from ZONES, no repeats)
//   zone_descriptions: { left_knee: "text", _extra: "text" }   (only marked zones, plus _extra)
//   pain_areas:        { left_knee: 0-10 }           (only marked zones)
export function cleanBodyData(data) {
  const src = data || {};
  const marked = [];
  (Array.isArray(src.marked_zones) ? src.marked_zones : []).forEach((id) => {
    if (ZONE_BY_ID[id] && !marked.includes(id)) marked.push(id);
  });
  const noAreas = !!src.no_body_areas && marked.length === 0;

  const descIn = isObj(src.zone_descriptions) ? src.zone_descriptions : {};
  const descriptions = {};
  marked.forEach((id) => {
    if (typeof descIn[id] === "string" && descIn[id].trim()) descriptions[id] = descIn[id].trim();
  });
  if (typeof descIn._extra === "string" && descIn._extra.trim()) descriptions._extra = descIn._extra.trim();

  const painIn = isObj(src.pain_areas) ? src.pain_areas : {};
  const pain = {};
  Object.keys(painIn).forEach((key) => {
    const level = Number(painIn[key]);
    if (!Number.isFinite(level)) return;
    if (ZONE_BY_ID[key]) {
      if (marked.includes(key)) pain[key] = clamp(Math.round(level), 0, 10);
    } else if (!noAreas) {
      // Older profiles named pain areas differently. They are not on this map, so keep them.
      pain[key] = level;
    }
  });

  return { marked_zones: marked, zone_descriptions: descriptions, pain_areas: pain };
}

// The readable summary saved in `body_limitations` (one line for all zones, then the notes).
export function buildBodyLimitations(data) {
  const descriptions = data.zone_descriptions || {};
  const summary = (data.marked_zones || [])
    .filter((z) => (descriptions[z] || "").trim())
    .map((z) => `${z.replace(/_/g, " ")}: ${descriptions[z].trim()}`)
    .join("; ");
  const extra = (descriptions._extra || "").trim();
  return [
    ...(summary ? [summary] : (data.body_limitations || [])),
    ...(extra ? [`Additional notes: ${extra}`] : []),
  ];
}

// Lines in a saved `body_limitations` that did NOT come from the summary above
// (older profiles picked them from a checklist). Only these are kept as a fallback.
function olderBodyLimitations(profile, body) {
  const generated = buildBodyLimitations({ ...body, body_limitations: [] });
  const zoneStarts = ZONE_IDS.map((id) => id.replace(/_/g, " ") + ": ");
  return strings(profile.body_limitations).filter(
    (line) =>
      !generated.includes(line) &&
      !line.startsWith("Additional notes: ") &&
      !zoneStarts.some((start) => line.startsWith(start))
  );
}

/* ───────────────────────── abilities ───────────────────────── */

const STANDING_IDS = ABILITIES_CHECKLIST_GRADED.map((q) => q.id);
const SEATED_IDS = ABILITIES_CHECKLIST_GRADED_SEATED.map((q) => q.id);
const NOT_STANDING_LEVELS = ["Bedridden", "Mostly seated", "Wheelchair user"];
// Conditions that mean the person does not stand to exercise. A diagnosis alone
// (stroke, MS, Parkinson's and so on) does not: many people with those stand and walk.
const NOT_STANDING_CONDITIONS = [
  "uses a wheelchair", "wheelchair user", "paralysis of the legs", "paralysis of the arms and legs",
  "leg amputation (both legs)", "cannot stand", "bedridden",
];

// True when the person gets the seated question set and seated workouts.
export function isNonAmbulatory(data) {
  const d = data || {};
  if (NOT_STANDING_LEVELS.includes(d.activity_level)) return true;
  if (d.fitness_mode === "Wheelchair") return true;
  const conditions = strings(d.disabilities).map((c) => c.toLowerCase().trim());
  if (conditions.some((c) => c === "paralysis" || NOT_STANDING_CONDITIONS.some((s) => c.includes(s)))) return true;
  const limitations = strings(d.body_limitations).join(" ").toLowerCase();
  if (limitations.includes("cannot stand") || limitations.includes("wheelchair") || limitations.includes("paralyz")) return true;
  return false;
}

export function activeAbilityChecklist(data) {
  return isNonAmbulatory(data) ? ABILITIES_CHECKLIST_GRADED_SEATED : ABILITIES_CHECKLIST_GRADED;
}

// Keeps only the answers that belong to the question set the person is on now.
// Answers from the other set are dropped (old seated answers would later mark an
// active person as unable to stand). An answer that is not one of the question's
// own option strings is dropped too. Keys that belong to neither set are kept.
export function cleanAbilitiesForSet(abilities, nonAmbulatory) {
  const drop = nonAmbulatory ? STANDING_IDS : SEATED_IDS;
  const checklist = nonAmbulatory ? ABILITIES_CHECKLIST_GRADED_SEATED : ABILITIES_CHECKLIST_GRADED;
  const out = {};
  Object.entries(isObj(abilities) ? abilities : {}).forEach(([key, value]) => {
    if (drop.includes(key)) return;
    const question = checklist.find((q) => q.id === key);
    if (question && !question.options.includes(value)) return;
    out[key] = value;
  });
  return out;
}

// True when the "how much do your conditions affect you" question is shown.
export function hasConditions(data) {
  const d = data || {};
  return (
    (d.disabilities || []).length > 0 ||
    (d.body_limitations || []).length > 0 ||
    Object.keys(d.pain_areas || {}).length > 0 ||
    (d.marked_zones || []).length > 0
  );
}

/* ───────────────────────── equipment ───────────────────────── */

const EQUIPMENT_IDS = EQUIPMENT_OPTIONS.map((e) => e.id);

// Only ids from EQUIPMENT_OPTIONS. "none" never sits beside real equipment.
export function normalizeEquipment(list) {
  const ids = uniq((Array.isArray(list) ? list : []).filter((id) => EQUIPMENT_IDS.includes(id)));
  const real = ids.filter((id) => id !== "none");
  return real.length ? real : ids;
}

// Choosing "none" clears the rest; choosing anything else clears "none".
export function toggleEquipment(list, id) {
  if (!EQUIPMENT_IDS.includes(id)) return normalizeEquipment(list);
  const current = normalizeEquipment(list);
  if (id === "none") return current.includes("none") ? [] : ["none"];
  const real = current.filter((e) => e !== "none");
  return real.includes(id) ? real.filter((e) => e !== id) : [...real, id];
}

/* ───────────────────────── risk factors ───────────────────────── */

// risk_factor_details is always an object keyed by risk factor:
//   { "Heart condition": { severity: "", note: "" } }
// with one entry for each selected factor and none for the others.
export function normalizeRiskDetails(details, factors) {
  const src = isObj(details) ? details : {};
  const out = {};
  strings(factors).forEach((factor) => {
    const entry = isObj(src[factor]) ? src[factor] : {};
    out[factor] = {
      severity: typeof entry.severity === "string" ? entry.severity : "",
      note: typeof entry.note === "string" ? entry.note : "",
    };
  });
  return out;
}

/* ───────────────────────── reading what the person wrote (one AI call) ───────────────────────── */

// Everything the person wrote about their body and health, as one text.
export function buildDetectionText(data) {
  const d = data || {};
  const parts = [];
  const descriptions = d.zone_descriptions || {};
  (d.marked_zones || []).forEach((zone) => {
    const text = (descriptions[zone] || "").trim();
    if (text) parts.push(zone.replace(/_/g, " ") + ": " + text);
  });
  const extra = (descriptions._extra || "").trim();
  if (extra) parts.push("Additional notes: " + extra);
  const other = (d.risk_factor_other || "").trim();
  if (other) parts.push("Other health notes: " + other);
  return parts.join("; ");
}

// The payload for the one `openaiChat` call that returns risk factors AND conditions.
export function buildDetectionRequest(text) {
  const prompt =
    "You are a medical intake assistant for a fitness app. A person described their pain, injuries and health conditions. " +
    "Read the description and return three things. " +
    "1) risk_factors: the items from this list that the description CLEARLY says or implies. Use the EXACT text from the list: " +
    JSON.stringify(RISK_FACTORS) + ". " +
    "2) conditions: the items from this second list that the person CLEARLY has. Use the EXACT text from the list and never add anything that is not in it: " +
    JSON.stringify(CONDITION_LABELS) + ". " +
    "3) other_notes: if the person mentions something that matters for exercise safety and is in neither list, describe it in a few plain words. Otherwise use an empty string. " +
    "Rules: do not guess. Leave an item out unless the description clearly supports it. If nothing fits, return empty arrays and an empty string. " +
    "Return JSON { risk_factors: [strings], conditions: [strings], other_notes: string }. " +
    "The person's description: " + text;
  const response_json_schema = {
    type: "object",
    properties: {
      risk_factors: { type: "array", items: { type: "string" } },
      conditions: { type: "array", items: { type: "string" } },
      other_notes: { type: "string" },
    },
    required: ["risk_factors", "conditions"],
  };
  return { prompt, response_json_schema };
}

// Turns the AI answer into form updates.
// - conditions: only exact labels from CONDITION_LABELS, merged into `disabilities` with the
//   ones the person already has. Labels this function added on an earlier run are replaced,
//   so a changed description does not leave old guesses behind.
// - risk factors (only when options.applyRiskFactors): added to the ones already picked, never removed.
export function applyDetection(parsed, data, options = {}) {
  const updates = {};
  if (!isObj(parsed)) return updates;
  const d = data || {};

  if (Array.isArray(parsed.conditions)) {
    const found = uniq(parsed.conditions.filter((c) => CONDITION_LABELS.includes(c)));
    const addedBefore = strings(d.detected_conditions);
    const own = strings(d.disabilities).filter((c) => !addedBefore.includes(c));
    updates.disabilities = uniq([...own, ...found]);
    updates.detected_conditions = found.filter((c) => !own.includes(c));
  }

  if (options.applyRiskFactors && Array.isArray(parsed.risk_factors)) {
    const found = parsed.risk_factors.filter((r) => RISK_FACTORS.includes(r));
    const current = strings(d.risk_factors);
    const merged = uniq([...current, ...found]);
    if (merged.length !== current.length) {
      updates.risk_factors = merged;
      updates.risk_factor_details = normalizeRiskDetails(d.risk_factor_details, merged);
      updates.no_risk_factors = false;
    }
    const note = typeof parsed.other_notes === "string" ? parsed.other_notes.trim() : "";
    if (note && !(d.risk_factor_other || "").trim()) {
      updates.risk_factor_other = note;
      updates.no_risk_factors = false;
    }
  }
  return updates;
}

/* ───────────────────────── profile <-> form ───────────────────────── */

const SEX_VALUES = ["Male", "Female", "Non-binary", "Prefer not to say"];
// Older profiles can still hold "Wheelchair user"; it is accepted when saved and shown as the
// merged "Seated or wheelchair" choice (see constants.js).
const ACTIVITY_VALUES = ALL_ACTIVITY_VALUES;

// One side of the body affected: { left: { arm, leg }, right: { arm, leg } }, each one of
// SIDE_LEVELS. Anything else is dropped. An empty object means no side was named.
export const SIDE_LEVELS = ["none", "mild", "moderate", "severe"];
export function cleanSideSeverity(value) {
  const out = {};
  if (!isObj(value)) return out;
  ["left", "right"].forEach((side) => {
    const src = isObj(value[side]) ? value[side] : null;
    if (!src) return;
    const limb = {};
    ["arm", "leg"].forEach((part) => { if (SIDE_LEVELS.includes(src[part])) limb[part] = src[part]; });
    if (Object.keys(limb).length) out[side] = limb;
  });
  return out;
}

// Loads a saved profile (finished or half-finished) into the form state.
export function profileToForm(profile) {
  const p = profile || {};
  const done = p.onboarding_completed === true;
  const reached = (key) => done || (Number(p.onboarding_step) || 0) > STEP_KEYS.indexOf(key);

  const body = cleanBodyData({
    marked_zones: p.marked_zones,
    zone_descriptions: p.zone_descriptions,
    pain_areas: p.pain_areas,
  });

  const riskFactors = uniq(strings(p.risk_factors));
  let other = typeof p.risk_factor_other === "string" ? p.risk_factor_other : "";
  let details = p.risk_factor_details;
  if (typeof details === "string") {
    // Voice onboarding used to save this as plain text. Move the text to the notes box.
    const text = details.trim();
    if (text && !other.includes(text)) other = other.trim() ? other.trim() + " " + text : text;
    details = {};
  }

  const inches = num(p.height_inches);
  const name = typeof p.display_name === "string" ? p.display_name : "";

  return {
    // "User" is only the stand-in saved before the name step was reached.
    display_name: !done && name === "User" ? "" : name,
    age: num(p.age),
    sex: SEX_VALUES.includes(p.sex) ? p.sex : undefined,
    height_ft: inches ? Math.floor(inches / 12) : undefined,
    height_in: inches ? Math.round(inches % 12) : undefined,
    weight_lbs: num(p.weight_lbs),
    goals: strings(p.goals),
    // An older "Wheelchair user" becomes the merged seated choice, and the wheelchair is kept as equipment.
    activity_level: p.activity_level === "Wheelchair user" ? "Mostly seated" : ACTIVITY_VALUES.includes(p.activity_level) ? p.activity_level : undefined,
    disabilities: uniq(strings(p.disabilities)),
    body_limitations: olderBodyLimitations(p, body),
    ...body,
    ...deriveSideZones(body.marked_zones),
    no_body_areas: body.marked_zones.length === 0 && reached("disabilities"),
    current_abilities: isObj(p.current_abilities) ? { ...p.current_abilities } : {},
    risk_factors: riskFactors,
    risk_factor_details: normalizeRiskDetails(details, riskFactors),
    risk_factor_other: other,
    no_risk_factors: riskFactors.length === 0 && !other.trim() && reached("risk"),
    needs_clearance: typeof p.needs_clearance === "boolean" ? p.needs_clearance : undefined,
    is_veteran: typeof p.is_veteran === "boolean" && (p.is_veteran || reached("veteran")) ? p.is_veteran : undefined,
    veteran_details: isObj(p.veteran_details) ? p.veteran_details : {},
    fitness_mode: p.fitness_mode,
    equipment: normalizeEquipment(p.activity_level === "Wheelchair user" ? [...strings(p.equipment), "wheelchair"] : p.equipment),
    self_reported_fitness: p.self_reported_fitness || undefined,
    condition_severity: p.condition_severity || undefined,
    about_me: typeof p.about_me === "string" ? p.about_me : "",
    side_severity: cleanSideSeverity(p.side_severity),
    side_plan: cleanSidePlan(p.side_plan) || undefined,
    side_moves: cleanSideMoves(p.side_moves),
    in_pt: typeof p.in_pt === "boolean" ? p.in_pt : undefined,
    stand_to_transfer: typeof p.stand_to_transfer === "boolean" ? p.stand_to_transfer : undefined,
    side_tight: cleanSideTight(p.side_tight),
  };
}

export function computeFitnessMode(data) {
  const limitations = data.body_limitations || [];
  const seated = data.activity_level === "Mostly seated";
  const hasWheelchair = Array.isArray(data.equipment) && data.equipment.includes("wheelchair");
  if (data.activity_level === "Wheelchair user" || limitations.includes("Uses wheelchair") || (seated && hasWheelchair)) return "Wheelchair";
  if (data.activity_level === "Mostly seated" || limitations.includes("Cannot stand at all")) return "Chair";
  return "Standard";
}

// Every answer field, cleaned, in the shape the profile stores it.
function profileFields(data) {
  const d = data || {};
  const body = cleanBodyData(d);
  const risk = uniq(strings(d.risk_factors));
  const heightInches = (num(d.height_ft) || 0) * 12 + (num(d.height_in) || 0);
  const fields = {
    display_name: (d.display_name || "").trim() || "User",
    age: num(d.age),
    sex: SEX_VALUES.includes(d.sex) ? d.sex : undefined,
    height_inches: heightInches || undefined,
    weight_lbs: num(d.weight_lbs),
    goals: strings(d.goals),
    activity_level: ACTIVITY_VALUES.includes(d.activity_level) ? d.activity_level : undefined,
    disabilities: uniq(strings(d.disabilities)),
    body_limitations: buildBodyLimitations({ ...d, ...body }),
    marked_zones: body.marked_zones,
    zone_descriptions: body.zone_descriptions,
    pain_areas: body.pain_areas,
    current_abilities: cleanAbilitiesForSet(d.current_abilities, isNonAmbulatory(d)),
    risk_factors: risk,
    risk_factor_details: normalizeRiskDetails(d.risk_factor_details, risk),
    risk_factor_other: (d.risk_factor_other || "").trim(),
    is_veteran: d.is_veteran === true,
    veteran_details: isObj(d.veteran_details) ? d.veteran_details : {},
    equipment: normalizeEquipment(d.equipment),
    self_reported_fitness: d.self_reported_fitness || undefined,
    condition_severity: d.condition_severity || undefined,
    side_severity: cleanSideSeverity(d.side_severity),
  };
  // The person's own description is only written when there is one, so an edit that never
  // showed it can never wipe it.
  if (typeof d.about_me === "string" && d.about_me.trim()) fields.about_me = d.about_me.trim().slice(0, 6000);
  if (typeof d.needs_clearance === "boolean") fields.needs_clearance = d.needs_clearance;
  if (typeof d.in_pt === "boolean") fields.in_pt = d.in_pt;
  if (typeof d.stand_to_transfer === "boolean") fields.stand_to_transfer = d.stand_to_transfer;
  if (cleanSideTight(d.side_tight).length) fields.side_tight = cleanSideTight(d.side_tight);
  // Only written once chosen: with nothing chosen the weaker side is worked at its own level.
  if (cleanSidePlan(d.side_plan)) fields.side_plan = cleanSidePlan(d.side_plan);
  if (Object.keys(cleanSideMoves(d.side_moves)).length) fields.side_moves = cleanSideMoves(d.side_moves);
  return fields;
}

// Saved after each step of a first-time onboarding. Never used in edit mode.
export function buildProgressProfile(data, nextStepIndex) {
  return { ...profileFields(data), onboarding_completed: false, onboarding_step: nextStepIndex };
}

// Saved when a first-time onboarding finishes.
export function buildFinalProfile(data) {
  return {
    ...profileFields(data),
    fitness_mode: computeFitnessMode(data),
    onboarding_completed: true,
    onboarding_step: STEP_KEYS.length,
  };
}

const HEALTH_FIELDS = [
  "disabilities", "body_limitations", "marked_zones", "zone_descriptions", "pain_areas", "current_abilities",
  "risk_factors", "risk_factor_details", "risk_factor_other", "needs_clearance",
  "self_reported_fitness", "condition_severity", "side_severity", "side_plan", "side_moves", "side_tight",
];

// Saved from edit mode. Only the fields that edit link covers are written.
// Always keeps onboarding_completed true and never lets the tour start again.
export function buildEditProfile(mode, data, context = {}) {
  const all = profileFields(data);
  let out;
  if (mode === "goals") {
    out = { goals: all.goals };
  } else if (mode === "health") {
    out = {};
    HEALTH_FIELDS.forEach((key) => {
      if (all[key] !== undefined) out[key] = all[key];
    });
  } else {
    out = { ...all };
    // The fitness mode can also be set by hand in Settings. Only work it out again
    // when the activity level changed or no mode was saved yet.
    if (context.activityChanged || !context.savedFitnessMode) out.fitness_mode = computeFitnessMode(data);
  }
  // The doctor question was just changed to "Yes". An older "My doctor says I can exercise"
  // belonged to the earlier answer, so Home asks again before it offers workouts.
  if (out.needs_clearance === true && context.savedNeedsClearance !== true) out.clearance_ack_date = null;
  return { ...out, onboarding_completed: true, onboarding_tour_completed: true };
}

/* ───────────────────────── what is still missing on a step ───────────────────────── */

// Returns "" when the step is complete, or one plain sentence that says what to do next.
export function stepProblem(key, data) {
  const d = data || {};
  switch (key) {
    case "veteran":
      return typeof d.is_veteran === "boolean" ? "" : "Choose Yes or No to continue.";
    case "basic":
      if (!(d.display_name || "").trim()) return "Type your name to continue.";
      if (!num(d.age)) return "Type your age to continue.";
      return "";
    case "goals":
      return (d.goals || []).length > 0 ? "" : "Pick at least one goal to continue.";
    case "activity":
      return d.activity_level ? "" : "Pick the choice that fits you best to continue.";
    case "disabilities":
      return (d.marked_zones || []).length > 0 || d.no_body_areas
        ? ""
        : "Mark at least one area, or choose “No affected areas”, to continue.";
    case "risk":
      if (typeof d.needs_clearance !== "boolean") return "Answer the doctor question with Yes or No to continue.";
      if ((d.risk_factors || []).length > 0 || d.no_risk_factors || (d.risk_factor_other || "").trim()) return "";
      return "Pick the ones that apply to you, or choose “None of these apply”, to continue.";
    case "abilities": {
      if (!d.self_reported_fitness) return "Choose how you would describe your fitness to continue.";
      if (hasConditions(d) && !d.condition_severity) {
        return "Choose how much your conditions or pain affect your day to continue.";
      }
      const abilities = d.current_abilities || {};
      const open = activeAbilityChecklist(d).find((q) => !q.options.includes(abilities[q.id]));
      return open ? "Answer this question to continue: " + open.question : "";
    }
    case "equipment":
      return normalizeEquipment(d.equipment).length > 0
        ? ""
        : "Pick the equipment you have, or choose “No equipment”, to continue.";
    default:
      return "";
  }
}

/* ───────────────────────── draft kept on the device ───────────────────────── */

// Answers are also kept on the device while onboarding is open, so nothing typed is
// lost when the network fails or the app closes. The draft is tied to the signed-in user.
const DRAFT_PREFIX = "fitability_onboarding_draft_";

export function readDraft(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + userId);
    const draft = raw ? JSON.parse(raw) : null;
    return isObj(draft) && isObj(draft.data) ? draft : null;
  } catch {
    return null;
  }
}

export function writeDraft(userId, draft) {
  if (!userId) return false;
  try {
    localStorage.setItem(DRAFT_PREFIX + userId, JSON.stringify({ ...draft, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(userId) {
  if (!userId) return;
  try {
    localStorage.removeItem(DRAFT_PREFIX + userId);
  } catch {
    // Storage is not available. There is nothing to clear.
  }
}
