// Ability changes over time (owner's request, Dec 20, 2026): after a stroke, for example, an
// affected side often gets stronger with time and therapy. Two things move the workouts:
// - difficulty_shift (-2 to 2): how the last workouts felt. Too hard or something hurt eases the
//   next ones at once; too easy raises them one notch at a time. workoutBuilder.js reads it.
// - side_severity: how well each arm and leg on an affected side moves. After several workouts
//   in a row felt too easy, the app asks, on the screen only, whether that side has got
//   stronger, and lowers the saved level one step on a yes. The Coach can change it too.
// No React here, so it can be tested on its own.

export const FELT = ["too_easy", "about_right", "too_hard"];
export const EASY_STREAK_TO_ASK = 3;
const LEVELS = ["none", "mild", "moderate", "severe"];
const clampShift = (n) => Math.max(-2, Math.min(2, Math.round(Number(n) || 0)));

/** The profile changes after one workout's feedback. Answers {} when nothing changes. */
export function nextDifficulty(profile, felt, hurt) {
  const p = profile || {};
  const shift = clampShift(p.difficulty_shift);
  const streak = Math.max(0, Math.round(Number(p.easy_streak) || 0));
  if (hurt === true || felt === "too_hard") {
    return { difficulty_shift: clampShift(Math.min(shift, 0) - 1), easy_streak: 0 };
  }
  if (felt === "too_easy") return { difficulty_shift: clampShift(shift + 1), easy_streak: streak + 1 };
  if (felt === "about_right") return streak ? { easy_streak: 0 } : {};
  return {};
}

// The arm and leg levels saved for one-side weakness that could still improve.
function affectedLimbs(sideSeverity) {
  const out = [];
  const s = sideSeverity && typeof sideSeverity === "object" ? sideSeverity : {};
  ["left", "right"].forEach((side) => ["arm", "leg"].forEach((limb) => {
    const level = s[side] && s[side][limb];
    if (LEVELS.indexOf(level) > 0) out.push({ side, limb, level });
  }));
  return out;
}

/** True when the app should ask whether the affected side got stronger. */
// Only for one-side weakness (the two sides differ, as after a stroke): someone whose legs are both
// paralysed (for example a spinal cord injury) is never asked whether a leg got stronger.
export function oneSided(sideSeverity) {
  const s = sideSeverity && typeof sideSeverity === "object" ? sideSeverity : {};
  const lvl = (side, limb) => (s[side] && LEVELS.includes(s[side][limb]) ? s[side][limb] : "none");
  return ["arm", "leg"].some((limb) => lvl("left", limb) !== lvl("right", limb));
}

export function shouldAskStronger(profile) {
  const p = profile || {};
  return (Number(p.easy_streak) || 0) >= EASY_STREAK_TO_ASK && affectedLimbs(p.side_severity).length > 0 &&
    oneSided(p.side_severity);
}

/** "your right arm and right leg", for the question. */
export function affectedInWords(sideSeverity) {
  const parts = affectedLimbs(sideSeverity).map(({ side, limb }) => `${side} ${limb}`);
  if (!parts.length) return "";
  return "your " + (parts.length === 1 ? parts[0] : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1]);
}

/** One step better for every affected arm and leg (severe to moderate, moderate to mild, mild to none). */
export function oneStepStronger(sideSeverity) {
  const s = sideSeverity && typeof sideSeverity === "object" ? sideSeverity : {};
  const next = {};
  ["left", "right"].forEach((side) => {
    if (!s[side] || typeof s[side] !== "object") return;
    next[side] = { ...s[side] };
    ["arm", "leg"].forEach((limb) => {
      const i = LEVELS.indexOf(next[side][limb]);
      if (i > 0) next[side][limb] = LEVELS[i - 1];
    });
  });
  return next;
}
