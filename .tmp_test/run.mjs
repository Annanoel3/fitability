import fs from "fs";
import { buildContext, selectPools, buildAiRequest, buildFromAiAnswer, buildWithoutAi } from "@/lib/workoutBuilder";
import { exerciseCountText, shownName } from "@/lib/workoutData";
import { lostParts } from "@/lib/sidePlan";
import { nextTurn, fixedQuestion } from "@/components/onboarding/chatTurn";
(async () => {
// 1. their words are kept, labelled
const d0 = { display_name: "Sam", age: 70, goals: ["Build strength"], marked_zones: ["left_arm"], zone_descriptions: { left_arm: "stroke" }, activity_level: "Mostly seated", needs_clearance: false, _about: {}, side_severity: { left: { arm: "severe", leg: "severe" } }, side_plan: "work", about_me: "I had a stroke." };
const q = fixedQuestion("arm_moves", d0);
const said = "Only one finger wiggles. I can't stretch my hand.";
const t = nextTurn({ data: d0, messages: [{ role: "assistant", content: q, asks: ["arm_moves"] }, { role: "user", content: said }], text: said, answer: { reply: "Thank you.", asks: ["leg_moves"], updates: { side_moves: { hand: "flicker", arm: "none" } }, done: false }, firstAnswer: false });
console.log("QUESTION:", q);
console.log("KEPT WORDS:", JSON.stringify(t.after.about_me));
// 2. a real workout for a side with lost movement
const token = fs.readFileSync("/tmp/shots/session", "utf8").trim();
const library = JSON.parse(fs.readFileSync("/tmp/shots/lib.json", "utf8")).filter((e) => e.retired !== true);
const profile = { age: 70, sex: "Female", goals: ["Build strength", "Better daily functioning"], self_reported_fitness: "Just starting out", condition_severity: "Severely", equipment: ["chair", "wheelchair"], activity_level: "Mostly seated", disabilities: ["Stroke"],
  about_me: "I had a stroke. I use a wheelchair.\nMy weaker hand and arm: My arm barely moves. Only one finger wiggles. I can't stretch my hand.\nMy weaker foot and leg: My knee is always straight, bending it is what's hard. I can't stretch my calf.\nTightness on my weaker side: everything is tight.",
  side_severity: { left: { arm: "severe", leg: "severe" } }, side_moves: { hand: "flicker", arm: "none", foot: "none", leg: "none" }, side_tight: ["hand", "arm", "foot", "leg"] };
const prefs = { workoutTypes: ["strength", "flexibility"], intensity: "easy" };
const checkin = { mood: "Good", energy: "Medium" };
const ctx = buildContext(profile, {});
const pools = selectPools(library, ctx, prefs, checkin, [], profile.goals);
const req = buildAiRequest(profile, pools, ctx, prefs, checkin);
console.log("lost parts:", lostParts(profile).join(", "), "| fit:", pools.main.length, "| offered:", req.offered.length);
console.log("offered:", req.offered.map((e) => shownName(e.name)).join("; "));
for (let run = 1; run <= 2; run++) {
  const res = await fetch(`https://base44.app/api/apps/6a2e01da2bef77611a127149/functions/openaiChat`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ prompt: req.prompt, response_json_schema: req.response_json_schema }) });
  const data = await res.json();
  if (!res.ok || data.error) { console.log("AI failed", res.status, JSON.stringify(data).slice(0, 200)); continue; }
  const w = buildFromAiAnswer(data, req.offered, pools, ctx, prefs);
  console.log(`\nRUN ${run}: ${w.title} | ${w.description}`);
  console.log("warm-up:", w.warmup && shownName(w.warmup.name), "| cool-down:", w.cooldown && shownName(w.cooldown.name));
  w.exercises.forEach((e, i) => console.log(`  ${i + 1}. ${shownName(e.name)} [${e.position}] ${exerciseCountText(e)}`));
  if (run === 1) console.log("note:", w.side_note);
}
process.exit(0);
})();
