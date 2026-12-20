// One fixed list of health conditions the app understands.
// - Onboarding asks the AI to pick from these labels when it reads what a person typed
//   (stored on the profile as `disabilities`, an array of labels).
// - src/lib/userTags.js turns each key into exercise rules.
// Add a condition here first, then give it rules in userTags.js.

export const CONDITIONS = [
  // heart and lungs
  { key: "heart_condition", label: "Heart condition" },
  { key: "high_blood_pressure", label: "High blood pressure" },
  { key: "chest_pain_on_exertion", label: "Chest pain with activity" },
  { key: "copd", label: "COPD or another long-term lung condition" },
  { key: "asthma", label: "Asthma" },
  { key: "oxygen", label: "Uses oxygen" },
  { key: "blood_clot", label: "Blood clot history" },
  // bones, joints, spine
  { key: "osteoporosis", label: "Osteoporosis or fragile bones" },
  { key: "arthritis", label: "Arthritis" },
  { key: "rheumatoid_arthritis", label: "Rheumatoid arthritis or lupus" },
  { key: "hypermobility", label: "Ehlers-Danlos or hypermobility" },
  { key: "knee_replacement", label: "Knee replacement" },
  { key: "hip_replacement", label: "Hip replacement" },
  { key: "herniated_disc", label: "Herniated disc or sciatica" },
  { key: "spinal_stenosis", label: "Spinal stenosis" },
  { key: "spinal_fusion", label: "Spinal fusion" },
  { key: "scoliosis", label: "Scoliosis" },
  // nerves and brain
  { key: "parkinsons", label: "Parkinson's disease" },
  { key: "stroke", label: "Stroke" },
  { key: "multiple_sclerosis", label: "Multiple sclerosis" },
  { key: "muscular_dystrophy", label: "Muscular dystrophy" },
  { key: "cerebral_palsy", label: "Cerebral palsy" },
  { key: "brain_injury", label: "Brain injury" },
  { key: "neuropathy", label: "Peripheral neuropathy" },
  { key: "vertigo", label: "Vertigo or dizziness" },
  { key: "seizures", label: "Epilepsy or seizures" },
  { key: "balance_disorder", label: "Balance problems or falls" },
  // movement and limbs
  { key: "spinal_cord_injury", label: "Spinal cord injury" },
  { key: "paraplegia", label: "Paralysis of the legs" },
  { key: "quadriplegia", label: "Paralysis of the arms and legs" },
  { key: "partial_paralysis", label: "Weakness or paralysis on one side" },
  { key: "leg_amputee", label: "Leg amputation (one leg)" },
  { key: "bilateral_leg_amputee", label: "Leg amputation (both legs)" },
  { key: "arm_amputee", label: "Arm amputation (one arm)" },
  { key: "bilateral_arm_amputee", label: "Arm amputation (both arms)" },
  { key: "wheelchair_user", label: "Uses a wheelchair" },
  { key: "walker_user", label: "Uses a walker" },
  { key: "cane_user", label: "Uses a cane or crutches" },
  // whole body
  { key: "fibromyalgia", label: "Fibromyalgia" },
  { key: "chronic_fatigue", label: "ME/CFS or long COVID fatigue" },
  { key: "diabetes", label: "Diabetes" },
  { key: "cancer_treatment", label: "Cancer treatment" },
  { key: "dialysis", label: "Dialysis" },
  { key: "pregnancy", label: "Pregnant" },
  { key: "postpartum", label: "Gave birth in the last year" },
  { key: "hernia", label: "Hernia" },
  { key: "ostomy", label: "Ostomy" },
  { key: "abdominal_surgery", label: "Abdominal surgery in the last 6 months" },
  { key: "recent_surgery", label: "Other surgery in the last 6 months" },
  // senses, thinking, mood
  { key: "low_vision", label: "Blind or low vision" },
  { key: "hearing_loss", label: "Deaf or hard of hearing" },
  { key: "intellectual_disability", label: "Intellectual or developmental disability" },
  { key: "autism", label: "Autism" },
  { key: "dementia", label: "Dementia or memory loss" },
  { key: "anxiety_ptsd", label: "Anxiety, depression or PTSD" },
];

export const CONDITION_LABELS = CONDITIONS.map((c) => c.label);

const BY_LABEL = Object.fromEntries(CONDITIONS.map((c) => [c.label.toLowerCase(), c.key]));

// Returns the key for a stored label, or null when the text is not one of the fixed labels.
export function conditionKeyFromLabel(label) {
  return BY_LABEL[String(label || "").trim().toLowerCase()] || null;
}
