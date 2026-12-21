// The conversation rules of voice onboarding. No React and no audio in this file:
// speaking, listening and pausing are handed in as `io`, so the same rules can be
// run and checked without a phone.
//
// io = {
//   alive()                  -> false once this run was cancelled (step changed, voice turned off)
//   say(text)                -> speaks the line and shows the same words on screen
//   hear(maxMs, pauseMs)     -> listens until the person stops talking; resolves with what was heard, or "" for nothing
//   askAi(prompt, schema, timeoutMs) -> one openaiChat call; resolves with the object, or null if it failed
//   pause(message, kind)     -> stops and waits for "try again", "skip" or "type" (said, or its button); resolves "retry" | "skip" | "type" | "cancelled"
//   getData()                -> the newest form data
//   onChange(updates)        -> writes answers into the form
//   show({ shown, hint, heard }) -> what to show next to the question (choices, a hint, what was heard)
//   chime()                  -> the short "step finished" sound
// }
import { buildParts, resolveAnswer, parseCommand, parseConfirm } from "@/components/onboarding/voiceScript";

export const VOICE_LINES = {
  intro:
    "I will ask each question out loud. After the beep, say your answer. Stop when you're done, and you'll hear a soft sound while I work on it. " +
    "You can say “repeat” to hear a question again, or “go back” to change your last answer.",
  notHeard: "Sorry, I did not hear you. ",
  notUnderstood: "Sorry, I did not understand that. ",
  tryAgain: "Okay, let's try that again. ",
  notHeardOffer:
    "I still did not hear an answer. Say “skip” to leave this question, say “type” to answer on the screen instead, or say your answer now.",
  notUnderstoodOffer:
    "I still could not understand the answer. Say “skip” to leave this question, say “type” to answer on the screen instead, or say your answer again.",
  stoppedListening:
    "I still did not hear anything. When you are ready, say “try again”. You can also say “skip” to leave this question, or “type” to use the keyboard. " +
    "If this keeps happening, check that the app is allowed to use the microphone.",
  yesOrNo: "Say “yes” to keep it, or “no” to change it.",
  skipped: "Okay, skipped.",
  firstQuestion: "This is the first question.",
  typing: "Okay. Voice questions are off. You can answer on the screen now.",
  lastQuestion: "That was the last question. Saving your answers now. You can change them later in Settings.",
  // Said at the end of a first-time setup, so the person knows what comes next and what will and will not be read out loud.
  lastQuestionFirstTime:
    "That was the last question. Saving your answers now. You can change them later in Settings. " +
    "Next, the Home screen opens. The app does not read the Home screen out loud. If you use a screen reader such as TalkBack or VoiceOver, it reads the Home screen for you. " +
    "Inside a workout, choose Turn on audio coaching, and the coach reads every exercise out loud.",
};

export const readBackLine = (summary) => `I heard: ${summary}. Say “no” to change it, or stay quiet to keep it.`;

// Reads the understood answer back. Silence keeps it. "no" asks the question again.
// Resolves "yes" | "no" | "back" | "cancelled".
export async function confirmAnswer(io, summary) {
  let line = readBackLine(summary);
  for (let round = 0; round < 3; round++) {
    await io.say(line);
    if (!io.alive()) return "cancelled";
    const reply = await io.hear(4500);
    if (!io.alive()) return "cancelled";
    const verdict = parseConfirm(reply);
    if (verdict === "yes" || verdict === "no" || verdict === "back") return verdict;
    if (verdict === "unclear") line = VOICE_LINES.yesOrNo;
    // "repeat": the same line is said again
  }
  return "yes";
}

// After two misses: offer to skip or to type.
// Resolves "skip" | "type" | "back" | "retry" | "cancelled", or { text } with a new answer.
export async function offerSkipOrType(io, part, offerLine) {
  for (let round = 0; round < 2; round++) {
    await io.say(offerLine);
    if (!io.alive()) return "cancelled";
    const reply = await io.hear(part.listenMs || 8000, part.pauseMs);
    if (!io.alive()) return "cancelled";
    if (!reply) continue;
    const command = parseCommand(reply);
    if (command === "repeat") return "retry";
    if (command) return command;
    return { text: reply };
  }
  await io.say(VOICE_LINES.stoppedListening);
  if (!io.alive()) return "cancelled";
  return io.pause(VOICE_LINES.stoppedListening, "question");
}

// Asks one question until there is a confirmed answer.
// Resolves "ok" | "skip" | "back" | "type" | "cancelled".
export async function askPart(io, part) {
  let lead = "";
  let misses = 0;
  let unclear = 0;
  let carried = null;
  for (;;) {
    if (!io.alive()) return "cancelled";
    let text = carried;
    carried = null;
    if (text === null) {
      io.show({ shown: part.shown || null, hint: part.hint || "", heard: "" });
      await io.say(lead + part.question);
      if (!io.alive()) return "cancelled";
      text = await io.hear(part.listenMs || 8000, part.pauseMs);
      if (!io.alive()) return "cancelled";
    }
    lead = "";

    if (!text) {
      // Nothing was heard: ask again. After two misses, offer to skip or type.
      misses += 1;
      if (misses < 2) {
        lead = VOICE_LINES.notHeard;
        continue;
      }
      misses = 0;
      const offer = await offerSkipOrType(io, part, VOICE_LINES.notHeardOffer);
      if (typeof offer === "string") {
        if (offer === "retry") continue;
        return offer;
      }
      carried = offer.text;
      continue;
    }

    const command = parseCommand(text);
    if (command === "repeat") continue;
    if (command) return command; // "back" | "skip" | "type"

    io.show({ shown: part.shown || null, hint: part.hint || "", heard: text });
    const value = await resolveAnswer(part, text, io.getData(), io.askAi);
    if (!io.alive()) return "cancelled";
    if (value === undefined) {
      // Heard, but it could not be matched to an answer: same rule as a miss.
      unclear += 1;
      if (unclear < 2) {
        lead = VOICE_LINES.notUnderstood;
        continue;
      }
      unclear = 0;
      const offer = await offerSkipOrType(io, part, VOICE_LINES.notUnderstoodOffer);
      if (typeof offer === "string") {
        if (offer === "retry") continue;
        return offer;
      }
      carried = offer.text;
      continue;
    }

    const verdict = await confirmAnswer(io, part.readBack(value, io.getData()));
    if (verdict === "cancelled" || verdict === "back") return verdict;
    if (verdict === "no") {
      lead = VOICE_LINES.tryAgain;
      continue;
    }

    io.onChange(part.apply(value, io.getData()));
    const afterLine = part.after ? part.after(value) : "";
    if (afterLine) {
      await io.say(afterLine);
      if (!io.alive()) return "cancelled";
    }
    return "ok";
  }
}

// Runs every question of one onboarding step.
// Resolves "advance" (go to the next step, or save after the last one), "back"
// (go to the step before), "type" (the person asked to type) or "cancelled".
// `lastLine` (optional) replaces the line said after the last question of the last step.
export async function runVoiceStep(io, { stepKey, isFirstStep, isLastStep, cameBack, sayIntro, lastLine }) {
  if (sayIntro) {
    await io.say(VOICE_LINES.intro);
    if (!io.alive()) return "cancelled";
  }

  // "Your Body" has no questions of its own in voice: the spoken body question
  // already collected a description for each area.
  if (stepKey === "limitations") return cameBack ? "back" : "advance";

  // Questions already answered in "tell us about you" are not asked again.
  const answered = (part) => {
    const about = io.getData()._about;
    return !!(about && Array.isArray(about.known) && about.known.includes(part.id));
  };

  const done = [];
  let askedAny = false;
  if (cameBack) {
    // "Go back" from the next step lands on this step's last question that is asked.
    const asked = buildParts(stepKey, io.getData()).filter((p) => !answered(p));
    if (!asked.length) return isFirstStep ? "advance" : "back"; // nothing is asked here: go back one more step
    asked.slice(0, -1).forEach((p) => done.push(p.id));
  }

  for (;;) {
    const part = buildParts(stepKey, io.getData()).find((p) => !done.includes(p.id) && !answered(p));
    if (!part) break;
    askedAny = true;
    const result = await askPart(io, part);
    if (result === "cancelled") return "cancelled";
    if (result === "type") {
      await io.say(VOICE_LINES.typing);
      return io.alive() ? "type" : "cancelled";
    }
    if (result === "back") {
      if (done.length) {
        done.pop();
        continue;
      }
      if (!isFirstStep) return "back";
      await io.say(VOICE_LINES.firstQuestion);
      if (!io.alive()) return "cancelled";
      continue;
    }
    if (result === "skip") {
      await io.say(VOICE_LINES.skipped);
      if (!io.alive()) return "cancelled";
    }
    done.push(part.id);
  }

  io.show({ shown: null, hint: "", heard: "" });
  if (isLastStep) {
    await io.say(lastLine || VOICE_LINES.lastQuestion);
    if (!io.alive()) return "cancelled";
  } else if (askedAny) {
    // A step whose questions were all answered already moves on quietly.
    io.chime();
  }
  return "advance";
}
