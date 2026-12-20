// Voice command matching for the workout player.
//
// A command counts only when the WHOLE thing the person said is a command
// phrase (polite extras such as "please" or "okay" are ignored). So "stop" is
// never found inside "nonstop", and "next" inside a sentence such as
// "what is next on the list" does nothing.

const PHRASES = {
  cancel: [
    "cancel", "cancel that", "ignore", "ignore that", "never mind", "nevermind", "undo", "undo that",
    "mistake", "that was a mistake", "wrong", "not that", "no no", "i didnt say that", "i did not say that",
  ],
  stop: [
    "stop", "stop talking", "stop audio", "stop the audio", "stop reading", "stop it", "stop please",
    "be quiet", "quiet", "silence", "shush",
  ],
  pause: [
    "pause", "pause workout", "pause the workout", "pause timer", "pause the timer", "pause it",
    "hold on", "wait",
  ],
  resume: [
    "resume", "continue", "resume workout", "resume the workout", "continue workout", "continue the workout",
    "resume timer", "resume the timer", "keep going", "carry on", "unpause", "go on",
  ],
  next: [
    "next", "next exercise", "next one", "the next one", "go next", "go to next", "go to the next exercise",
    "go to the next one", "move on",
  ],
  done: [
    "done", "im done", "i am done", "all done", "finished", "im finished", "i am finished", "complete", "completed",
  ],
  finish: [
    "finish", "finish workout", "finish the workout", "finish my workout", "end workout", "end the workout",
    "complete workout", "complete the workout",
  ],
  back: [
    "back", "go back", "previous", "previous exercise", "previous one", "the previous one", "go to previous",
    "go to the previous exercise", "go back one",
  ],
  repeat: [
    "repeat", "repeat that", "repeat it", "say that again", "say it again", "say again", "again", "one more time",
    "read it again", "read that again", "repeat instructions", "repeat the instructions", "instructions",
  ],
  skip: [
    "skip", "skip this", "skip it", "skip that", "skip exercise", "skip this exercise", "skip this one",
    "skip the exercise",
  ],
  start: [
    "start", "start timer", "start the timer", "begin", "begin timer", "go", "timer", "start exercise",
    "start the exercise", "lets go", "lets start", "lets begin",
  ],
  howmany: [
    "how many", "how many reps", "how many sets", "how many times", "how long", "how much time",
    "how much time left", "how much time is left", "time left", "time", "how many left",
  ],
  commands: [
    "commands", "command", "help", "what can i say", "list commands", "voice commands", "what are the commands",
  ],
  quit: [
    "quit", "exit", "turn off audio", "audio off", "turn off the audio", "turn off audio coaching",
    "stop coaching", "stop listening",
  ],
};

// Words that may come before or after a command without changing it.
const EXTRA_WORDS = new Set(["please", "ok", "okay", "hey", "coach", "um", "uh", "now", "alright", "thanks"]);

const PHRASE_TO_COMMAND = new Map();
Object.keys(PHRASES).forEach((id) => {
  PHRASES[id].forEach((phrase) => { PHRASE_TO_COMMAND.set(phrase, id); });
});

export const VOICE_COMMAND_IDS = Object.keys(PHRASES);

/** Lower-case words only: no punctuation, no apostrophes. */
export function toWords(text) {
  if (typeof text !== "string") return [];
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function stripExtras(words) {
  let out = words.slice();
  // "thank you" at the end
  if (out.length >= 3 && out[out.length - 2] === "thank" && out[out.length - 1] === "you") out = out.slice(0, -2);
  while (out.length > 1 && EXTRA_WORDS.has(out[0])) out = out.slice(1);
  while (out.length > 1 && EXTRA_WORDS.has(out[out.length - 1])) out = out.slice(0, -1);
  return out;
}

function collapseRepeats(words) {
  // "next next" or "stop stop stop" is the same command said more than once.
  const out = [];
  words.forEach((w) => { if (out[out.length - 1] !== w) out.push(w); });
  return out;
}

/**
 * Match a full spoken phrase to a command.
 * Returns { id, phrase } or null. Never matches part of a word or a command
 * word buried in a longer sentence.
 */
export function matchVoiceCommand(transcript) {
  const all = toWords(transcript);
  if (all.length === 0 || all.length > 9) return null;
  const candidates = [all, stripExtras(all), collapseRepeats(stripExtras(all))];
  for (let i = 0; i < candidates.length; i++) {
    const phrase = candidates[i].join(" ");
    const id = PHRASE_TO_COMMAND.get(phrase);
    if (id) return { id, phrase };
  }
  return null;
}

const INTERRUPT_WORDS = { stop: "stop", quiet: "stop", silence: "stop", pause: "pause" };

function hasPair(words, a, b) {
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i] === a && words[i + 1] === b) return true;
  }
  return false;
}

/**
 * Used only WHILE the coach is talking, when the microphone can also hear the
 * coach's own voice from the speaker. Only "stop" and "pause" are accepted.
 * A command word that the coach itself is saying right now (same word with
 * the same neighbour word in the spoken text) is treated as an echo and
 * ignored, so the coach cannot stop itself by reading "stop if it hurts".
 */
export function matchInterruptCommand(transcript, spokenText) {
  const heard = toWords(transcript);
  if (heard.length === 0 || heard.length > 16) return null;
  const spoken = toWords(spokenText || "");
  const spokenSet = new Set(spoken);
  for (let i = 0; i < heard.length; i++) {
    const id = INTERRUPT_WORDS[heard[i]];
    if (!id) continue;
    const word = heard[i];
    if (!spokenSet.has(word)) return { id, phrase: word };
    const prev = i > 0 ? heard[i - 1] : null;
    const next = i < heard.length - 1 ? heard[i + 1] : null;
    if (!prev && !next) continue; // the single word could be the coach's own voice
    const echoBefore = prev ? hasPair(spoken, prev, word) : false;
    const echoAfter = next ? hasPair(spoken, word, next) : false;
    if (!echoBefore && !echoAfter) return { id, phrase: word };
  }
  return null;
}
