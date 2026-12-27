// The words stored on every exercise, and the one rule that decides whether a person may see it.
//
// restriction_tags on an exercise say what the movement NEEDS or LOADS (for example it needs
// standing, or it bends the spine forward). src/lib/userTags.js gives each person the same words
// from their profile. If a person has any tag the exercise carries, the exercise is hidden.
//
// The rules were written from these public sources (read December 2026):
// heart: British Heart Foundation, American College of Sports Medicine, American Heart
//   Association, Cleveland Clinic, Mayo Clinic (blood pressure)
// lungs: COPD Foundation, American Lung Association
// bones and joints: Royal Osteoporosis Society, MedlinePlus (hip precautions), AAOS OrthoInfo,
//   NHS (knee replacement, sciatica, slipped disc, scoliosis, neck pain, whiplash), Alberta
//   Health Services (spinal fusion), Mayo Clinic (arthritis), Ehlers-Danlos Society
// pregnancy and after birth: UCSF Health, ACOG, Mayo Clinic, Cleveland Clinic (diastasis recti)
// nerves and balance: Vestibular Disorders Association, NHS (falls, balance), Parkinson's
//   Foundation, American Heart Association and University of Michigan (stroke), MS Society UK,
//   Mayo Clinic (MS), MSKTC (brain injury, spinal cord injury), Epilepsy Action
// fatigue and muscle conditions: CDC (ME/CFS), NICE NG193 (chronic pain), NHS
//   (fibromyalgia), Muscular Dystrophy UK, Muscular Dystrophy Association
// limbs and wheelchairs: Amputee Coalition, NCHPAD, Christopher Reeve Foundation, Paralyzed
//   Veterans of America guideline
// other: American Cancer Society, National Kidney Foundation, American Diabetes Association,
//   North American Thrombosis Forum, United Ostomy Associations of America, Alzheimer's Society
// The full notes with links are kept with the project files (rubric.md).
//
// Some exercises still carry older words such as "heart_condition" or "osteoporosis".
// Nothing in this app reads them any more; they are simply ignored.

import { difficultyAllowed } from "./userTags.js";
import { fitsPlace } from "./workoutPlace.js";

// Shown as: "Not for people who ..."
export const RESTRICTION_LABELS = {
  cannot_stand: "cannot stand",
  holding_on: "can only stand while holding on to something",
  no_standing_frame: "should ask their therapist before standing in a frame",
  no_legs: "cannot move their legs",
  single_leg_amputation: "have one working leg",
  no_arms: "cannot use their arms",
  no_bilateral_arms: "have one working arm",
  no_grip: "cannot grip",
  no_floor: "cannot get down to the floor and back up",
  no_supine: "cannot lie on their back",
  no_prone: "cannot lie on their front",
  no_kneeling: "cannot kneel",
  very_low_mobility: "have very limited movement",
  bedridden: "exercise in bed",
  no_high_impact: "need to avoid jumping and jarring moves",
  no_spinal_flexion: "need to avoid bending the spine forward",
  no_spinal_extension: "need to avoid arching the back",
  no_twisting: "need to avoid twisting the trunk",
  no_overhead_press: "need to avoid lifting overhead",
  no_abdominal_strain: "need to avoid straining the belly",
  no_strain: "need to avoid heavy straining or holding their breath",
  no_exhaustive: "need to avoid very tiring effort",
  no_head_inversion: "get dizzy when the head moves or when lying down",
  balance_issues: "have balance problems",
  no_pivoting: "need to avoid twisting on a planted foot",
  hypermobility: "have very flexible joints that slip easily",
  seizure_risk: "have seizures",
  knee_pain: "have knee pain",
  hip_pain: "have hip pain",
  hip_replacement: "have a hip replacement",
  ankle_pain: "have ankle or foot pain",
  shoulder_injury: "have a shoulder problem",
  elbow_injury: "have an elbow problem",
  wrist_injury: "have a wrist problem",
  neck_injury: "have a neck problem",
  back_pain: "have back pain",
};

export const EQUIPMENT_LABELS = {
  chair: "a sturdy chair",
  wall: "a wall",
  mat: "an exercise mat",
  dumbbells: "dumbbells",
  resistance_bands: "a resistance band",
  cane_walker: "your cane or walker",
  wheelchair: "your wheelchair",
  stationary_bike: "an exercise bike",
  treadmill: "a treadmill",
  standing_frame: "your standing frame",
  arm_bike: "an arm bike",
  rowing_machine: "a rowing machine",
  elliptical: "an elliptical",
  step: "a step",
  bench: "an exercise bench",
  pool: "a swimming pool",
  pull_up_bar: "a pull-up bar",
  medicine_ball: "a medicine ball",
  ball: "a small soft ball",
  punching_bag: "a punching bag",
  foam_roller: "a foam roller",
  jump_rope: "a jump rope",
};

// Plain words for the restriction tags of one exercise (older, unused words are left out).
export function restrictionWords(exercise) {
  const tags = Array.isArray(exercise?.restriction_tags) ? exercise.restriction_tags : [];
  return tags.map((t) => RESTRICTION_LABELS[t]).filter(Boolean);
}

export function equipmentWords(exercise) {
  const tags = Array.isArray(exercise?.equipment_tags) ? exercise.equipment_tags : [];
  return tags.map((t) => EQUIPMENT_LABELS[t] || String(t).replace(/_/g, " "));
}

// May this person be given this exercise?
// ctx = { restriction: Set, conditions: Set, equipment: Set, hiddenIds: Set }
// options.forWorkout = true also leaves out versions written for a group the person is not in
// (for example "PD: ..." for someone without Parkinson's), so workouts are not filled with them.
// A few library versions name their group only in the name ("Dementia Friendly",
// "(CP / Stroke)", "MS ...") and have no audience set. Read the group from the name so
// they are treated like every other group version.
const NAMED_AUDIENCE = [
  [/\bdementia\b/i, ["intellectual_disability"]],
  [/\(\s*cp\s*\/\s*stroke\s*\)/i, ["cerebral_palsy", "stroke"]],
  [/^ms\b/i, ["multiple_sclerosis"]],
];
export function audienceOf(exercise) {
  const ex = exercise || {};
  const set = Array.isArray(ex.audience) ? ex.audience.filter(Boolean) : [];
  if (set.length > 0) return set;
  const name = typeof ex.name === "string" ? ex.name : "";
  for (const [re, groups] of NAMED_AUDIENCE) { if (re.test(name)) return groups; }
  return [];
}

// A standing exercise whose own steps say to hold or lean on something firm the whole time.
const HOLDS_ON = /\b(hold|holding|hands? on|fingertips on|lean|leaning)\b[^.\n]{0,60}\b(chair|counter|worktop|wall|rail|sink|table|walker|bar|support)\b/i;
const LETS_GO = /\b(let go|without (holding|support)|no hands|hands? free|one hand off|lift (your|both) hands? off|step away)\b/i;
// Both feet stay down: no walking, stepping, one-leg moves, squats or push-ups for this group.
const FEET_MOVE = /\b(walk\w*|march\w*|step\w*|lung\w*|squat\w*|push-?ups?|leg (raise|lift|swing)s?|kick\w*|hamstring curls?|abduction|(one|single)[- ](leg|foot)|tandem|jog\w*|jump\w*)\b|\blift (one|a|your) (leg|foot|knee)|\blift leg/i;
export function isHeldStanding(exercise) {
  const ex = exercise || {};
  const steps = String(ex.instructions || "");
  // Standing up from a chair by pushing on its armrests counts too: the hands stay on the chair,
  // and it is the standing move this group already does to get from a chair to a bed.
  const pushesUp = /\bsit to stand\b/i.test(ex.name || "") && /\barmrests?\b/i.test(steps);
  return (ex.difficulty === "Beginner" || ex.difficulty === "Easy") && !LETS_GO.test(steps) &&
    (pushesUp || (HOLDS_ON.test(steps) && !FEET_MOVE.test(`${ex.name || ""}. ${steps}`)));
}

export function exerciseAllowed(exercise, ctx, options = {}) {
  const ex = exercise || {};
  if (ex.retired === true) return false;
  if (ctx.hiddenIds && ctx.hiddenIds.has(ex.id)) return false;

  const needs = Array.isArray(ex.equipment_tags) ? ex.equipment_tags : [];
  if (!needs.every((e) => ctx.equipment.has(e))) return false;
  // One workout stays in one spot (options.place: chair, bed, standing or floor).
  if (options.place && !fitsPlace(ex, options.place)) return false;

  // An exercise the person added themselves has no checked tags. It is theirs to choose,
  // so it is listed (clearly marked) but only the equipment rule applies.
  if (ex.is_custom === true) return true;

  const tags = Array.isArray(ex.restriction_tags) ? ex.restriction_tags : [];
  if (tags.some((t) => ctx.restriction.has(t))) return false;
  if (!difficultyAllowed(ex.difficulty, ctx.restriction)) return false;
  // Someone who exercises in bed only gets exercises checked as doable in bed.
  if (ctx.restriction.has("bedridden")) {
    const suit = Array.isArray(ex.suitable_for_tags) ? ex.suitable_for_tags : [];
    if (!suit.includes("bed_friendly")) return false;
  }

  if (options.forWorkout) {
    // A standing frame holds the person up, so its owner gets these even when they cannot stand alone.
    const inFrame = needs.includes("standing_frame");
    // Someone who exercises seated (in a chair or a wheelchair) gets seated workouts: nothing that
    // needs standing or a move onto a bed or a mat. People in bed are handled above.
    // The exception is a workout they chose to do on a bed: then lying-down exercises are the point.
    const onBed = options.place === "bed";
    if (!inFrame && ctx.restriction.has("cannot_stand") && !ctx.restriction.has("bedridden") &&
        (ex.position === "Standing" || (ex.position === "Lying down" && !onBed))) return false;
    // Uses a wheelchair and chose some standing: seated, or standing with a firm hold, easy ones only.
    if (!inFrame && ctx.restriction.has("holding_on") && !ctx.restriction.has("cannot_stand") &&
        ((ex.position === "Lying down" && !onBed) || (ex.position === "Standing" && !isHeldStanding(ex)))) return false;
    const audience = audienceOf(ex);
    if (audience.length > 0 && !audience.some((a) => ctx.conditions.has(a))) return false;
  }
  return true;
}

// Groups used by the "version written for" field on exercises → words for the library page.
export const AUDIENCE_LABELS = {
  leg_amputee: "people with a leg amputation",
  bilateral_leg_amputee: "people with both legs amputated",
  arm_amputee: "people with an arm amputation",
  bilateral_arm_amputee: "people with both arms amputated",
  arthritis: "people with arthritis",
  balance_disorder: "people with balance problems",
  cane_user: "people who use a cane",
  walker_user: "people who use a walker",
  cerebral_palsy: "people with cerebral palsy",
  hypermobility: "people with hypermobile joints",
  older_adult: "older adults",
  fibromyalgia: "people with fibromyalgia",
  intellectual_disability: "people with an intellectual or developmental disability",
  muscular_dystrophy: "people with muscular dystrophy",
  multiple_sclerosis: "people with multiple sclerosis",
  higher_weight: "people in larger bodies",
  paraplegia: "people with paralysis of the legs",
  parkinsons: "people with Parkinson's",
  post_surgery: "people recovering from surgery",
  quadriplegia: "people with paralysis of the arms and legs",
  spinal_cord_injury: "people with a spinal cord injury",
  stroke: "people recovering from a stroke",
  hand_0: "people working on a weaker hand", hand_1: "people working on a weaker hand",
  hand_2: "people working on a weaker hand", hand_3: "people working on a weaker hand",
  arm_0: "people working on a weaker arm", arm_1: "people working on a weaker arm",
  arm_2: "people working on a weaker arm", arm_3: "people working on a weaker arm",
  foot_0: "people working on a weaker foot", foot_1: "people working on a weaker foot", foot_2: "people working on a weaker foot",
  leg_0: "people working on a weaker leg", leg_1: "people working on a weaker leg",
  leg_2: "people working on a weaker leg", leg_3: "people working on a weaker leg",
  tight_hand: "people with a tight or stiff hand", tight_arm: "people with a tight or stiff arm",
  tight_foot: "people with a tight or stiff ankle or foot", tight_leg: "people with a tight or stiff leg",
  copd: "people with a lung condition",
  heart_condition: "people with a heart condition",
  low_vision: "people who are blind or have low vision",
  knee_pain: "people with knee pain",
  wheelchair_user: "wheelchair users",
  vestibular: "people doing vestibular rehab with a clinician",
  brain_injury: "people with a brain injury",
  autism: "people who like calming pressure",
};

// A few profile conditions count as belonging to a wider group of exercise versions.
export function audienceKeysFor(conditions, restriction) {
  const out = new Set(conditions || []);
  if (out.has("recent_surgery") || out.has("abdominal_surgery")) out.add("post_surgery");
  if (out.has("rheumatoid_arthritis")) out.add("arthritis");
  if (out.has("quadriplegia") || out.has("paraplegia")) out.add("spinal_cord_injury");
  if (out.has("bilateral_leg_amputee")) out.add("wheelchair_user");
  if (out.has("partial_paralysis")) out.add("stroke");
  // One weaker side that the person is working on gets the one-side recovery versions too.
  if (out.has("one_side_rehab")) out.add("stroke");
  if (out.has("dementia")) out.add("intellectual_disability");
  if (out.has("vertigo") || out.has("neuropathy")) out.add("balance_disorder");
  if (restriction && restriction.has("knee_pain")) out.add("knee_pain");
  if (restriction && restriction.has("balance_issues")) out.add("balance_disorder");
  if (restriction && restriction.has("cannot_stand")) out.add("wheelchair_user");
  return out;
}
