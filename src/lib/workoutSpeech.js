// What the audio coach says, written as lines. Every line is spoken AND
// shown on screen as a caption, so the two can never differ.
//
// Rule: for an exercise the coach says only the name, the count or time,
// the steps and the safety note. Internal tag names are never spoken.

import { exerciseCountText, formatDuration, instructionSteps, plainWords, shownName } from "./workoutData.js";

const MAX_LINE = 170;

/** Remove things that sound wrong when read aloud (markdown marks, underscores, stray symbols). */
export function cleanForSpeech(value) {
  return plainWords(String(value == null ? "" : value))
    .replace(/[*#`>|~^]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function endSentence(line) {
  const t = line.trim();
  if (!t) return "";
  return /[.!?:]$/.test(t) ? t : t + ".";
}

/** Split text into short caption lines: sentence by sentence, long ones at commas. */
export function splitIntoLines(value) {
  const clean = cleanForSpeech(value);
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]*\s*/g) || [clean];
  const lines = [];
  sentences.forEach((sentence) => {
    let rest = sentence.trim();
    if (!rest) return;
    while (rest.length > MAX_LINE) {
      let cut = rest.lastIndexOf(", ", MAX_LINE);
      if (cut < 40) cut = rest.lastIndexOf(" ", MAX_LINE);
      if (cut < 40) cut = MAX_LINE;
      lines.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) lines.push(rest);
  });
  // Join tiny leftovers such as "1." onto the next line.
  const merged = [];
  lines.forEach((line) => {
    const last = merged[merged.length - 1];
    if (last && last.length < 4) merged[merged.length - 1] = last + " " + line;
    else merged.push(line);
  });
  return merged;
}

export function countSentence(ex) {
  const count = exerciseCountText(ex);
  if (!count) return "";
  if (ex.duration_seconds && !ex.reps) {
    return ex.sets && ex.sets > 1 ? "Do " + count + "." : "Do this for " + count + ".";
  }
  return "Do " + count + ".";
}

/** Lines for one exercise: name, count or time, steps, safety note. */
export function exerciseSpeechLines(ex, index, total, options) {
  const opts = options || {};
  if (!ex) return [];
  const lines = [];
  lines.push(endSentence("Exercise " + (index + 1) + " of " + total + ": " + cleanForSpeech(shownName(ex.name))));
  // The same words the screen shows for an exercise the person made themselves.
  if (ex.added_by_you) lines.push("You added this exercise yourself. It has not been checked against the limits in your profile.");
  const count = countSentence(ex);
  if (count) lines.push(count);
  const steps = instructionSteps(ex.instructions || ex.description);
  steps.forEach((step) => { splitIntoLines(endSentence(step)).forEach((l) => lines.push(l)); });
  if (ex.safety_notes) {
    splitIntoLines(endSentence("Safety note: " + ex.safety_notes)).forEach((l) => lines.push(l));
  }
  if (index === total - 1) lines.push("This is the last exercise.");
  if (ex.duration_seconds && !ex.reps) {
    lines.push(opts.voiceOn
      ? "When you want the timer to begin, say the word start."
      : "Tap Start timer when you are ready.");
  }
  return lines;
}

export function welcomeLines(title, options) {
  const opts = options || {};
  const name = cleanForSpeech(title) || "today's workout";
  const lines = [
    endSentence("Welcome to " + name),
    "I will read each exercise out loud. Everything I say is also shown on the screen.",
  ];
  if (opts.voiceOn) {
    lines.push("When I am not talking, you can say next, back, repeat, skip, pause, resume, or done.");
    lines.push("Say help at any time to hear every command. You can also tap the large buttons on the screen.");
  } else {
    lines.push("Use the large buttons on the screen to move through the workout.");
  }
  if (opts.placeWords) lines.push("This whole workout is done " + opts.placeWords + ".");
  // What to do with a weaker side, for people who do not read the start screen.
  if (opts.sideNote) splitIntoLines(endSentence(cleanForSpeech(opts.sideNote))).forEach((l) => lines.push(l));
  return lines;
}

function sectionLines(section) {
  const lines = [];
  if (section.duration_minutes) {
    lines.push("This takes about " + formatDuration(section.duration_minutes * 60) + ".");
  }
  instructionSteps(section.instructions).forEach((step) => {
    splitIntoLines(endSentence(step)).forEach((l) => lines.push(l));
  });
  return lines;
}

/** Lines for the start of the workout: the warm-up (if any) and how to begin. */
export function warmupSpeechLines(warmup, options) {
  const opts = options || {};
  const lines = [];
  if (warmup) {
    lines.push(endSentence("First, the warm-up" + (warmup.name ? ": " + cleanForSpeech(shownName(warmup.name)) : "")));
    sectionLines(warmup).forEach((l) => lines.push(l));
  }
  lines.push(opts.voiceOn
    ? "When you are ready for the first exercise, say the word next."
    : "Tap Start first exercise when you are ready.");
  return lines;
}

/** Lines for the end of the workout: the cool-down (if any) and how to finish. */
export function cooldownSpeechLines(cooldown, options) {
  const opts = options || {};
  const lines = ["That was the last exercise."];
  if (cooldown) {
    lines.push(endSentence("Now the cool-down" + (cooldown.name ? ": " + cleanForSpeech(shownName(cooldown.name)) : "")));
    sectionLines(cooldown).forEach((l) => lines.push(l));
  }
  lines.push(opts.voiceOn
    ? "To complete your workout, say the word finish."
    : "Tap Complete workout when you are done.");
  return lines;
}

export function commandsHelpLines(options) {
  const opts = options || {};
  const lines = [
    "Here are the words you can say.",
    "Next, or done: mark this exercise as done and move on.",
    "Skip: move on without counting this exercise.",
    "Back: go to the exercise before this one.",
    "Repeat: hear this exercise again.",
    "Start: begin the timer for a timed exercise.",
    "How many: hear the count, or the time left.",
    "Pause, and resume: hold the workout, then carry on.",
    "Undo: take back the last command.",
    "Finish: complete the workout after the last exercise.",
    "Quit: turn off audio coaching.",
  ];
  if (opts.canInterrupt) lines.push("While I am talking, you can say stop to make me stop.");
  else lines.push("To make me stop talking, tap the Stop audio button.");
  return lines;
}

export const FEEDBACK_QUESTION_LINES = [
  "Great work today.",
  "How did your workout go?",
  "Tell me a rating from one to five stars, and why.",
  "If you would rather not say, tap Skip.",
];
