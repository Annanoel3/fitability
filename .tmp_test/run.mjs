import fs from "fs";
import { buildContext, selectPools, buildAiRequest, buildFromAiAnswer, buildWithoutAi } from "@/lib/workoutBuilder";
import { exerciseCountText, shownName } from "@/lib/workoutData";
import { sidePlanOf } from "@/lib/sidePlan";
const token = fs.readFileSync("/tmp/shots/session", "utf8").trim();
const library = JSON.parse(fs.readFileSync("/tmp/shots/lib.json", "utf8")).filter((e) => e.retired !== true);
const A = "6a2e01da2bef77611a127149";
const base = { age: 62, sex: "Female", goals: ["Build strength", "Better daily functioning"], self_reported_fitness: "Light", condition_severity: "Moderately", equipment: ["chair"], onboarding_completed: true };
const personas = {
  "A. Stroke, left arm barely moves, hand flickers, tight hand and foot, seated": { ...base, activity_level: "Mostly seated", about_me: "I had a stroke in March. My left arm barely moves, I can wiggle my fingers a little. My left leg is weaker. I use a wheelchair for most of the day.", equipment: ["chair", "wheelchair"], disabilities: ["Stroke"], side_severity: { left: { arm: "severe", leg: "moderate" } }, side_moves: { hand: "flicker", arm: "little", foot: "toes", leg: "lift" }, side_tight: ["hand", "foot"], current_abilities: { seated_arm_raise: "6-15", seated_grip: "Moderate", seated_trunk: "30 sec - 2 min" } },
  "B. Stroke, right hand can pick things up, arm lifts part way, walks short distances": { ...base, age: 55, sex: "Male", activity_level: "Limited walking", about_me: "Stroke two years ago. My right arm is clearly weaker but I can pick things up. I walk short distances with a cane.", equipment: ["chair", "cane_walker", "resistance_bands"], disabilities: ["Stroke"], side_severity: { right: { arm: "moderate", leg: "mild" } }, side_moves: { hand: "grasp", arm: "part" }, side_tight: ["none"] },
  "C. MS, left leg clearly weaker (gentle), tires easily": { ...base, age: 44, activity_level: "Light activity", about_me: "I have multiple sclerosis. My left leg is clearly weaker and I tire easily.", disabilities: ["Multiple sclerosis"], side_severity: { left: { leg: "moderate" } }, side_moves: { foot: "ankle", leg: "lift" }, equipment: ["chair", "mat"] },
  "D. Torn rotator cuff, right shoulder pain 6, otherwise active": { ...base, age: 38, sex: "Male", activity_level: "Moderate activity", self_reported_fitness: "Medium", condition_severity: "A little", about_me: "I tore my right rotator cuff. Everything else is fine and I want to stay in shape.", marked_zones: ["right_shoulder"], zone_descriptions: { right_shoulder: "torn rotator cuff, hurts to lift overhead" }, pain_areas: { right_shoulder: 6 }, equipment: ["chair", "mat", "dumbbells"], goals: ["Build strength", "Increase stamina"] },
  "E. Knee replacement 3 months ago, limited walking": { ...base, age: 70, activity_level: "Limited walking", about_me: "I had my left knee replaced three months ago. I walk slowly with a cane.", marked_zones: ["left_knee"], zone_descriptions: { left_knee: "knee replacement three months ago" }, pain_areas: { left_knee: 3 }, risk_factors: ["Recent surgery (last 6 months)"], disabilities: ["Knee replacement"], equipment: ["chair", "cane_walker"] },
};
const prefs = { workoutTypes: ["strength", "flexibility"], intensity: "easy" };
const checkin = { mood: "Good", energy: "Medium" };
(async () => {
for (const [name, profile] of Object.entries(personas)) {
  const ctx = buildContext(profile, {});
  const pools = selectPools(library, ctx, prefs, checkin, [], profile.goals || []);
  const req = buildAiRequest(profile, pools, ctx, prefs, checkin);
  let workout = null, usedAi = false, err = "";
  try {
    const res = await fetch(`https://base44.app/api/apps/${A}/functions/openaiChat`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ prompt: req.prompt, response_json_schema: req.response_json_schema }) });
    const data = await res.json();
    if (!res.ok || data.error) err = "HTTP " + res.status + " " + JSON.stringify(data).slice(0, 120);
    else { workout = buildFromAiAnswer(data, req.offered, pools, ctx, prefs); usedAi = true; }
  } catch (e) { err = String(e.message); }
  if (!workout) workout = buildWithoutAi(pools, ctx, prefs);
  console.log("\n=== " + name);
  console.log("plan:", sidePlanOf(profile), "| fit:", pools.main.length, "offered:", req.offered.length, "| AI:", usedAi, err, "| level:", workout.difficulty_level, "|", workout.total_duration_minutes, "min");
  console.log("offered weak-side:", req.offered.filter((e) => (e.audience || []).some((a) => /^(hand|arm|foot|leg)_\d$|^tight_|^stroke$/.test(a))).map((e) => shownName(e.name)).join("; ") || "none");
  console.log("title:", workout.title, "|", workout.description);
  console.log("warm-up:", workout.warmup && shownName(workout.warmup.name), "| cool-down:", workout.cooldown && shownName(workout.cooldown.name));
  workout.exercises.forEach((e, i) => console.log(`  ${i + 1}. ${shownName(e.name)} [${e.position}, ${e.category}] ${exerciseCountText(e)}`));
  if (workout.side_note) console.log("note:", workout.side_note);
}
process.exit(0);
})();
