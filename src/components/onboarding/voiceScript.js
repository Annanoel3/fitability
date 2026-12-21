// The questions voice onboarding asks, and how each spoken answer becomes data.
// No React in this file. Every answer is turned into exactly the same values the
// tap flow saves (zone ids, equipment ids, the option strings from the checklists).
import {
  ACTIVITY_LEVELS,
  EQUIPMENT_OPTIONS,
  GOALS,
  RISK_FACTORS,
} from "@/lib/constants";
import {
  ZONE_IDS,
  zoneLabel,
  deriveSideZones,
  activeAbilityChecklist,
  cleanAbilitiesForSet,
  hasConditions,
  isNonAmbulatory,
  normalizeEquipment,
  normalizeRiskDetails,
} from "@/components/onboarding/onboardingData";
import { VETERAN_ORGS } from "@/components/onboarding/StepVeteran";
import { FITNESS_OPTIONS, SEVERITY_OPTIONS } from "@/components/onboarding/StepAbilities";
import { CLEARANCE_QUESTION, CLEARANCE_MESSAGE } from "@/components/onboarding/StepRiskFactors";
import {
  ABOUT_VOICE_QUESTION,
  buildAboutRequest,
  readAboutAnswer,
  aboutFallback,
  applyAbout,
  aboutSummary,
  zonesNeedingPain,
  addOwnWords,
} from "@/components/onboarding/aboutYou";

/* ───────────────────────── text helpers ───────────────────────── */

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};
const NUMBER_WORD_RE = new RegExp("\\b(" + Object.keys(NUMBER_WORDS).join("|") + ")\\b", "g");

// Lower case, numbers as digits, units and dashes written one way, no punctuation.
// Used on both what was heard and the option text, so they can be compared.
export function canon(text) {
  let s = String(text || "").toLowerCase();
  s = s.replace(/[’‘]/g, "'");
  s = s.replace(/(\d)\s*[-–—]\s*(\d)/g, "$1 to $2");
  s = s.replace(/\s*[–—]\s*/g, " to ");
  s = s.replace(/(\d)\s*\+/g, "$1 plus");
  s = s.replace(/\s*\/\s*/g, " or ");
  s = s.replace(/-/g, " ");
  s = s.replace(NUMBER_WORD_RE, (w) => String(NUMBER_WORDS[w]));
  s = s.replace(/\b([2-9]0) ([1-9])\b/g, (_, tens, units) => String(Number(tens) + Number(units)));
  s = s.replace(/\b(or more|and up|or over|and over|or above)\b/g, "plus");
  s = s.replace(/\b(seconds?|secs?)\b/g, "sec");
  s = s.replace(/\b(minutes?|mins?)\b/g, "min");
  s = s.replace(/\b(pounds?|lbs?)\b/g, "lbs");
  s = s.replace(/\bcan not\b|\bcan't\b/g, "cannot");
  s = s.replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  return s;
}

// Makes a line easier for the voice to read: "6-15" becomes "6 to 15", "16+" becomes "16 or more".
export function forSpeech(text) {
  return String(text || "")
    .replace(/(\d)\s*[-–—]\s*(\d)/g, "$1 to $2")
    .replace(/\s*[–—]\s*/g, " to ")
    .replace(/(\d+)\+/g, "$1 or more")
    .replace(/\b(\d+)\s*sec\b/g, (_, n) => `${n} ${n === "1" ? "second" : "seconds"}`)
    .replace(/\b(\d+)\s*min\b/g, (_, n) => `${n} ${n === "1" ? "minute" : "minutes"}`)
    .replace(/\bsec\b/g, "seconds")
    .replace(/\bmin\b/g, "minutes")
    .replace(/\blbs\b/g, "pounds")
    .replace(/\be\.g\.\s*/g, "for example ")
    .replace(/\s*\/\s*/g, " or ")
    .replace(/[“”"]/g, "");
}

const words = (s) => (s ? s.split(" ").length : 0);
const uniq = (list) => Array.from(new Set(list));
const list = (items) => items.join(", ");

export function parseYesNo(text) {
  const s = canon(text);
  const yes = /\b(yes|yeah|yep|yup|yea|correct|sure|affirmative)\b/.test(s);
  const softYes = /\b(i do|i have)\b/.test(s);
  const no = /\b(no|nope|nah|not|never|none|negative|don't|do not|haven't|have not|cannot)\b/.test(s);
  if (yes && !no) return true;
  if (no && !yes) return false; // "I am not", "I do not" are a no
  if (softYes && !yes && !no) return true;
  return undefined;
}

// "none", "no", "nothing", "I don't have any" and the like.
export function isNone(text) {
  const s = canon(text);
  return (
    /^(no|nope|nah|none|nothing)( thanks| thank you| at all)?$/.test(s) ||
    /^(i have |i've got |i got |there is |there's )?(none|nothing|no (pain|problems?|issues?|injury|injuries|equipment|conditions?))( at all)?$/.test(s) ||
    /^none of (them|these|those|the above)$/.test(s) ||
    /^(no )?(i )?(do not|don't) (have )?(any|anything)( of (them|these|those))?$/.test(s) ||
    /^(i am|i'm) (fine|healthy|good)$/.test(s)
  );
}

// Short spoken commands that work at any question.
export function parseCommand(text) {
  const s = canon(text);
  if (!s || words(s) > 6) return null;
  if (/^(please )?(repeat|repeat that|repeat it|repeat the question|say that again|say it again|what was the question)( please)?$/.test(s)) return "repeat";
  if (/^(please )?(go back|previous question|go to the previous question|go back 1)( please)?$/.test(s)) return "back";
  if (/^(skip|skip it|skip this|skip that|skip (this|that|the) question|next question)$/.test(s)) return "skip";
  if (/^(type|typing|type instead|i'll type|i will type|let me type|i want to type|switch to typing)$/.test(s)) return "type";
  return null;
}

// What the person says after their answer is read back.
// Silence keeps the answer. "no" asks the question again.
export function parseConfirm(text) {
  const s = canon(text);
  if (!s) return "yes";
  const command = parseCommand(text);
  if (command === "repeat" || command === "back") return command;
  if (/^(no|nope|nah|wrong|incorrect|not right|that's wrong|that is wrong|change it|change)\b/.test(s)) return "no";
  if (/^(yes|yeah|yep|yup|correct|right|that's right|that is right|keep it|ok|okay|sure|good|fine)\b/.test(s)) return "yes";
  return "unclear";
}

// First whole number between min and max in what was said.
export function findNumber(text, min, max) {
  const tokens = canon(text).split(" ");
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const n = Number(token);
      if (n >= min && n <= max) return n;
    }
  }
  return undefined;
}

// Filler words that carry no answer.
const FILLER = new Set([
  "um", "uh", "i", "i'd", "think", "guess", "maybe", "probably", "like", "well", "so", "just",
  "the", "a", "an", "my", "is", "it", "it's", "would", "say", "for", "do", "can",
]);

// Matches what was said to one of a question's own option strings.
// Returns the exact option string, or undefined when it is not clearly one of them
// (the answer then goes to the AI, and is asked again if that fails too).
export function matchOption(text, options) {
  const said = canon(text);
  if (!said) return undefined;
  const choices = options.map((option) => {
    const c = canon(option);
    return { option, c, tokens: new Set(c.split(" ")) };
  });
  const exact = choices.filter((o) => o.c === said);
  if (exact.length === 1) return exact[0].option;

  // Otherwise compare word by word: the best option must share at least half of the
  // words and be clearly ahead of the next one. "very weak" is never taken for "weak".
  const saidTokens = new Set(said.split(" ").filter((w) => !FILLER.has(w)));
  if (!saidTokens.size) return undefined;
  const ranked = choices
    .map((o) => {
      let shared = 0;
      o.tokens.forEach((t) => {
        if (saidTokens.has(t)) shared += 1;
      });
      const union = new Set([...o.tokens, ...saidTokens]).size;
      return { option: o.option, score: shared / union };
    })
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  const next = ranked[1];
  if (best.score >= 0.5 && (!next || best.score - next.score >= 0.25)) return best.option;
  return undefined;
}

// Runs phrase lists against the text, longest phrase first, and removes what matched
// so "medicine ball" is not also counted as "ball".
function matchPhrases(text, table) {
  let s = " " + canon(text) + " ";
  const entries = [];
  Object.entries(table).forEach(([key, phrases]) => phrases.forEach((phrase) => entries.push({ key, phrase })));
  entries.sort((a, b) => b.phrase.length - a.phrase.length);
  const found = [];
  entries.forEach(({ key, phrase }) => {
    const re = new RegExp("\\b" + phrase.replace(/ /g, "\\s+") + "(?:s|es)?\\b", "g");
    if (re.test(s)) {
      if (!found.includes(key)) found.push(key);
      s = s.replace(re, " ");
    }
  });
  return Object.keys(table).filter((key) => found.includes(key)); // always in the table's own order
}

/* ───────────────────────── word lists (used when the AI call fails, or first when they are reliable) ───────────────────────── */

const ORG_WORDS = {
  wwp: ["wounded warrior", "wwp"],
  dav: ["disabled american", "dav"],
  vfw: ["foreign wars", "vfw"],
  amvets: ["amvets", "am vets"],
  al: ["american legion", "legion"],
  pva: ["paralyzed veterans", "pva"],
  iava: ["iraq", "afghanistan", "iava"],
  mvaa: ["veterans advocacy", "mvaa"],
  vso: ["service organization", "vso"],
};

const EQUIPMENT_WORDS = {
  resistance_bands: ["resistance band", "exercise band", "elastic band", "band"],
  dumbbells: ["dumbbell", "dumb bell", "hand weight", "free weight", "weights"],
  mat: ["exercise mat", "yoga mat", "mat"],
  ball: ["soft ball", "small ball", "squeeze ball", "stress ball"],
  medicine_ball: ["medicine ball", "weighted ball"],
  step: ["step", "stair", "stepper"],
  bench: ["bench"],
  cane_walker: ["cane", "walker", "walking stick", "crutch", "rollator"],
  wheelchair: ["wheelchair", "wheel chair"],
  stationary_bike: ["exercise bike", "stationary bike", "recumbent bike", "spin bike", "bike", "bicycle"],
  treadmill: ["treadmill", "tread mill", "running machine", "walking pad"],
  standing_frame: ["standing frame", "stander", "standing table"],
  arm_bike: ["arm bike", "hand cycle", "hand bike", "arm cycle", "arm ergometer"],
  rowing_machine: ["rowing machine", "rower"],
  elliptical: ["elliptical"],
  pull_up_bar: ["pull up bar", "pullup bar", "chin up bar", "pull up", "pulldown", "pull down"],
  punching_bag: ["punching bag", "heavy bag", "speed bag", "boxing bag"],
  jump_rope: ["jump rope", "skipping rope", "skip rope"],
  foam_roller: ["foam roller", "roller"],
  pool: ["swimming pool", "pool"],
};

const GOAL_WORDS = {
  "Lose weight": ["lose weight", "weight loss", "lose some weight"],
  "Improve mobility": ["mobility", "move better", "move more easily"],
  "Reduce pain": ["pain"],
  "Improve balance": ["balance"],
  "Build strength": ["strength", "stronger", "strong"],
  "Increase stamina": ["stamina", "endurance", "energy"],
  "Improve flexibility": ["flexibility", "flexible", "stretch", "stretching"],
  "Walk farther": ["walk farther", "walk further", "walk more", "walking"],
  "Stand longer": ["stand longer", "standing"],
  "Wheelchair fitness": ["wheelchair"],
  "Improve independence": ["independence", "independent"],
  "Fall prevention": ["fall", "falling"],
  "Better heart health": ["heart", "cardio"],
  "Better daily functioning": ["daily", "everyday", "day to day"],
};

const RISK_WORDS = {
  "History of falls": ["fall", "fell", "fallen"],
  "Recent surgery (last 6 months)": ["surgery", "operation"],
  "Osteoporosis": ["osteoporosis", "brittle bone"],
  "Heart condition": ["heart"],
  "Dizziness/Vertigo": ["dizzy", "dizziness", "vertigo"],
  "Seizure disorder": ["seizure", "epilepsy"],
  "Blood clot history": ["blood clot", "clot", "dvt"],
  "Pacemaker/defibrillator": ["pacemaker", "defibrillator"],
  "Oxygen dependent": ["oxygen"],
  "Dialysis": ["dialysis"],
  "Active cancer treatment": ["cancer", "chemo", "chemotherapy", "radiation"],
  "Pregnant": ["pregnant", "pregnancy"],
  "Recent hospitalization": ["hospital", "hospitalized"],
};

// Body parts by name. `side` zones exist as left_<side> and right_<side>.
const ZONE_WORDS = [
  { ids: ["head"], phrases: ["head", "headache", "migraine", "jaw"] },
  { ids: ["neck"], phrases: ["neck"] },
  { side: "shoulder", phrases: ["shoulder", "rotator cuff"] },
  { ids: ["chest"], phrases: ["chest", "rib"] },
  { ids: ["upper_back"], phrases: ["upper back", "shoulder blade", "mid back", "middle back"] },
  { ids: ["lower_back"], phrases: ["lower back", "low back", "lumbar", "tailbone", "sciatica"] },
  { ids: ["abdomen"], phrases: ["abdomen", "stomach", "belly", "core"] },
  { side: "arm", phrases: ["upper arm", "bicep", "tricep", "arm"] },
  { side: "forearm", phrases: ["forearm", "elbow"] },
  { side: "wrist", phrases: ["wrist", "hand", "finger", "thumb"] },
  { side: "hip", phrases: ["hip", "glute", "buttock"] },
  { side: "thigh", phrases: ["thigh", "hamstring", "quad"] },
  { side: "knee", phrases: ["knee"] },
  { side: "calf", phrases: ["calf", "calves", "shin"] },
  { side: "foot", phrases: ["foot", "feet", "ankle", "heel", "toe"] },
];

// Zones named in what was said. "left knee" marks one side; "knees" marks both.
const SIDE_PARTS = ["shoulder", "arm", "forearm", "wrist", "hip", "thigh", "knee", "calf", "foot"];

export function matchZones(text) {
  let s = " " + canon(text) + " ";
  const found = [];
  const add = (id) => {
    if (ZONE_IDS.includes(id) && !found.includes(id)) found.push(id);
  };
  // "my right side", "the left side of my body": every zone on that side.
  s = s.replace(/\b(left|right) side\b(?: of (?:my|the) body)?/g, (_m, side) => {
    SIDE_PARTS.forEach((part) => add(side + "_" + part));
    return " ";
  });
  const entries = [];
  ZONE_WORDS.forEach((entry) => entry.phrases.forEach((phrase) => entries.push({ entry, phrase })));
  entries.sort((a, b) => b.phrase.length - a.phrase.length);
  entries.forEach(({ entry, phrase }) => {
    const re = new RegExp("(?:\\b(left|right|both)\\s+(?:\\w+\\s+)?)?\\b" + phrase.replace(/ /g, "\\s+") + "(?:s|es)?\\b", "g");
    s = s.replace(re, (_match, side) => {
      if (entry.ids) entry.ids.forEach(add);
      else if (side === "left") add("left_" + entry.side);
      else if (side === "right") add("right_" + entry.side);
      else {
        add("left_" + entry.side);
        add("right_" + entry.side);
      }
      return " ";
    });
  });
  if (/\bback\b/.test(s) && !/\bgo back\b/.test(s)) {
    add("upper_back");
    add("lower_back");
  }
  return ZONE_IDS.filter((id) => found.includes(id));
}

export function matchGoals(text) {
  return GOALS.filter((g) => matchPhrases(text, GOAL_WORDS).includes(g));
}

// The "tell us about you" answer, read by the AI, or by word rules when the AI call fails.
// The person's own words go with what was read from them, so they are kept on the profile (about_me).
const withWords = (v, text) => (v ? { ...v, saidText: String(text || "") } : v);
const aboutAi = (text) => {
  const req = buildAboutRequest(text);
  return { prompt: req.prompt, schema: req.response_json_schema, pick: (res) => withWords(readAboutAnswer(res), text), timeoutMs: 35000 };
};
const aboutWordRules = (text) => withWords(aboutFallback(text, { matchZones, matchGoals, matchEquipment }), text);
const applyAboutWithWords = (v, cur) => ({ ...applyAbout(v, cur), ...addOwnWords(cur, v.saidText) });

export function matchEquipment(text) {
  return normalizeEquipment(matchPhrases(text, EQUIPMENT_WORDS));
}

export function matchActivity(text) {
  const s = canon(text);
  if (!s || words(s) > 4) return undefined; // longer answers go to the AI, which is told what each choice means
  if (/\bbed/.test(s)) return "Bedridden";
  // "Seated or wheelchair" is one choice (merged Dec 20, 2026); its saved value is "Mostly seated".
  if (/wheel ?chair|\b(seated|sitting)\b/.test(s)) return "Mostly seated";
  if (/\blimited\b/.test(s)) return "Limited walking";
  if (/\blight\b/.test(s)) return "Light activity";
  if (/\bmoderate/.test(s)) return "Moderate activity";
  if (/\bactive\b/.test(s)) return "Active";
  return undefined;
}

function matchFitness(text) {
  const s = canon(text);
  if (!s || words(s) > 5) return undefined;
  if (/\b(just starting|starting out|beginner)\b/.test(s)) return "Just starting out";
  if (/\bathletic\b/.test(s)) return "Athletic";
  if (/\bstrong\b/.test(s)) return "Strong";
  if (/\b(medium|average)\b/.test(s)) return "Medium";
  if (/\blight\b/.test(s)) return "Light";
  return undefined;
}

function matchSeverity(text) {
  const s = canon(text);
  if (!s || words(s) > 5) return undefined;
  if (/\bnot at all\b/.test(s) || isNone(text)) return "Not at all";
  if (/\b(a little|little|slightly|a bit)\b/.test(s)) return "A little";
  if (/\b(moderately|moderate|somewhat)\b/.test(s)) return "Moderately";
  if (/\b(severely|severe|a lot)\b/.test(s)) return "Severely";
  return undefined;
}

/* ───────────────────────── AI request builders ───────────────────────── */

// Asks the AI to pick exactly one of a fixed list of strings.
function aiChoice(question, options, key, extra = "") {
  return (text) => ({
    prompt:
      'A person was asked: "' + question + '" The only valid answers are: ' + JSON.stringify(options) + ". " + extra +
      'Return JSON with one key "' + key + '" set to the EXACT answer string that best matches what they said. ' +
      'If what they said matches none of them, set it to an empty string. They said: ' + text,
    schema: { type: "object", properties: { [key]: { type: "string" } }, required: [key] },
    pick: (res) => (options.includes(res[key]) ? res[key] : undefined),
  });
}

const SEX_VALUES = ["Male", "Female", "Non-binary", "Prefer not to say"];
const ACTIVITY_VALUES = ACTIVITY_LEVELS.map((l) => l.value);
const ACTIVITY_RESULT = {
  "Bedridden": "Workouts will be done lying down or sitting up in bed.",
  "Mostly seated": "Workouts will be done sitting, in a chair or your wheelchair.",
};
const activityLabel = (value) => (ACTIVITY_LEVELS.find((l) => l.value === value) || {}).label || value;
const int = (value, min, max) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};
const cleanName = (value) => {
  const name = String(value || "").replace(/[^\p{L}' -]/gu, "").trim().slice(0, 40);
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : undefined;
};

/* ───────────────────────── the questions ───────────────────────── */

// Each part: { id, question, shown, listenMs, local, ai, fallback, readBack, apply, after }
//   local(text, data)    -> value, or undefined when rules alone cannot tell
//   ai(text, data)       -> { prompt, schema, pick(result, text, data) }   (one openaiChat call)
//   fallback(text, data) -> value, used only when the AI call failed
//   readBack(value, data)-> the sentence read back to the person
//   apply(value, data)   -> the form updates (same shapes as the tap flow)
//   after(value)         -> something to say after the answer is kept, or ""
export function buildParts(stepKey, data) {
  const d = data || {};
  switch (stepKey) {
    case "veteran": {
      const parts = [
        {
          id: "is_veteran",
          question: "Are you a military veteran? Say yes or no.",
          shown: ["Yes", "No"],
          listenMs: 6000,
          local: (text) => {
            const yn = parseYesNo(text);
            const s = canon(text);
            // "I served in the army" has no yes or no in it, but it is a yes.
            if (yn === undefined && /\b(served|veteran|i am|i'm)\b/.test(s) && !/\b(no|not|never)\b/.test(s)) return true;
            return yn;
          },
          readBack: (v) => (v ? "yes, you are a veteran" : "no, you are not a veteran"),
          apply: (v) => (v ? { is_veteran: true } : { is_veteran: false, veteran_details: {} }),
        },
      ];
      if (d.is_veteran === true) {
        parts.push({
          id: "veteran_orgs",
          question:
            "Are you part of any veteran organizations? For example the VFW, the American Legion, or Wounded Warrior Project. Say their names, or say none.",
          shown: VETERAN_ORGS.map((o) => o.name),
          listenMs: 10000,
          local: (text) => {
            if (isNone(text)) return [];
            const ids = matchPhrases(text, ORG_WORDS);
            if (ids.length) return ids;
            if (parseYesNo(text) === true && words(canon(text)) <= 2) return undefined; // "yes" alone: ask which ones
            return ["vso"];
          },
          readBack: (ids) =>
            ids.length
              ? list(ids.map((id) => (VETERAN_ORGS.find((o) => o.id === id) || {}).name || id))
              : "no veteran organizations",
          apply: (ids, cur) => ({ veteran_details: { ...(cur.veteran_details || {}), organizations: ids } }),
        });
      }
      return parts;
    }

    case "basic": {
      const parts = [
        {
          id: "name_age",
          question: "What is your first name, and how old are you?",
          listenMs: 9000,
          ai: (text) => ({
            prompt:
              "Extract the person's first name and their age from what they said. Return JSON { display_name: string, age: number }. " +
              "Use an empty string for a name they did not say and 0 for an age they did not say. They said: " + text,
            schema: { type: "object", properties: { display_name: { type: "string" }, age: { type: "number" } }, required: ["display_name"] },
            pick: (res) => {
              const display_name = cleanName(res.display_name);
              const age = int(res.age, 1, 120);
              return display_name || age ? { display_name, age } : undefined;
            },
          }),
          fallback: (text) => {
            const m = canon(text).match(/(?:my name is|name is|i am|i'm|call me|this is|it's|it is)\s+([a-z']+)/);
            const display_name = cleanName(m ? m[1] : "");
            const age = findNumber(text, 1, 120);
            return display_name || age ? { display_name, age } : undefined;
          },
          readBack: (v) =>
            [v.display_name ? `your name is ${v.display_name}` : "", v.age ? `you are ${v.age} years old` : ""]
              .filter(Boolean)
              .join(", and "),
          apply: (v) => ({
            ...(v.display_name ? { display_name: v.display_name } : {}),
            ...(v.age ? { age: v.age } : {}),
          }),
        },
      ];
      if (!(d.display_name || "").trim()) {
        parts.push({
          id: "name",
          question: "What is your first name?",
          listenMs: 7000,
          local: (text) => {
            const s = canon(text);
            const m = s.match(/(?:my name is|name is|i am|i'm|call me|this is|it's|it is)\s+([a-z']+)/);
            if (m) return cleanName(m[1]);
            return words(s) === 1 ? cleanName(s) : undefined;
          },
          ai: (text) => ({
            prompt: "Extract the person's first name from what they said. Return JSON { display_name: string }. They said: " + text,
            schema: { type: "object", properties: { display_name: { type: "string" } }, required: ["display_name"] },
            pick: (res) => cleanName(res.display_name),
          }),
          readBack: (v) => `your name is ${v}`,
          apply: (v) => ({ display_name: v }),
        });
      }
      if (!d.age) {
        parts.push({
          id: "age",
          question: "How old are you? Say the number.",
          listenMs: 6000,
          local: (text) => findNumber(text, 1, 120),
          readBack: (v) => `you are ${v} years old`,
          apply: (v) => ({ age: v }),
        });
      }
      parts.push({
        id: "body_stats",
        question:
          "What is your sex, your height, and your weight in pounds? Say only the ones you want to share. To leave them all out, say skip.",
        listenMs: 10000,
        ai: (text) => ({
          prompt:
            "Extract JSON with sex (one of Male, Female, Non-binary, Prefer not to say), height_ft (whole feet), height_in (remaining inches, 0 to 11), " +
            "weight_lbs (pounds). Use an empty string for sex and 0 for numbers the person did not give. They said: " + text,
          schema: {
            type: "object",
            properties: { sex: { type: "string" }, height_ft: { type: "number" }, height_in: { type: "number" }, weight_lbs: { type: "number" } },
            required: [],
          },
          pick: (res) => {
            const sex = SEX_VALUES.find((s) => s.toLowerCase() === String(res.sex || "").toLowerCase());
            const height_ft = int(res.height_ft, 1, 8);
            const height_in = height_ft ? int(res.height_in, 0, 11) || 0 : undefined;
            const weight_lbs = int(res.weight_lbs, 30, 1000);
            return sex || height_ft || weight_lbs ? { sex, height_ft, height_in, weight_lbs } : undefined;
          },
        }),
        readBack: (v) =>
          [
            v.sex ? `sex: ${v.sex}` : "",
            v.height_ft ? `height: ${v.height_ft} feet ${v.height_in || 0} inches` : "",
            v.weight_lbs ? `weight: ${v.weight_lbs} pounds` : "",
          ]
            .filter(Boolean)
            .join(". "),
        apply: (v) => ({
          ...(v.sex ? { sex: v.sex } : {}),
          ...(v.height_ft ? { height_ft: v.height_ft, height_in: v.height_in || 0 } : {}),
          ...(v.weight_lbs ? { weight_lbs: v.weight_lbs } : {}),
        }),
      });
      return parts;
    }

    case "about":
      // Already told (in the setup chat, or earlier): nothing to ask here.
      if (typeof data.about_me === "string" && data.about_me.trim()) return [];
      return [
        {
          id: "about",
          question: ABOUT_VOICE_QUESTION,
          listenMs: 90000,
          pauseMs: 3000,
          ai: aboutAi,
          fallback: aboutWordRules,
          readBack: (v) => aboutSummary(v, (id) => zoneLabel(id).toLowerCase()) || "what you said",
          apply: applyAboutWithWords,
          after: () => "Thank you. I will only ask about what you have not told me yet.",
        },
      ];

    case "goals":
      return [
        {
          id: "goals",
          question:
            "What are your main goals? You can name more than one. For example: build strength, reduce pain, improve balance, or lose weight.",
          shown: GOALS,
          listenMs: 15000,
          // The same reading as "tell us about you": anything said here about the body or health
          // (“I had a stroke and I want to get my right side moving”) is kept and fills the later questions too.
          ai: (text) => {
            const spec = aboutAi(text);
            return { ...spec, pick: (res) => { const v = spec.pick(res); return v && v.goals.length ? v : undefined; } };
          },
          fallback: (text) => {
            const v = aboutWordRules(text);
            return v && v.goals.length ? v : undefined;
          },
          readBack: (v) => aboutSummary(v, (id) => zoneLabel(id).toLowerCase()),
          apply: applyAboutWithWords,
        },
      ];

    case "activity": {
      const question =
        "Which of these fits you best? Bedridden: workouts are done lying down or sitting up in bed. " +
        "Seated or wheelchair: choose this only if you cannot exercise standing up. Workouts are done sitting, in a chair or your wheelchair. " +
        "Limited walking, light activity, moderate activity, or active: workouts can include standing exercises.";
      return [
        {
          id: "activity",
          question,
          shown: ACTIVITY_VALUES.map(activityLabel),
          listenMs: 9000,
          local: (text) => matchActivity(text),
          ai: aiChoice(
            "Which activity level fits you best?",
            ACTIVITY_VALUES,
            "activity_level",
            "Meaning of the first three: 'Bedridden' = in bed most of the day; 'Mostly seated' = the person CANNOT exercise standing up " +
              "in a chair or a wheelchair (someone who only sits a lot at work but can stand to exercise is NOT 'Mostly seated'). "
          ),
          readBack: (v) => `${activityLabel(v)}. ${ACTIVITY_RESULT[v] || "Workouts can include standing exercises."}`,
          apply: (v) => ({ activity_level: v }),
        },
      ];
    }

    case "disabilities": {
      const parts = [
        {
          id: "body",
          question:
            "Where do you have pain, an injury, or another problem? Name each body part, like lower back, left knee, or right shoulder, and say what is wrong with it. If you have none, say none.",
          hint: "Name each body part and say what is wrong with it. For example: lower back, left knee, right shoulder. Or say “none”.",
          listenMs: 30000,
          local: (text) => (isNone(text) ? { zones: [], descriptions: {}, extra: "" } : undefined),
          ai: (text) => ({
            prompt:
              "You are reading a person's spoken description of their pain, injuries and limitations. " +
              "These are the body zone ids: " + ZONE_IDS.join(", ") + ". " +
              "Map every body part they mention to the closest zone ids. If they say left or right, use only that side. " +
              "If they give no side for a part that has a left and a right zone, include BOTH sides. " +
              "For each zone, write a short description of what they said about it in zone_descriptions, in their own words. " +
              "In pain_zones list the zone ids where they describe pain, aching or soreness (not zones that are only weak, numb, stiff or hard to move). " +
              "In pain_levels give { zoneId: number from 0 to 10 } only where they said a number. " +
              "Put anything else that matters for exercise and does not belong to a zone (for example low vision, hearing loss, dizziness, a lung or heart condition) into notes as plain short strings. " +
              "Do not drop anything they said. If they clearly have nothing, set no_body_areas true and leave the rest empty. " +
              "Return JSON { marked_zones: [zone ids], zone_descriptions: { zoneId: text }, pain_zones: [zone ids], pain_levels: { zoneId: number }, notes: [strings], no_body_areas: boolean }. " +
              "They said: " + text,
            schema: {
              type: "object",
              properties: {
                marked_zones: { type: "array", items: { type: "string" } },
                zone_descriptions: { type: "object" },
                pain_zones: { type: "array", items: { type: "string" } },
                pain_levels: { type: "object" },
                notes: { type: "array", items: { type: "string" } },
                no_body_areas: { type: "boolean" },
              },
              required: ["marked_zones"],
            },
            pick: (res) => {
              const zones = ZONE_IDS.filter((id) => (Array.isArray(res.marked_zones) ? res.marked_zones : []).includes(id));
              const src = res.zone_descriptions && typeof res.zone_descriptions === "object" ? res.zone_descriptions : {};
              const descriptions = {};
              zones.forEach((id) => {
                if (typeof src[id] === "string" && src[id].trim()) descriptions[id] = src[id].trim();
              });
              const notes = [
                ...(Array.isArray(res.notes) ? res.notes : []),
                ...(Array.isArray(res.other_limitations) ? res.other_limitations : []),
              ].filter((n) => typeof n === "string" && n.trim()).map((n) => n.trim());
              const extra = uniq(notes).join("; ");
              const levelsIn = res.pain_levels && typeof res.pain_levels === "object" ? res.pain_levels : {};
              const levels = {};
              zones.forEach((id) => {
                const n = Math.round(Number(levelsIn[id]));
                if (levelsIn[id] !== undefined && levelsIn[id] !== null && Number.isFinite(n) && n >= 0 && n <= 10) levels[id] = n;
              });
              const painZones = uniq([
                ...zones.filter((id) => (Array.isArray(res.pain_zones) ? res.pain_zones : []).includes(id)),
                ...Object.keys(levels),
              ]);
              if (!zones.length && !extra) return res.no_body_areas === true ? { zones: [], descriptions: {}, extra: "", levels: {}, painZones: [] } : undefined;
              return { zones, descriptions, extra, levels, painZones };
            },
          }),
          fallback: (text) => {
            const zones = matchZones(text);
            const said = String(text || "").trim();
            if (zones.length) {
              const descriptions = {};
              zones.forEach((id) => { descriptions[id] = said; });
              return { zones, descriptions, extra: "" };
            }
            return words(canon(text)) >= 2 ? { zones: [], descriptions: {}, extra: said } : undefined;
          },
          readBack: (v) => {
            const areas = v.zones.map((id) => zoneLabel(id));
            if (areas.length) return "these areas: " + list(areas) + (v.extra ? ". I also wrote down: " + v.extra : "");
            return v.extra ? "no body areas, and I wrote down: " + v.extra : "no problem areas";
          },
          apply: (v, cur) => {
            const descriptions = { ...v.descriptions };
            if (v.extra) descriptions._extra = v.extra;
            const pain = {};
            Object.entries(cur.pain_areas || {}).forEach(([zone, level]) => {
              if (!ZONE_IDS.includes(zone) || v.zones.includes(zone)) pain[zone] = level;
            });
            Object.entries(v.levels || {}).forEach(([zone, level]) => { pain[zone] = level; });
            const about = cur._about && typeof cur._about === "object" ? cur._about : {};
            return {
              marked_zones: v.zones,
              ...deriveSideZones(v.zones),
              zone_descriptions: descriptions,
              pain_areas: v.zones.length ? pain : {},
              no_body_areas: v.zones.length === 0,
              // Which areas were described as painful (word rules, without the AI, leave this to the words).
              _about: { ...about, painZones: v.painZones ? v.painZones : null },
            };
          },
        },
      ];
      // One pain question, only for the areas described as painful that still have no number.
      const needPain = zonesNeedingPain(d);
      if (needPain.length) {
        const labels = needPain.map((id) => zoneLabel(id).toLowerCase());
        const many = needPain.length > 1;
        const named = many ? labels.slice(0, -1).join(", ") + " and " + labels[labels.length - 1] : labels[0];
        parts.push({
          id: "pain",
          question:
            `From 0 to 10, how bad is the pain in your ${named}? 0 means no pain. 10 means the worst pain.` +
            (many ? " Say one number for all of them, or a number for each one." : ""),
          shown: ["0 = no pain", "10 = the worst pain"],
          listenMs: many ? 12000 : 6000,
          local: (text) => {
            const s = canon(text);
            const numbers = s.split(" ").filter((t) => /^\d+$/.test(t)).map(Number).filter((n) => n >= 0 && n <= 10);
            const none = isNone(text) || /\bno pain\b/.test(s);
            // One number (or "no pain") with no body part named: it goes for every area.
            if (!matchZones(text).length && (numbers.length === 1 || (none && !numbers.length))) {
              const n = numbers.length ? numbers[0] : 0;
              const levels = {};
              needPain.forEach((id) => { levels[id] = n; });
              return levels;
            }
            return undefined;
          },
          ai: (text) => ({
            prompt:
              "A person was asked how bad the pain is, from 0 to 10, in these body areas: " +
              JSON.stringify(needPain.map((id) => ({ id, name: zoneLabel(id) }))) + ". " +
              "Return JSON { levels: { areaId: number } } with a number for each area they gave one for. " +
              "If they gave one number for all of them, use it for every area. They said: " + text,
            schema: { type: "object", properties: { levels: { type: "object" } }, required: ["levels"] },
            pick: (res) => {
              const src = res.levels && typeof res.levels === "object" ? res.levels : {};
              const levels = {};
              needPain.forEach((id) => {
                const n = Math.round(Number(src[id]));
                if (src[id] !== undefined && src[id] !== null && Number.isFinite(n) && n >= 0 && n <= 10) levels[id] = n;
              });
              return Object.keys(levels).length ? levels : undefined;
            },
          }),
          fallback: (text) => {
            const n = findNumber(text, 0, 10);
            if (n === undefined) return undefined;
            const levels = {};
            needPain.forEach((id) => { levels[id] = n; });
            return levels;
          },
          readBack: (levels) =>
            needPain.filter((id) => levels[id] !== undefined).map((id) => `${levels[id]} out of 10 for your ${zoneLabel(id).toLowerCase()}`).join(", "),
          apply: (levels, cur) => ({ pain_areas: { ...(cur.pain_areas || {}), ...levels } }),
        });
      }
      return parts;
    }

    case "risk": {
      const already = (d.risk_factors || []).filter((r) => RISK_FACTORS.includes(r));
      return [
        {
          id: "clearance",
          question: CLEARANCE_QUESTION + " Say yes or no.",
          shown: ["Yes", "No"],
          listenMs: 6000,
          local: (text) => parseYesNo(text),
          readBack: (v) => (v ? "yes" : "no"),
          apply: (v) => ({ needs_clearance: v }),
          after: (v) => (v ? CLEARANCE_MESSAGE : ""),
        },
        {
          id: "risk",
          question:
            (already.length ? "From what you told me, I already have: " + list(already) + ". " : "") +
            "Do you have any of these? " + list(RISK_FACTORS) + ". Name the ones you have, or say none.",
          shown: RISK_FACTORS,
          listenMs: 15000,
          local: (text) => (isNone(text) ? { factors: [], other: "" } : undefined),
          ai: (text) => ({
            prompt:
              "A person was asked which of these health risk factors they have: " + JSON.stringify(RISK_FACTORS) + ". " +
              "Return JSON { risk_factors: [strings], other: string }. risk_factors holds the EXACT strings from the list that they say they HAVE. " +
              "Leave out anything they say they do not have. other is any other health condition they mention that is not in the list, in a few plain words, or an empty string. " +
              "They said: " + text,
            schema: {
              type: "object",
              properties: { risk_factors: { type: "array", items: { type: "string" } }, other: { type: "string" } },
              required: ["risk_factors"],
            },
            pick: (res) => ({
              factors: uniq((Array.isArray(res.risk_factors) ? res.risk_factors : []).filter((r) => RISK_FACTORS.includes(r))),
              other: typeof res.other === "string" ? res.other.trim() : "",
            }),
          }),
          fallback: (text) => {
            const factors = RISK_FACTORS.filter((r) => matchPhrases(text, RISK_WORDS).includes(r));
            return factors.length ? { factors, other: "" } : { factors: [], other: String(text || "").trim() };
          },
          readBack: (v, cur) => {
            const merged = uniq([...(cur.risk_factors || []), ...v.factors]);
            if (merged.length) return list(merged) + (v.other ? ". I also wrote down: " + v.other : "");
            return v.other ? "none from the list, and I wrote down: " + v.other : "none of these";
          },
          apply: (v, cur) => {
            const merged = uniq([...(cur.risk_factors || []), ...v.factors]);
            const existing = (cur.risk_factor_other || "").trim();
            const other = !v.other || existing.includes(v.other) ? existing : existing ? existing + " " + v.other : v.other;
            return {
              risk_factors: merged,
              risk_factor_details: normalizeRiskDetails(cur.risk_factor_details, merged),
              risk_factor_other: other,
              no_risk_factors: merged.length === 0 && !other,
            };
          },
        },
      ];
    }

    case "abilities": {
      const parts = [
        {
          id: "fitness",
          question: "How would you describe your fitness right now? Say one of: just starting out, light, medium, strong, or athletic.",
          shown: FITNESS_OPTIONS,
          listenMs: 7000,
          local: (text) => matchFitness(text) || matchOption(text, FITNESS_OPTIONS),
          ai: aiChoice("How would you describe your fitness right now?", FITNESS_OPTIONS, "answer"),
          readBack: (v) => v,
          apply: (v) => ({ self_reported_fitness: v }),
        },
      ];
      if (hasConditions(d)) {
        parts.push({
          id: "severity",
          question: "How much do your conditions or pain affect your daily activities? Say one of: not at all, a little, moderately, or severely.",
          shown: SEVERITY_OPTIONS,
          listenMs: 7000,
          local: (text) => matchSeverity(text) || matchOption(text, SEVERITY_OPTIONS),
          ai: aiChoice("How much do your conditions or pain affect your daily activities?", SEVERITY_OPTIONS, "answer"),
          readBack: (v) => v,
          apply: (v) => ({ condition_severity: v }),
        });
      }
      activeAbilityChecklist(d).forEach(({ id, question, options }) => {
        parts.push({
          id: "ability:" + id,
          question: question + " Say one of: " + list(options) + ".",
          shown: options,
          listenMs: 8000,
          local: (text) => matchOption(text, options),
          ai: aiChoice(question, options, "answer"),
          readBack: (v) => v,
          // Exactly the option string from the checklist, saved under the question's id.
          apply: (v, cur) => ({
            current_abilities: { ...cleanAbilitiesForSet(cur.current_abilities, isNonAmbulatory(cur)), [id]: v },
          }),
        });
      });
      return parts;
    }

    case "equipment":
      return [
        {
          id: "equipment",
          question:
            "What equipment can you use? For example: resistance bands, dumbbells, an exercise mat, an exercise bike, a cane or walker, or a wheelchair. Name everything you have, or say none.",
          shown: EQUIPMENT_OPTIONS.map((e) => e.label),
          listenMs: 15000,
          local: (text) => {
            if (isNone(text)) return ["none"];
            const ids = matchEquipment(text);
            return ids.length ? ids : undefined;
          },
          ai: (text) => ({
            prompt:
              "A person lists the exercise equipment they have. Map each item to an id from this list and return only ids from the list: " +
              JSON.stringify(EQUIPMENT_OPTIONS.map(({ id, label, desc }) => ({ id, label, desc }))) + ". " +
              'If they have nothing, return ["none"]. Return JSON { equipment: [ids] }. They said: ' + text,
            schema: { type: "object", properties: { equipment: { type: "array", items: { type: "string" } } }, required: ["equipment"] },
            pick: (res) => {
              const ids = normalizeEquipment(res.equipment);
              return ids.length ? ids : undefined;
            },
          }),
          readBack: (ids) =>
            ids.includes("none") ? "no equipment" : list(ids.map((id) => (EQUIPMENT_OPTIONS.find((e) => e.id === id) || {}).label || id)),
          // Only ids from EQUIPMENT_OPTIONS. "none" never sits beside real equipment.
          apply: (ids) => ({ equipment: normalizeEquipment(ids) }),
        },
      ];

    default:
      return [];
  }
}

// Turns what was heard into a value for one part. `askAi(prompt, schema)` makes the
// openaiChat call and returns the parsed object, or null when the call failed.
export async function resolveAnswer(part, text, data, askAi) {
  let value = part.local ? part.local(text, data) : undefined;
  if (value === undefined && part.ai) {
    const spec = part.ai(text, data);
    const result = await askAi(spec.prompt, spec.schema, spec.timeoutMs);
    if (result && typeof result === "object") value = spec.pick(result, text, data);
    else if (part.fallback) value = part.fallback(text, data);
  }
  return value;
}
