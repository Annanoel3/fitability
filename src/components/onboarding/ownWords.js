// Reads the person's own words for the few things the setup must never get wrong or ask twice.
// The AI fills in the profile, but it can pick the wrong choice (Dec 21, 2026: someone who said
// "I am in a wheelchair right now" was filed under walking and asked to balance on one foot).
// These rules check it. No React in this file.

const clauses = (text) => String(text || "").toLowerCase().replace(/[\u2018\u2019]/g, "'")
  .split(/[.!?;\n]+|,?\s+\b(?:but|and then|although|though)\b\s+/).map((s) => s.trim()).filter(Boolean);

const OTHER_PERSON = /\b(my|his|her|their|our)\s+(husband|wife|partner|mom|mum|mother|dad|father|son|daughter|brother|sister|friend|grandma|grandmother|grandpa|grandfather|uncle|aunt|neighbou?r|dog|kid|child|patient|client)\b|\b(he|she|they)('s|'re)?\s+(is|are|was|were|uses?|needs?|in)\b/;
const NOT = "(?:not|n't|never|no longer|don't|do not|doesn't|cannot|can not|can't|cant|couldn't|unable to|not able to|stopped)";
const PAST = /\b(used to|was in|were in|had been|until|back then|for a while after|out of (the|my|a) wheelchair|no longer|not anymore|any ?more)\b/;
const PART_TIME = /\b(sometimes|occasionally|long distances?|long trips|far|on bad days|bad days|when i travel|outside only|only outside|only for|once in a while|part[- ]time|for outings|airport)\b/;
const HELPED = /\b(without|far|long|much|fast|quickly|very|on my own|by myself|unaided|unassisted|for more than|up for|well)\b/;

/**
 * How the person gets around, from what they said:
 * "seated"  they use a wheelchair, or cannot stand or walk, and said nothing about walking
 * "mixed"   they use a wheelchair but can also stand or walk some
 * "aid"     they walk with a walker, cane or crutches, or only with help
 * "part"    a wheelchair only now and then
 * ""        nothing said
 */
export function mobilityFromWords(text) {
  let chair = false;
  let part = false;
  let walks = false;
  let aid = false;
  let cannot = false;
  clauses(text).forEach((c) => {
    if (OTHER_PERSON.test(c)) return;
    if (/\b(wheel ?-?chair|power ?chair|electric chair|para(plegic|lyzed|lysed)|quadriplegic|tetraplegic)\b/.test(c)) {
      const denied = new RegExp(`${NOT}[^,]{0,25}\\b(wheel ?-?chair|power ?chair|paralyzed)|\\b(no|without a) wheel ?-?chair`).test(c);
      if (/paralyzed|paralysed/.test(c) && /\b(arm|hand|face|vocal|finger|side)\b/.test(c)) { /* not the legs, or one side */ }
      else if (denied || PAST.test(c)) { /* not now */ }
      else if (PART_TIME.test(c)) part = true;
      else chair = true;
    }
    if (/\b(walker|rollator|cane|crutch(es)?|walking stick|walking frame)\b/.test(c) && !/\b(dog|baby|night) walker\b/.test(c) &&
      !new RegExp(`${NOT}[^,]{0,20}\\b(walker|rollator|cane|crutch)|\\b(no|without a|without my) (walker|cane|crutch)`).test(c.replace(/can't[^,]*without/, "")) && !PAST.test(c)) aid = true;
    const cant = new RegExp(`${NOT}\\s+(?:really\\s+|even\\s+)?(?:be able to\\s+)?(stand|walk|bear weight|get up)\\b([^,]*)`).exec(c);
    if (cant) {
      if (HELPED.test(cant[2])) { if (/\b(without|on my own|by myself|unaided|unassisted)\b/.test(cant[2])) aid = true; } else cannot = true;
    } else if (/\b(i|can|able to|now|to)\s+(now\s+|also\s+|still\s+|slowly\s+|only\s+|just\s+)*(walk|stand)\b|\b(take|taking|took)\s+(a\s+)?(few\s+|some\s+)?steps\b|\bwalking\s+(slowly|a little|short|with|on|again)\b/.test(c) &&
      !/\b(want|wants|hope|hoping|like|love|goal|try|trying|wish|again some ?day|learn|need)\b[^,]*\b(walk|stand)/.test(c)) walks = true;
  });
  if (chair) return walks || aid ? "mixed" : "seated";
  if (cannot) return walks || aid ? "mixed" : "seated";
  if (aid) return "aid";
  if (part) return "part";
  return "";
}

/** The question for someone who uses a wheelchair and can also stand or walk some. */
export const SEAT_QUESTION =
  "Since you use a wheelchair but can also be on your feet a little, which would you like: all of your workouts sitting down, or some standing while you hold on to something?";

/** "seated", "standing" or "" from the answer to SEAT_QUESTION. */
export function readSeatAnswer(text) {
  const s = String(text || "").toLowerCase();
  const sit = /\b(sit|sitting|seated|chair|wheelchair|down)\b/.test(s);
  const stand = /\b(stand|standing|both|some of each|mix|mixed|a bit of each|walk|walking|hold(ing)? on)\b/.test(s);
  if (/\b(both|mix|mixed|some of each|a (bit|little) of (each|both))\b/.test(s)) return "standing";
  const noStand = new RegExp(`${NOT}[^,.]{0,20}\\b(stand|walk)`).test(s) || /\b(no|not) standing\b/.test(s);
  if (stand && !noStand && !(sit && /\b(all|only|just)\s+(of\s+them\s+)?(sit|sitting|seated)/.test(s))) return "standing";
  if (sit || noStand) return "seated";
  return "";
}

const CARER = "(?:doctors?|dr|physicians?|surgeons?|neurologists?|cardiologists?|specialists?|care team|nurse|physical therapists?|therapists?|physios?|physiotherapists?|pt)";
const MOVE = "(?:exercis\\w*|physical therapy|physiotherapy|physio|pt|rehab\\w*|work(?:ing)? ?outs?|mov(?:e|ing)|walk\\w*|stay(?:ing)? active|be(?:ing)? (?:more )?active|strength\\w*|stretch\\w*|activity)";

/** True when a doctor or therapist wants them to exercise, or they are in physical therapy now. */
export function toldToExercise(text) {
  return clauses(text).some((c) => {
    if (OTHER_PERSON.test(c)) return false;
    if (/\b(not to|don't|do not|shouldn't|should not|can't|cannot|avoid|stop|no) \b/.test(c)) return false;
    if (new RegExp(`\\b${CARER}\\b[^,]{0,60}\\b(want|wants|wanted|told|said|says|tells|recommend\\w*|clear(?:ed|s)|approv\\w*|encourag\\w*|suggest\\w*|prescrib\\w*|order(?:ed|s)|advis\\w*|asked|ok'?d|thinks?)\\b[^,]{0,60}\\b${MOVE}\\b`).test(c)) return true;
    if (/\b(cleared|approved)\b[^,]{0,20}\b(to|for)\b/.test(c) && new RegExp(`\\b${MOVE}\\b`).test(c)) return true;
    return /\b(i'm|i am|i do|i have|i go to|doing|in|started|getting)\b[^,]{0,25}\b(physical therapy|physiotherapy|physio|rehab)\b/.test(c) && !PAST.test(c);
  });
}

const NUMBERS = { a: 1, an: 1, one: 1, two: 2, "a couple of": 2, three: 3, "a few": 3, four: 4, five: 5, six: 6 };
/** True when they said they had surgery in about the last six months. */
export function recentSurgery(text) {
  return clauses(text).some((c) => {
    if (OTHER_PERSON.test(c)) return false;
    // "no heart condition, pacemaker or recent surgery" is a no, however long the list.
    const no = /\b(no|not|never|without|haven't|hasn't|didn't|don't|none)\b/.exec(c);
    if (no && !/\bi('ve| have)? (just |recently |also )?had\b[^,]*\b(surgery|surgeries|operation|\w+ectomy|replacement)\b/.test(c.slice(no.index + 1))) return false;
    if (!/\b(surgery|surgeries|operation|operated|\w+ectomy|bypass|c-section|cesarean|replacement|transplant)\b/.test(c)) return false;
    if (/\b(\d+|a|an|one|two|three|a few|a couple of|four|five|six|several) (day|week)s? ago\b|\blast (week|month)\b|\brecent(ly)?\b|\bjust had\b/.test(c)) return true;
    const m = /\b(\d+|a couple of|a few|an?|one|two|three|four|five|six) months? ago\b/.exec(c);
    return !!m && (Number(m[1]) || NUMBERS[m[1]] || 99) <= 6;
  });
}

/** "I just told you", "you already asked me that". */
export const SAYS_ALREADY_TOLD =
  /\b(i|i've|i have)\s+(just|already|literally just)\s+(told|said|answered|mentioned|explained)\b|\b(like|as) i (said|told|mentioned)\b|\bi (told|said) (you )?(that|this|it) (already|before)\b|\byou('ve| have)? (just |already )+asked\b|\basked (me )?(that|this) already\b|\balready (told|answered|said)\b/i;

// Which "what can you do" question a sentence asks. Used to catch a question the AI should not ask.
const ABILITY_WORDS = {
  balance: /balance on (one|a single) (foot|leg)|stand on one (foot|leg)/i,
  sit_to_stand: /(stand up|get up|rise|standing up) from (a|your|the) chair/i,
  stairs: /\bstairs\b|flights?\b/i,
  cardio: /\bjog|\brun(ning)?\b/i,
  pushups: /push-?ups?/i,
  plank: /\bplank/i,
  seated_grip: /\bgrip\b/i,
  seated_trunk: /backrest|sit upright/i,
};
const CLEARANCE_WORDS = /chest pain|faint|breathless|short(ness)? of breath|pacemaker|heart condition|told you (to avoid|not to)/i;

/** True when `reply` asks something that is already settled. */
export function asksSettled(reply, { missing, abilityIds, words }) {
  const questions = String(reply || "").split(/(?<=[.!?])\s+/).filter((s) => s.includes("?")).join(" ");
  if (!questions) return false;
  const abilitiesOpen = missing.includes("abilities");
  if (Object.entries(ABILITY_WORDS).some(([id, re]) => re.test(questions) && !(abilitiesOpen && abilityIds.includes(id)))) return true;
  if (!missing.includes("clearance") && CLEARANCE_WORDS.test(questions)) return true;
  if (recentSurgery(words) && /(surgery|operation|\w+ectomy)[^?]{0,60}(within|in the last|last six|how long ago|recent)|when (was|did)[^?]{0,40}(surgery|operation|\w+ectomy)/i.test(questions)) return true;
  if (!missing.includes("activity") && /(do|are) you (use|using|in) a wheelchair|exercise (standing|sitting)[^?]{0,30} or /i.test(questions)) return true;
  return false;
}

/** True when an answer is not really an answer ("what do you mean?", "say that again"). */
export const notAnAnswer = (text) =>
  /\?\s*$|\b(what do you mean|say that again|repeat|didn't (hear|catch|understand)|don't understand|pardon|come again|huh)\b/i.test(String(text || ""));

/** A bare "yes" to a question that lists several things says nothing about which one. */
export const bareYes = (text) => /^\W*(yes|yeah|yep|yup|i do|i have|some|a few|one|some of them|a couple)(\W+(i do|i have|one|some))?\W*$/i.test(String(text || ""));

// Standing questions nobody should be asked once they said they use a wheelchair, walker or cane.
export const LOWEST_STANDING = { balance: "Can't", sit_to_stand: "Can't", stairs: "Less than 1", cardio: "Cannot", pushups: "None", plank: "Cannot" };
export const LOWEST_WITH_AID = { balance: "Under 10 sec", cardio: "Cannot" };

/** "I don't know", "I haven't timed it", "skip": an answer too. It is never asked again. */
export const DONT_KNOW =
  /\b(not (really |quite |exactly |too )?sure|don't (really )?know|do not know|no idea|no clue|dunno|unsure|haven't (really |ever )?(tried|timed|tested|counted|checked|measured|done)|never (tried|timed|tested|counted|measured)|skip|rather not|can't say|hard to say|couldn't (tell|say)|leave (that|it) (blank|out)|pass)\b/i;

/** "I'd need to ask my doctor", "I don't know about any of those": nobody has said it is fine yet. */
export const DOCTOR_UNSURE =
  /\b((need|have|want|like) to (check|ask|talk)|check with|ask)\b[^.]{0,30}\b(doctor|surgeon|dr)\b|\bdoctor to check\b|\b(not sure|don't know|unsure)\b[^.]{0,40}\b(doctor|any of (those|that|them|these))\b/i;

/** Curly quotes from a phone keyboard read the same as straight ones. */
export const straight = (text) => String(text || "").replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u201C\u201D]/g, '"');

/** The "what can you do" questions that would make no sense, or hurt, for this person. */
export function questionsToLeaveOut(text) {
  const out = new Set();
  const mine = clauses(text).filter((c) => !OTHER_PERSON.test(c)).join(". ");
  const lost = "(?:amputat\\w*|lost (?:my|a|one|both|part of my)|missing (?:my|a|one|both)|prosthe\\w*)";
  if (new RegExp(`\\b${lost}\\b[^.]{0,40}\\b(legs?|foot|feet|knee)\\b|\\b(legs?|foot|feet)\\b[^.]{0,25}\\b(amputat\\w*|missing|prosthe\\w*)|\\b(below|above)[ -]the[ -]knee\\b`).test(mine)) ["balance", "sit_to_stand"].forEach((k) => out.add(k));
  if (new RegExp(`\\b(amputat\\w*|missing (?:my|a|one|both)|prosthe\\w*|lost (?:my|a|one|both))\\b[^.]{0,40}\\b(arms?|hands?|elbow)\\b|\\b(arms?|hands?)\\b[^.]{0,25}\\b(amputat\\w*|missing|prosthe\\w*)|\\bone (arm|hand)(ed)?\\b`).test(mine)) ["pushups", "plank", "seated_push", "seated_arm_raise"].forEach((k) => out.add(k));
  if (/\b(fell|fallen|falls|falling|osteoporosis|brittle bones|parkinson'?s?|neuropathy|dementia|walker|rollator|cane|crutch(es)?|walking stick|pregnant|months along|hernia|dizz\w*|vertigo)\b/.test(mine)) ["balance", "pushups", "plank", "cardio", "stairs", "sit_to_stand"].forEach((k) => out.add(k));
  if (/\b(bad|hurt|hurts|sprained|injured|broken|sore|painful|weak|torn|swollen)\b[^.]{0,20}\b(ankles?|knees?|foot|feet|hips?)\b|\b(ankles?|knees?|foot|feet|hips?)\b[^.]{0,20}\b(bad|hurts?|sore|weak|painful|aches?|swollen|gives? out)\b/.test(mine)) ["balance", "cardio"].forEach((k) => out.add(k));
  return Array.from(out);
}

/** "I can lift about 15 pounds" -> 15. */
export function pounds(text) {
  const m = /\b(?:lift|carry|pick up)\b[^.\d]{0,30}(\d{1,3})\s*(?:lbs?|pounds?)\b|\b(\d{1,3})[- ]?(?:lbs?|pounds?)\b[^.]{0,15}\b(?:dumbbells?|is what i can lift)\b/i.exec(straight(text));
  return m ? Number(m[1] || m[2]) : 0;
}

/** The one number in an answer to "how bad is your pain overall?" */
export function onePainNumber(text) {
  const found = (straight(text).match(/\b(10|\d)(?=\b(?!\s*(years?|months?|weeks?|days?|minutes?)))/g) || []).map(Number);
  const real = /out of (ten|10)/i.test(text) ? found.filter((n, i) => !(n === 10 && i > 0)) : found;
  return new Set(real).size === 1 ? real[0] : null;
}

/** Keeps the AI's wording easy to hear and read: no long dashes. */
export const plainReply = (text) => String(text || "").replace(/\s*[\u2014]\s*/g, ", ").replace(/,\s*([.!?])/g, "$1").trim();
