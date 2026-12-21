import React, { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Mic, Keyboard, Send, Heart } from "lucide-react";
import { isSpeechSupported, captureAnswer, stopCapture, isSpeechServiceError } from "@/lib/speechEngine";
import { speakText, stopDeviceVoice } from "@/lib/deviceVoice";
import { readVoiceChoice, storeVoiceChoice } from "@/lib/voiceChoice";
import { vibrate } from "@/lib/workoutSignals";
import { startThinkingSound } from "@/lib/thinkingSound";
import { trapTabKey } from "@/lib/dialogFocus";
import { RISK_FACTORS } from "@/lib/constants";
import { forSpeech, parseConfirm, parseCommand } from "@/components/onboarding/voiceScript";
import { CLEARANCE_MESSAGE } from "@/components/onboarding/StepRiskFactors";
import { activeAbilityChecklist, withTimeout, zoneLabel } from "@/components/onboarding/onboardingData";
import {
  readChatUpdates,
  applyChat,
  chatMissing,
  zonesNeedingPain,
  abilityRank,
  ASKS_ABILITY,
  chatSummaryLines,
  addOwnWords,
  checkOwnWords,
} from "@/components/onboarding/aboutYou";
import { SAYS_ALREADY_TOLD, SEAT_QUESTION, asksSettled, plainReply } from "@/components/onboarding/ownWords";

// First-time setup as a conversation, by typing or by voice (owner's request, Dec 20, 2026).
// The person describes themselves in their own words. Each message goes to the setupChat
// server function, which reads it into the same profile fields the step-by-step screens fill
// and asks, in a natural way, only about what is still missing. What is missing is decided
// here (chatMissing), so the safety tags always get every answer they need.
// The conversation itself is kept only on this device (data._chat, part of the draft).

export const CHAT_GREETING = "Hi, I'm here to set up your workouts. First, what's your first name, and how old are you?";
export const CHAT_OPEN_QUESTION =
  "Now, in your own words, what do you want to get out of exercise, and what should I know about your body? " +
  "Tell me about any conditions or injuries, which parts of your body are affected or hurt, what you can and can't do, " +
  "and how you get around. I'll only ask about what you leave out.";
// The one short safety question in the chat. It stands in for the long health-risk list.
const CHAT_SAFETY_QUESTION =
  "One quick safety check: has a doctor told you to avoid exercise, or do you have a heart condition, a pacemaker, surgery in the last six months, or chest pain or fainting when you're active? Tell me which, or just say none.";
const CHAT_DONE = "Thank you. Here is what I have. Check it, then save it, or tell me what to change.";
const NETWORK_PROBLEM = "I couldn't reach the server. Check your internet connection, then send your message again.";
// The AI behind the chat and the voice answers is down (it answered with an error, for example when
// the OpenAI credit has run out). The step-by-step screens need neither, so people are sent there.
const CHAT_DOWN = "The setup chat isn't working right now. Tap Answer step by step instead, at the bottom of the screen, or try again in a little while.";
// Talking mode never tells anyone to tap: someone who cannot see the screen could not follow it
// (owner's request, Dec 21, 2026). It says what happened, then tries again by itself.
const VOICE_DOWN = "Voice answers aren't working right now. It's not you or your microphone. I'll try again by myself in a moment.";
const VOICE_CHAT_DOWN = "I'm having trouble working on your answer. It's not you. I'll try again by myself in a moment.";
const VOICE_OFFLINE = "I can't reach the internet right now. I'll try again by myself in a moment.";
const VOICE_LIMIT = "The setup chat has reached its limit for today. Your answers are saved. Open the app again tomorrow and we'll carry on from here.";
const VOICE_GAVE_UP = "It's still not working, so I'll stop for now. Your answers are saved. Open the app again a little later and we'll carry on from here.";
const VOICE_CRISIS = "Take all the time you need. When you want to carry on with the setup, say go on.";
const ASK_DOWN = "Voice answers aren't working right now. It's not you or your microphone. I'll try again by myself in a moment. You can also type.";
const ASK_STOPPED = "I'll stop asking for now. Open the app again when you're ready.";
const LIMIT_PROBLEM = "The setup chat has reached its limit for today. You can answer the rest step by step.";
const MANY_TURNS = 16; // after this many messages from the person, offer the step-by-step screens
export const ASK_TALK_OR_TYPE =
  "Hi, welcome to FitAbility. I can set up your workouts by talking with you, or you can type your answers. Would you like to talk or type? Say talk or type.";
const HOW_TO_TALK = "After each question you'll hear a beep. Just talk, and stop when you're done. You'll hear a soft sound while I work on your answer.";
const NOT_HEARD = "I still can't hear you, so I'll stop listening for now. Your answers are saved. Check that the app is allowed to use the microphone, then open it again and we'll carry on from here.";
const ASK_AGAIN = "Sorry, I didn't catch that. Say talk to answer by voice, or type to use the keyboard.";
// "talk", "type" or "" from what was said.
export function readTalkOrType(text) {
  const s = String(text || "").toLowerCase();
  const talk = /\b(talk|talking|speak|speaking|voice|out loud|aloud|say it|blind|can't see|cannot see)\b/.test(s);
  const type = /\b(type|typing|keyboard|text|write|writing)\b/.test(s);
  if (talk && !type) return "talk";
  if (type && !talk) return "type";
  return "";
}

// Asked by the app itself when the AI asks nothing (for example it thought it was done).
function fixedQuestion(key, data) {
  switch (key) {
    case "name": return "What's your first name?";
    case "age": return "How old are you?";
    case "goals": return "What do you want to get out of exercise?";
    case "body": return "Do you have any pain, injuries or health conditions, or parts of your body that are affected? If not, just say none.";
    case "sides": return "How well do the arm and the leg on the affected side move: a little weaker, clearly weaker, or barely at all? And is the other side affected too?";
    case "pain": {
      // Name the areas, so they know which pain is meant.
      const areas = zonesNeedingPain(data).map((id) => zoneLabel(id).toLowerCase());
      return areas.length ? `How bad is the pain in your ${areas.join(" and ")}, from 0 to 10?` : "How bad is the pain, from 0 to 10?";
    }
    case "activity": return data && data._about && data._about.askSeat ? SEAT_QUESTION : "How active are you these days: do you walk only short distances, do everyday walking and chores, exercise most weeks, or exercise hard? Or do you need to exercise sitting down?";
    case "clearance": return CHAT_SAFETY_QUESTION;
    case "risks": {
      const given = (data && data.risk_factors) || [];
      const rest = RISK_FACTORS.filter((r) => !given.includes(r));
      return (given.length ? "Do any of these others apply to you: " : "Do any of these apply to you: ") + rest.join(", ") + "? Or none of them?";
    }
    case "abilities": {
      const answered = data.current_abilities || {};
      // Two at a time, safety ones first, the way the AI asks them, so this never adds turns.
      const open = activeAbilityChecklist(data).filter((item) => !item.options.includes(answered[item.id]))
        .sort((a, b) => abilityRank(a.id) - abilityRank(b.id)).slice(0, 2);
      if (!open.length) return "";
      if (open.length === 1) return `${open[0].question} For example: ${open[0].options.join(", ")}.`;
      return `Two quick ones. ${open[0].question} And ${open[1].question.charAt(0).toLowerCase()}${open[1].question.slice(1)}`;
    }
    case "fitness": return "How would you describe your fitness: just starting out, light, medium, strong or athletic?";
    case "severity": return "How much do your conditions or pain affect your daily activities: not at all, a little, moderately or severely?";
    case "equipment": return "What exercise equipment do you have, if any? For example resistance bands, dumbbells, a mat or an exercise bike.";
    case "veteran": return "Are you a military veteran?";
    case "stats": return "Last one, and it's optional: would you like to share your sex, height and weight? You can say no.";
    default: return "";
  }
}

// The answers so far, kept small, for the AI's "known so far".
function knownFor(d) {
  const keys = [
    "display_name", "age", "sex", "height_ft", "height_in", "weight_lbs", "is_veteran", "goals", "activity_level",
    "marked_zones", "zone_descriptions", "pain_areas", "no_body_areas", "side_severity", "risk_factors", "no_risk_factors",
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
  if (/chest pain|pacemaker|told you to avoid/i.test(t)) out.push("clearance");
  if (/describe your fitness/i.test(t)) out.push("fitness");
  if (/affect your d(aily|ay)/i.test(t)) out.push("severity");
  if (/equipment/i.test(t)) out.push("equipment");
  if (/0 to 10/i.test(t)) out.push("pain");
  if (/height and weight/i.test(t)) out.push("stats");
  return out;
}

const missingFor = (d) => chatMissing(d, activeAbilityChecklist(d));
const labelFor = (id) => zoneLabel(id);

function beep(freq, when, dur) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + dur + 0.05);
    setTimeout(() => ctx.close().catch(() => {}), (when + dur) * 1000 + 300);
  } catch {
    // No sound is possible here. The screen still shows what is happening.
  }
}
const listenChime = () => beep(660, 0, 0.14);
const workingChime = () => { beep(523, 0, 0.09); beep(784, 0.1, 0.14); };
const stopChime = () => beep(520, 0, 0.16);

export default function SetupChat({ getData, onChange, onSaveProgress, onFinish, onStepByStep, onVoiceModeChange, saving, saveError }) {
  const supported = isSpeechSupported();
  // A message whose answer never came back (the app was closed while it was sent) goes back into the box.
  const [unsent] = useState(() => {
    const kept = (getData() || {})._chat;
    const last = Array.isArray(kept) && kept.length ? kept[kept.length - 1] : null;
    return last && last.role === "user" ? String(last.content || "") : "";
  });
  const [messages, setMessages] = useState(() => {
    const d = getData() || {};
    if (Array.isArray(d._chat) && d._chat.length) {
      const last = d._chat[d._chat.length - 1];
      const kept = last && last.role === "user" ? d._chat.slice(0, -1) : d._chat;
      // Kept as "here is what I have", but something is open again (for example after an app
      // update added a question): ask it, so the chat never ends on a summary that is not there.
      const end = kept[kept.length - 1];
      const { missing } = missingFor(d);
      if (end && end.role === "assistant" && end.content === CHAT_DONE && missing.length) {
        return [...kept, { role: "assistant", content: "One more thing. " + fixedQuestion(missing[0], d) }];
      }
      return kept;
    }
    if (d.display_name) {
      const { missing } = missingFor(d);
      const ask = missing.length ? fixedQuestion(missing[0], d) : CHAT_DONE;
      return [{ role: "assistant", content: `Welcome back, ${d.display_name}. Let's finish setting up. ${ask}` }];
    }
    return [{ role: "assistant", content: CHAT_GREETING }];
  });
  const [input, setInput] = useState(unsent);
  const [thinking, setThinking] = useState(false);
  const [problem, setProblem] = useState("");
  const [limitReached, setLimitReached] = useState(false);
  const [voice, setVoice] = useState(() => supported && readVoiceChoice() === "talk");
  const [askVoice, setAskVoice] = useState(() => supported && !readVoiceChoice());
  const [askState, setAskState] = useState(""); // "" | "speaking" | "listening" | "thinking" while asking out loud
  const [listening, setListening] = useState(false);
  const [voicePaused, setVoicePaused] = useState(""); // a message; the questions wait (see pauseVoice)
  const [soundProblem, setSoundProblem] = useState(false);
  const [turn, setTurn] = useState(0); // starts the voice for the newest message
  const [, setDataVersion] = useState(0);

  const messagesRef = useRef(messages);
  const voiceRef = useRef(voice);
  const tokenRef = useRef(0);
  const askTokenRef = useRef(0);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const failedTextRef = useRef("");
  const howToTalkSaidRef = useRef(false);
  const pauseKindRef = useRef(""); // "retry" (tries again by itself), "crisis" (waits for "go on") or "stop"
  const retriesRef = useRef(0);
  const speechDownRef = useRef(false); // the last recording could not be turned into words
  const listEndRef = useRef(null);
  const inputRef = useRef(null);
  const promptRef = useRef(null);
  const promptYesRef = useRef(null);
  voiceRef.current = voice;

  const data = getData() || {};
  const { missing } = missingFor(data);
  const complete = missing.length === 0;
  const userTurns = messages.filter((m) => m.role === "user").length;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      tokenRef.current += 1;
      stopDeviceVoice();
      try { stopCapture(); } catch { /* nothing was recording */ }
    };
  }, []);

  useEffect(() => { if (onVoiceModeChange) onVoiceModeChange(voice); }, [voice]);
  useEffect(() => { listEndRef.current?.scrollIntoView({ block: "end" }); }, [messages, thinking, complete]);
  useEffect(() => { if (askVoice) promptYesRef.current?.focus(); }, [askVoice]);

  const pauseVoice = (message, kind) => {
    pauseKindRef.current = kind;
    setVoicePaused(message);
  };

  const setMessageList = (next) => {
    const kept = next.slice(-60);
    messagesRef.current = kept;
    setMessages(kept);
    onChange({ _chat: kept });
  };

  /* ───────────── one message ───────────── */

  const send = useCallback(async (rawText) => {
    const text = String(rawText || "").trim().slice(0, 4000);
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setProblem("");
    setThinking(true);
    const before = getData() || {};
    const firstAnswer = !messagesRef.current.some((m) => m.role === "user");
    const withMine = [...messagesRef.current, { role: "user", content: text }];
    setMessageList(withMine);
    const { missing: needed, abilityIds } = missingFor(before);
    try {
      const res = await withTimeout(
        base44.functions.invoke("setupChat", {
          messages: withMine.slice(-40),
          known: knownFor(before),
          missing: needed,
          // Only the next two "what can you do" questions, safety ones first, so those are the ones asked.
          abilityIds: abilityIds.slice(0, 2),
          voice: voiceRef.current,
        }),
        70000
      );
      const answer = (res && res.data) || {};
      if (answer.error) throw new Error(String(answer.error));
      if (!mountedRef.current) return;
      const replies = [];
      if (answer.redFlag) {
        replies.push(String(answer.reply || ""));
        setMessageList([...withMine, ...replies.filter(Boolean).map((content) => ({ role: "assistant", content }))]);
        // A crisis waits for "go on" in voice setup. The emergency check is a gentle question, and setup carries on.
        if (answer.redFlag === "crisis" && voiceRef.current) pauseVoice(VOICE_CRISIS, "crisis");
        return;
      }
      retriesRef.current = 0;
      const value = readChatUpdates(answer.updates);
      const current = getData() || {};
      // The answer to the open question is kept whole as their own words; later, only longer messages.
      const lastAsked = [...messagesRef.current].reverse().find((m) => m.role === "assistant");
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
      onChange(updates);
      // Their own words are checked against what the AI filled in, and the question they just
      // answered is crossed off, so nobody is asked again or asked something that cannot fit them.
      const words = withMine.filter((m) => m.role === "user").map((m) => m.content).join("\n");
      const told = SAYS_ALREADY_TOLD.test(text);
      const asked = lastAsked ? (Array.isArray(lastAsked.asks) ? lastAsked.asks : askedIn(askedText)) : [];
      onChange(checkOwnWords(getData() || {}, { words, text, asked, told }));
      const after = getData() || {};
      const { missing: left, abilityIds: leftAbilities } = missingFor(after);
      // The AI wrote its question from the list made before this message. If its question is about
      // something this very message answered, the app asks the next open item instead: asking again
      // about what someone just said is what makes people give up.
      const asks = Array.isArray(answer.asks) ? answer.asks.map(String) : [];
      // An unanswered "what can you do" question counts as open only while those questions are still asked.
      const stillOpen = (k) => left.includes(k) || (left.includes("abilities") && leftAbilities.includes(k));
      // If any part of its question is already answered (or no longer asked), the app's own question
      // for the next open item goes instead: the person never sees a question they have answered.
      const asksAnswered = asks.some((k) => !stillOpen(k)) || asksSettled(answer.reply, { missing: left, abilityIds: leftAbilities, words });
      if (updates.needs_clearance === true && before.needs_clearance !== true) replies.push(CLEARANCE_MESSAGE);
      let nextAsks = [];
      const askSeat = left[0] === "activity" && !!(after._about && after._about.askSeat);
      const goalsAndBodyOpen = left.includes("goals") && left.includes("body");
      if (firstAnswer && after.display_name && goalsAndBodyOpen && !left.includes("name")) {
        // The open question comes right after the name: one place to say everything.
        replies.push(`Thanks, ${after.display_name}. ${CHAT_OPEN_QUESTION}`);
      } else if (!left.length) {
        replies.push(CHAT_DONE);
      } else {
        const reply = plainReply(answer.reply);
        const useAi = reply && !answer.done && !asksAnswered && !askSeat;
        if (useAi) {
          replies.push(reply);
          nextAsks = asks.length ? asks : askedIn(reply);
        } else {
          // Two short questions go together, as the AI would ask them, so this never adds a turn.
          const SHORT = ["fitness", "severity", "equipment", "veteran", "stats"];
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
      setMessageList([...withMine, ...shown]);
      if (onSaveProgress) onSaveProgress();
      setDataVersion((n) => n + 1);
    } catch (e) {
      console.error("The setup chat could not answer:", e);
      if (!mountedRef.current) return;
      const status = e && e.response && e.response.status;
      // Take the message back out so it can be sent again as it is.
      setMessageList(withMine.slice(0, -1));
      failedTextRef.current = text;
      if (status === 429) {
        setLimitReached(true);
        if (!voiceRef.current) setProblem(LIMIT_PROBLEM);
      } else {
        if (!voiceRef.current) setProblem(status >= 500 ? CHAT_DOWN : NETWORK_PROBLEM);
        if (!voiceRef.current) setInput(text);
      }
      if (voiceRef.current) {
        if (status === 429) pauseVoice(VOICE_LIMIT, "stop");
        else pauseVoice(status >= 500 ? VOICE_CHAT_DOWN : VOICE_OFFLINE, "retry");
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) {
        setThinking(false);
        setTurn((n) => n + 1);
      }
    }
  }, [getData, onChange, onSaveProgress]);

  const submitTyped = (e) => {
    if (e) e.preventDefault();
    if (thinking || saving) return;
    const text = input.trim();
    if (!text) return;
    setInput("");
    send(text);
  };

  /* ───────────── voice ───────────── */

  const alive = (token) => mountedRef.current && voiceRef.current && token === tokenRef.current;

  const speak = async (text, token) => {
    if (!alive(token)) return;
    const result = await speakText(forSpeech(text));
    if (!alive(token)) return;
    const played = result !== "failed";
    setSoundProblem(!played);
    if (!played) await new Promise((r) => setTimeout(r, Math.min(7000, 1500 + text.length * 45)));
  };

  const hear = async (maxMs, pauseMs, token) => {
    if (!alive(token)) return "";
    setListening(true);
    listenChime();
    vibrate(60);
    let stopped = false;
    let words = "";
    speechDownRef.current = false;
    try {
      words = await captureAnswer(maxMs, {
        minMs: 900,
        pauseMs,
        onStopped: (heardSomething) => {
          stopped = true;
          if (!alive(token)) return;
          setListening(false);
          if (heardSomething) { workingChime(); vibrate(30); } else stopChime();
          setThinking(true);
        },
      });
    } catch (e) {
      if (isSpeechServiceError(e)) speechDownRef.current = true;
      console.error("Listening failed:", e);
    }
    if (!stopped && alive(token)) stopChime();
    if (mountedRef.current) { setListening(false); setThinking(false); }
    return String(words || "").trim();
  };

  // Speaks the newest message, then listens for the answer.
  const runVoiceTurn = async (token) => {
    const list = messagesRef.current;
    const last = list[list.length - 1];
    const d = getData() || {};
    const done = missingFor(d).missing.length === 0;
    if (last && last.role === "assistant") {
      let line = last.content;
      if (done) {
        const summary = chatSummaryLines(d, labelFor).map(([label, value]) => `${label}: ${value}`).join(". ");
        line = `${last.content} ${summary}. Is that right? Say yes to save it, or tell me what to change.`;
      }
      if (!howToTalkSaidRef.current) {
        line = `${HOW_TO_TALK} ${line}`;
        howToTalkSaidRef.current = true;
      }
      await speak(line, token);
    }
    if (!alive(token)) return;
    const openQuestion = last && last.content.includes(CHAT_OPEN_QUESTION);
    let heard = "";
    for (let tries = 0; tries < 5 && !heard; tries++) {
      heard = await hear(openQuestion ? 90000 : done ? 20000 : 45000, openQuestion ? 3000 : 2500, token);
      if (!alive(token)) return;
      if (speechDownRef.current) {
        // They were heard; the words could not be written down. Say so instead of asking again.
        pauseVoice(VOICE_DOWN, "retry");
        return;
      }
      if (!heard && tries === 0) await speak("Sorry, I didn't catch that. Please say it again.", token);
      if (!heard && tries === 1) await speak("I still can't hear you. I'll keep listening. You can also say type to use the keyboard.", token);
    }
    if (!alive(token)) return;
    if (!heard) {
      pauseVoice(NOT_HEARD, "stop");
      return;
    }
    if (parseCommand(heard) === "type") { switchToTyping(); return; }
    if (parseCommand(heard) === "repeat") { setTurn((n) => n + 1); return; }
    if (done && parseConfirm(heard) === "yes") {
      onFinish();
      return;
    }
    send(heard);
  };

  useEffect(() => {
    if (!voice || askVoice || thinking || voicePaused || saving || busyRef.current) return undefined;
    const token = ++tokenRef.current;
    runVoiceTurn(token);
    return () => {
      if (tokenRef.current === token) tokenRef.current += 1;
      stopDeviceVoice();
      try { stopCapture(); } catch { /* nothing was recording */ }
    };
  }, [voice, askVoice, turn, voicePaused, saving]);

  // While the questions wait: say why, then carry on without anyone having to tap.
  useEffect(() => {
    if (!voice || !voicePaused) return undefined;
    const token = ++tokenRef.current;
    const kind = pauseKindRef.current;
    (async () => {
      if (kind === "crisis") {
        const last = messagesRef.current[messagesRef.current.length - 1];
        await speak(`${last && last.role === "assistant" ? last.content : ""} ${voicePaused}`, token);
        for (let i = 0; i < 20 && alive(token); i++) {
          const words = await hear(45000, 1800, token);
          if (!alive(token)) return;
          if (speechDownRef.current) { await new Promise((r) => setTimeout(r, 15000)); continue; }
          if (!words) continue;
          if (parseCommand(words) === "type") { switchToTyping(); return; }
          if (/^\W*(ok(ay)?|yes|yeah)?\W*(please )?(go on|carry on|continue|keep going|i'?m ready|ready)\b/i.test(words)) {
            // Carry on with the next open question instead of saying the same message again.
            const d = getData() || {};
            const { missing: open } = missingFor(d);
            setMessageList([...messagesRef.current, { role: "assistant", content: open.length ? `Okay. ${fixedQuestion(open[0], d)}` : CHAT_DONE }]);
            goOn();
            return;
          }
          // Anything else they say is answered, not skipped over.
          send(words);
          setVoicePaused("");
          return;
        }
        return;
      }
      await speak(voicePaused, token);
      if (kind !== "retry" || !alive(token)) return;
      await new Promise((r) => setTimeout(r, 12000));
      if (!alive(token)) return;
      retriesRef.current += 1;
      if (retriesRef.current > 4) pauseVoice(VOICE_GAVE_UP, "stop");
      else goOn();
    })();
    return () => {
      if (tokenRef.current === token) tokenRef.current += 1;
      stopDeviceVoice();
      try { stopCapture(); } catch { /* nothing was recording */ }
    };
  }, [voice, voicePaused]);

  // The soft "still working on it" sound, from the moment they stop talking until the next line.
  const working = (voice && thinking) || (askVoice && askState === "thinking");
  useEffect(() => (working ? startThinkingSound() : undefined), [working]);

  const switchToTyping = useCallback(() => {
    storeVoiceChoice("tap");
    tokenRef.current += 1;
    askTokenRef.current += 1;
    stopDeviceVoice();
    try { stopCapture(); } catch { /* nothing was recording */ }
    voiceRef.current = false;
    setVoice(false);
    setAskVoice(false);
    setListening(false);
    setVoicePaused("");
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const startVoice = useCallback(() => {
    storeVoiceChoice("talk");
    askTokenRef.current += 1;
    stopDeviceVoice();
    try { stopCapture(); } catch { /* nothing was recording */ }
    voiceRef.current = true;
    setAskVoice(false);
    setVoicePaused("");
    setVoice(true);
    setTurn((n) => n + 1);
  }, []);

  // Talk or type, asked out loud as well as on the screen, so someone who cannot see it can answer
  // by voice (owner's request, Dec 20, 2026). A tap on either button answers too and stops the voice.
  useEffect(() => {
    if (!askVoice || !supported) return undefined;
    const token = ++askTokenRef.current;
    const live = () => mountedRef.current && askTokenRef.current === token;
    (async () => {
      let down = false;
      for (let tries = 0; tries < 5 && live(); tries++) {
        setAskState("speaking");
        await speakText(forSpeech(tries === 0 || down ? ASK_TALK_OR_TYPE : ASK_AGAIN));
        down = false;
        if (!live()) return;
        setAskState("listening");
        listenChime();
        vibrate(60);
        let words = "";
        try {
          words = await captureAnswer(9000, {
            minMs: 600,
            pauseMs: 1400,
            onStopped: (heardSomething) => { if (live()) { if (heardSomething) workingChime(); else stopChime(); setAskState("thinking"); } },
          });
        } catch (e) {
          console.error("Listening for talk or type failed:", e);
          if (isSpeechServiceError(e)) {
            if (!live()) return;
            setAskState("down");
            await speakText(forSpeech(ASK_DOWN));
            await new Promise((r) => setTimeout(r, 12000));
            down = true;
            continue;
          }
        }
        if (!live()) return;
        const choice = readTalkOrType(words);
        if (choice === "talk") { startVoice(); return; }
        if (choice === "type") { switchToTyping(); return; }
      }
      if (!live()) return;
      setAskState("");
      await speakText(forSpeech(ASK_STOPPED));
    })();
    return () => {
      if (askTokenRef.current === token) askTokenRef.current += 1;
      stopDeviceVoice();
      try { stopCapture(); } catch { /* nothing was recording */ }
    };
  }, [askVoice]);

  const goOn = () => {
    const again = failedTextRef.current;
    failedTextRef.current = "";
    setVoicePaused("");
    setProblem("");
    if (again && !limitReached) send(again);
  };

  /* ───────────── screen ───────────── */

  const lines = complete ? chatSummaryLines(data, labelFor) : [];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {askVoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            ref={promptRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-voice-title"
            aria-describedby="chat-voice-text"
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.stopPropagation(); switchToTyping(); return; }
              trapTabKey(e, promptRef.current);
            }}
            className="bg-card rounded-2xl p-6 max-w-sm w-full text-center shadow-xl border border-border"
          >
            <Mic className="w-10 h-10 mx-auto text-primary mb-3" aria-hidden="true" />
            <h2 id="chat-voice-title" className="text-lg font-bold mb-2 text-foreground">Talk or type?</h2>
            <p id="chat-voice-text" className="text-sm text-muted-foreground mb-5">
              I can read my questions out loud and you answer by speaking, or you can type. Everything is also shown as text. You can switch at any time.
            </p>
            <p role="status" className="text-sm font-semibold text-primary mb-3 min-h-5">
              {askState === "listening" ? "Listening… say talk or type." : askState === "thinking" ? "One moment…" : askState === "down" ? ASK_DOWN : ""}
            </p>
            <div className="flex gap-3">
              <button ref={promptYesRef} type="button" onClick={startVoice} className="flex-1 min-h-11 py-3 rounded-xl bg-primary text-primary-foreground font-semibold">
                Talk
              </button>
              <button type="button" onClick={switchToTyping} className="flex-1 min-h-11 py-3 rounded-xl border border-border font-semibold text-foreground">
                Type
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur-sm border-b border-border px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Heart className="w-6 h-6 text-primary fill-[hsl(var(--primary))] flex-shrink-0" aria-hidden="true" />
            <h1 className="font-heading font-bold text-lg leading-tight">Let's set you up</h1>
          </div>
          {supported && voice && (
            // Setup starts by voice for people who chose it, so the way out is easy to see.
            <button
              type="button"
              onClick={switchToTyping}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 min-h-11 px-3 py-2 rounded-full text-sm font-semibold border-2 border-primary bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/30 animate-pulse motion-reduce:animate-none select-none"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" /> Switch to typing
            </button>
          )}
          {supported && !voice && (
            <button
              type="button"
              onClick={startVoice}
              className="inline-flex items-center gap-2 min-h-11 px-3 py-2 rounded-full text-sm font-medium border border-border bg-card text-foreground select-none"
            >
              <Mic className="w-4 h-4" aria-hidden="true" /> Talk instead
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 py-4 pb-64 space-y-3">
          <ol role="log" aria-live={voice && !soundProblem ? "off" : "polite"} aria-label="Setup conversation" className="space-y-3">
            {messages.map((m, i) => (
              <li key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <p
                  className={
                    "max-w-[85%] rounded-2xl px-4 py-3 text-base leading-relaxed whitespace-pre-wrap " +
                    (m.role === "user" ? "bg-primary text-primary-foreground" : "bg-card border border-border text-foreground")
                  }
                >
                  <span className="sr-only">{m.role === "user" ? "You: " : "FitAbility: "}</span>
                  {m.content}
                </p>
              </li>
            ))}
          </ol>
          {thinking && !voice && <p role="status" className="text-sm text-muted-foreground">Working on your answer…</p>}

          {complete && (
            <section aria-label="What I have so far" className="rounded-2xl border-2 border-primary/40 bg-card p-4 space-y-3">
              <h2 className="font-heading font-semibold text-foreground">What I have so far</h2>
              <dl className="space-y-2 text-sm">
                {lines.map(([label, value]) => (
                  <div key={label}>
                    <dt className="font-semibold text-foreground">{label}</dt>
                    <dd className="text-muted-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
              {saveError && <p role="alert" className="text-sm font-medium text-destructive">{saveError}</p>}
              <Button type="button" className="w-full h-11" onClick={onFinish} disabled={saving || thinking}>
                {saving ? "Setting up your plan…" : saveError ? "Try again" : "Save and start"}
              </Button>
              <p className="text-xs text-muted-foreground">To change something, just tell me below. You can also change any answer later in Settings.</p>
            </section>
          )}

          {!complete && userTurns >= MANY_TURNS && (
            <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
              <p className="text-sm text-foreground">We are nearly done. You can answer the last few questions on the step-by-step screens.</p>
              <Button type="button" variant="outline" className="w-full h-11" onClick={onStepByStep}>Answer the rest step by step</Button>
            </div>
          )}
          {/* The answer box sits over the bottom of the page, so the newest message stops above it. */}
          <div ref={listEndRef} className="scroll-mb-56" />
        </div>
      </main>

      <footer className="fixed bottom-0 left-0 right-0 z-10 bg-background/95 backdrop-blur-sm border-t border-border px-4 py-3">
        <div className="max-w-2xl mx-auto space-y-2">
          {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
          {soundProblem && voice && (
            <p role="alert" className="text-sm font-medium text-destructive">
              The voice could not play. Each question is shown as text. Check that your sound is on, or use Switch to typing.
            </p>
          )}
          {voice ? (
            <div className="space-y-2">
              <p role="status" aria-live="polite" className="text-sm font-semibold text-primary min-h-5">
                {listening ? "Listening… Just talk. I'll carry on when you stop." : thinking ? "Working on your answer…" : voicePaused || ""}
              </p>
              {voicePaused && !limitReached && (
                <Button type="button" className="w-full h-11" onClick={goOn}>
                  {failedTextRef.current ? "Try again" : "Go on"}
                </Button>
              )}
            </div>
          ) : (
            <form onSubmit={submitTyped} className="flex items-end gap-2">
              <label htmlFor="setup-chat-input" className="sr-only">Your answer</label>
              <Textarea
                id="setup-chat-input"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, 4000))}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) submitTyped(e); }}
                rows={2}
                placeholder="Type your answer"
                disabled={limitReached}
                className="text-base flex-1 min-h-11"
              />
              <Button type="submit" className="h-11 px-4 gap-2" disabled={thinking || saving || limitReached || !input.trim()} aria-label="Send">
                <Send className="w-4 h-4" aria-hidden="true" />
              </Button>
            </form>
          )}
          <button type="button" onClick={onStepByStep} className="w-full min-h-11 text-sm text-muted-foreground underline">
            Answer step by step instead
          </button>
        </div>
      </footer>

      {listening && (
        <div className="fixed inset-0 z-40 flex flex-col bg-background/95">
          <div className="flex justify-end p-4">
            <button
              type="button"
              onClick={switchToTyping}
              className="inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-full text-sm font-semibold border-2 border-primary bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/30 animate-pulse motion-reduce:animate-none select-none"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" /> Switch to typing
            </button>
          </div>
          <button
            type="button"
            onClick={() => { try { stopCapture(); } catch { /* nothing was recording */ } }}
            className="flex-1 flex flex-col items-center justify-center p-6 text-center"
          >
            <Mic className="w-20 h-20 text-primary animate-pulse" aria-hidden="true" />
            <span className="mt-6 text-xl font-bold text-foreground">Listening…</span>
            <span className="mt-3 text-base text-foreground">{(messages[messages.length - 1] || {}).content}</span>
            <span className="mt-4 text-base text-muted-foreground">Just talk. I'll carry on when you stop.</span>
          </button>
        </div>
      )}
    </div>
  );
}
