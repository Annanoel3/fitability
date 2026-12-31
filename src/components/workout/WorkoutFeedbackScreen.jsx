import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Mic, Star, Trophy } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import WorkoutNotice from "@/components/workout/WorkoutNotice";
import CoachCaption from "@/components/workout/CoachCaption";
import { withTimeout } from "@/lib/workoutData";
import { matchVoiceCommand } from "@/lib/voiceCommands";
import { FELT, nextDifficulty, shouldAskStronger, affectedInWords, oneStepStronger } from "@/lib/recovery";
import { maybeAskForReview } from "@/lib/shareAndRate";

const FELT_CHOICES = [
  { value: "too_easy", label: "Too easy" },
  { value: "about_right", label: "About right" },
  { value: "too_hard", label: "Too hard" },
];

const QUESTION_LINES = ["Great work today.", "How did your workout go?"];
const QUESTION_VOICE = "Tell me a rating from one to five stars, and why. Was it too easy, about right or too hard, and did anything hurt? I will listen until you pause.";
const QUESTION_TAP = "Choose your stars on the screen. Then tap Save and finish.";
const RATING_WORDS = ["", "1 star", "2 stars", "3 stars", "4 stars", "5 stars"];

/**
 * After the workout is saved: a star rating and an optional note.
 * - Tapping: five large star buttons (each with a spoken name) and a text box.
 * - With audio coaching: the coach asks the question out loud and the same
 *   words are shown on screen. With voice commands on, the spoken answer is
 *   written into the form, then "done" saves it and "skip" leaves without saving.
 *   Anything else the coach says here (reading the rating back, "I did not hear a
 *   rating", a problem with the voice) is shown in the caption box, as in the workout.
 * - Saving can fail (no internet): the rating stays, and a Try again button shows.
 * The page passes `actionsRef` so its voice-command handler can call save / skip / repeat.
 */
export default function WorkoutFeedbackScreen({ workoutId, fromTherapist, audio, actionsRef, onDone }) {
  const [rating, setRating] = useState(3);
  const [text, setText] = useState("");
  const [felt, setFelt] = useState(""); // too_easy | about_right | too_hard, or "" when not chosen
  const [hurt, setHurt] = useState(false);
  const [stronger, setStronger] = useState(null); // { profileId, sideSeverity, words, rating } while asking
  const [voiceState, setVoiceState] = useState("idle"); // idle | asking | listening | thinking
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const headingRef = useRef(null);
  const mountedRef = useRef(true);
  const touchedRef = useRef(false);
  const savingRef = useRef(false);
  const ratingRef = useRef(rating);
  ratingRef.current = rating;
  const textRef = useRef(text);
  textRef.current = text;
  const feltRef = useRef(felt);
  feltRef.current = felt;
  const hurtRef = useRef(hurt);
  hurtRef.current = hurt;
  const audioRef = useRef(audio);
  audioRef.current = audio;

  const stopVoice = () => {
    touchedRef.current = true;
    audioRef.current.stopFeedbackListening();
    audioRef.current.stopAudio();
    if (mountedRef.current) setVoiceState("idle");
  };

  const strongerRef = useRef(null);
  strongerRef.current = stronger;

  const save = async () => {
    // Already saved; the screen is asking whether the affected side got stronger.
    if (savingRef.current || strongerRef.current) return;
    savingRef.current = true;
    stopVoice();
    setSaving(true);
    setSaveError(null);
    const savedRating = ratingRef.current;
    const savedFelt = FELT.includes(feltRef.current) ? feltRef.current : "";
    const savedHurt = hurtRef.current === true;
    try {
      const fields = { user_rating: savedRating, user_feedback: textRef.current, hurt: savedHurt };
      if (savedFelt) fields.felt = savedFelt;
      await withTimeout(base44.entities.WorkoutPlan.update(workoutId, fields), 20000);
    } catch {
      savingRef.current = false;
      if (!mountedRef.current) return;
      setSaving(false);
      setSaveError("Your rating could not be saved. It is still here. Check your internet connection, then tap Try again. Your workout itself is already saved.");
      return;
    }
    // How it felt moves the next workouts (recovery.js). A failure here never blocks finishing.
    let askAbout = null;
    try {
      const profiles = await withTimeout(base44.entities.UserProfile.filter({}), 15000);
      const profile = profiles && profiles[0];
      // A therapist's plan says nothing about the app's own workouts, so it does not move their level.
      const change = profile && !fromTherapist ? nextDifficulty(profile, savedFelt, savedHurt) : {};
      if (profile && Object.keys(change).length) {
        await withTimeout(base44.entities.UserProfile.update(profile.id, change), 15000);
        const after = { ...profile, ...change };
        if (savedFelt === "too_easy" && shouldAskStronger(after)) {
          askAbout = { profileId: profile.id, sideSeverity: after.side_severity, words: affectedInWords(after.side_severity), rating: savedRating };
        }
      }
    } catch (e) {
      console.error("Updating the workout difficulty failed (the rating is saved):", e);
    }
    savingRef.current = false;
    if (!mountedRef.current) return;
    setSaving(false);
    if (askAbout) {
      setStronger(askAbout);
      const a = audioRef.current;
      if (a.audioMode) a.speak([[`Your last few workouts felt too easy. Has ${askAbout.words} got stronger? Tap Yes, No or Not sure.`]]);
      return;
    }
    // Google's rating card, only after a good workout (4 or 5 stars, nothing hurt, not too hard).
    maybeAskForReview({ rating: savedRating, felt: savedFelt, hurt: savedHurt });
    onDone(savedRating);
  };

  // The answer to "has your affected side got stronger?". Yes lowers the saved level one step.
  const answerStronger = async (answer) => {
    const asked = stronger;
    if (!asked || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      if (answer === "yes") {
        await withTimeout(base44.entities.UserProfile.update(asked.profileId, {
          side_severity: oneStepStronger(asked.sideSeverity),
          easy_streak: 0,
          difficulty_shift: 0,
        }), 15000);
      } else if (answer === "no") {
        await withTimeout(base44.entities.UserProfile.update(asked.profileId, { easy_streak: 0 }), 15000);
      }
    } catch (e) {
      console.error("Saving how the affected side moves failed:", e);
    }
    savingRef.current = false;
    if (!mountedRef.current) return;
    setSaving(false);
    onDone(asked.rating);
  };

  const skip = () => {
    if (savingRef.current) return;
    stopVoice();
    onDone(null);
  };

  const readBack = () => {
    const a = audioRef.current;
    if (!a.audioMode) return;
    const lines = [`Your rating is ${RATING_WORDS[ratingRef.current]}.`];
    const feltWords = (FELT_CHOICES.find((c) => c.value === feltRef.current) || {}).label;
    if (feltWords) lines.push(`It felt ${feltWords.toLowerCase()}.`);
    if (hurtRef.current) lines.push("Something hurt.");
    if (textRef.current.trim()) lines.push(`Your note says: ${textRef.current.trim()}`);
    lines.push(a.voiceOn ? "To save it, say the word done. To leave without saving, say skip." : "Tap Save and finish to save it.");
    a.speak([lines]);
  };

  if (actionsRef) actionsRef.current = { save, skip, repeat: readBack };

  useEffect(() => {
    mountedRef.current = true;
    if (headingRef.current) headingRef.current.focus({ preventScroll: true });
    let cancelled = false;

    const askOutLoud = async () => {
      const a = audioRef.current;
      if (!a.audioMode) return;
      setVoiceState("asking");
      await a.speak([[...QUESTION_LINES, a.voiceOn ? QUESTION_VOICE : QUESTION_TAP]]);
      if (cancelled || touchedRef.current) return;
      if (!audioRef.current.voiceOn) { setVoiceState("idle"); return; }

      setVoiceState("listening");
      const heard = await audioRef.current.listenForFeedback(30000);
      if (cancelled) return;
      const command = heard ? matchVoiceCommand(heard) : null;
      if (!heard || touchedRef.current || (command && (command.id === "skip" || command.id === "cancel"))) {
        setVoiceState("idle");
        if (touchedRef.current) return;
        if (command && command.id === "skip") { skip(); return; }
        audioRef.current.speak([[
          "I did not hear a rating.",
          "You can choose your stars on the screen.",
          "To save the rating that is showing, say the word done. To leave without saving, say skip.",
        ]]);
        return;
      }

      setVoiceState("thinking");
      let spokenRating = 3;
      let spokenFelt = "";
      let spokenHurt = false;
      let summary = heard;
      try {
        const res = await withTimeout(base44.functions.invoke("openaiChat", {
          prompt: `A user just finished a workout and verbally responded to "how did your workout go, rate it 1-5 stars and why? Was it too easy, about right or too hard, and did anything hurt?" They said: "${heard}"\n\nExtract a star rating from 1-5 based on how positive/negative they sound. Also produce a short cleaned-up written summary of their feedback (1-2 sentences). Set felt to "too_easy", "about_right" or "too_hard" only if they said how hard it was, else an empty string. Set hurt to true only if they said something hurt or was painful during the workout.\n\nRating guide: "one star", "terrible", "awful", "hated it" → 1. "two stars", "bad", "not great", "pretty rough" → 2. "okay", "alright", "fine", "three stars", "meh" → 3. "good", "great", "liked it", "four stars" → 4. "amazing", "perfect", "loved it", "five stars", "best ever" → 5. If unclear, use 3.`,
          response_json_schema: {
            type: "object",
            properties: { rating: { type: "number" }, summary: { type: "string" }, felt: { type: "string" }, hurt: { type: "boolean" } },
          },
        }), 45000);
        const parsed = (res && res.data) || {};
        spokenRating = Math.min(5, Math.max(1, Math.round(Number(parsed.rating) || 3)));
        if (FELT.includes(parsed.felt)) spokenFelt = parsed.felt;
        if (parsed.hurt === true) spokenHurt = true;
        if (typeof parsed.summary === "string" && parsed.summary.trim()) summary = parsed.summary.trim();
      } catch {
        // The exact words are kept as the note; the person can still change the stars.
      }
      if (cancelled) return;
      if (!touchedRef.current) {
        setRating(spokenRating);
        ratingRef.current = spokenRating;
        setText(summary);
        textRef.current = summary;
        if (spokenFelt) { setFelt(spokenFelt); feltRef.current = spokenFelt; }
        if (spokenHurt) { setHurt(true); hurtRef.current = true; }
      }
      setVoiceState("idle");
      if (!touchedRef.current) readBack();
    };

    askOutLoud();
    return () => {
      cancelled = true;
      mountedRef.current = false;
      audioRef.current.stopFeedbackListening();
    };
    // Runs once, when this screen opens.
  }, []);

  const chooseRating = (value) => {
    stopVoice();
    setRating(value);
  };

  if (stronger) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-sm flex-col items-center justify-center gap-5 px-4 py-8 text-center">
        <h1 className="font-heading text-2xl font-bold text-foreground">Getting stronger?</h1>
        <p className="text-base text-foreground">
          Your last few workouts felt too easy. Has {stronger.words} got stronger? If so, your workouts will give it a bit more to do.
        </p>
        <div className="grid w-full gap-3">
          <Button type="button" className="min-h-14 text-base" disabled={saving} onClick={() => answerStronger("yes")}>Yes, it is stronger</Button>
          <Button type="button" variant="outline" className="min-h-14 text-base" disabled={saving} onClick={() => answerStronger("no")}>No, about the same</Button>
          <Button type="button" variant="ghost" className="min-h-12 text-base" disabled={saving} onClick={() => answerStronger("unsure")}>Not sure</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-sm flex-col items-center gap-5 px-4 py-8">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
        <Trophy className="h-8 w-8 text-primary" aria-hidden="true" />
      </div>
      <div className="text-center">
        <h1 ref={headingRef} tabIndex={-1} className="font-heading text-2xl font-bold text-foreground focus:outline-none">
          How did it go?
        </h1>
        <p className="mt-1 text-base text-muted-foreground">Your workout is saved. Rate it and add a note if you like.</p>
      </div>

      {voiceState !== "idle" && (
        <div className="w-full rounded-xl border-2 border-primary bg-card p-4">
          {voiceState === "asking" && (
            <div>
              <p className="text-base font-semibold text-foreground">The coach is asking:</p>
              {QUESTION_LINES.map((line) => <p key={line} className="text-lg font-semibold text-foreground">{line}</p>)}
              <p className="text-lg font-semibold text-foreground">{audio.voiceOn ? QUESTION_VOICE : QUESTION_TAP}</p>
            </div>
          )}
          {voiceState === "listening" && (
            <p className="flex items-center gap-2 text-lg font-semibold text-foreground" role="status">
              <Mic className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
              {audio.feedbackListening ? "Listening. Say your rating and why." : "Getting the microphone ready."}
            </p>
          )}
          {voiceState === "thinking" && (
            <p className="flex items-center gap-2 text-lg font-semibold text-foreground" role="status">
              <Loader2 className="h-6 w-6 shrink-0 animate-spin text-primary" aria-hidden="true" />
              Writing down what you said.
            </p>
          )}
          <Button type="button" variant="outline" className="mt-3 min-h-11 h-auto w-full whitespace-normal py-2 text-base" onClick={stopVoice}>
            {voiceState === "listening" ? "Stop listening. I will tap my answer." : "Stop. I will tap my answer."}
          </Button>
        </div>
      )}

      {voiceState === "idle" && audio.audioMode && audio.caption ? (
        <div className="w-full space-y-2">
          <WorkoutNotice message={audio.audioError} />
          <CoachCaption audio={audio} lastCommand={null} onStop={stopVoice} onRepeat={readBack} />
        </div>
      ) : null}

      <fieldset className="w-full">
        <legend className="mb-2 w-full text-center text-base font-semibold text-foreground">
          Your rating: {RATING_WORDS[rating]}
        </legend>
        <div className="flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((s) => (
            <button
              key={s}
              type="button"
              aria-label={RATING_WORDS[s]}
              aria-pressed={rating === s}
              onClick={() => chooseRating(s)}
              className="flex h-14 w-14 items-center justify-center rounded-xl"
            >
              <Star className={`h-10 w-10 ${s <= rating ? "fill-primary text-primary" : "text-muted-foreground"}`} aria-hidden="true" />
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="w-full">
        <legend className="mb-2 w-full text-center text-base font-semibold text-foreground">How did it feel?</legend>
        <div className="grid grid-cols-3 gap-2">
          {FELT_CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={felt === c.value}
              onClick={() => { stopVoice(); setFelt(felt === c.value ? "" : c.value); }}
              className={`min-h-12 rounded-xl border-2 px-2 text-base font-semibold ${felt === c.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={hurt}
          onClick={() => { stopVoice(); setHurt(!hurt); }}
          className={`mt-2 min-h-12 w-full rounded-xl border-2 px-3 text-base font-semibold ${hurt ? "border-destructive bg-destructive/10 text-destructive" : "border-border bg-card text-foreground"}`}
        >
          {hurt ? "Something hurt (chosen)" : "Something hurt"}
        </button>
        {hurt && (
          <p className="mt-2 text-sm text-foreground">
            Your next workouts will be easier. Tell your Coach where it hurt, so it can steer clear of that area.
          </p>
        )}
      </fieldset>

      <div className="w-full">
        <label htmlFor="workout-note" className="mb-1 block text-base font-semibold text-foreground">
          A note about how it felt (you can leave this empty)
        </label>
        <textarea
          id="workout-note"
          className="w-full resize-none rounded-xl border-2 border-border bg-background p-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          rows={3}
          value={text}
          onFocus={stopVoice}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      <WorkoutNotice message={saveError} className="w-full" />

      <div className="flex w-full flex-wrap gap-3">
        <Button type="button" variant="outline" className="min-h-14 h-auto flex-1 whitespace-normal py-3 text-base" onClick={skip} disabled={saving}>
          Skip
        </Button>
        <Button type="button" className="min-h-14 h-auto flex-1 whitespace-normal py-3 text-base" onClick={save} disabled={saving}>
          {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
          {saving ? "Saving" : saveError ? "Try again" : "Save and finish"}
        </Button>
      </div>

      <Link
        to="/coach"
        className="flex min-h-11 items-center text-center text-base font-medium text-primary underline underline-offset-2"
      >
        Pain, or a change in how your body moves? Tell your Coach, and your next workouts will use it.
      </Link>
    </div>
  );
}
