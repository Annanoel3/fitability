// "Tell us about you": one open question, asked right after the basics in both the
// typing and the voice setup. One AI call reads the answer and fills in every later
// question it clearly answers. Voice setup then asks only what is still missing; the
// typing setup shows the later steps already filled in, ready to check.
//
// No React in this file. Everything is turned into exactly the same values the tap
// flow saves (zone ids, goal and option strings, equipment ids).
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

export const ABOUT_TITLE = "Tell us about you, in your own words";
export const ABOUT_PROMPT =
  "What do you want to get out of exercise, and what should we know about your body? " +
  "For example: any conditions or injuries, which body parts are affected, where it hurts and how much, " +
  "what you can and cannot do, how you get around, and any exercise equipment you have.";
export const ABOUT_PLACEHOLDER =
  "For example: I want to get stronger and have less back pain. My left knee aches on stairs, about a 5 out of 10. I use a cane outside, and I have light dumbbells.";
export const ABOUT_VOICE_QUESTION =
  "Now tell me about yourself in your own words. What do you want to get out of exercise, and what should I know about your body? " +
  "For example: any conditions or injuries, which body parts are affected, where it hurts and how much, what you can and cannot do, " +
  "how you get around, and any exercise equipment you have. Take your time. After this, I will only ask about what you leave out.";

const ACTIVITY_VALUES = ACTIVITY_LEVELS.map((l) => l.value);
const ALL_ABILITY_QUESTIONS = [...ABILITIES_CHECKLIST_GRADED, ...ABILITIES_CHECKLIST_GRADED_SEATED];
const SIDE_PARTS = ["shoulder", "arm", "forearm", "wrist", "hip", "thigh", "knee", "calf", "foot"];
const PAIN_WORDS = /\b(pain|painful|hurts?|hurting|aches?|aching|sore|soreness|sharp|throb\w*|burn\w*|tender|stabbing|shooting)\b/i;

const uniq = (list) => Array.from(new Set(list));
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
    "'Bedridden' = in bed most of the day. 'Mostly seated' = cannot exercise standing up. 'Wheelchair user' = gets around in a wheelchair. " +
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
  const painZones = zones.filter((id) => (Array.isArray(res.pain_zones) ? res.pain_zones : []).includes(id));
  const levelsIn = isObj(res.pain_levels) ? res.pain_levels : {};
  const painLevels = {};
  zones.forEach((id) => {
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
    v.severity || Object.keys(v.abilities).length || v.equipment.length || v.nothingWrong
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
  if (value.activity) {
    updates.activity_level = value.activity;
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
      const add = value.notes.filter((n) => !before.toLowerCase().includes(n.toLowerCase()));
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
