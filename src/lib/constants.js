export const GOALS = [
  "Lose weight", "Improve mobility", "Reduce pain", "Improve balance",
  "Build strength", "Increase stamina", "Improve flexibility", "Walk farther",
  "Stand longer", "Wheelchair fitness", "Improve independence", "Fall prevention",
  "Better heart health", "Better daily functioning"
];

// Equipment a person can say they have. The `id` values are the same words the
// exercise library uses in `equipment_tags`. A chair and a wall are always assumed.
export const EQUIPMENT_OPTIONS = [
  { id: "none", label: "No equipment", desc: "A chair and a wall are enough" },
  { id: "resistance_bands", label: "Resistance bands", desc: "Any strength" },
  { id: "dumbbells", label: "Dumbbells", desc: "Or other hand weights" },
  { id: "mat", label: "Exercise mat", desc: "For floor exercises" },
  { id: "ball", label: "Small soft ball", desc: "For squeezing and passing" },
  { id: "medicine_ball", label: "Medicine ball", desc: "A weighted ball" },
  { id: "step", label: "Step or bottom stair", desc: "With a rail or wall beside it" },
  { id: "bench", label: "Exercise bench", desc: "Flat and sturdy" },
  { id: "cane_walker", label: "Cane or walker", desc: "Your own walking aid" },
  { id: "wheelchair", label: "Wheelchair", desc: "For wheelchair workouts" },
  { id: "stationary_bike", label: "Exercise bike", desc: "Upright or recumbent" },
  { id: "treadmill", label: "Treadmill", desc: "With rails and a safety clip" },
  { id: "standing_frame", label: "Standing frame", desc: "One your therapist set up for you" },
  { id: "arm_bike", label: "Arm bike", desc: "Hand cycle or arm ergometer" },
  { id: "rowing_machine", label: "Rowing machine", desc: "" },
  { id: "elliptical", label: "Elliptical", desc: "" },
  { id: "pull_up_bar", label: "Pull-up bar", desc: "Or a cable pulldown" },
  { id: "punching_bag", label: "Punching bag", desc: "Speed bag or heavy bag" },
  { id: "jump_rope", label: "Jump rope", desc: "" },
  { id: "foam_roller", label: "Foam roller", desc: "" },
  { id: "pool", label: "Swimming pool", desc: "With someone else present" },
];

// How active a person is now.
// `value` is what is saved on the profile (activity_level) and it is the exact text that
// src/lib/userTags.js compares against to decide which exercises are allowed. Never change a
// value without changing userTags.js and the entity file with it.
// `label` is what the person reads. It is the same words as the value, so the setup
// questions, the voice questions and Settings all call each choice by one name.
// "Mostly seated" and "Wheelchair user" were merged into one choice on Dec 20, 2026 (owner's
// decision): both mean workouts are done sitting. Whether someone uses a wheelchair now comes
// from their equipment and their own words. "Wheelchair user" is still a valid saved value
// (older profiles), so ALL_ACTIVITY_VALUES keeps it; it is no longer offered as a choice.
export const ACTIVITY_LEVELS = [
  { value: "Bedridden", label: "Bedridden", description: "You spend most of the day in bed." },
  { value: "Mostly seated", label: "Seated or wheelchair", description: "You exercise sitting down, in a chair or a wheelchair." },
  { value: "Limited walking", label: "Limited walking", description: "You can stand and walk short distances." },
  { value: "Light activity", label: "Light activity", description: "You move around a little each day." },
  { value: "Moderate activity", label: "Moderate activity", description: "You do some light exercise most weeks." },
  { value: "Active", label: "Active", description: "You are active most days." }
];
export const ALL_ACTIVITY_VALUES = [...ACTIVITY_LEVELS.map((l) => l.value), "Wheelchair user"];
// The choice to show for a saved value: an older "Wheelchair user" shows as the merged choice.
export const shownActivity = (value) => (value === "Wheelchair user" ? "Mostly seated" : value || "");

// Body-area grouped conditions — used by the new StepDisabilities
export const BODY_CONDITIONS = [
  {
    area: "Right Knee",
    icon: "🦵",
    conditions: [
      "Right knee pain", "Right knee arthritis", "Right knee replacement",
      "Torn ACL / meniscus (right)", "Right knee surgery (recent)",
      "Cannot fully bend right knee", "Cannot kneel on right knee",
      "Blast injury (right leg)"
    ]
  },
  {
    area: "Left Knee",
    icon: "🦵",
    conditions: [
      "Left knee pain", "Left knee arthritis", "Left knee replacement",
      "Torn ACL / meniscus (left)", "Left knee surgery (recent)",
      "Cannot fully bend left knee", "Cannot kneel on left knee",
      "Blast injury (left leg)"
    ]
  },
  {
    area: "Right Shoulder",
    icon: "💪",
    conditions: [
      "Right shoulder pain", "Torn rotator cuff (right)", "Right shoulder replacement",
      "Right shoulder surgery (recent)", "Cannot raise right arm overhead",
      "Limited right shoulder range of motion"
    ]
  },
  {
    area: "Left Shoulder",
    icon: "💪",
    conditions: [
      "Left shoulder pain", "Torn rotator cuff (left)", "Left shoulder replacement",
      "Left shoulder surgery (recent)", "Cannot raise left arm overhead",
      "Limited left shoulder range of motion"
    ]
  },
  {
    area: "Back",
    icon: "🔙",
    conditions: [
      "Lower back pain", "Upper back pain", "Herniated disc",
      "Spinal stenosis", "Scoliosis", "Spinal fusion surgery",
      "Sciatica", "Cannot bend at waist", "Cannot twist torso",
      "Cannot lie flat on back"
    ]
  },
  {
    area: "Neck",
    icon: "🫀",
    conditions: [
      "Neck pain", "Cervical herniated disc", "Whiplash injury",
      "Neck surgery (recent)", "Limited neck rotation", "Cannot turn head fully"
    ]
  },
  {
    area: "Hips",
    icon: "🦴",
    conditions: [
      "Right hip pain", "Left hip pain", "Hip replacement (right)",
      "Hip replacement (left)", "Hip arthritis", "Hip labral tear",
      "Hip surgery (recent)", "Limited hip range of motion",
      "Cannot bear weight on right leg", "Cannot bear weight on left leg"
    ]
  },
  {
    area: "Ankles & Feet",
    icon: "🦶",
    conditions: [
      "Right ankle pain / sprain", "Left ankle pain / sprain",
      "Plantar fasciitis (right)", "Plantar fasciitis (left)",
      "Foot surgery (recent)", "Limited ankle mobility",
      "Uses prosthetic (lower limb)", "Cannot walk farther than 50 feet"
    ]
  },
  {
    area: "Wrists & Hands",
    icon: "🤚",
    conditions: [
      "Right wrist pain", "Left wrist pain", "Carpal tunnel (right)",
      "Carpal tunnel (left)", "Cannot grip with right hand", "Cannot grip with left hand",
      "Arthritis in hands", "Wrist fracture / surgery"
    ]
  },
  {
    area: "Mobility & Movement",
    icon: "🦽",
    conditions: [
      "Wheelchair user", "Uses walker", "Uses cane",
      "Cannot stand at all", "Cannot stand longer than 5 minutes",
      "Cannot get up from floor", "Amputee (upper limb)", "Amputee (lower limb)",
      "Paralysis", "Partial paralysis", "Balance issues"
    ]
  },
  {
    area: "Neurological",
    icon: "🧠",
    conditions: [
      "Parkinson's disease", "Stroke recovery", "Traumatic brain injury",
      "Vertigo / dizziness", "Essential tremor", "Multiple sclerosis",
      "Peripheral neuropathy", "Epilepsy / seizure disorder",
      "Cerebral palsy", "Balance disorders"
    ]
  },
  {
    area: "Heart & Lungs",
    icon: "❤️",
    conditions: [
      "Heart disease", "High blood pressure", "Heart failure",
      "Post-cardiac surgery", "COPD", "Asthma",
      "Pulmonary fibrosis", "Oxygen dependent", "Exercise-induced chest pain"
    ]
  },
  {
    area: "Chronic Conditions",
    icon: "🩹",
    conditions: [
      "Fibromyalgia", "Chronic pain (general)", "Rheumatoid arthritis",
      "Arthritis (general)", "Neuropathy", "Diabetes",
      "Osteoporosis", "Lupus", "Ehlers-Danlos syndrome",
      "Chronic fatigue syndrome", "Muscular dystrophy"
    ]
  },
  {
    area: "Mental Health",
    icon: "🌿",
    conditions: [
      "PTSD", "Anxiety", "Depression", "Cognitive impairment"
    ]
  },
  {
    area: "Post-Surgery / Recovery",
    icon: "🏥",
    conditions: [
      "Post-abdominal surgery", "Cancer recovery", "Post-surgical recovery (other)",
      "Recent hospitalization", "Hernia", "Ostomy / colostomy present",
      "Spinal cord injury", "Combat injury", "Service-connected disability"
    ]
  }
];

export const DISABILITIES_DB = {
  "Mobility": [
    "Wheelchair user", "Amputee (upper)", "Amputee (lower)", "Paralysis",
    "Partial paralysis", "Multiple sclerosis", "Cerebral palsy",
    "Muscular dystrophy", "Spinal cord injury", "Hip replacement",
    "Knee replacement", "Joint fusion", "Scoliosis"
  ],
  "Pain Conditions": [
    "Fibromyalgia", "Chronic pain", "Arthritis", "Rheumatoid arthritis",
    "Back pain", "Neck pain", "Neuropathy", "Complex regional pain syndrome",
    "Tendinitis", "Bursitis", "Plantar fasciitis"
  ],
  "Neurological": [
    "Parkinson's disease", "Stroke recovery", "Traumatic brain injury",
    "Vertigo", "Balance disorders", "Epilepsy", "Peripheral neuropathy",
    "Essential tremor"
  ],
  "Respiratory": [
    "COPD", "Asthma", "Pulmonary fibrosis", "Sleep apnea"
  ],
  "Cardiovascular": [
    "Heart disease", "High blood pressure", "Heart failure",
    "Post-cardiac surgery", "Peripheral artery disease"
  ],
  "Mental Health": [
    "PTSD", "Anxiety", "Depression", "Cognitive impairment"
  ],
  "Veterans": [
    "Combat injury", "Service-connected disability", "Blast injury",
    "Military sexual trauma"
  ],
  "Other": [
    "Diabetes", "Obesity", "Osteoporosis", "Cancer recovery",
    "Post-surgical recovery", "Chronic fatigue syndrome",
    "Ehlers-Danlos syndrome", "Lupus"
  ]
};

export const BODY_LIMITATION_GROUPS = [
  {
    area: "Knees",
    icon: "🦵",
    options: [
      "Knee replacement (left)", "Knee replacement (right)",
      "Knee replacement (both)", "Torn ACL/meniscus",
      "Knee arthritis", "Knee surgery (recent)",
      "Cannot kneel", "Cannot fully bend knees",
      "Cannot squat", "General knee pain"
    ]
  },
  {
    area: "Back",
    icon: "🔙",
    options: [
      "Lower back pain", "Upper back pain",
      "Herniated disc", "Spinal stenosis",
      "Scoliosis", "Spinal fusion surgery",
      "Cannot bend at waist", "Cannot twist torso",
      "Cannot lie flat on back", "Sciatica"
    ]
  },
  {
    area: "Hips",
    icon: "🦴",
    options: [
      "Hip replacement (left)", "Hip replacement (right)",
      "Hip replacement (both)", "Hip arthritis",
      "Hip labral tear", "Hip surgery (recent)",
      "Cannot bear weight on left leg", "Cannot bear weight on right leg",
      "General hip pain", "Limited hip range of motion"
    ]
  },
  {
    area: "Shoulders & Arms",
    icon: "💪",
    options: [
      "Rotator cuff injury (left)", "Rotator cuff injury (right)",
      "Shoulder replacement (left)", "Shoulder replacement (right)",
      "Limited shoulder range (left)", "Limited shoulder range (right)",
      "Cannot raise arms overhead", "Elbow injury/pain",
      "General shoulder pain", "Post-shoulder surgery"
    ]
  },
  {
    area: "Wrists & Hands",
    icon: "🤚",
    options: [
      "Cannot grip with left hand", "Cannot grip with right hand",
      "Cannot bear weight on left wrist", "Cannot bear weight on right wrist",
      "Carpal tunnel (left)", "Carpal tunnel (right)",
      "Wrist fracture/surgery", "Arthritis in hands",
      "Limited finger dexterity"
    ]
  },
  {
    area: "Ankles & Feet",
    icon: "🦶",
    options: [
      "Ankle injury/sprain (left)", "Ankle injury/sprain (right)",
      "Plantar fasciitis (left)", "Plantar fasciitis (right)",
      "Foot surgery (recent)", "Cannot walk farther than 50 feet",
      "Cannot walk farther than 100 feet", "Cannot walk at all",
      "Limited ankle mobility", "Uses prosthetic (lower)"
    ]
  },
  {
    area: "Neck",
    icon: "🫀",
    options: [
      "Neck pain (chronic)", "Cervical herniated disc",
      "Limited neck rotation", "Neck surgery (recent)",
      "Whiplash injury", "Cannot turn head fully"
    ]
  },
  {
    area: "Standing & Walking",
    icon: "🚶",
    options: [
      "Cannot stand at all", "Cannot stand longer than 5 minutes",
      "Cannot stand longer than 10 minutes", "Cannot stand longer than 15 minutes",
      "Uses cane", "Uses walker", "Uses wheelchair",
      "Cannot get up from floor", "Balance issues"
    ]
  },
  {
    area: "Core & Abdomen",
    icon: "🫁",
    options: [
      "Post-abdominal surgery", "Hernia",
      "Cannot do sit-ups/crunches", "Weak core",
      "Diastasis recti", "Ostomy/colostomy present"
    ]
  }
];

// Flat list for backward compatibility
export const BODY_LIMITATIONS = BODY_LIMITATION_GROUPS.flatMap(g => g.options);

export const BODY_AREAS = [
  "Head/Neck", "Left Shoulder", "Right Shoulder",
  "Upper Back", "Lower Back", "Chest",
  "Left Arm", "Right Arm", "Left Wrist/Hand", "Right Wrist/Hand",
  "Abdomen", "Left Hip", "Right Hip",
  "Left Knee", "Right Knee", "Left Ankle/Foot", "Right Ankle/Foot"
];

// For severely-limited users (bedridden, mostly seated, severe conditions)
export const ABILITIES_CHECKLIST_LOW = [
  { key: "sit_unsupported", label: "Sit upright without support" },
  { key: "hold_head_up", label: "Hold your head up" },
  { key: "raise_arm", label: "Raise an arm to shoulder height" },
  { key: "open_close_hand", label: "Open and close your hand" },
  { key: "grip_squeeze", label: "Grip and squeeze a light object" },
  { key: "stand_with_support", label: "Stand for 10 seconds holding support" },
  { key: "shift_weight_seated", label: "Shift your weight while seated" },
  { key: "transfer_bed_chair", label: "Move from bed to chair" }
];

// For users with significant limitations / low activity
export const ABILITIES_CHECKLIST = [
  { key: "stand_from_chair", label: "Stand from a chair without help" },
  { key: "walk_stairs", label: "Walk up stairs" },
  { key: "lift_5_lbs", label: "Lift 5 pounds" },
  { key: "lift_10_lbs", label: "Lift 10 pounds" },
  { key: "reach_overhead", label: "Reach overhead" },
  { key: "balance_one_foot", label: "Balance on one foot (5 seconds)" },
  { key: "walk_10_min", label: "Walk for 10 minutes" },
  { key: "get_up_from_floor", label: "Get up from the floor" },
  { key: "carry_groceries", label: "Carry groceries" },
  { key: "open_jar", label: "Open a jar" }
];

// For users whose conditions affect them "A little" — high capability with some limits
export const ABILITIES_CHECKLIST_HIGH = [
  { key: "walk_30_min", label: "Walk for 30 minutes without stopping" },
  { key: "climb_several_flights", label: "Climb several flights of stairs without stopping" },
  { key: "lift_25_lbs", label: "Lift 25 pounds" },
  { key: "get_up_from_floor_no_hands", label: "Get up from the floor without using your hands" },
  { key: "brisk_walk_or_jog", label: "Brisk-walk or jog for a few minutes" },
  { key: "carry_heavy_load", label: "Carry a heavy bag a short distance" },
  { key: "squat_down", label: "Squat down and stand back up" },
  { key: "balance_30_sec", label: "Balance on one foot for 30 seconds" },
];

// For users whose conditions affect them "Severely" — supported / seated focus
export const ABILITIES_CHECKLIST_SUPPORTED = [
  { key: "stand_from_chair_support", label: "Stand up from a chair (using your hands or armrests is fine)" },
  { key: "stand_1_min_support", label: "Stand for about a minute holding onto something" },
  { key: "walk_across_room", label: "Walk across a room, with or without a walker or cane" },
  { key: "take_few_steps_unaided", label: "Take a few steps without support" },
  { key: "lift_light_object", label: "Lift something light, like a water bottle" },
  { key: "seated_arm_raise", label: "Raise your arms out to the side while seated" },
  { key: "seated_leg_march", label: "March your legs while seated" },
  { key: "reach_forward_seated", label: "Reach forward to pick something up" },
];

// For more capable users with light/no limitations
export const ABILITIES_CHECKLIST_ATHLETIC = [
  { key: "walk_30_min", label: "Walk for 30 minutes without stopping" },
  { key: "walk_stairs", label: "Walk up 2 flights of stairs without stopping" },
  { key: "lift_20_lbs", label: "Lift 20 pounds" },
  { key: "lift_40_lbs", label: "Lift 40+ pounds" },
  { key: "do_pushups", label: "Do 5 push-ups" },
  { key: "do_squat", label: "Do a full squat" },
  { key: "do_situp", label: "Do a sit-up or crunch" },
  { key: "hold_plank", label: "Hold a plank for 20 seconds" },
  { key: "jog_1_min", label: "Jog or run for 1 minute" },
  { key: "balance_one_foot", label: "Balance on one foot for 10 seconds" },
  { key: "get_up_from_floor", label: "Get up from the floor without using hands" },
  { key: "reach_overhead", label: "Reach overhead with both arms" }
];

export const ABILITIES_CHECKLIST_GRADED = [
  { id: "pushups", question: "How many push-ups can you do in a row?", options: ["None", "1-5", "6-15", "16+"] },
  { id: "plank", question: "How long can you hold a plank?", options: ["Cannot", "Under 20 sec", "20-60 sec", "Over 60 sec"] },
  { id: "cardio", question: "How long can you jog or run without stopping?", options: ["Cannot", "Under 5 min", "5-20 min", "20+ min"] },
  { id: "lift", question: "How much can you comfortably lift?", options: ["Light only", "10-25 lbs", "25-50 lbs", "50+ lbs"] },
  { id: "stairs", question: "How many flights of stairs can you climb without stopping?", options: ["Less than 1", "1-2", "3-5", "6+"] },
  { id: "balance", question: "How long can you balance on one foot?", options: ["Can't", "Under 10 sec", "10-30 sec", "30+ sec"] },
  { id: "sit_to_stand", question: "How many times can you stand up from a chair in a row, without using your hands?", options: ["Can't", "1-5", "6-15", "16+"] },
];

// Graded capability questions for non-ambulatory users (wheelchair, bedridden, mostly-seated)
export const ABILITIES_CHECKLIST_GRADED_SEATED = [
  { id: "seated_arm_raise", question: "How many times can you raise both arms to shoulder height while seated?", options: ["Cannot", "1-5", "6-15", "16+"] },
  { id: "seated_push", question: "Can you push your palms together firmly and hold for 5 seconds?", options: ["Cannot", "With difficulty", "Yes, briefly", "Yes, easily"] },
  { id: "seated_grip", question: "How is your grip strength (e.g. squeezing a water bottle)?", options: ["Very weak / none", "Weak", "Moderate", "Strong"] },
  { id: "seated_trunk", question: "Can you sit upright without leaning on a backrest for support?", options: ["Cannot", "Under 30 sec", "30 sec–2 min", "2+ min"] },
  { id: "seated_lift", question: "How much can you lift and hold while seated?", options: ["Cannot lift anything", "Under 2 lbs", "2-10 lbs", "10+ lbs"] },
  { id: "seated_endurance", question: "How long can you do light seated exercise (e.g. arm circles) without stopping?", options: ["Under 1 min", "1-5 min", "5-15 min", "15+ min"] },
];

export const RISK_FACTORS = [
  "History of falls", "Recent surgery (last 6 months)",
  "Osteoporosis", "Heart condition", "Dizziness/Vertigo",
  "Seizure disorder", "Blood clot history", "Pacemaker/defibrillator",
  "Oxygen dependent", "Dialysis", "Active cancer treatment",
  "Pregnant", "Recent hospitalization"
];

export const EMERGENCY_SYMPTOMS = [
  "Chest pain", "Severe dizziness", "Loss of consciousness",
  "Difficulty breathing", "Sudden severe headache",
  "Sudden numbness or weakness", "Vision changes"
];