// "Tell us about you": one open question, asked right after the basics in both the
// typing and the voice setup. One AI call reads the answer and fills in every later
// question it clearly answers. Voice setup then asks only what is still missing; the
// typing setup shows the later steps already filled in, ready to check.
//
// No React in this file. Everything is turned into exactly the same values the tap
// flow saves (zone ids, goal and option strings, equipment ids).
import { SIDE_PLAN_LABELS, cleanSideTight, tightInWords, cleanSideMoves, cleanSidePlan, movePartsFor, movesInWords, mayRegainStanding, planFromProfile, planFromText, sidePlanOf, weakerLimbs } from "@/lib/sidePlan";
import {
  ABILITIES_CHECKLIST_GRADED,
  ABILITIES_CHECKLIST_GRADED_SEATED,
  ACTIVITY_LEVELS,
  EQUIPMENT_OPTIONS,
  GOALS,
  RISK_FACTORS,
} from "@/lib/constants";
import { ZONE_IDS, deriveSideZones, normalizeEquipment, normalizeRiskDetails } from "@/components/onboarding/onboardingData";
import { FITNESS_OPTIONS, SEVERITY_OPTIONS } from "@/components/onboarding/StepAbilities";
import { onePainNumber, pounds, DOCTOR_UNSURE, DONT_KNOW, LOWEST_STANDING, LOWEST_WITH_AID, bareYes, mobilityFromWords, notAnAnswer, questionsToLeaveOut, readSeatAnswer, recentSurgery, toldToExercise } from "@/components/onboarding/ownWords";

export const ABOUT_TITLE = "Tell us about you, in your own words";
export const ABOUT_PROMPT =
  "FitAbility is workouts for all abilities, so start with what you can do. What do you want to get out of exercise, and what can your body do right now? " +
  "For example: how you get around, what you can do, any exercise equipment you have, and anything to work around, like pain, an injury or a condition.";
export const ABOUT_PLACEHOLDER =
  "For example: I want to get stronger and have less back pain. My left knee aches on stairs, about a 5 out of 10. I use a cane outside, and I have light dumbbells.";
export const ABOUT_VOICE_QUESTION =
  "Now tell me about yourself in your own words. What do you want to get out of exercise, and what can your body do right now? " +
  "For example: how you get around, what you can do, any exercise equipment you have, and anything to work around, like pain, an injury or a condition. " +
  "Take your time. After this, I will only ask about what you leave out.";

const ACTIVITY_VALUES = ACTIVITY_LEVELS.map((l) => l.value);
const ALL_ABILITY_QUESTIONS = [...ABILITIES_CHECKLIST_GRADED, ...ABILITIES_CHECKLIST_GRADED_SEATED];
const SIDE_PARTS = ["shoulder", "arm", "forearm", "wrist", "hip", "thigh", "knee", "calf", "foot"];
const PAIN_WORDS = /\b(pain|painful|hurts?|hurting|aches?|aching|sore|soreness|sharp|throb\w*|burn\w*|tender|stabbing|shooting)\b/i;

const uniq = (list) => Array.from(new Set(list));

// Two notes say the same thing when nearly all their words match, ignoring who says it
// ("I", "she", "they") and simple endings ("wants" and "want").
const NOTE_FILLER = new Set(["i", "im", "he", "she", "they", "we", "you", "the", "a", "an", "to", "and", "my", "their", "his", "her"]);
function noteWords(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter((w) => w && !NOTE_FILLER.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}
function sameNote(a, b) {
  const x = new Set(noteWords(a));
  const y = new Set(noteWords(b));
  if (!x.size || !y.size) return false;
  // "can lift my arms" and "can't lift my arms" are never the same note.
  const negated = (s) => ["not", "t", "no", "never", "cant", "dont", "cannot", "wont"].some((w) => s.has(w));
  if (negated(x) !== negated(y)) return false;
  // "left knee" and "right knee" are never the same note either.
  if (["left", "right", "both"].some((w) => x.has(w) !== y.has(w))) return false;
  let shared = 0;
  y.forEach((w) => { if (x.has(w)) shared += 1; });
  // Measured against the longer note, so a note with more detail is never dropped.
  return shared / Math.max(x.size, y.size) >= 0.8;
}
const str = (v) => (typeof v === "string" ? v.trim() : "");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** The openaiChat request that reads the answer. */
export function buildAboutRequest(text) {
  const abilities = ALL_ABILITY_QUESTIONS.map(({ id, question, options }) => ({ id, question, options }));
  const prompt =
    "You are setting up a fitness app for a person who may have a disability or a health condition. They described themselves in their own words. " +
    "Fill in ONLY what their words clearly say. Leave everything they did not say empty. Never guess.\n" +
    "Fields:\n" +
    "- goals: every goal from this list that fits what they want, using the EXACT text: " + JSON.stringify(GOALS) + ". " +
    "If they say what they want in other words (for example \"get my right side moving\"), choose the closest goals.\n" +
    "- activity_level: one of " + JSON.stringify(ACTIVITY_VALUES) + ", or an empty string. " +
    "'Bedridden' = in bed most of the day. 'Mostly seated' = cannot exercise standing up, so exercises sitting in a chair or a wheelchair. " +
    "Leave it empty unless their words clearly say which one fits.\n" +
    "- marked_zones: body zone ids from this list: " + ZONE_IDS.join(", ") + ". Map every body part they mention to the closest zone ids. " +
    "If they say left or right, use only that side. \"My right side\" or \"the right side of my body\" means every right zone: " +
    SIDE_PARTS.map((p) => "right_" + p).join(", ") + " (the same for left). " +
    "If they give no side for a part that has a left and a right zone, include both.\n" +
    "- zone_descriptions: { zoneId: what they said about that zone, in their own words }.\n" +
    "- pain_zones: the zone ids where they describe pain, aching or soreness. Not zones that are only weak, numb, stiff or hard to move.\n" +
    "- pain_levels: { zoneId: number from 0 to 10 } only for zones where they gave a number.\n" +
    "- notes: other things that matter for exercise and do not belong to one zone, as short plain strings in their words " +
    "(for example \"had a stroke\", \"low vision\", \"gets dizzy\").\n" +
    "- risk_factors: EXACT strings from this list that they say they have: " + JSON.stringify(RISK_FACTORS) + ".\n" +
    "- self_reported_fitness: one of " + JSON.stringify(FITNESS_OPTIONS) + " only if they say how fit they are, else an empty string.\n" +
    "- condition_severity: one of " + JSON.stringify(SEVERITY_OPTIONS) + " only if they say how much their conditions affect their daily life, else an empty string.\n" +
    "- abilities: { questionId: EXACT option } only for questions their words clearly answer. You may choose the lowest option of a question " +
    "when they clearly say they cannot do that movement at all. Never choose a higher option from a guess. Questions: " + JSON.stringify(abilities) + ".\n" +
    "- equipment: ids from this list for equipment they say they have: " +
    JSON.stringify(EQUIPMENT_OPTIONS.map(({ id, label }) => ({ id, label }))) +
    ". Use [\"none\"] if they say they have no equipment. Use [] if they did not say.\n" +
    "- summary: one short sentence that repeats what they said about their health and body, speaking to them as \"you\" " +
    "(for example \"you had a stroke, and your right side does not move well\"). Use an empty string if they said nothing about their health or body.\n" +
    "- said_nothing_wrong: true only if they clearly say they have no pain, injuries or health conditions.\n" +
    "Return JSON with exactly these keys. They said: " + text;
  const schema = {
    type: "object",
    properties: {
      goals: { type: "array", items: { type: "string" } },
      activity_level: { type: "string" },
      marked_zones: { type: "array", items: { type: "string" } },
      zone_descriptions: { type: "object" },
      pain_zones: { type: "array", items: { type: "string" } },
      pain_levels: { type: "object" },
      notes: { type: "array", items: { type: "string" } },
      risk_factors: { type: "array", items: { type: "string" } },
      self_reported_fitness: { type: "string" },
      condition_severity: { type: "string" },
      abilities: { type: "object" },
      equipment: { type: "array", items: { type: "string" } },
      summary: { type: "string" },
      said_nothing_wrong: { type: "boolean" },
    },
    required: ["goals", "marked_zones", "summary"],
  };
  return { prompt, response_json_schema: schema };
}

/** Checks and cleans the AI's answer. Answers undefined when nothing usable came back. */
export function readAboutAnswer(res) {
  if (!isObj(res)) return undefined;
  const goals = uniq((Array.isArray(res.goals) ? res.goals : []).filter((g) => GOALS.includes(g)));
  const activity = ACTIVITY_VALUES.includes(res.activity_level) ? res.activity_level : "";
  const zones = ZONE_IDS.filter((id) => (Array.isArray(res.marked_zones) ? res.marked_zones : []).includes(id));
  const descIn = isObj(res.zone_descriptions) ? res.zone_descriptions : {};
  const descriptions = {};
  zones.forEach((id) => { if (str(descIn[id])) descriptions[id] = str(descIn[id]).slice(0, 500); });
  // Pain is read for any area, not only areas named again in this message: an answer like
  // "left knee 3, hands 4" to the pain question names no new area, and its numbers must count.
  const painZones = ZONE_IDS.filter((id) => (Array.isArray(res.pain_zones) ? res.pain_zones : []).includes(id));
  const levelsIn = isObj(res.pain_levels) ? res.pain_levels : {};
  const painLevels = {};
  ZONE_IDS.forEach((id) => {
    const n = Math.round(Number(levelsIn[id]));
    if (levelsIn[id] !== undefined && levelsIn[id] !== null && Number.isFinite(n) && n >= 0 && n <= 10) painLevels[id] = n;
  });
  // A zone with a pain number is a pain zone, whatever else was said.
  Object.keys(painLevels).forEach((id) => { if (!painZones.includes(id)) painZones.push(id); });
  const notes = uniq((Array.isArray(res.notes) ? res.notes : []).map(str).filter(Boolean)).slice(0, 12);
  const risks = uniq((Array.isArray(res.risk_factors) ? res.risk_factors : []).filter((r) => RISK_FACTORS.includes(r)));
  const fitness = FITNESS_OPTIONS.includes(res.self_reported_fitness) ? res.self_reported_fitness : "";
  const severity = SEVERITY_OPTIONS.includes(res.condition_severity) ? res.condition_severity : "";
  const abilitiesIn = isObj(res.abilities) ? res.abilities : {};
  const abilities = {};
  ALL_ABILITY_QUESTIONS.forEach((q) => { if (q.options.includes(abilitiesIn[q.id])) abilities[q.id] = abilitiesIn[q.id]; });
  const equipment = normalizeEquipment(res.equipment);
  const summary = str(res.summary).replace(/[.!\s]+$/, "").slice(0, 300);
  const nothingWrong = res.said_nothing_wrong === true && !zones.length && !notes.length;
  const value = { goals, activity, zones, descriptions, painZones, painLevels, notes, risks, fitness, severity, abilities, equipment, summary, nothingWrong };
  return hasAnything(value) ? value : undefined;
}

function hasAnything(v) {
  return !!(
    v.goals.length || v.activity || v.zones.length || v.notes.length || v.risks.length || v.fitness ||
    v.severity || Object.keys(v.abilities).length || v.equipment.length || v.nothingWrong ||
    Object.keys(v.painLevels).length || v.painZones.length
  );
}

/**
 * Word rules for when the AI call fails. They find less, so nothing is lost: what was
 * said is kept as a note, where the app's own word rules still read it.
 */
export function aboutFallback(text, { matchZones, matchGoals, matchEquipment }) {
  const said = str(text);
  if (!said) return undefined;
  const zones = matchZones(said);
  const descriptions = {};
  zones.forEach((id) => { descriptions[id] = said.slice(0, 500); });
  const value = {
    goals: matchGoals(said),
    activity: "",
    zones,
    descriptions,
    painZones: PAIN_WORDS.test(said) ? zones.slice() : [],
    painLevels: {},
    notes: zones.length ? [] : [said.slice(0, 500)],
    risks: [],
    fitness: "",
    severity: "",
    abilities: {},
    equipment: matchEquipment(said),
    summary: "",
    nothingWrong: false,
  };
  return hasAnything(value) ? value : undefined;
}

/** The zones still waiting for a pain number: pain was described there, and no number was given. */
export function zonesNeedingPain(data) {
  const d = data || {};
  const marked = (d.marked_zones || []).filter((id) => ZONE_IDS.includes(id));
  const pain = isObj(d.pain_areas) ? d.pain_areas : {};
  const known = d._about && Array.isArray(d._about.painZones) ? d._about.painZones : null;
  const descriptions = isObj(d.zone_descriptions) ? d.zone_descriptions : {};
  return marked.filter((id) => {
    if (pain[id] !== undefined && pain[id] !== null && pain[id] !== "") return false;
    // What the AI said is a pain zone; without it (word rules, older answers), the words decide.
    if (known) return known.includes(id);
    return PAIN_WORDS.test(String(descriptions[id] || ""));
  });
}

/**
 * The form updates for an answer. Everything is added to what is already there, so
 * nothing typed earlier is lost. `_about` (kept on the device only, never saved to the
 * profile) records which questions were answered, so voice setup can leave them out
 * and the typing setup can say which steps were filled in.
 */
export function applyAbout(value, cur) {
  const c = cur || {};
  const updates = {};
  const known = new Set(c._about && Array.isArray(c._about.known) ? c._about.known : []);
  const steps = new Set(c._about && Array.isArray(c._about.steps) ? c._about.steps : []);
  let painZones = c._about && Array.isArray(c._about.painZones) ? c._about.painZones.slice() : [];

  if (value.goals.length) {
    updates.goals = uniq([...(Array.isArray(c.goals) ? c.goals : []), ...value.goals]);
    known.add("goals");
    steps.add("goals");
  }
  // "I'm in a wheelchair" is never filed as walking. If they can also walk a little, it is asked.
  const mobility = value.saidText ? mobilityFromWords(value.saidText) : "";
  const standing = value.activity && value.activity !== "Bedridden" && value.activity !== "Mostly seated";
  const activity = standing && mobility === "seated" ? "Mostly seated" : standing && mobility === "mixed" ? "" : value.activity;
  if (activity) {
    updates.activity_level = activity;
    known.add("activity");
    steps.add("activity");
  }

  const bodySaid = value.zones.length || value.notes.length || value.nothingWrong;
  if (bodySaid) {
    const zones = uniq([...(Array.isArray(c.marked_zones) ? c.marked_zones : []).filter((id) => ZONE_IDS.includes(id)), ...value.zones]);
    const descriptions = { ...(isObj(c.zone_descriptions) ? c.zone_descriptions : {}) };
    Object.entries(value.descriptions).forEach(([id, text]) => { descriptions[id] = text; });
    if (value.notes.length) {
      const before = str(descriptions._extra);
      // Skip a note that says the same thing as one already kept, even in slightly different
      // words ("wants to work out at home" and "want to work out at home").
      const kept = before.split(";").map((s) => s.trim()).filter(Boolean);
      const add = [];
      value.notes.forEach((n) => {
        if (![...kept, ...add].some((k) => sameNote(k, n))) add.push(n);
      });
      if (add.length) descriptions._extra = [before, ...add].filter(Boolean).join("; ");
    }
    updates.marked_zones = zones;
    Object.assign(updates, deriveSideZones(zones));
    updates.zone_descriptions = descriptions;
    updates.pain_areas = { ...(isObj(c.pain_areas) ? c.pain_areas : {}), ...value.painLevels };
    updates.no_body_areas = zones.length === 0 && !descriptions._extra;
    painZones = uniq([...painZones, ...value.painZones]);
    known.add("body");
    steps.add("disabilities");
    if (zones.length) steps.add("limitations");
  } else if (Object.keys(value.painLevels).length || value.painZones.length) {
    // Only pain numbers this time (the answer to "how bad is it?"): keep them, and mark any area
    // they gave a number for that was not marked yet.
    const zones = uniq([...(Array.isArray(c.marked_zones) ? c.marked_zones : []).filter((id) => ZONE_IDS.includes(id)),
      ...Object.keys(value.painLevels), ...value.painZones]);
    updates.marked_zones = zones;
    Object.assign(updates, deriveSideZones(zones));
    updates.pain_areas = { ...(isObj(c.pain_areas) ? c.pain_areas : {}), ...value.painLevels };
    updates.no_body_areas = false;
    painZones = uniq([...painZones, ...value.painZones]);
  }

  if (value.risks.length) {
    const merged = uniq([...(Array.isArray(c.risk_factors) ? c.risk_factors : []), ...value.risks]);
    updates.risk_factors = merged;
    updates.risk_factor_details = normalizeRiskDetails(c.risk_factor_details, merged);
    updates.no_risk_factors = false;
    steps.add("risk");
  }
  if (value.fitness) {
    updates.self_reported_fitness = value.fitness;
    known.add("fitness");
    steps.add("abilities");
  }
  if (value.severity) {
    updates.condition_severity = value.severity;
    known.add("severity");
    steps.add("abilities");
  }
  const abilityIds = Object.keys(value.abilities);
  if (abilityIds.length) {
    updates.current_abilities = { ...(isObj(c.current_abilities) ? c.current_abilities : {}), ...value.abilities };
    abilityIds.forEach((id) => known.add("ability:" + id));
    steps.add("abilities");
  }
  if (value.equipment.length) {
    updates.equipment = value.equipment;
    known.add("equipment");
    steps.add("equipment");
  }

  updates._about = { ...(isObj(c._about) ? c._about : {}), known: Array.from(known), steps: Array.from(steps), painZones };
  return updates;
}

/**
 * Adds what the person said about themselves to their own description (about_me), which the
 * workout AI is given every time. Nothing is added twice. Answers {} when there is nothing to add.
 */
// minWords: short replies to a list question ("No to all of that", "A little. No.") are answers, not
// the person describing themselves, so the chat keeps only longer messages after the open question.
export function addOwnWords(cur, text, minWords = 3) {
  const said = str(text).replace(/\s+/g, " ");
  if (said.split(" ").length < minWords) return {};
  const before = str((cur || {}).about_me);
  if (before.includes(said)) return {};
  return { about_me: (before ? before + "\n" + said : said).slice(-6000) };
}

/** What is read back (voice) or shown (typing) after the answer was understood. */
export function aboutSummary(value, labelFor) {
  const parts = [];
  if (value.summary) parts.push(value.summary);
  else if (value.nothingWrong) parts.push("you have no pain, injuries or health conditions");
  else if (value.zones.length) parts.push("these areas: " + value.zones.map(labelFor).join(", "));
  if (value.goals.length) parts.push("your goals: " + value.goals.join(", "));
  if (value.activity) parts.push("activity: " + value.activity);
  if (value.risks.length) parts.push("also: " + value.risks.join(", "));
  if (value.equipment.length) {
    parts.push(
      value.equipment.includes("none")
        ? "no equipment"
        : "equipment: " + value.equipment.map((id) => (EQUIPMENT_OPTIONS.find((e) => e.id === id) || {}).label || id).join(", ")
    );
  }
  if (!parts.length && value.notes.length) parts.push(value.notes.join(", "));
  return parts.join(". ");
}

/* ───────────────────────── the setup chat ───────────────────────── */

const SIDE_LEVELS = ["none", "mild", "moderate", "severe"];
const SEX_VALUES = ["Male", "Female", "Non-binary", "Prefer not to say"];
const intIn = (v, min, max) => {
  const n = Math.round(Number(v));
  return v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};
const yesNo = (v) => (v === "yes" || v === true ? true : v === "no" || v === false ? false : undefined);

/**
 * Checks one turn's `updates` from the setupChat function. Everything that is not one of
 * the app's own values is dropped. Answers a value for applyChat.
 */
export function readChatUpdates(u) {
  const src = isObj(u) ? u : {};
  // The fields shared with "tell us about you" are read the same way.
  const base = readAboutAnswer({
    goals: src.goals,
    activity_level: src.activity_level,
    marked_zones: src.marked_zones,
    zone_descriptions: src.zone_descriptions,
    pain_zones: src.pain_zones,
    pain_levels: src.pain_levels,
    notes: src.notes,
    risk_factors: src.risk_factors,
    self_reported_fitness: src.self_reported_fitness,
    condition_severity: src.condition_severity,
    abilities: src.abilities,
    equipment: src.equipment,
    summary: "",
    said_nothing_wrong: src.nothing_wrong === true,
  }) || {
    goals: [], activity: "", zones: [], descriptions: {}, painZones: [], painLevels: {}, notes: [], risks: [],
    fitness: "", severity: "", abilities: {}, equipment: [], summary: "", nothingWrong: false,
  };
  const name = str(src.display_name).replace(/[^\p{L}' -]/gu, "").trim().slice(0, 40);
  const sides = {};
  if (isObj(src.side_severity)) {
    ["left", "right"].forEach((side) => {
      const s = isObj(src.side_severity[side]) ? src.side_severity[side] : null;
      if (!s) return;
      const limb = {};
      ["arm", "leg"].forEach((part) => { if (SIDE_LEVELS.includes(s[part])) limb[part] = s[part]; });
      if (Object.keys(limb).length) sides[side] = limb;
    });
  }
  const heightFt = intIn(src.height_ft, 1, 8);
  const unmarkIn = Array.isArray(src.unmarked_zones) ? src.unmarked_zones : [];
  return {
    ...base,
    // Areas marked earlier that their newest words show are fine ("just my lower back").
    unmarked: ZONE_IDS.filter((id) => unmarkIn.includes(id) && !base.zones.includes(id)),
    name: name ? name.charAt(0).toUpperCase() + name.slice(1) : "",
    age: intIn(src.age, 1, 120),
    sex: SEX_VALUES.find((s) => s.toLowerCase() === str(src.sex).toLowerCase()) || "",
    heightFt,
    heightIn: heightFt ? intIn(src.height_in, 0, 11) || 0 : undefined,
    weight: intIn(src.weight_lbs, 30, 1000),
    statsDeclined: src.stats_declined === true,
    veteran: yesNo(src.is_veteran),
    oneSide: src.one_side_affected === true,
    sides,
    sidePlan: cleanSidePlan(src.side_plan),
    sideMoves: cleanSideMoves(src.side_moves),
    inPt: yesNo(src.in_pt),
    standTransfer: yesNo(src.stand_to_transfer),
    sideTight: cleanSideTight(src.side_tight),
    noRisks: src.no_risk_factors === true,
    clearance: yesNo(src.needs_clearance),
  };
}

/** The form updates for one chat turn (added to what is there, like applyAbout). */
export function applyChat(v, cur) {
  const c = cur || {};
  const updates = applyAbout(v, c);
  const about = { ...updates._about };
  const unmarked = Array.isArray(v.unmarked) ? v.unmarked : [];
  if (unmarked.length) {
    // A part with no detail ("my back") is marked in full until they say which part, so a
    // correction has to be able to take the rest back off, or workouts stay too careful.
    const before = Array.isArray(updates.marked_zones) ? updates.marked_zones : (Array.isArray(c.marked_zones) ? c.marked_zones : []);
    const zones = before.filter((id) => ZONE_IDS.includes(id) && !unmarked.includes(id));
    if (zones.length !== before.length) {
      const descriptions = { ...(isObj(updates.zone_descriptions) ? updates.zone_descriptions : (isObj(c.zone_descriptions) ? c.zone_descriptions : {})) };
      const pain = { ...(isObj(updates.pain_areas) ? updates.pain_areas : (isObj(c.pain_areas) ? c.pain_areas : {})) };
      unmarked.forEach((id) => { delete descriptions[id]; delete pain[id]; });
      updates.marked_zones = zones;
      Object.assign(updates, deriveSideZones(zones));
      updates.zone_descriptions = descriptions;
      updates.pain_areas = pain;
      // Taking a guessed area off never means they said nothing is wrong.
      updates.no_body_areas = zones.length === 0 && !descriptions._extra && v.nothingWrong === true;
      about.painZones = (Array.isArray(about.painZones) ? about.painZones : []).filter((id) => !unmarked.includes(id));
    }
  }
  if (v.name) updates.display_name = v.name;
  if (v.age) updates.age = v.age;
  if (v.sex) updates.sex = v.sex;
  if (v.heightFt) { updates.height_ft = v.heightFt; updates.height_in = v.heightIn || 0; }
  if (v.weight) updates.weight_lbs = v.weight;
  if (v.sex || v.heightFt || v.weight || v.statsDeclined) about.statsDone = true;
  if (typeof v.veteran === "boolean") updates.is_veteran = v.veteran;
  if (v.oneSide) about.oneSide = true;
  if (Object.keys(v.sides).length) {
    const prev = isObj(c.side_severity) ? c.side_severity : {};
    const next = { ...prev };
    Object.entries(v.sides).forEach(([side, limb]) => { next[side] = { ...(isObj(prev[side]) ? prev[side] : {}), ...limb }; });
    updates.side_severity = next;
    about.oneSide = true;
  }
  // What to do with the weaker side: work it at its own level, or rest it (src/lib/sidePlan.js).
  if (v.sidePlan) updates.side_plan = v.sidePlan;
  // In physical or occupational therapy: Home then offers "My PT plan" for the therapist's exercises.
  if (typeof v.inPt === "boolean") updates.in_pt = v.inPt;
  // Can stand up to move from the chair to a bed (only ever asked after a stroke or brain injury).
  if (typeof v.standTransfer === "boolean") updates.stand_to_transfer = v.standTransfer;
  // Tight or stiff parts on the weaker side (their newest answer replaces the old one).
  if (v.sideTight.length) updates.side_tight = v.sideTight;
  // What the weaker hand, arm, foot and leg can do right now (added to what is there).
  if (Object.keys(v.sideMoves).length) updates.side_moves = { ...cleanSideMoves(c.side_moves), ...v.sideMoves };
  if (v.noRisks && !v.risks.length && !(c.risk_factors || []).length) {
    updates.no_risk_factors = true;
    updates.risk_factors = [];
  }
  if (typeof v.clearance === "boolean") {
    updates.needs_clearance = v.clearance;
    // Anything on the risk list they did not mention counts as no once the safety question is answered.
    if (!v.risks.length && !(c.risk_factors || []).length) updates.no_risk_factors = true;
  }
  // "No injuries or health problems" answers the whole group: no health-risk list and no doctor
  // question after it (the owner's call, Dec 20, 2026: asking a healthy person about a long list
  // of conditions makes people quit). Anything they did name still counts.
  if (v.nothingWrong && !v.risks.length && !(c.risk_factors || []).length) {
    updates.no_risk_factors = true;
    updates.risk_factors = [];
    if (typeof v.clearance !== "boolean" && typeof c.needs_clearance !== "boolean") updates.needs_clearance = false;
  }
  updates._about = about;
  return updates;
}

// Three or more areas on one side only (\u201cmy right side\u201d) points to one side being affected.
function looksOneSided(d) {
  const zones = Array.isArray(d.marked_zones) ? d.marked_zones : [];
  const left = zones.filter((z) => z.startsWith("left_")).length;
  const right = zones.filter((z) => z.startsWith("right_")).length;
  return (left >= 3 && right === 0) || (right >= 3 && left === 0);
}

const sideNamed = (d) => isObj(d.side_severity) && Object.keys(d.side_severity).length > 0;

/**
 * What the setup chat still needs, most important first. The chat ends when this is empty.
 * `checklist` is the set of "what can you do" questions for this person (standing or seated).
 */
// The "what can you do" questions, safety first (balance, getting up, impact), then strength.
export const ABILITY_TURNS = 2;
const ABILITY_ORDER = [
  "balance", "sit_to_stand", "stairs", "cardio", "pushups", "plank", "lift",
  "seated_trunk", "seated_grip", "seated_endurance", "seated_arm_raise", "seated_lift", "seated_push",
];
export function abilityRank(id) {
  const i = ABILITY_ORDER.indexOf(id);
  return i === -1 ? ABILITY_ORDER.length : i;
}
// True when the message shown to them asked one of the "what can you do" questions.
export const ASKS_ABILITY = /push-?ups?|plank|\bjog|\brun\b|stairs|balance on|stand up from a chair|how much can you (comfortably )?lift|lift and hold|shoulder height|grip|backrest|arm circles|palms together/i;

/**
 * Checks what the AI filled in against the person's own words, after every chat message.
 * words: everything they said so far. text: their newest message. asked: the keys of the question
 * it answers. told: they say they already answered it. Answers the form updates to add.
 */
export function checkOwnWords(d, { words, text, asked = [], told = false }) {
  const data = d || {};
  const about = { ...(isObj(data._about) ? data._about : {}) };
  const out = {};
  const skip = new Set(Array.isArray(about.skip) ? about.skip : []);
  const seated = (level) => level === "Mostly seated" || level === "Bedridden";

  // How they get around. Their words win over the AI's choice.
  // Someone who uses a wheelchair and cannot walk gets seated workouts (src/lib/userTags.js), so they are
  // not asked to choose.
  const cannotWalk = /\b(can't|cannot|can not|unable to|not able to) walk\b(?! (far|farther|further|more|long|very|without|unless|on|for|fast|up|down|well|much|unaided|alone|by))/i.test(words);
  const heard = mobilityFromWords(words);
  const mobility = heard === "mixed" && cannotWalk ? "seated" : heard;
  let level = data.activity_level;
  if (mobility === "seated" && !seated(level)) level = "Mostly seated";
  if (mobility === "mixed" && level !== "Bedridden") {
    if (!about.seatChoice && (asked.includes("seat") || asked.includes("activity"))) {
      about.seatChoice = readSeatAnswer(text) || (!asked.includes("seat") || notAnAnswer(text) ? "" : "seated");
    }
    if (about.seatChoice && told && mobilityFromWords(text) === "seated") about.seatChoice = "seated";
    level = about.seatChoice === "standing" ? "Limited walking" : about.seatChoice === "seated" ? "Mostly seated" : "";
  }
  about.askSeat = mobility === "mixed" && level !== "Bedridden" && !about.seatChoice;
  // "A mix of both" is some standing, never sitting only.
  if (mobility !== "seated" && mobility !== "mixed" && asked.includes("activity") && seated(level) && level !== "Bedridden" &&
    (/\b(both|mix|mixed|some of each)\b/i.test(text) || (/\bstand/i.test(text) && readSeatAnswer(text) === "standing"))) level = "Limited walking";
  // Asked twice how they exercise and still unclear: start gently rather than ask a third time.
  if (!level && !about.askSeat && asked.includes("activity") && (Number((about.askCount || {}).activity) || 0) >= 1 && !notAnAnswer(text)) level = "Limited walking";
  // A doctor said to wait: asked once, and an answer that settles nothing means a gentle start.
  if (!level && !about.askSeat && asked.includes("activity") && data.needs_clearance === true) {
    const how = readSeatAnswer(text);
    level = /\b(in|from) (my |the )?bed\b/i.test(text) ? "Bedridden" : how === "seated" ? "Mostly seated" : "Limited walking";
  }
  if ((level || "") !== (data.activity_level || "")) out.activity_level = level || undefined;
  const lowest = mobility === "aid" ? LOWEST_WITH_AID : mobility === "mixed" || mobility === "seated" ? LOWEST_STANDING : null;
  about.leaveOut = questionsToLeaveOut(words);
  if (lowest && !seated(level)) {
    // Someone with a wheelchair, walker or cane is never asked to balance on one foot or to jog.
    const now = isObj(data.current_abilities) ? data.current_abilities : {};
    const add = Object.fromEntries(Object.entries(lowest).filter(([id]) => now[id] === undefined));
    if (Object.keys(add).length) out.current_abilities = { ...now, ...add };
  }

  if (recentSurgery(words) && !(data.risk_factors || []).includes("Recent surgery (last 6 months)")) {
    out.risk_factors = [...(data.risk_factors || []), "Recent surgery (last 6 months)"];
    out.no_risk_factors = false;
  }
  // The safety question is asked once. A doctor who wants them to exercise answers it before it is
  // asked (the owner's call, Dec 21, 2026). Otherwise any real answer does: what they did not name
  // counts as no. Only a bare "yes" leaves open which one.
  // "I'm not sure what my doctor said": the app reminds them to ask, and setup carries on.
  const doctorUnsure = asked.includes("clearance") && !toldToExercise(words) &&
    (DOCTOR_UNSURE.test(text) || (DONT_KNOW.test(text) && !/\b(no|none|nothing)\b/i.test(text)));
  if (doctorUnsure) {
    out.needs_clearance = true;
  } else if (typeof data.needs_clearance !== "boolean" &&
    (toldToExercise(words) || (asked.includes("clearance") && !notAnAnswer(text) && !bareYes(text)))) {
    out.needs_clearance = false;
    if (!(out.risk_factors || data.risk_factors || []).length) out.no_risk_factors = true;
  }

  // A doctor who said no, or who still has to be asked, stays that way until they say a doctor agreed.
  const clearanceNow = out.needs_clearance === undefined ? data.needs_clearance : out.needs_clearance;
  if (about.doctorFirst && clearanceNow === false && !toldToExercise(text)) out.needs_clearance = true;
  if (clearanceNow === true) about.doctorFirst = true;

  // One number for pain "all over" counts for every area they named.
  if (asked.includes("pain") && onePainNumber(text) !== null) {
    const open = zonesNeedingPain({ ...data, _about: about });
    if (open.length > 2) out.pain_areas = { ...(isObj(data.pain_areas) ? data.pain_areas : {}), ...Object.fromEntries(open.map((id) => [id, onePainNumber(text)])) };
  }
  // "I can lift 15 pounds" answers the lifting question before it is asked.
  const lbs = pounds(words);
  if (lbs) {
    const now = { ...(isObj(data.current_abilities) ? data.current_abilities : {}), ...(out.current_abilities || {}) };
    if (!now.lift) now.lift = lbs >= 50 ? "50+ lbs" : lbs >= 25 ? "25-50 lbs" : lbs >= 10 ? "10-25 lbs" : "Light only";
    if (!now.seated_lift) now.seated_lift = lbs >= 10 ? "10+ lbs" : lbs >= 2 ? "2-10 lbs" : "Under 2 lbs";
    out.current_abilities = now;
  }

  // Nothing is asked a third time, and nothing again once they say they already answered it.
  const counts = { ...(isObj(about.askCount) ? about.askCount : {}) };
  asked.forEach((k) => { counts[k] = (Number(counts[k]) || 0) + 1; });
  about.askCount = counts;
  // "I don't know" and "skip" are answers. A "what can you do" question is only ever asked once.
  // Every item is on this list, so no question can ever go round in circles.
  // Why the side is weak decides what is done with it (src/lib/sidePlan.js). When their own words
  // name the cause (a stroke: work it; MS or post-polio: keep it moving gently), it is never asked.
  if (!cleanSidePlan(data.side_plan) && out.side_plan === undefined && planFromText(words, [])) {
    out.side_plan = planFromText(words, []);
  }
  const canSkip = ["transfer", "tight", "pt", "arm_moves", "leg_moves", "side_plan", "name", "age", "goals", "body", "sides", "pain", "fitness", "severity", "equipment", "stats", "clearance", "veteran"];
  const once = ["severity", "stats", "clearance", "side_plan", "arm_moves", "leg_moves", "pt", "tight", "transfer"];
  const unclear = notAnAnswer(text) && !DONT_KNOW.test(text);
  asked.forEach((k) => {
    if (canSkip.includes(k) && (counts[k] >= 2 || told || (!unclear && (once.includes(k) || DONT_KNOW.test(text) || asked.length === 1)))) skip.add(k);
    if ((!unclear || counts[k] >= 2) && ALL_ABILITY_QUESTIONS.some((q) => q.id === k)) skip.add(k);
  });
  about.skip = Array.from(skip);
  // Their goal did not match one in the list ("feel calmer"), or they would rather not say. Their own
  // words are kept for the workouts, and setup goes on with the most general goal.
  if (skip.has("goals") && !(data.goals || []).length) out.goals = ["Better daily functioning"];
  if (skip.has("clearance") && typeof data.needs_clearance !== "boolean" && out.needs_clearance === undefined) out.needs_clearance = false;
  out._about = about;
  return out;
}

export function chatMissing(d, checklist) {
  const data = d || {};
  const about = isObj(data._about) ? data._about : {};
  const missing = [];
  if (!str(data.display_name)) missing.push("name");
  if (!Number(data.age)) missing.push("age");
  if (!(data.goals || []).length) missing.push("goals");
  const hasBody = (data.marked_zones || []).length > 0 || data.no_body_areas === true ||
    !!str(isObj(data.zone_descriptions) ? data.zone_descriptions._extra : "");
  if (!hasBody) missing.push("body");
  if ((about.oneSide || looksOneSided(data)) && !sideNamed(data)) missing.push("sides");
  // One side is weaker and nothing says why (no choice of theirs, no condition that decides it).
  if (weakerLimbs(data.side_severity).length && !cleanSidePlan(data.side_plan) && !planFromProfile(data)) missing.push("side_plan");
  // Every stroke is different: for an arm or a leg that is clearly weaker or barely moves, what
  // it can do right now is asked, so workouts can start as small as a finger or a toe.
  const moveParts = movePartsFor(data).map((x) => x.part);
  const moved = cleanSideMoves(data.side_moves);
  if ((moveParts.includes("hand") && !moved.hand) || (moveParts.includes("arm") && !moved.arm)) missing.push("arm_moves");
  if ((moveParts.includes("foot") && !moved.foot) || (moveParts.includes("leg") && !moved.leg)) missing.push("leg_moves");
  // Tightness is common after a stroke and changes how a part should be moved (slowly).
  if (weakerLimbs(data.side_severity).length && sidePlanOf(data) !== "rest" && !cleanSideTight(data.side_tight).length) missing.push("tight");
  if (zonesNeedingPain(data).length) missing.push("pain");
  if (!data.activity_level) missing.push("activity");
  if (typeof data.needs_clearance !== "boolean") missing.push("clearance");
  // The health-risk list is never read out (the owner's call, Dec 20, 2026: walking a long list of
  // conditions makes people quit, and their own words already answer most of it). Risks come from
  // what they say; the one short safety question ("clearance") covers the ones that matter most.
  const answered = isObj(data.current_abilities) ? data.current_abilities : {};
  const skip = Array.isArray(about.skip) ? about.skip : [];
  // Someone whose arm or hand barely moves is not asked about push-ups, grip or pressing both palms.
  const armOut = ["left", "right"].some((s) => isObj(data.side_severity) && isObj(data.side_severity[s]) && data.side_severity[s].arm === "severe");
  const weakLeg = ["left", "right"].some((s) => isObj(data.side_severity) && isObj(data.side_severity[s]) && ["mild", "moderate", "severe"].includes(data.side_severity[s].leg));
  const notAsked = weakLeg ? ["balance", "sit_to_stand", "cardio", "stairs"] : [];
  const weakArm = ["left", "right"].some((s) => isObj(data.side_severity) && isObj(data.side_severity[s]) && data.side_severity[s].arm === "moderate");
  if (weakArm) notAsked.push("pushups", "plank");
  if (armOut) notAsked.push("seated_push", "seated_grip", "pushups", "plank");
  if (Array.isArray(about.leaveOut)) notAsked.push(...about.leaveOut);
  const abilityIds = (checklist || []).filter((q) => !skip.includes(q.id) && !notAsked.includes(q.id) && !q.options.includes(answered[q.id])).map((q) => q.id)
    .sort((a, b) => abilityRank(a) - abilityRank(b));
  // Which "what can you do" questions apply depends on standing or seated, so they wait for the activity answer.
  // They are asked over ABILITY_TURNS turns at most, safety questions first: a long run of fitness
  // questions is where people give up, and an unanswered one only keeps workouts gentler.
  const turns = Number(about.abilityTurns) || 0;
  // Someone whose doctor said not to exercise is never asked to try anything.
  if (data.activity_level && data.needs_clearance !== true && abilityIds.length && turns < ABILITY_TURNS) missing.push("abilities");
  if (!data.self_reported_fitness) missing.push("fitness");
  const hasConditions = (data.marked_zones || []).length > 0 || Object.keys(data.pain_areas || {}).length > 0 ||
    (data.disabilities || []).length > 0 || !!str(isObj(data.zone_descriptions) ? data.zone_descriptions._extra : "");
  if (hasConditions && !data.condition_severity) missing.push("severity");
  // A wheelchair, cane or walker is how they get around, not exercise equipment: until they were
  // asked about equipment, a list of only those still leaves the question open.
  const equipment = data.equipment || [];
  const onlyAids = equipment.length > 0 && equipment.every((id) => id === "wheelchair" || id === "cane_walker");
  if (!equipment.length || (onlyAids && !about.equipAsked)) missing.push("equipment");
  // Seated after a stroke or brain injury: can they stand up to move to a bed? Asked only where
  // standing is known to come back with practice, never for a spinal cord injury or leg loss.
  if (typeof data.stand_to_transfer !== "boolean" && data.needs_clearance !== true &&
      (data.activity_level === "Mostly seated" || data.activity_level === "Wheelchair user") && mayRegainStanding(data)) missing.push("transfer");
  // Whether they have exercises from a therapist: those can be added and run as their own workout.
  if (typeof data.in_pt !== "boolean") missing.push("pt");
  if (typeof data.is_veteran !== "boolean") missing.push("veteran");
  if (!about.statsDone && !data.sex && !data.height_ft && !data.weight_lbs) missing.push("stats");
  return { missing: missing.filter((k) => !skip.includes(k)), abilityIds };
}

/** A short, plain list of what the chat understood, shown before saving. */
export function chatSummaryLines(d, labelFor) {
  const data = d || {};
  const lines = [];
  if (str(data.display_name)) lines.push(["Name", data.display_name + (data.age ? ", " + data.age : "")]);
  if ((data.goals || []).length) lines.push(["Goals", data.goals.join(", ")]);
  const activity = ACTIVITY_LEVELS.find((l) => l.value === data.activity_level);
  if (activity) lines.push(["How you exercise", activity.label]);
  // A whole side reads as one phrase; the person's own notes are shown only when no area was named.
  const marked = data.marked_zones || [];
  const sideWords = [];
  let rest = marked.slice();
  ["left", "right"].forEach((side) => {
    const all = SIDE_PARTS.map((p) => side + "_" + p);
    if (all.every((z) => marked.includes(z))) {
      sideWords.push(`Your whole ${side} side`);
      rest = rest.filter((z) => !all.includes(z));
    }
  });
  const zones = [...sideWords, ...rest.map(labelFor)];
  const extra = str(isObj(data.zone_descriptions) ? data.zone_descriptions._extra : "");
  const shortExtra = extra.length > 160 ? extra.slice(0, 157).replace(/[;,\s]+\S*$/, "") + "…" : extra;
  if (zones.length) lines.push(["Your body", zones.join(", ")]);
  else if (extra) lines.push(["Your body", shortExtra]);
  else if (data.no_body_areas) lines.push(["Your body", "No pain, injuries or conditions"]);
  // Conditions (Parkinson's, diabetes...) live in the notes until the profile is saved, so the
  // short notes show too: people want to see that what they said was heard.
  if (zones.length && extra && !(data.disabilities || []).length) lines.push(["Also noted", shortExtra]);
  const words = { mild: "a little weaker", moderate: "clearly weaker", severe: "barely moves" };
  const sides = [];
  ["left", "right"].forEach((side) => ["arm", "leg"].forEach((part) => {
    const v = data.side_severity && data.side_severity[side] && data.side_severity[side][part];
    if (words[v]) sides.push(`${side} ${part}: ${words[v]}`);
  }));
  if (sides.length) lines.push(["Arms and legs", sides.join("; ")]);
  if (weakerLimbs(data.side_severity).length) {
    lines.push(["Your weaker side", SIDE_PLAN_LABELS[sidePlanOf(data)] + (movesInWords(data) ? ". Right now: " + movesInWords(data) : "") + (tightInWords(data) ? ". Tight: " + tightInWords(data) : "")]);
  }
  if ((data.disabilities || []).length) lines.push(["Conditions", data.disabilities.join(", ")]);
  const pain = Object.entries(data.pain_areas || {}).filter(([z]) => ZONE_IDS.includes(z)).map(([z, n]) => `${labelFor(z)} ${n}/10`);
  if (pain.length) lines.push(["Pain", pain.join(", ")]);
  if ((data.risk_factors || []).length) lines.push(["Health risks", data.risk_factors.join(", ")]);
  if (data.needs_clearance === true) lines.push(["Doctor", "Check with your doctor before exercising"]);
  if (data.self_reported_fitness) lines.push(["Fitness", data.self_reported_fitness + (data.condition_severity ? ". Affects daily life: " + data.condition_severity.toLowerCase() : "")]);
  if (data.stand_to_transfer === true && mayRegainStanding(data)) lines.push(["Standing", "You can stand up to move between seats, so you can also choose a standing workout with standing-up practice"]);
  if (data.in_pt === true) lines.push(["Physical therapy", "Yes. You can add your therapist's exercises on Home, under My PT plan"]);
  if ((data.equipment || []).length) {
    lines.push(["Equipment", data.equipment.includes("none") ? "No equipment" : data.equipment.map((id) => (EQUIPMENT_OPTIONS.find((e) => e.id === id) || {}).label || id).join(", ")]);
  }
  return lines;
}
