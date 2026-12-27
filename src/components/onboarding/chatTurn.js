// One turn of the setup chat, with no React in it, so the exact code the app runs can be tested:
// what the person said + what the AI answered -> what to save and what to say next.
import { RISK_FACTORS } from "@/lib/constants";
import { CLEARANCE_MESSAGE } from "@/components/onboarding/StepRiskFactors";
import { activeAbilityChecklist, zoneLabel } from "@/components/onboarding/onboardingData";
import {
  ASKS_ABILITY, addOwnWords, applyChat, chatMissing, checkOwnWords, readChatUpdates, zonesNeedingPain,
} from "@/components/onboarding/aboutYou";
import { lostParts, weakerLimbs } from "@/lib/sidePlan";
import { DONT_KNOW, SAYS_ALREADY_TOLD, SEAT_QUESTION, asksSettled, plainReply, straight } from "@/components/onboarding/ownWords";

export const CHAT_GREETING = "Let's set up workouts that fit what you can do. FitAbility is for all abilities. First, what's your first name, and how old are you?";
// Asked the "glass half full" way (owner's request, Dec 25, 2026): what they can do comes first, and
// pain, injuries and conditions are things to work around, not what is wrong with them.
export const CHAT_OPEN_QUESTION =
  "Now, in your own words, what do you want to get out of exercise, and what can your body do right now? " +
  "Tell me what you can do and how you get around, and then anything I should work around, like pain, an injury or a condition. " +
  "I'll only ask about what you leave out.";
// The one short safety question in the chat. It stands in for the long health-risk list.
const CHAT_SAFETY_QUESTION =
  "One quick safety check: has a doctor told you to avoid exercise, or do you have a heart condition, a pacemaker, surgery in the last six months, or chest pain or fainting when you're active? Tell me which, or just say none.";
// Said once, the moment they say they are in therapy, so they know it can be done at any time.
export const PT_NOTE = "Good to know. You can add your therapist's exercises at any time: on the Home screen, under My PT plan. You can type them, say them, or take a photo of the sheet, and they are kept exactly as your therapist gave them.";
// Said once, when someone describes a side that has lost its movement: a therapist's exercises fit
// that far better than an app's, so they are pointed to My PT plan (owner, Dec 25, 2026).
export const LOST_NOTE = "Thank you for telling me. I'll build your workouts from what you can move, with gentle things your stronger hand can do for that side. Exercises from a physical or occupational therapist will fit that side best: if you have some, add them under My PT plan on the Home screen and I'll run them as your workout. You can type them, say them, or take a photo of the sheet.";
export const CHAT_DONE = "Thank you. Here is what I have. Check it, then save it, or tell me what to change.";
// Asked by the app itself when the AI asks nothing (for example it thought it was done).
// Someone whose doctor said to wait is not exercising now, so "how active are you" makes no sense.
// This is asked once, whatever they answer.
const DOCTOR_FIRST_ACTIVITY = "For later, once your doctor says it's okay: would you exercise standing up, sitting down, or in bed?";

export function fixedQuestion(key, data) {
  switch (key) {
    case "name": return "What's your first name?";
    case "age": return "How old are you?";
    case "goals": return "What do you want to get out of exercise?";
    case "body": return "Is there anything I should work around, like pain, an injury or a health condition? If not, just say none.";
    case "sides": return "How well do the arm and the leg on that side move: a little weaker, clearly weaker, or barely at all?";
    case "side_plan": return "What caused the weakness on that side? For example a stroke, an injury or a condition. And has a doctor or therapist told you to rest it?";
    case "arm_moves": {
      const arm = weakerLimbs(data && data.side_severity).find((l) => l.limb === "arm");
      return `What can your ${arm ? arm.side + " " : "weaker "}hand and arm do right now, and what is not possible? Tell me in your own words, however small. For example: one finger wiggles, but the hand will not open.`;
    }
    case "leg_moves": {
      const leg = weakerLimbs(data && data.side_severity).find((l) => l.limb === "leg");
      return `What can your ${leg ? leg.side + " " : "weaker "}foot and leg do right now, and what is not possible? Tell me in your own words. For example: the toes wiggle, but the knee will not bend.`;
    }
    case "tight": {
      const limb = weakerLimbs(data && data.side_severity)[0];
      return `Is anything on your ${limb ? limb.side : "weaker"} side tight or stiff, like a hand that stays closed, an elbow that stays bent, or a foot that points down? If not, just say no.`;
    }
    case "pain": {
      // Name the areas, so they know which pain is meant.
      const areas = zonesNeedingPain(data).map((id) => zoneLabel(id).toLowerCase());
      // More than two areas read out loud is impossible to answer: one number for all of it.
      if (areas.length > 2) return "How bad is your pain overall, from 0 to 10?";
      return areas.length ? `How bad is the pain in your ${areas.join(" and ")}, from 0 to 10?` : "How bad is the pain, from 0 to 10?";
    }
    case "activity": return data && data._about && data._about.askSeat ? SEAT_QUESTION : data && data.needs_clearance === true ? DOCTOR_FIRST_ACTIVITY : "How active are you these days: do you walk only short distances, do everyday walking and chores, exercise most weeks, or exercise hard? Or do you need to exercise sitting down?";
    case "clearance": return CHAT_SAFETY_QUESTION;
    case "risks": {
      const given = (data && data.risk_factors) || [];
      const rest = RISK_FACTORS.filter((r) => !given.includes(r));
      return (given.length ? "Do any of these others apply to you: " : "Do any of these apply to you: ") + rest.join(", ") + "? Or none of them?";
    }
    case "abilities": {
      // The same two the AI is given, so a question left out for this person is never asked here either.
      const ids = missingFor(data).abilityIds.slice(0, 2);
      const open = ids.map((id) => activeAbilityChecklist(data).find((item) => item.id === id)).filter(Boolean);
      if (!open.length) return "";
      if (open.length === 1) return `A rough guess is fine, or just say skip. ${open[0].question} For example: ${open[0].options.join(", ")}.`;
      return `Two quick ones, and a rough guess is fine, or just say skip. ${open[0].question} And ${open[1].question.charAt(0).toLowerCase()}${open[1].question.slice(1)}`;
    }
    case "fitness": return "How would you describe your fitness: just starting out, light, medium, strong or athletic?";
    case "severity": return "How much do your conditions or pain affect your daily activities: not at all, a little, moderately or severely?";
    case "equipment": return "What exercise equipment do you have, if any? For example resistance bands, dumbbells, a mat or an exercise bike.";
    case "transfer": return "Can you stand up to move from your chair to a bed or another seat, even if you hold on to something?";
    case "pt": return "Are you in physical therapy right now, or do you have exercises a therapist gave you?";
    case "veteran": return "Are you a military veteran?";
    case "stats": return "Last one, and it's optional: would you like to share your sex, height and weight? You can say no.";
    default: return "";
  }
}

// The answers so far, kept small, for the AI's "known so far".
export function knownFor(d) {
  const keys = [
    "display_name", "age", "sex", "height_ft", "height_in", "weight_lbs", "is_veteran", "goals", "activity_level",
    "marked_zones", "zone_descriptions", "pain_areas", "no_body_areas", "side_severity", "side_plan", "side_moves", "side_tight", "in_pt", "stand_to_transfer", "risk_factors", "no_risk_factors",
    "needs_clearance", "self_reported_fitness", "condition_severity", "current_abilities", "equipment",
  ];
  const out = {};
  keys.forEach((k) => {
    const v = d[k];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return;
    if (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) return;
    out[k] = v;
  });
  return out;
}

// Which items a question asks about, read from its words (a message with no saved "asks").
function askedIn(text) {
  const t = String(text || "");
  const out = [];
  if (t.includes(SEAT_QUESTION)) out.push("seat", "activity");
  if (/first name/i.test(t)) out.push("name");
  if (/how old|your age/i.test(t)) out.push("age");
  if (/get out of (exercise|your workouts)/i.test(t)) out.push("goals");
  if (/chest pain|pacemaker|told you to avoid/i.test(t)) out.push("clearance");
  if (/describe your fitness/i.test(t)) out.push("fitness");
  if (/affect your d(aily|ay)/i.test(t)) out.push("severity");
  if (/equipment/i.test(t)) out.push("equipment");
  if (/0 to 10/i.test(t)) out.push("pain");
  if (/caused the weakness/i.test(t)) out.push("side_plan");
  if (/exercises a therapist gave you/i.test(t)) out.push("pt");
  if (/stand up to move from/i.test(t)) out.push("transfer");
  if (/tight or stiff/i.test(t)) out.push("tight");
  if (/hand and arm do right now/i.test(t)) out.push("arm_moves");
  if (/foot and leg do right now/i.test(t)) out.push("leg_moves");
  if (/height and weight/i.test(t)) out.push("stats");
  return out;
}

export const missingFor = (d) => chatMissing(d, activeAbilityChecklist(d));

// The same rule as the form's own handleChange: a new way of exercising clears the old fitness mode.
function merge(data, updates) {
  const next = { ...data, ...updates };
  if ("activity_level" in updates && updates.activity_level !== data.activity_level) next.fitness_mode = undefined;
  return next;
}

/** data: the form so far. messages: the chat, their newest message last. answer: from setupChat. */
export function nextTurn({ data, messages, text: raw, answer, firstAnswer }) {
  const text = straight(raw);
  const replies = [];
  const value = readChatUpdates(answer.updates);
  const current = data;
  // The answer to the open question is kept whole as their own words; later, only longer messages.
  const lastAsked = [...messages].reverse().find((m) => m.role === "assistant");
  const answersOpen = !!(lastAsked && lastAsked.content.includes(CHAT_OPEN_QUESTION));
  const updates = { ...applyChat(value, current), ...addOwnWords(current, text, answersOpen ? 3 : 8) };
  // This message answers the question shown above it, whoever wrote it (the AI, the app, or the
  // welcome-back line). Once asked about equipment or the health-risk list, their answer counts.
  const askedText = lastAsked ? String(lastAsked.content || "") : "";
  const equipAsked = /equipment|exercise gear|dumbbell|resistance band/i.test(askedText);
  const risksAsked = /osteoporosis|blood clot|pacemaker|seizure/i.test(askedText);
  const abilityAsked = ASKS_ABILITY.test(askedText);
  if (equipAsked || risksAsked || abilityAsked) {
    const about = { ...(updates._about || current._about || {}) };
    if (equipAsked) about.equipAsked = true;
    if (risksAsked) about.risksAsked = true;
    if (abilityAsked) about.abilityTurns = (Number(about.abilityTurns) || 0) + 1;
    updates._about = about;
  }
  // "I'm not sure" never becomes "can't": the AI's guess for a question they could not answer is dropped.
  const asked = lastAsked ? (Array.isArray(lastAsked.asks) ? lastAsked.asks : askedIn(askedText)) : [];
  if (updates.current_abilities && DONT_KNOW.test(text) && !/\d|\b(maybe|about|probably|around|a few|couple|can't|cannot|could|one|two|three|four|five|ten|twenty)\b/i.test(text)) {
    const had = data.current_abilities || {};
    updates.current_abilities = Object.fromEntries(Object.entries(updates.current_abilities).filter(([id, v]) => had[id] === v || !asked.includes(id)));
  }
  // The same when only part of an answer is "I don't know" ("lots of arm raises, no idea how much I can lift").
  if (updates.current_abilities) {
    const unsure = text.split(/[.!?;,]|\b(?:but|though)\b/i).filter((c) => DONT_KNOW.test(c) && !/\d/.test(c)).join(" ");
    const drop = [
      ...(/\b(lift|weight|heav\w*|pounds)\b/i.test(unsure) ? ["lift", "seated_lift"] : []),
      ...(/\bhow long\b|\bupright\b|\bminutes\b/i.test(unsure) ? ["seated_trunk", "seated_endurance"] : []),
    ];
    const had = data.current_abilities || {};
    updates.current_abilities = Object.fromEntries(Object.entries(updates.current_abilities).filter(([id, v]) => had[id] === v || !drop.includes(id)));
  }
  // What they say about a side that has lost movement is kept word for word, with what it is
  // about, however short ("only one finger"): the workout builder reads it, and every stroke is different.
  const ABOUT_SIDE = { arm_moves: "My weaker hand and arm", leg_moves: "My weaker foot and leg", tight: "Tightness on my weaker side", side_plan: "Why that side is weaker" };
  const sideKey = asked.find((k) => ABOUT_SIDE[k]);
  if (sideKey && text.trim() && !DONT_KNOW.test(text)) {
    const said = text.replace(/\s+/g, " ").trim();
    const before = String(updates.about_me !== undefined ? updates.about_me : (current.about_me || ""));
    const base = before.endsWith(said) ? before.slice(0, before.length - said.length).replace(/\n$/, "") : before;
    updates.about_me = ((base ? base + "\n" : "") + ABOUT_SIDE[sideKey] + ": " + said).slice(-6000);
  }
  let after = merge(data, updates);
  // Their own words are checked against what the AI filled in, and the question they just
  // answered is crossed off, so nobody is asked again or asked something that cannot fit them.
  const words = straight(messages.filter((m) => m.role === "user").map((m) => m.content).join("\n"));
  const told = SAYS_ALREADY_TOLD.test(text);
  const checked = checkOwnWords(after, { words, text, asked, told });
  after = merge(after, checked);
  const { missing: left, abilityIds: leftAbilities } = missingFor(after);
  // The AI wrote its question from the list made before this message. If its question is about
  // something this very message answered, the app asks the next open item instead: asking again
  // about what someone just said is what makes people give up.
  const asks = Array.isArray(answer.asks) ? answer.asks.map(String) : [];
  // An unanswered "what can you do" question counts as open only while those questions are still asked.
  const stillOpen = (k) => left.includes(k) || (left.includes("abilities") && leftAbilities.includes(k));
  // If any part of its question is already answered (or no longer asked), the app's own question
  // for the next open item goes instead: the person never sees a question they have answered.
  const asksAnswered = asks.some((k) => !stillOpen(k)) || /(?:( and |, )[^?]*){6}\?/.test(asks.includes("pain") ? answer.reply : "") || asksSettled(answer.reply, { missing: left, abilityIds: leftAbilities, words });
  if (after.needs_clearance === true && data.needs_clearance !== true) replies.push(CLEARANCE_MESSAGE);
  const lostNow = lostParts(after).length > 0 && lostParts(data).length === 0;
  if (lostNow) replies.push(LOST_NOTE);
  else if (after.in_pt === true && data.in_pt !== true) replies.push(PT_NOTE);
  let nextAsks = [];
  const askSeat = left[0] === "activity" && !!(after._about && after._about.askSeat);
  const goalsAndBodyOpen = left.includes("goals") && left.includes("body");
  if (firstAnswer && after.display_name && goalsAndBodyOpen && !left.includes("name")) {
    // The open question comes right after the name: one place to say everything.
    replies.push(`Thanks, ${after.display_name}. ${CHAT_OPEN_QUESTION}`);
  } else if (!left.length) {
    if (told) replies.push("You're right, I'm sorry for asking again.");
    // A question they asked in their last answer still gets its answer.
    if (/\?/.test(text) && !told) {
      const said = plainReply(answer.reply).split(/(?<=[.!?])\s+/).filter((x) => x && !x.includes("?")).slice(0, 2).join(" ");
      if (said) replies.push(said);
    }
    replies.push(CHAT_DONE);
  } else {
    const reply = plainReply(answer.reply);
    const useAi = reply && !answer.done && !asksAnswered && !askSeat && !(left[0] === "activity" && after.needs_clearance === true);
    if (useAi) {
      replies.push(reply);
      nextAsks = asks.length ? asks : askedIn(reply);
    } else {
      // Two short questions go together, as the AI would ask them, so this never adds a turn.
      const SHORT = ["fitness", "severity", "equipment", "transfer", "pt", "veteran"];
      const pair = SHORT.includes(left[0]) && SHORT.includes(left[1]) ? " " + fixedQuestion(left[1], after) : "";
      // Keep the AI's kind words about what they shared, without its question.
      const kind = (reply.match(/^[^.!?]{4,140}[.!](?=\s|$)/) || [""])[0];
      const lead = told ? "You're right, you did tell me that. I'm sorry. " : kind && !/sorry|right,/i.test(kind) ? kind + " " : asksAnswered ? "Got it. " : "";
      const question = fixedQuestion(left[0], after) + pair;
      replies.push(lead + question);
      nextAsks = askSeat ? ["seat", "activity"] : left[0] === "abilities" ? leftAbilities.slice(0, 2) : pair ? left.slice(0, 2) : [left[0]];
    }
  }
  const shown = replies.filter(Boolean).map((content) => ({ role: "assistant", content }));
  if (shown.length && nextAsks.length) shown[shown.length - 1].asks = nextAsks;
  return { updates: { ...updates, ...checked }, shown, after };
}
