// Turns a person's profile into exercise rules.
//
// How it works
// 1. Everything the person told us (body-map zones, what they typed or said about each zone,
//    risk factors, ability answers, activity level, conditions picked up at onboarding) is read
//    into a set of CONDITIONS (plain keys such as "heart_condition", "leg_amputee").
// 2. Each condition, zone and answer adds RESTRICTION tags. An exercise that carries any of a
//    person's restriction tags is never shown to them or put in their workouts.
// 3. CAPABILITY tags say what kind of exercise suits the person; they only change the order.
//
// The restriction and capability words are the same ones stored on every exercise.
// Their meaning is written down in src/lib/exerciseTags.js. The clinical sources behind the
// condition rules are listed there too.

import { conditionKeyFromLabel } from "./conditionList.js";
import { mayRegainStanding, moveKeys, sidePlanOf, tightKeys } from "./sidePlan.js";

export const DIFFICULTY_RANK = { Beginner: 1, Easy: 2, Moderate: 3, Advanced: 4 };

// ───────────────────────── body-map zones ─────────────────────────

const ZONE_JOINT = {
  head: "neck", neck: "neck",
  left_shoulder: "shoulder", right_shoulder: "shoulder",
  chest: "chest", upper_back: "back", lower_back: "back", abdomen: "abdomen",
  left_arm: "elbow", right_arm: "elbow", left_forearm: "elbow", right_forearm: "elbow",
  left_wrist: "wrist", right_wrist: "wrist",
  left_hip: "hip", right_hip: "hip",
  left_thigh: "thigh", right_thigh: "thigh",
  left_knee: "knee", right_knee: "knee",
  left_calf: "calf", right_calf: "calf",
  left_foot: "ankle", right_foot: "ankle",
};
const LEG_ZONES = new Set(["hip", "thigh", "knee", "calf", "ankle"]);
const ARM_ZONES = new Set(["shoulder", "elbow", "wrist"]);

const JOINT_TAG = {
  knee: "knee_pain", hip: "hip_pain", back: "back_pain", neck: "neck_injury",
  shoulder: "shoulder_injury", elbow: "elbow_injury", wrist: "wrist_injury",
  ankle: "ankle_pain", abdomen: "no_abdominal_strain",
};
const SEVERE_TAGS = {
  knee: ["no_kneeling", "no_high_impact"],
  hip: ["no_high_impact"],
  back: ["no_spinal_flexion", "no_twisting", "no_strain"],
  shoulder: ["no_overhead_press"],
  ankle: ["no_high_impact", "balance_issues"],
  abdomen: ["no_strain"],
  thigh: ["no_high_impact"],
  calf: ["no_high_impact"],
};

// Older profiles stored only a summary like "left knee: text; right hip: text".
const LABEL_TO_ZONE = (() => {
  const m = {};
  Object.keys(ZONE_JOINT).forEach((z) => { m[z.replace(/_/g, " ")] = z; });
  return m;
})();

function zoneSide(zoneId) {
  if (zoneId.startsWith("left_")) return "left";
  if (zoneId.startsWith("right_")) return "right";
  return null;
}

// ───────────────────────── text matching ─────────────────────────

// A match is ignored when the words just before it say the person does NOT have it
// ("no heart problems", "never had a seizure").
const NEGATION = /\b(?:no|not|never|without|denies|deny|negative for|free of|don'?t have|do not have|doesn'?t have|no history of|no longer have|not had|never had)\s+(?:(?:any|a|an|the|my|known|real|major|current)\s+){0,2}$/i;

function has(text, re) {
  if (!text) return false;
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m;
  while ((m = g.exec(text)) !== null) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (!NEGATION.test(before)) return true;
    if (m.index === g.lastIndex) g.lastIndex++;
  }
  return false;
}

// "I can't ...", "unable to ...", "trouble ...", "avoid ..."
const CANT = "(?:can ?not|can'?t|cant|unable to|not able to|no longer able to|difficulty|difficult to|trouble|hard (?:for me )?to|struggle(?:s)? to|shouldn'?t|should not|not allowed to|not supposed to|told not to|avoid|must not|painful to)\\s+(?:\\w+\\s+){0,3}?";
const cant = (rest) => new RegExp("\\b" + CANT + "(?:" + rest + ")", "i");

// Conditions that can be read from any text the person gave us.
const CONDITION_RULES = [
  ["heart_condition", /\b(heart (disease|failure|attacks?|conditions?|problems?|issues?|surgery|murmur|valve)|cardiac|cardiomyopathy|angina|stents?|bypass( surgery)?|pacemaker|defibrillator|a-?fib|atrial fib\w*|arrhythmia|coronary|congestive)\b/i],
  ["high_blood_pressure", /\b(high blood pressure|hypertension)\b/i],
  ["chest_pain_on_exertion", /\bchest (pains?|pressure|tightness)\b/i],
  ["copd", /\b(copd|emphysema|chronic bronchitis|pulmonary fibrosis|lung disease|interstitial lung)\b/i],
  ["asthma", /\basthma\w*\b/i],
  ["oxygen", /\b(on oxygen|oxygen[- ](tank|dependent|concentrator|therapy)|supplemental oxygen|uses? oxygen)\b/i],
  ["blood_clot", /\b(blood clots?|dvt|deep vein thrombosis|pulmonary embolism|thrombosis)\b/i],
  ["osteoporosis", /\b(osteoporosis|osteopenia|brittle bones?|fragile bones?|compression fractures?|osteogenesis)\b/i],
  ["rheumatoid_arthritis", /\b(rheumatoid|lupus|psoriatic arthritis|ankylosing)\b/i],
  ["arthritis", /\b(arthritis|osteoarthritis|arthritic|bone[- ]on[- ]bone)\b/i],
  ["hypermobility", /\b(ehlers[- ]danlos|heds|hypermobil\w*|eds)\b/i],
  ["knee_replacement", /\b(knee replacements?|replaced (my )?(left |right |both )?knees?|new knees?|total knee|knee arthroplasty)\b/i],
  ["hip_replacement", /\b(hip replacements?|replaced (my )?(left |right |both )?hips?|new hips?|total hip|hip arthroplasty)\b/i],
  ["herniated_disc", /\b(herniat\w*|slipped dis[ck]s?|bulging dis[ck]s?|ruptured dis[ck]s?|sciatica|degenerative dis[ck]\w*)\b/i],
  ["spinal_stenosis", /\bstenosis\b/i],
  ["spinal_fusion", /\b(spinal fusion|fused (spine|vertebra\w*|dis[ck]s?)|(lumbar|cervical|spine|back|neck) fusion|laminectomy)\b/i],
  ["scoliosis", /\b(scoliosis|kyphosis)\b/i],
  ["parkinsons", /\bparkinson'?s?\b/i],
  ["stroke", /\b(strokes?|hemipleg\w*|hemipares\w*)\b/i],
  ["multiple_sclerosis", /\b(multiple sclerosis|ms)\b/i],
  ["muscular_dystrophy", /\b(muscular dystrophy|duchenne|myotonic dystrophy|motor neuron\w*|spinal muscular atrophy)\b/i],
  ["cerebral_palsy", /\bcerebral palsy\b/i],
  ["brain_injury", /\b(tbi|brain injur\w*|concussions?|brain tumou?rs?|post[- ]concuss\w*)\b/i],
  ["neuropathy", /\b(neuropath\w*|drop foot|foot drop|numb(ness)? in (my |the |both )?(feet|foot|legs?|toes))\b/i],
  ["vertigo", /\b(vertigo|dizz\w*|vestibular|meniere'?s?|bppv|light[- ]?headed\w*)\b/i],
  ["seizures", /\b(seizures?|epilep\w*)\b/i],
  ["balance_disorder", /\b(balance (problems?|issues?|disorders?|difficult\w*|troubles?)|poor balance|bad balance|unsteady|fall risk|history of falls|falls? (often|a lot|frequently|easily)|fell (recently|last \w+|twice|again)|frail\w*|ataxia)\b/i],
  ["spinal_cord_injury", /\bspinal cord injur\w*\b/i],
  ["paraplegia", /\b(parapleg\w*|paraly[sz]\w* from the (waist|chest) down|paralysis of (the |my |both )?legs|(both )?legs (are )?paraly[sz]\w*)\b/i],
  ["quadriplegia", /\b(quadripleg\w*|tetrapleg\w*|paraly[sz]\w* from the neck down)\b/i],
  ["partial_paralysis", /\b(partial(ly)? paraly\w*|one side (is )?(weak\w*|paraly\w*)|weak(ness)? on (my |the |one )?(left|right|one) side|(left|right) side (is |was |got )?(weak\w*|paraly\w*))\b/i],
  ["bilateral_leg_amputee", /\b(double amput\w*|bilateral (leg |lower[- ]limb |lower )?amput\w*|both legs (were |are |have been |got )?amputat\w*|no legs|lost both (my )?legs|amput\w* (of )?both legs)\b/i],
  ["bilateral_arm_amputee", /\b(both arms (were |are |have been |got )?amputat\w*|no arms|lost both (my )?arms|bilateral (arm |upper[- ]limb |upper )amput\w*|amput\w* (of )?both arms)\b/i],
  ["leg_amputee", /\b((amput\w*|prosthe\w*)[^.;\n]{0,30}\b(legs?|foot|feet|knee|lower limb|below[- ]the[- ]knee|below[- ]knee|above[- ]the[- ]knee|above[- ]knee|lower)\b|(legs?|foot|lower limb|below[- ]knee|above[- ]knee)[^.;\n]{0,30}(amput\w*|prosthe\w*)|bka)\b/i],
  ["arm_amputee", /\b((amput\w*|prosthe\w*)[^.;\n]{0,30}\b(arms?|hands?|upper limb|below[- ]elbow|above[- ]elbow|upper)\b|(arms?|hands?|upper limb)[^.;\n]{0,30}(amput\w*|prosthe\w*))\b/i],
  ["wheelchair_user", /\bwheel ?chairs?\b/i],
  ["walker_user", /\b(walker|rollator|zimmer)\b/i],
  ["cane_user", /\b(cane|crutch(es)?|walking stick)\b/i],
  ["fibromyalgia", /\bfibro(myalgia)?\b/i],
  ["chronic_fatigue", /\b(chronic fatigue|me\/cfs|cfs|myalgic|long covid|post[- ]covid|pots|dysautonomia|post[- ]exertional)\b/i],
  ["diabetes", /\bdiabet\w*\b/i],
  ["cancer_treatment", /\b(chemo\w*|radiation (therapy|treatment)|cancer treatment|immunotherapy)\b/i],
  ["dialysis", /\bdialysis\b/i],
  ["pregnancy", /\b(pregnan\w*|expecting a baby|trimester)\b/i],
  ["postpartum", /\b(postpartum|post[- ]partum|gave birth|c[- ]section|cesarean|caesarean)\b/i],
  ["hernia", /\bhernias?\b/i],
  ["ostomy", /\b(ostomy|colostomy|ileostomy|urostomy|stoma)\b/i],
  ["abdominal_surgery", /\b(abdominal surgery|hysterectomy|appendectomy|gallbladder (surgery|removal)|diastasis( recti)?|tummy tuck|hernia repair)\b/i],
  ["recent_surgery", /\b(recent(ly)? (had )?(surgery|operation|hospitali[sz]\w*)|post[- ]?(surgery|surgical|op|operative)|recovering from (surgery|an operation)|just had surgery|surgery \(recent\)|had surgery (last|this) (week|month)|(days?|weeks?) (ago|since)[^.;\n]{0,20}(surgery|operation))\b/i],
  ["low_vision", /\b(blind\w*|low vision|vision loss|visual(ly)? impair\w*|macular|glaucoma)\b/i],
  ["hearing_loss", /\b(deaf\w*|hard of hearing|hearing (loss|impair\w*|aids?))\b/i],
  ["intellectual_disability", /\b(intellectual disab\w*|developmental disab\w*|down'?s? syndrome|learning disab\w*)\b/i],
  ["autism", /\b(autis\w*|asperger\w*)\b/i],
  ["dementia", /\b(dementia|alzheimer'?s?|memory loss|cognitive impair\w*)\b/i],
  ["anxiety_ptsd", /\b(ptsd|anxiety|depress\w*|panic attacks?)\b/i],
];

// Reasons not to put weight through the legs in a standing frame without a therapist's say-so.
// From the SCIRE supported standing guide and the exclusions in the SUMS standing frame trial (Dec 21, 2026).
const NO_FRAME = /\b(pressure (sores?|ulcers?|injur\w*|wounds?)|bed ?sores?|(foot|leg|heel|skin) (ulcers?|ulceration|wounds?)|open (sores?|wounds?)|(broken|fractured) (my |a |the )?(left |right )?(legs?|hips?|ankles?|foot|feet|femur|tibia|pelvis|knees?|spine|back)|(broke|fractured) (my |a |the )?(left |right )?(legs?|hips?|ankles?|foot|femur|tibia|pelvis|knees?|back)|(leg|hip|ankle|foot|femur|tibia|pelvi[sc]|knee|stress|spine|spinal|vertebral) fractures?|contractures?|heterotopic ossification|orthostatic\w*|postural hypotension|low blood pressure|blood pressure drops?|faint(s|ed|ing)?|pass(es|ed|ing)? out|syncope|pots|dysautonomia)\b/i;
const NO_FRAME_CONDITIONS = ["osteoporosis", "seizures", "vertigo", "recent_surgery", "chest_pain_on_exertion", "blood_clot"];

// Things a person says they cannot do. Each adds tags directly.
const ABILITY_RULES = [
  [cant("kneel\\w*"), ["no_kneeling"]],
  [cant("squat\\w*"), ["knee_pain"]],
  [cant("bend(?:ing)? (?:at (?:the |my )?waist|forward|over|down)"), ["no_spinal_flexion"]],
  [cant("twist\\w*|rotat\\w* (?:my )?(?:torso|trunk|spine|back)"), ["no_twisting"]],
  [cant("(?:lie|lay|lying|laying) (?:down )?(?:flat|on (?:my )?back)"), ["no_supine"]],
  [cant("(?:lie|lay|lying|laying) (?:down )?on (?:my )?(?:stomach|front|belly|tummy)"), ["no_prone"]],
  [cant("get(?:ting)? (?:back )?(?:up|down)[^.;\\n]{0,25}floor|get(?:ting)? (?:on|onto|to) the floor"), ["no_floor"]],
  [cant("grip\\w*|grasp\\w*|hold (?:on to |onto )?(?:things|objects|weights|anything)|make a fist"), ["no_grip"]],
  [/\b(weak|poor|no|limited) grip\b/i, ["no_grip"]],
  [cant("(?:raise|lift|reach)\\w*[^.;\\n]{0,30}(?:overhead|above (?:my )?(?:head|shoulders?)|over (?:my )?head)"), ["no_overhead_press"]],
  [cant("(?:do )?(?:sit[- ]?ups?|crunch\\w*)"), ["no_abdominal_strain"]],
  [cant("turn (?:my )?head|rotate (?:my )?neck|look (?:up|over (?:my )?shoulder)"), ["neck_injury"]],
  [cant("(?:bear|put) (?:any |full |much )?weight"), ["single_leg_amputation", "balance_issues", "no_high_impact"]],
  [cant("stand(?:ing)? (?:without|unless)[^.;\\n]{0,25}(?:support|help|holding|walker|cane)"), ["balance_issues"]],
  [cant("stand(?:ing)?(?: up)?(?: at all| on my own| unassisted)?(?=\\s*(?:[.,;:)\\n]|$|and\\b|or\\b|but\\b))"), ["cannot_stand", "no_floor"]],
  [cant("walk(?:ing)?(?: at all| on my own| unassisted)?(?=\\s*(?:[.,;:)\\n]|$|and\\b|or\\b|but\\b))"), ["cannot_stand", "no_floor"]],
  [cant("walk(?:ing)? (?:farther|further|more) than"), ["no_high_impact", "no_exhaustive"]],
  [/\b(rotator cuff|frozen shoulder|shoulder (replacement|surgery|impingement|dislocat\w*)|dislocated shoulder)\b/i, ["shoulder_injury", "no_overhead_press"]],
  [/\b(carpal tunnel|wrist (fracture|surgery)|broken wrist)\b/i, ["wrist_injury"]],
  [/\b(tennis elbow|golfer'?s elbow)\b/i, ["elbow_injury"]],
  [/\b(plantar fasc\w*|achilles|ankle sprain|sprained ankle|bunions?)\b/i, ["ankle_pain"]],
  [/\b(acl|mcl|meniscus|patella\w*)\b/i, ["knee_pain", "no_pivoting", "no_high_impact"]],
  [/\b(whiplash|cervical (herniat\w*|dis[ck]\w*))\b/i, ["neck_injury"]],
  [/\b(labral tear|hip labr\w+|hip impingement)\b/i, ["hip_pain"]],
];

// ───────────────────────── what each condition means ─────────────────────────
// r = restriction tags, c = capability tags.
const CONDITION_TAGS = {
  heart_condition: { r: ["no_strain", "no_exhaustive", "no_high_impact"], c: ["heart_safe", "breathing_focused"] },
  high_blood_pressure: { r: ["no_strain"], c: ["heart_safe"] },
  chest_pain_on_exertion: { r: ["no_strain", "no_exhaustive", "no_high_impact"], c: ["heart_safe"], clearance: "chest pain with activity" },
  copd: { r: ["no_exhaustive"], c: ["breathing_focused", "heart_safe"] },
  asthma: { r: [], c: ["breathing_focused"] },
  oxygen: { r: ["no_exhaustive", "no_high_impact"], c: ["breathing_focused", "fatigue_management"] },
  blood_clot: { r: ["no_high_impact"], c: ["heart_safe"] },
  osteoporosis: { r: ["no_spinal_flexion", "no_high_impact", "no_twisting"], c: ["bone_density", "fall_prevention", "balance_training"] },
  arthritis: { r: ["no_high_impact"], c: ["joint_mobility", "chronic_pain"] },
  rheumatoid_arthritis: { r: ["no_high_impact"], c: ["joint_mobility", "chronic_pain", "fatigue_management"] },
  hypermobility: { r: ["hypermobility", "no_high_impact"], c: ["chronic_pain", "core_stability"] },
  knee_replacement: { r: ["no_kneeling", "no_high_impact", "no_pivoting"], c: ["knee_friendly"] },
  hip_replacement: { r: ["hip_replacement", "no_high_impact", "no_pivoting"], c: ["hip_friendly"] },
  herniated_disc: { r: ["back_pain", "no_spinal_flexion"], c: ["back_friendly", "core_stability"] },
  spinal_stenosis: { r: ["back_pain", "no_spinal_extension"], c: ["back_friendly"] },
  spinal_fusion: { r: ["back_pain", "no_spinal_flexion", "no_twisting", "no_strain"], c: ["back_friendly"] },
  scoliosis: { r: ["back_pain"], c: ["back_friendly", "core_stability"] },
  parkinsons: { r: ["balance_issues"], c: ["balance_training", "fall_prevention", "coordination"] },
  stroke: { r: ["balance_issues"], c: ["stroke_recovery", "coordination", "balance_training", "fall_prevention"] },
  multiple_sclerosis: { r: ["no_exhaustive"], c: ["fatigue_management", "balance_training"] },
  muscular_dystrophy: { r: ["no_strain", "no_exhaustive"], c: ["fatigue_management", "low_mobility"] },
  cerebral_palsy: { r: ["balance_issues"], c: ["coordination", "balance_training"] },
  brain_injury: { r: ["balance_issues", "no_high_impact"], c: ["coordination", "balance_training"] },
  neuropathy: { r: ["balance_issues"], c: ["fall_prevention", "balance_training"] },
  vertigo: { r: ["no_head_inversion", "balance_issues"], c: ["vertigo_safe"] },
  seizures: { r: ["seizure_risk"], c: [] },
  balance_disorder: { r: ["balance_issues"], c: ["balance_training", "fall_prevention"] },
  spinal_cord_injury: { r: ["balance_issues", "no_high_impact"], c: ["upper_body_focus"] },
  paraplegia: { r: ["cannot_stand", "no_legs", "no_floor", "no_high_impact"], c: ["paraplegia", "wheelchair_user", "seated_only", "upper_body_focus"] },
  quadriplegia: { r: ["cannot_stand", "no_legs", "no_floor", "no_grip", "no_high_impact", "no_strain"], c: ["wheelchair_user", "seated_only", "low_mobility"] },
  partial_paralysis: { r: ["balance_issues"], c: ["stroke_recovery", "coordination"] },
  leg_amputee: { r: ["single_leg_amputation", "balance_issues", "no_high_impact"], c: ["single_leg_amputation", "fall_prevention"] },
  bilateral_leg_amputee: { r: ["no_legs", "cannot_stand", "no_floor", "no_high_impact"], c: ["no_legs", "wheelchair_user", "seated_only", "upper_body_focus"] },
  arm_amputee: { r: ["no_bilateral_arms"], c: ["single_arm_amputation"] },
  bilateral_arm_amputee: { r: ["no_arms", "no_bilateral_arms", "no_grip"], c: ["no_arms", "lower_body_focus"] },
  wheelchair_user: { r: ["cannot_stand", "no_floor", "no_high_impact"], c: ["wheelchair_user", "seated_only", "upper_body_focus"] },
  walker_user: { r: ["balance_issues", "no_high_impact"], c: ["fall_prevention", "balance_training"] },
  cane_user: { r: ["balance_issues", "no_high_impact"], c: ["fall_prevention", "balance_training"] },
  fibromyalgia: { r: [], c: ["chronic_pain", "fatigue_management"] },
  chronic_fatigue: { r: ["no_exhaustive"], c: ["fatigue_management"] },
  diabetes: { r: [], c: ["heart_safe"] },
  cancer_treatment: { r: ["no_exhaustive"], c: ["fatigue_management"] },
  dialysis: { r: ["no_exhaustive", "no_strain"], c: ["fatigue_management", "heart_safe"] },
  pregnancy: { r: ["no_supine", "no_prone", "no_high_impact", "no_abdominal_strain", "balance_issues"], c: ["pelvic_floor"] },
  postpartum: { r: ["no_abdominal_strain", "no_high_impact"], c: ["postpartum", "pelvic_floor"] },
  hernia: { r: ["no_abdominal_strain", "no_strain"], c: [] },
  ostomy: { r: ["no_abdominal_strain", "no_strain"], c: [] },
  abdominal_surgery: { r: ["no_abdominal_strain", "no_strain"], c: [] },
  recent_surgery: { r: ["no_strain", "no_high_impact", "no_exhaustive"], c: ["low_mobility", "fatigue_management"] },
  low_vision: { r: ["balance_issues"], c: [] },
  hearing_loss: { r: [], c: [] },
  intellectual_disability: { r: [], c: ["coordination", "sensory_grounding"] },
  autism: { r: [], c: ["sensory_grounding"] },
  dementia: { r: [], c: ["coordination"] },
  anxiety_ptsd: { r: [], c: ["sensory_grounding", "breathing_focused"] },
  higher_weight: { r: ["no_high_impact"], c: [] },
  older_adult: { r: [], c: ["fall_prevention", "balance_training"] },
};

// Conditions where the workout must never be pushed harder over time by the app.
const NO_PUSH = new Set(["chronic_fatigue", "muscular_dystrophy", "cancer_treatment", "dialysis", "recent_surgery", "heart_condition", "chest_pain_on_exertion", "oxygen"]);

// ───────────────────────── reading the profile ─────────────────────────

// Splits everything typed into pieces, each with the body zone it was written under (or null).
function collectText(p) {
  const pieces = [];
  const zoneDesc = (p.zone_descriptions && typeof p.zone_descriptions === "object") ? p.zone_descriptions : {};
  const seenZoneText = new Set();
  Object.entries(zoneDesc).forEach(([zone, text]) => {
    if (typeof text !== "string" || !text.trim()) return;
    pieces.push({ zone: zone === "_extra" ? null : zone, text: text.trim() });
    seenZoneText.add(text.trim().toLowerCase());
  });
  (Array.isArray(p.body_limitations) ? p.body_limitations : []).forEach((line) => {
    if (typeof line !== "string" || !line.trim()) return;
    line.split(";").forEach((part) => {
      const s = part.trim();
      if (!s) return;
      const m = s.match(/^([a-z ]{3,24}):\s*(.+)$/i);
      if (m) {
        const zone = LABEL_TO_ZONE[m[1].trim().toLowerCase()] || null;
        const text = m[2].trim();
        if (zone && seenZoneText.has(text.toLowerCase())) return; // already read from zone_descriptions
        pieces.push({ zone, text });
      } else {
        pieces.push({ zone: null, text: s });
      }
    });
  });
  if (typeof p.risk_factor_other === "string" && p.risk_factor_other.trim()) pieces.push({ zone: null, text: p.risk_factor_other.trim() });
  (Array.isArray(p.risk_factors) ? p.risk_factors : []).forEach((r) => { if (typeof r === "string") pieces.push({ zone: null, text: r, preset: true }); });
  const details = (p.risk_factor_details && typeof p.risk_factor_details === "object") ? p.risk_factor_details : {};
  Object.values(details).forEach((d) => { if (d && typeof d.note === "string" && d.note.trim()) pieces.push({ zone: null, text: d.note.trim() }); });
  (Array.isArray(p.disabilities) ? p.disabilities : []).forEach((d) => {
    if (typeof d !== "string" || !d.trim()) return;
    if (!conditionKeyFromLabel(d)) pieces.push({ zone: null, text: d, preset: true });
  });
  return pieces;
}

function bmiOf(p) {
  const w = Number(p.weight_lbs), h = Number(p.height_inches);
  if (!w || !h) return null;
  return (w / (h * h)) * 703;
}

export function buildUserTags(profile) {
  const p = profile || {};
  const restriction = new Set();
  const capability = new Set();
  const conditions = new Set();
  const clearance = [];
  const addR = (...tags) => tags.forEach((t) => restriction.add(t));
  const addC = (...tags) => tags.forEach((t) => capability.add(t));

  // 1. Conditions the onboarding picked from the fixed list.
  (Array.isArray(p.disabilities) ? p.disabilities : []).forEach((label) => {
    const key = conditionKeyFromLabel(label);
    if (key) conditions.add(key);
  });

  // 2. Everything typed, read with word rules.
  const pieces = collectText(p);
  const legLoss = { left: false, right: false };
  const armLoss = { left: false, right: false };
  const LIMB_GONE = /\b(amput\w*|prosthe\w*|(missing|lost) (my |the |this )?(legs?|foot|feet|arms?|hands?|limbs?))\b/i;
  const LIMB_PARALYSED = /\bparaly[sz]\w*\b/i;

  pieces.forEach(({ zone, text }) => {
    CONDITION_RULES.forEach(([key, re]) => { if (has(text, re)) conditions.add(key); });
    ABILITY_RULES.forEach(([re, tags]) => { if (has(text, re)) addR(...tags); });

    const joint = zone ? ZONE_JOINT[zone] : null;
    const side = zone ? zoneSide(zone) : null;
    if (joint && side && (has(text, LIMB_GONE) || has(text, LIMB_PARALYSED))) {
      if (LEG_ZONES.has(joint)) legLoss[side] = true;
      if (ARM_ZONES.has(joint)) armLoss[side] = true;
    }
    if (joint === "knee" && has(text, /\b(replace(d|ment)s?|arthroplasty|artificial)\b/i)) conditions.add("knee_replacement");
    if (joint === "hip" && has(text, /\b(replace(d|ment)s?|arthroplasty|artificial)\b/i)) conditions.add("hip_replacement");
    if ((joint === "back" || joint === "neck") && has(text, /\b(fusion|fused)\b/i)) conditions.add("spinal_fusion");
    if (joint === "shoulder" && has(text, /\b(torn|tear|impingement|dislocat\w*|labr\w+)\b/i)) addR("shoulder_injury", "no_overhead_press");
    // "paralysis" with nothing else said: read as the legs unless it was written under an arm zone.
    if (has(text, /\bparaly[sz]\w*\b/i) && !has(text, /\b(partial\w*|facial|face|bell'?s|vocal|sleep)\b/i)) {
      if (!joint || joint === "back" || joint === "neck") conditions.add("paraplegia");
    }
  });

  if (legLoss.left && legLoss.right) conditions.add("bilateral_leg_amputee");
  else if (legLoss.left || legLoss.right) conditions.add("leg_amputee");
  if (armLoss.left && armLoss.right) conditions.add("bilateral_arm_amputee");
  else if (armLoss.left || armLoss.right) conditions.add("arm_amputee");
  if (conditions.has("bilateral_leg_amputee")) conditions.delete("leg_amputee");
  if (conditions.has("bilateral_arm_amputee")) conditions.delete("arm_amputee");
  if (conditions.has("quadriplegia")) conditions.delete("paraplegia");
  if (conditions.has("partial_paralysis")) conditions.delete("paraplegia");

  // 3. Body-map zones and pain ratings.
  const marked = new Set(Array.isArray(p.marked_zones) ? p.marked_zones : []);
  const pain = (p.pain_areas && typeof p.pain_areas === "object") ? p.pain_areas : {};
  const describedZones = new Set(pieces.filter((x) => x.zone).map((x) => x.zone));
  const allZones = new Set([...marked, ...describedZones, ...Object.keys(pain).filter((z) => ZONE_JOINT[z])]);
  allZones.forEach((zone) => {
    const joint = ZONE_JOINT[zone];
    if (!joint) return;
    const level = Number(pain[zone]) || 0;
    const described = describedZones.has(zone);
    // A zone the person marked counts, unless they rated it mild (1 to 3) and wrote nothing.
    const counts = level >= 4 || described || (marked.has(zone) && level === 0);
    if (counts && JOINT_TAG[joint]) addR(JOINT_TAG[joint]);
    if (level >= 4 && (joint === "thigh" || joint === "calf")) addR("no_high_impact");
    if (level >= 7 && SEVERE_TAGS[joint]) addR(...SEVERE_TAGS[joint]);
  });
  // Older profiles keyed pain by a label such as "Left Knee".
  Object.entries(pain).forEach(([area, lvl]) => {
    if (ZONE_JOINT[area]) return;
    const a = String(area).toLowerCase();
    const level = Number(lvl) || 0;
    if (level < 4) return;
    if (/\bknee/.test(a)) addR("knee_pain");
    if (/\bhip/.test(a)) addR("hip_pain");
    if (/\b(back|lumbar)/.test(a)) addR("back_pain");
    if (/\b(neck|cervical)/.test(a)) addR("neck_injury");
    if (/\bshoulder/.test(a)) addR("shoulder_injury");
    if (/\b(wrist|hand)/.test(a)) addR("wrist_injury");
    if (/\b(elbow|arm)\b/.test(a)) addR("elbow_injury");
    if (/\b(ankle|foot)/.test(a)) addR("ankle_pain");
    if (level >= 7) {
      if (/\bknee/.test(a)) addR("no_kneeling", "no_high_impact");
      if (/\b(back|lumbar)/.test(a)) addR("no_spinal_flexion", "no_twisting", "no_strain");
      if (/\bshoulder/.test(a)) addR("no_overhead_press");
      if (/\b(ankle|foot|hip)/.test(a)) addR("no_high_impact");
    }
  });

  // 4. Activity level.
  const activity = p.activity_level;
  // Seated after a stroke or brain injury, and said they can stand up to move from the chair to a
  // bed. Standing workouts (their choice each time) then hold sit-to-stand practice and standing
  // with a firm hold. Never set for a spinal cord injury or leg loss (mayRegainStanding).
  const transfers = p.stand_to_transfer === true && (activity === "Mostly seated" || activity === "Wheelchair user") && mayRegainStanding(p);
  if (activity === "Bedridden") {
    addR("bedridden", "very_low_mobility", "cannot_stand", "no_floor", "no_high_impact");
    addC("bed_friendly", "low_mobility");
  } else if (activity === "Wheelchair user" || p.fitness_mode === "Wheelchair") {
    conditions.add("wheelchair_user");
  } else if (activity === "Mostly seated" && Array.isArray(p.equipment) && p.equipment.includes("wheelchair")) {
    // The merged "Seated or wheelchair" choice, by someone who uses a wheelchair.
    conditions.add("wheelchair_user");
  } else if (activity === "Mostly seated" && transfers) {
    // Exercises seated, and said they can stand up to move to a bed: handled with "some standing" below.
    addC("low_mobility");
  } else if (activity === "Mostly seated") {
    addR("cannot_stand", "no_floor", "no_high_impact");
    addC("seated_only", "low_mobility");
  } else if (activity === "Limited walking") {
    addR("no_high_impact", "no_exhaustive");
    addC("low_mobility", "fall_prevention");
  }

  // 4b. One side of the body affected (for example after a stroke), per arm and leg.
  // "severe" (barely moves or cannot move) on one side means one working arm or leg, so
  // exercises that need two are left out. Any affected side counts as stroke-type recovery.
  const sides = (p.side_severity && typeof p.side_severity === "object") ? p.side_severity : {};
  const levelOf = (side, part) => {
    const s = sides[side];
    return s && typeof s === "object" ? s[part] : undefined;
  };
  const affected = (v) => v === "mild" || v === "moderate" || v === "severe";
  // Both legs barely moving (for example paralysis from the waist down) is no legs at all, not
  // "one working leg"; stroke-type recovery fits only when the two sides differ.
  const bothLegsSevere = levelOf("left", "leg") === "severe" && levelOf("right", "leg") === "severe";
  const bothArmsSevere = levelOf("left", "arm") === "severe" && levelOf("right", "arm") === "severe";
  let anySide = false;
  ["left", "right"].forEach((side) => {
    const arm = levelOf(side, "arm");
    const leg = levelOf(side, "leg");
    if (affected(arm) || affected(leg)) anySide = true;
    if (arm === "severe" && !bothArmsSevere) addR("no_bilateral_arms");
    if (leg === "severe" && !bothLegsSevere) addR("single_leg_amputation", "balance_issues", "no_high_impact");
    if (leg === "moderate") addR("balance_issues");
  });
  if (bothArmsSevere) addR("no_arms", "no_grip");
  if (bothLegsSevere) addR("no_legs", "cannot_stand", "no_floor", "no_high_impact", "balance_issues");
  const sameBothSides = ["arm", "leg"].every((part) => (levelOf("left", part) || "none") === (levelOf("right", part) || "none"));
  if (anySide && !sameBothSides) addC("stroke_recovery", "coordination", "fall_prevention");
  // A weaker side is worked, at its own level, unless the person was told to rest it
  // (src/lib/sidePlan.js). Working it brings in the exercises written for one-side recovery,
  // and, for an arm or a leg that barely moves, the ones where the stronger hand helps it move.
  // Whether it is worked, kept moving gently or rested depends on why it is weak. Unless it is
  // rested, the small-movement exercises that match what the weaker hand, arm, foot and leg can
  // do right now are brought in ("hand_1", "leg_0"...), so a workout can start at a finger wiggle.
  if (anySide && !sameBothSides) {
    if (sidePlanOf(p) === "work") conditions.add("one_side_rehab");
    moveKeys(p).forEach((key) => conditions.add(key));
    // A tight or stiff part on that side gets its slow stretch ("tight_hand"...).
    tightKeys(p).forEach((key) => conditions.add(key));
  }

  // 5. Ability answers (exact option strings from the onboarding questions).
  const ca = (p.current_abilities && typeof p.current_abilities === "object") ? p.current_abilities : {};
  if (ca.balance === "Can't" || ca.balance === "Under 10 sec") { addR("balance_issues"); addC("balance_training", "fall_prevention"); }
  if (ca.stairs === "Less than 1") addR("no_high_impact");
  if (ca.cardio === "Cannot") addR("no_high_impact");
  if (ca.sit_to_stand === "Can't") { addR("balance_issues"); addC("fall_prevention"); }
  if (ca.plank === "Cannot" && ca.pushups === "None") addR("no_strain");
  if (ca.seated_trunk === "Cannot" || ca.seated_trunk === "Under 30 sec") addR("very_low_mobility");
  if (ca.seated_grip === "Very weak / none") addR("no_grip");
  if (ca.seated_arm_raise === "Cannot") addR("no_overhead_press");
  if (ca.seated_lift === "Cannot lift anything") addR("no_strain");
  if (ca.seated_endurance === "Under 1 min") { addR("no_exhaustive"); addC("fatigue_management"); }

  // 6. Age and weight.
  const bmi = bmiOf(p);
  if (bmi && bmi >= 30) conditions.add("higher_weight");
  if (Number(p.age) >= 70) conditions.add("older_adult");

  // 7. Conditions → tags.
  // Setup asks someone who uses a wheelchair and can also stand a little which they want. When they
  // chose some standing (saved as "Limited walking"), the word "wheelchair" does not make every workout
  // seated. They only get standing exercises done holding on to something, and nothing on the floor.
  // Words such as "can't stand" or "can't walk", and paralysis or leg loss, still keep it all seated.
  const someStanding = ((activity === "Limited walking" && conditions.has("wheelchair_user")) || transfers) && !restriction.has("cannot_stand");
  if (someStanding) {
    addR("holding_on", "no_floor", "no_high_impact", "balance_issues");
    addC("low_mobility");
    if (conditions.has("wheelchair_user")) addC("wheelchair_user");
  }
  conditions.forEach((key) => {
    const rule = CONDITION_TAGS[key];
    if (!rule || (someStanding && key === "wheelchair_user")) return;
    addR(...rule.r);
    addC(...rule.c);
    if (rule.clearance) clearance.push(rule.clearance);
  });
  if (p.needs_clearance === true) clearance.push("a doctor's advice not to exercise, or chest pain, fainting or severe breathlessness with activity");

  // 8. How much the conditions limit daily life: order only, never a hard rule.
  if (p.condition_severity === "Moderately" || p.condition_severity === "Severely") addC("fatigue_management");
  if (p.condition_severity === "Severely") addC("low_mobility");

  // 9. Things that follow from the tags themselves.
  if (restriction.has("cannot_stand")) { addC("seated_only"); addR("no_high_impact"); }
  if (restriction.has("bedridden")) addC("bed_friendly");
  if (restriction.has("no_legs")) addC("upper_body_focus");
  if (restriction.has("balance_issues")) addC("balance_training", "fall_prevention");
  if (restriction.has("knee_pain")) addC("knee_friendly");
  if (restriction.has("hip_pain") || restriction.has("hip_replacement")) addC("hip_friendly");
  if (restriction.has("back_pain")) addC("back_friendly");
  if (restriction.has("no_strain") || restriction.has("no_exhaustive")) addC("heart_safe");

  const goals = Array.isArray(p.goals) ? p.goals : [];
  if (goals.includes("Improve balance") || goals.includes("Fall prevention")) addC("balance_training", "fall_prevention");
  if (goals.includes("Improve mobility") || goals.includes("Improve flexibility")) addC("joint_mobility");
  if (goals.includes("Better heart health")) addC("heart_safe");
  if (goals.includes("Walk farther") || goals.includes("Stand longer")) addC("lower_body_focus");
  if (goals.includes("Wheelchair fitness")) addC("wheelchair_user", "upper_body_focus");
  if (goals.includes("Reduce pain")) addC("chronic_pain");

  const fewLimits = restriction.size === 0 || (restriction.size <= 2 && !restriction.has("cannot_stand") && !restriction.has("no_strain") && !restriction.has("balance_issues"));
  if (fewLimits) addC("general_fitness");

  const noPush = [...conditions].some((k) => NO_PUSH.has(k)) || restriction.has("no_exhaustive") || restriction.has("no_strain");

  // Only for someone who says they own a standing frame, so it changes nothing for anyone else.
  if ((Array.isArray(p.equipment) ? p.equipment : []).includes("standing_frame") &&
    (NO_FRAME_CONDITIONS.some((k) => conditions.has(k)) || p.needs_clearance === true || pieces.some(({ text }) => has(text, NO_FRAME)))) addR("no_standing_frame");

  return { restriction, capability, conditions, clearance, noPush };
}

// The hardest level a person is ever given, whatever the AI suggests.
export function difficultyAllowed(exerciseDifficulty, restrictionSet) {
  let cap = 4;
  if (restrictionSet.has("no_strain") || restrictionSet.has("no_exhaustive")) cap = 3;
  if (restrictionSet.has("very_low_mobility") || restrictionSet.has("bedridden")) cap = 2;
  return (DIFFICULTY_RANK[exerciseDifficulty] || 1) <= cap;
}

// The level a capable person should mostly be given, so they are not handed only gentle work.
// It changes the order of exercises, never which ones are allowed.
export function getDifficultyFloor(profile, restrictionSet) {
  const p = profile || {};
  if (restrictionSet.has("very_low_mobility") || restrictionSet.has("bedridden")) return 1;
  if (restrictionSet.has("no_strain") || restrictionSet.has("no_exhaustive")) return 1;

  const ca = p.current_abilities || {};
  const fitness = p.self_reported_fitness;
  const activity = p.activity_level;

  let floor = 1;
  if (restrictionSet.has("cannot_stand")) {
    // Someone who exercises seated is read from their seated answers, so a strong wheelchair
    // user is not handed only the gentlest seated moves.
    let seated = 0;
    if (ca.seated_arm_raise === "16+") seated++;
    if (ca.seated_push === "Yes, easily") seated++;
    if (ca.seated_grip === "Strong") seated++;
    if (ca.seated_trunk === "2+ min") seated++;
    if (ca.seated_lift === "10+ lbs") seated++;
    if (ca.seated_endurance === "15+ min" || ca.seated_endurance === "5-15 min") seated++;
    const fit = fitness === "Athletic" || fitness === "Strong";
    if (fit && seated >= 3) floor = 3;
    else if (fit || (fitness === "Medium" && seated >= 3) || seated >= 5) floor = 2;
  } else if (fitness === "Athletic") floor = 4;
  else if (fitness === "Strong") floor = 3;
  else {
    let signals = 0;
    if (ca.pushups && !["None", "1-5"].includes(ca.pushups)) signals++;
    if (ca.plank && !["Cannot", "Under 20 sec"].includes(ca.plank)) signals++;
    if (ca.cardio && !["Cannot", "Under 5 min"].includes(ca.cardio)) signals++;
    if (ca.stairs && !["Less than 1", "1-2"].includes(ca.stairs)) signals++;
    if (ca.balance && !["Can't", "Under 10 sec"].includes(ca.balance)) signals++;
    if (ca.lift && !["Light only"].includes(ca.lift)) signals++;

    if (fitness === "Medium" && signals >= 3) floor = 3;
    else if (fitness === "Medium" && signals >= 1) floor = 2;
    else if (fitness === "Light" && signals >= 4) floor = 2;
    else if (activity === "Active" || activity === "Moderate activity") floor = 2;
  }

  const bmi = bmiOf(p);
  if (bmi && bmi >= 35) floor = Math.min(floor, 1);
  else if (bmi && bmi >= 30) floor = Math.min(floor, 2);
  if (Number(p.age) >= 70) floor = Math.min(floor, 2);
  return floor;
}

// Equipment the person can use: what they picked, plus a chair and a wall, plus their own
// wheelchair or walking aid when the profile says they use one.
export function userEquipment(profile, conditions) {
  const p = profile || {};
  const set = new Set(["chair", "wall"]);
  (Array.isArray(p.equipment) ? p.equipment : []).forEach((e) => {
    const id = String(e || "").toLowerCase().trim().replace(/\s+/g, "_");
    if (id && id !== "none") set.add(id);
  });
  const c = conditions || new Set();
  if (c.has("wheelchair_user") || p.activity_level === "Wheelchair user") set.add("wheelchair");
  if (c.has("walker_user") || c.has("cane_user")) set.add("cane_walker");
  return set;
}
