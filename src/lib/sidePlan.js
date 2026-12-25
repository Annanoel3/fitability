// What workouts do with a weaker side (owner's request, Dec 24, 2026).
// A weaker side is not simply avoided. After a stroke, and in most rehab, people are told to
// work the weaker side so it can come back, at the level it is at. Some people are told the
// opposite for their condition (rest or protect that side). So the profile holds a plan:
//   side_plan "work" = work the weaker side too, at its own level (also used when nothing is chosen)
//   side_plan "rest" = go easy on it; the stronger side does the work
// Sources read Dec 24, 2026: American Heart Association / American Stroke Association 2026
// guideline for adult stroke rehabilitation (strength training of the more-affected leg, task
// practice with the affected arm), Canadian Stroke Best Practice Recommendations (training
// should encourage use of the affected arm; never pull on it), Academy of Neurologic Physical
// Therapy fact sheet on post-polio (weak muscles are not pushed to fatigue).
// No React here, so it can be tested on its own.

export const SIDE_PLANS = ["work", "rest"];
const LEVELS = ["none", "mild", "moderate", "severe"];

export function cleanSidePlan(value) {
  return SIDE_PLANS.includes(value) ? value : "";
}

/** The plan in use. Nothing chosen means the weaker side is worked, at its own level. */
export function sidePlanOf(profile) {
  return cleanSidePlan(profile && profile.side_plan) || "work";
}

const rank = (sideSeverity, side, limb) => {
  const s = sideSeverity && typeof sideSeverity === "object" ? sideSeverity[side] : null;
  const i = s && typeof s === "object" ? LEVELS.indexOf(s[limb]) : -1;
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
  if (sidePlanOf(p) === "rest") {
    return "You asked us to go easy on your " + words + ". Let your stronger side do the work, and leave " +
      (many ? "them" : "it") + " out of anything that loads " + (many ? "them" : "it") + ".";
  }
  return "Your " + words + " " + (many ? "are" : "is") + " weaker, so work " + (many ? "them" : "it") +
    " too, at " + (many ? "their" : "its") + " own level. A smaller movement, fewer reps or less weight on that side is fine, " +
    "and your stronger hand can help. Stop if it hurts.";
}
