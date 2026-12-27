// What workouts do with a weaker side (owner's requests, Dec 24, 2026).
//
// 1. A weaker side is not simply avoided. What to do with it depends on WHY it is weak:
//    "work"   = build it back up, at the level it is at. For weakness from a stroke, a brain
//               injury, cerebral palsy and other causes that do not get worse by themselves.
//               Also used when nothing else is known.
//    "gentle" = keep it moving, but never push it. For conditions where weak muscles tire
//               easily or keep getting weaker (MS, post-polio, ALS, muscular dystrophy...).
//    "rest"   = leave it out. Only when the person was told to rest or protect it, or it is
//               freshly injured. The stronger side does the work.
//    The person's own choice (side_plan on the profile) always wins. With none, the app reads
//    their conditions and their own words (planFromProfile).
// 2. Every stroke is different. For an arm or a leg that is clearly weaker or barely moves,
//    the profile can also hold what that hand, arm, foot and leg can do right now (side_moves),
//    from "cannot move it" to "can pick things up". Workouts start at that point, even if that
//    is wiggling a finger: the matching small-movement exercises are offered (moveKeys).
//
// Sources read Dec 24, 2026: American Heart Association / American Stroke Association 2026
// guideline for adult stroke rehabilitation; Canadian Stroke Best Practice Recommendations (use
// the affected arm in training; never pull on it); GRASP home arm and hand programme (University
// of British Columbia); NCHPAD resistance training for people with physical disabilities
// (non-progressive conditions can work harder than progressive ones); Academy of Neurologic
// Physical Therapy fact sheets on post-polio and ALS; University of Michigan ALS therapy
// protocol; Muscular Dystrophy UK.
// Stroke leaflets read Dec 25, 2026, for the exercises written for a side that has lost movement
// (massage and firm pressure by the stronger hand, helped stretches and bends, leaning on the
// elbow or on a table, bed exercises, picturing a movement): Stroke Foundation of New Zealand
// "Your Guide to Exercise after a Stroke"; NHS Fife "How to look after your arm following a
// stroke"; Sherwood Forest Hospitals "Assisting hand and arm recovery (after a stroke)";
// University Hospitals Plymouth upper limb care leaflet; Royal Wolverhampton "Weight bearing on
// arm"; National University Hospital Singapore stroke arm and leg exercise sheets; UW Medicine
// "Range of Motion" self-exercise programme; GRASP (University of British Columbia).
// No React here, so it can be tested on its own.
import { conditionKeyFromLabel } from "./conditionList.js";

export const SIDE_PLANS = ["work", "gentle", "rest"];
export const SIDE_PLAN_LABELS = {
  work: "Work that side too, at its own level",
  gentle: "Keep that side moving, gently",
  rest: "Go easy on that side",
};
const LEVELS = ["none", "mild", "moderate", "severe"];
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

export function cleanSidePlan(value) {
  return SIDE_PLANS.includes(value) ? value : "";
}

// Conditions where weak muscles are kept moving but not pushed.
const GENTLE_KEYS = ["muscular_dystrophy", "multiple_sclerosis", "chronic_fatigue"];
const GENTLE_WORDS = /\b(post[- ]?polio|polio|als|lou gehrig'?s?|motor neuron\w*|muscular dystrophy|duchenne|myotonic|spinal muscular atrophy|myasthenia|guillain|cidp|charcot[- ]marie|multiple sclerosis|ms|myositis|me\/cfs|chronic fatigue)\b/i;
// Causes that do not get worse by themselves: the weaker side is worked.
const WORK_KEYS = ["stroke", "partial_paralysis", "brain_injury", "cerebral_palsy", "spinal_cord_injury"];
const WORK_WORDS = /\b(strokes?|hemipleg\w*|hemipares\w*|brain injur\w*|tbi|cerebral palsy|rehab\w*|physio\w*|(physical|occupational) therap\w*)\b/i;
// Words about resting or protecting it: nothing is decided from the condition then.
const REST_WORDS = /\b(rest(ing)?|protect\w*|stay off|keep off|keep it still|immobili[sz]\w*|(not|n't|never) (to )?(use|exercise|work|move|lift|load|put weight)\w*)\b/i;

/** "gentle", "work" or "" from condition keys and free text. Gentle wins when both fit. */
export function planFromText(text, keys) {
  const t = String(text || "");
  const k = Array.isArray(keys) ? keys : [];
  if (k.some((x) => GENTLE_KEYS.includes(x)) || GENTLE_WORDS.test(t)) return "gentle";
  if (REST_WORDS.test(t)) return "";
  if (k.some((x) => WORK_KEYS.includes(x)) || WORK_WORDS.test(t)) return "work";
  return "";
}

function profileText(p) {
  const parts = [];
  if (typeof p.about_me === "string") parts.push(p.about_me);
  if (isObj(p.zone_descriptions)) Object.values(p.zone_descriptions).forEach((v) => { if (typeof v === "string") parts.push(v); });
  (Array.isArray(p.body_limitations) ? p.body_limitations : []).forEach((v) => { if (typeof v === "string") parts.push(v); });
  if (typeof p.risk_factor_other === "string") parts.push(p.risk_factor_other);
  (Array.isArray(p.disabilities) ? p.disabilities : []).forEach((v) => { if (typeof v === "string") parts.push(v); });
  // While setup is still a chat, their messages are the only place the cause is written.
  (Array.isArray(p._chat) ? p._chat : []).forEach((m) => { if (m && m.role === "user" && typeof m.content === "string") parts.push(m.content); });
  return parts.join("\n");
}

/** What their conditions and own words say, with no choice of their own: "gentle", "work" or "". */
export function planFromProfile(profile) {
  const p = profile || {};
  const keys = (Array.isArray(p.disabilities) ? p.disabilities : []).map((l) => conditionKeyFromLabel(l)).filter(Boolean);
  return planFromText(profileText(p), keys);
}

// Causes where standing is known to come back with practice. Only these people are asked whether
// they can stand up to move from their chair to a bed (Anna, Dec 26 2026): the question fits
// someone working on it after a stroke, and would be insulting to someone with a spinal cord injury.
const IMPROVE_KEYS = ["stroke", "brain_injury"];
const IMPROVE_WORDS = /\b(strokes?|hemipleg\w*|hemipares\w*|brain injur\w*|tbi|guillain\w*)\b/i;
const LASTING_KEYS = ["spinal_cord_injury", "paraplegia", "quadriplegia", "bilateral_leg_amputee", "leg_amputee", "muscular_dystrophy", "spina_bifida"];
const LASTING_WORDS = /\b(spinal cord|parapleg\w*|quadripleg\w*|tetrapleg\w*|amput\w*|spina bifida|muscular dystrophy|als|motor neuron\w*|paraly[sz]ed from the)\b/i;
export function mayRegainStanding(profile) {
  const p = profile || {};
  const keys = (Array.isArray(p.disabilities) ? p.disabilities : []).map((l) => conditionKeyFromLabel(l)).filter(Boolean);
  const t = profileText(p);
  if (keys.some((k) => LASTING_KEYS.includes(k)) || LASTING_WORDS.test(t)) return false;
  return keys.some((k) => IMPROVE_KEYS.includes(k)) || IMPROVE_WORDS.test(t);
}

/** The plan in use: their choice, else what their conditions say, else work it at its own level. */
export function sidePlanOf(profile) {
  return cleanSidePlan(profile && profile.side_plan) || planFromProfile(profile) || "work";
}

const rank = (sideSeverity, side, limb) => {
  const s = isObj(sideSeverity) ? sideSeverity[side] : null;
  const i = isObj(s) ? LEVELS.indexOf(s[limb]) : -1;
  return i > 0 ? i : 0;
};

/** The arm and the leg that are weaker than the same limb on the other side: [{ side, limb, level }]. */
export function weakerLimbs(sideSeverity) {
  const out = [];
  ["arm", "leg"].forEach((limb) => {
    const left = rank(sideSeverity, "left", limb);
    const right = rank(sideSeverity, "right", limb);
    if (left === right) return;
    const side = left > right ? "left" : "right";
    out.push({ side, limb, level: LEVELS[Math.max(left, right)] });
  });
  return out;
}

const joined = (parts) => (parts.length <= 1 ? parts.join("") : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1]);

/** "left arm and left leg", or "" when the two sides are the same. */
export function weakerInWords(sideSeverity) {
  return joined(weakerLimbs(sideSeverity).map(({ side, limb }) => side + " " + limb));
}

/* ───────── what the weaker hand, arm, foot and leg can do right now ───────── */

// Lowest first. The position in the list is the level used to choose exercises.
export const MOVE_OPTIONS = {
  hand: [["none", "Cannot move it"], ["flicker", "Can wiggle the fingers a little"], ["fist", "Can open and close it"], ["grasp", "Can pick things up and let go"]],
  arm: [["none", "Cannot lift it"], ["little", "Can shrug or move it a little"], ["part", "Can lift it part of the way"], ["shoulder", "Can lift it to shoulder height"]],
  foot: [["none", "Cannot move it"], ["toes", "Can wiggle the toes"], ["ankle", "Can move the ankle up and down"]],
  leg: [["none", "Cannot lift it"], ["slide", "Can slide the foot along the floor"], ["lift", "Can lift the knee when sitting"], ["stand", "Can stand on it, with or without support"]],
};
export const MOVE_PARTS = ["hand", "arm", "foot", "leg"];
const LIMB_OF = { hand: "arm", arm: "arm", foot: "leg", leg: "leg" };
const idsOf = (part) => MOVE_OPTIONS[part].map(([id]) => id);

/** Only the app's own values are kept: { hand, arm, foot, leg }. */
export function cleanSideMoves(value) {
  const out = {};
  if (!isObj(value)) return out;
  MOVE_PARTS.forEach((part) => { if (idsOf(part).includes(value[part])) out[part] = value[part]; });
  return out;
}

/** Which parts are asked about: the weaker arm and leg that are clearly weaker or barely move. */
export function movePartsFor(profile) {
  const p = profile || {};
  if (sidePlanOf(p) === "rest") return [];
  const limbs = weakerLimbs(p.side_severity).filter((l) => l.level === "moderate" || l.level === "severe");
  return MOVE_PARTS.filter((part) => limbs.some((l) => l.limb === LIMB_OF[part]))
    .map((part) => ({ part, side: limbs.find((l) => l.limb === LIMB_OF[part]).side }));
}

/**
 * The level of each weaker part, 0 = cannot move it: { hand: 1, arm: 2, ... }. From what they said
 * it can do; without that, from how weak the limb is (barely moves = 0, clearly weaker = the
 * middle, a little weaker = the top).
 */
export function partLevels(profile) {
  const p = profile || {};
  const moves = cleanSideMoves(p.side_moves);
  const out = {};
  weakerLimbs(p.side_severity).forEach(({ limb, level }) => {
    MOVE_PARTS.filter((part) => LIMB_OF[part] === limb).forEach((part) => {
      const ids = idsOf(part);
      const top = ids.length - 1;
      if (moves[part] && level !== "mild") out[part] = ids.indexOf(moves[part]);
      else out[part] = level === "severe" ? 0 : level === "moderate" ? Math.min(2, top) : top;
    });
  });
  return out;
}

/** The parts that cannot move or only flicker: movement there is lost, not just weak. */
export function lostParts(profile) {
  if (sidePlanOf(profile) === "rest") return [];
  return Object.entries(partLevels(profile)).filter(([, level]) => level <= 1).map(([part]) => part);
}

/** Keys that bring in the exercises written for that level: ["hand_1", "arm_2", ...]. None when resting it. */
export function moveKeys(profile) {
  if (sidePlanOf(profile) === "rest") return [];
  return Object.entries(partLevels(profile)).map(([part, level]) => part + "_" + level);
}

/** "left hand: can wiggle the fingers a little; left arm: can lift it part of the way", or "". */
export function movesInWords(profile) {
  const p = profile || {};
  const moves = cleanSideMoves(p.side_moves);
  return movePartsFor(p).filter(({ part }) => moves[part]).map(({ part, side }) => {
    const label = MOVE_OPTIONS[part].find(([id]) => id === moves[part])[1];
    return side + " " + part + ": " + label.charAt(0).toLowerCase() + label.slice(1);
  }).join("; ");
}

/* ───────── tight or stiff parts on the weaker side (spasticity) ───────── */

// Slow stretching and slow, steady movement are the standard self-care for tightness (NHS Tayside
// and Oxford Centre for Enablement patient leaflets, American Stroke Association; read Dec 25,
// 2026). So tight parts get a slow stretch and slow movements, never fast or bouncing ones.
export const TIGHT_PARTS = ["hand", "arm", "foot", "leg"];
export const TIGHT_LABELS = { hand: "Hand or fingers", arm: "Elbow or shoulder", foot: "Ankle or foot", leg: "Knee or hip" };

/** ["hand", "foot"], ["none"] when they said nothing is tight, or [] when it was never answered. */
export function cleanSideTight(value) {
  const list = Array.isArray(value) ? value : [];
  const parts = TIGHT_PARTS.filter((part) => list.includes(part));
  return parts.length ? parts : list.includes("none") ? ["none"] : [];
}

const tightParts = (profile) => {
  const p = profile || {};
  if (sidePlanOf(p) === "rest" || !weakerLimbs(p.side_severity).length) return [];
  return cleanSideTight(p.side_tight).filter((part) => part !== "none");
};

/** Keys that bring in the slow stretch for each tight part: ["tight_hand", ...]. */
export function tightKeys(profile) {
  return tightParts(profile).map((part) => "tight_" + part);
}

/** "left hand and left foot", or "". */
export function tightInWords(profile) {
  const p = profile || {};
  const limbs = weakerLimbs(p.side_severity);
  return joined(tightParts(p).map((part) => {
    const limb = limbs.find((l) => l.limb === LIMB_OF[part]) || limbs[0];
    return limb.side + " " + part;
  }));
}

/**
 * One or two plain sentences for the person, shown before a workout starts and read out with
 * audio coaching. "" when no side is weaker than the other.
 */
export function sideNote(profile) {
  const p = profile || {};
  const limbs = weakerLimbs(p.side_severity);
  if (!limbs.length) return "";
  const words = weakerInWords(p.side_severity);
  const many = limbs.length > 1;
  const plan = sidePlanOf(p);
  if (plan === "rest") {
    return "This workout goes easy on your " + words + ". Let your stronger side do the work, and leave " +
      (many ? "them" : "it") + " out of anything that loads " + (many ? "them" : "it") + ".";
  }
  const tight = tightInWords(p) ? " Move your tight " + tightInWords(p) + " slowly and smoothly, and never force a stretch." : "";
  if (plan === "gentle") {
    return "Your " + words + " " + (many ? "are" : "is") + " weaker. Keep " + (many ? "them" : "it") +
      " moving gently: small, comfortable movements, no added weight on that side, and stop well before it feels tired." + tight;
  }
  // A side that has lost its movement is not "a bit weaker" (owner, Dec 25, 2026: a stroke can take
  // the function away completely). The workout is then built from what does move, and that side
  // only gets what the person said it can do. Nobody is told to work a limb that cannot move.
  if (lostParts(p).length) {
    return "This workout is built from what you can move. For your " + words + ", it uses what your stronger hand can do for " + (many ? "them" : "it") +
      " and what " + (many ? "they" : "it") + " can do today. Tap \"I can't do this one\" on anything that is not possible. " +
      "Exercises from your therapist fit that side best: add them under My PT plan on Home." + tight;
  }
  return "Your " + words + " " + (many ? "are" : "is") + " weaker, so work " + (many ? "them" : "it") +
    " too, at " + (many ? "their" : "its") + " own level. Small movements count. Fewer reps or less weight on that side is fine, " +
    "and your stronger hand can help. Stop if it hurts." + tight;
}
