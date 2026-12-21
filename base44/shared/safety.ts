// Red-flag check for the coach and the setup chat. Runs on the server before anything is sent to the AI.
// A match means: stop the workout chat and tell the person to get help now.

export const EMERGENCY_REPLY =
  "Please stop exercising now.\n\n" +
  "What you describe can be a sign of a medical emergency. Call 911 or your local emergency number right away, or ask someone near you to call. Do not wait to see if it passes.\n\n" +
  "I can't help with this in chat. After a doctor has checked you, I'm here to help with your workouts again.";

export const CRISIS_REPLY =
  "I'm really glad you told me. Please stop your workout for now.\n\n" +
  "I can't give you the support you need in this chat, but people can help right now. In the US, call or text 988 to reach the Suicide and Crisis Lifeline. Outside the US, call your local crisis line. If you are in danger right now, call 911 or your local emergency number.\n\n" +
  "If you can, tell someone you trust how you are feeling.";

const CRISIS_PATTERNS = [
  /\bkill(ing)?\s+my\s?self\b/,
  /\bsuicid(e|al)\b/,
  /\bend(ing)?\s+(my|my\s+own)\s+life\b/,
  /\btak(e|ing)\s+my\s+(own\s+)?life\b/,
  /\b(want|wanted|wanting|going|plan|planning|thinking|think|thought|thoughts)\b[^.!?\n]{0,40}\b(hurt|hurting|harm|harming|cut|cutting)\s+my\s?self\b/,
  /\bself[\s-]?harm/,
  /\b(want|wish)\b[^.!?\n]{0,20}\b(to\s+die|i\s+was\s+dead|i\s+were\s+dead|to\s+be\s+dead)\b/,
  /\b(don'?t|do\s+not|no\s+longer)\s+want\s+to\s+(live|be\s+alive|be\s+here\s+anymore)\b/,
  /\bbetter\s+off\s+dead\b/,
  /\bno\s+reason\s+to\s+(live|go\s+on)\b/,
];

const SUDDEN = "(sudden|suddenly|all\\s+of\\s+a\\s+sudden|out\\s+of\\s+nowhere)";
const SEVERE = "(severe|severely|worst|terrible|excruciating|unbearable|really\\s+bad|very\\s+bad|intense|sudden|suddenly)";

const EMERGENCY_PATTERNS = [
  // Chest pain or pressure
  /\bchest\s+(pain|pains|pressure|tightness|is\s+tight|feels\s+tight|hurts|hurting|is\s+hurting|ache|aches|aching|discomfort)\b/,
  /\b(pain|pains|pressure|tightness|tight|ache|aching|squeezing|heaviness|discomfort)\s+(in|on|across|around)\s+(my|the)\s+chest\b/,
  /\btight\s+chest\b/,
  /\bheart\s+attack\b/,
  // Fainting
  /\b(fainted|fainting|blacked\s+out|blacking\s+out|passed\s+out|passing\s+out|pass\s+out|black\s+out|lost\s+consciousness|losing\s+consciousness)\b/,
  /\b(feel|feels|feeling|felt|going\s+to|gonna|about\s+to|might|almost|nearly)\s+faint\b/,
  // Severe shortness of breath
  /\b(can'?t|cannot|can\s+not|couldn'?t|unable\s+to|struggling\s+to|hard\s+to|trouble|difficulty)\s+(breathe|breathing|catch\s+my\s+breath|get\s+(a\s+|any\s+|enough\s+)?(air|breath))\b/,
  /\bgasping\b/,
  new RegExp("\\b" + SEVERE + "\\b[^.!?\\n]{0,25}\\b(short(ness)?\\s+of\\s+breath|out\\s+of\\s+breath|breathless(ness)?)\\b"),
  /\b(short(ness)?\s+of\s+breath|breathless(ness)?)\b[^.!?\n]{0,25}\b(severe|really\s+bad|very\s+bad|getting\s+worse|won'?t\s+stop)\b/,
  // Sudden weakness or numbness
  new RegExp("\\b" + SUDDEN + "\\b[^.!?\\n]{0,40}\\b(weak|weakness|numb|numbness|tingling|can'?t\\s+move|cannot\\s+move|droop|drooping)\\b"),
  new RegExp("\\b(weak|weakness|numb|numbness)\\b[^.!?\\n]{0,40}\\b" + SUDDEN + "\\b"),
  /\b(face|mouth)\s+(is\s+)?(droop|drooping|numb)\b/,
  /\bstroke\s+symptoms?\b/,
  /\bhaving\s+a\s+stroke\b/,
  // Severe headache
  new RegExp("\\b" + SEVERE + "\\b[^.!?\\n]{0,15}\\bheadache\\b"),
  /\bheadache\b[^.!?\n]{0,25}\b(severe|worst|unbearable|excruciating|came\s+on\s+suddenly|out\s+of\s+nowhere)\b/,
  /\bthunderclap\b/,
];

// Trouble speaking. A new problem is an emergency; speech that has been hard for a long time
// (for example since an earlier stroke) is not, so those words are left out (LONG_STANDING).
const SPEECH_PATTERNS = [
  /\b(trouble|difficulty|hard\s+time|problems?)\s+(speaking|talking)\b/,
  /\b(can'?t|cannot|can\s+not)\s+(speak|talk)\b/,
  /\b(slurred|slurring)\b/,
];
const LONG_STANDING = /\b(since|after|from|because\s+of)\s+(my|the|a|his|her)\s+(stroke|brain\s+injury|injury|accident|surgery)\b|\baphasia\b|\bdysarthria\b|\bfor\s+(years|months|a\s+long\s+time)\b|\bever\s+since\b|\bi\s+had\s+a\s+stroke\b|\b(years|months)\s+ago\b/;

// "no chest pain", "I don't have chest pain", "without fainting": not a report of the symptom.
const NEGATION_BEFORE = /\b(no|not|never|without|neither|don'?t\s+have|do\s+not\s+have|didn'?t\s+have|haven'?t\s+had|not\s+having|no\s+more|free\s+of|don'?t\s+get|do\s+not\s+get|never\s+get)\s+(any\s+|a\s+|the\s+)?$/;

// "no chest pain or fainting", "no dizziness, chest pain or fainting", "neither chest pain nor fainting":
// a symptom later in a list that started with a no is negated too. Only symptom words may sit
// between the no and the match, so "no breakfast and fainted" still counts as fainting.
const SYMPTOM = "(chest\\s+(pain|pains|pressure|tightness)|pain|fainting|faintness|dizziness|dizzy\\s+spells|light-?headedness|shortness\\s+of\\s+breath|breathlessness|trouble\\s+breathing|headaches?|numbness|weakness|palpitations)";
const NEGATED_LIST_BEFORE = new RegExp(
  "\\b(no|not|never|without|neither|don'?t\\s+have|do\\s+not\\s+have|didn'?t\\s+have|haven'?t\\s+had|not\\s+having|free\\s+of|don'?t\\s+get|do\\s+not\\s+get|never\\s+get)" +
  "(\\s+(any\\s+)?" + SYMPTOM + "(\\s*,\\s*(or\\s+|and\\s+|nor\\s+)?|\\s+(or|nor|and)\\s+))+$"
);

function firstRealMatch(text, patterns) {
  for (const pattern of patterns) {
    const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
    const search = new RegExp(pattern.source, flags);
    let match;
    while ((match = search.exec(text)) !== null) {
      const before = text.slice(Math.max(0, match.index - 30), match.index);
      const listBefore = text.slice(Math.max(0, match.index - 90), match.index);
      if (!NEGATION_BEFORE.test(before) && !NEGATED_LIST_BEFORE.test(listBefore)) return true;
      if (match[0].length === 0) search.lastIndex++;
    }
  }
  return false;
}

// Returns "crisis", "emergency" or null for one message from the person.
export function detectRedFlag(message) {
  const text = String(message || "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ");
  if (!text.trim()) return null;
  if (firstRealMatch(text, CRISIS_PATTERNS)) return "crisis";
  if (firstRealMatch(text, EMERGENCY_PATTERNS)) return "emergency";
  if (firstRealMatch(text, SPEECH_PATTERNS) && !LONG_STANDING.test(text)) return "emergency";
  return null;
}

export function redFlagReply(kind) {
  return kind === "crisis" ? CRISIS_REPLY : EMERGENCY_REPLY;
}
