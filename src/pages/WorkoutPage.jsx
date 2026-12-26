import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Archive, BellRing, ChevronLeft, Flag, Loader2, Pause, Play, Sunrise, Timer, Trash2, Volume2, VolumeX } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { placeWords } from "@/lib/workoutPlace";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useWorkoutAudio } from "@/hooks/useWorkoutAudio";
import { useExerciseTimer, cuePoints } from "@/lib/useExerciseTimer";
import { useExercisePictures } from "@/lib/useExercisePictures";
import { clockTime, exercisePictureKey, formatDuration, parseWorkoutData, shownName, withTimeout } from "@/lib/workoutData";
import { commandsHelpLines, cooldownSpeechLines, countSentence, exerciseSpeechLines, warmupSpeechLines, welcomeLines } from "@/lib/workoutSpeech";
import { playBeeps, vibrate } from "@/lib/workoutSignals";
import { scrollBehavior } from "@/lib/motion";
import { prefersVoice } from "@/lib/voiceChoice";
import { announce as announceToScreenReader } from "@/components/shared/announce";
import WorkoutAudioModal from "@/components/workout/WorkoutAudioModal";
import WorkoutStartScreen from "@/components/workout/WorkoutStartScreen";
import WorkoutFeedbackScreen from "@/components/workout/WorkoutFeedbackScreen";
import { noteWorkoutFinished } from "@/components/account/SaveProgressPrompt";
import WorkoutDoneScreen from "@/components/workout/WorkoutDoneScreen";
import WorkoutFinishBar from "@/components/workout/WorkoutFinishBar";
import WorkoutNotice from "@/components/workout/WorkoutNotice";
import CoachCaption from "@/components/workout/CoachCaption";
import CoachControls from "@/components/workout/CoachControls";
import ExerciseCard from "@/components/workout/ExerciseCard";

const NO_EXERCISES = [];
const PROGRESS_PREFIX = "workout_progress_";

// Read progress saved on this device for a workout that was left part way through.
function readProgress(workoutId, total) {
  try {
    const raw = localStorage.getItem(PROGRESS_PREFIX + workoutId);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p !== "object") return null;
    const inRange = (i) => Number.isInteger(i) && i >= 0 && i < total;
    const statuses = {};
    (Array.isArray(p.skippedExercises) ? p.skippedExercises : []).forEach((i) => { if (inRange(i)) statuses[i] = "skipped"; });
    (Array.isArray(p.completedExercises) ? p.completedExercises : []).forEach((i) => { if (inRange(i)) statuses[i] = "done"; });
    let current = null;
    if (p.atEnd === true) current = "end";
    else if (inRange(p.expandedExercise)) current = p.expandedExercise;
    const elapsed = Number.isFinite(p.elapsedSeconds) && p.elapsedSeconds > 0 ? Math.floor(p.elapsedSeconds) : 0;
    if (Object.keys(statuses).length === 0 && current === null) return null;
    return { statuses, current, elapsed };
  } catch {
    return null;
  }
}

function timeUpLines(exercise, round, voiceOn) {
  const sets = exercise && exercise.sets ? exercise.sets : 1;
  const more = sets > 1 && round < sets;
  const text = sets > 1 ? `Time is up. That was round ${Math.min(round, sets)} of ${sets}.` : "Time is up.";
  let hint = "";
  if (voiceOn) hint = more ? "For the next round, say the word start. To move on, say done." : "To move on, say the word done.";
  else hint = more ? "Tap Start timer again for the next round, or tap Done." : "Tap Done to move on.";
  return { text, hint };
}

export default function WorkoutPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const stateWorkout = location.state?.workout || null;
  const isRestart = stateWorkout?.completed === true; // came from a workout that was already finished

  const [workout, setWorkout] = useState(null);
  const [workoutData, setWorkoutData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [savedProgress, setSavedProgress] = useState(null);
  const [started, setStarted] = useState(false);
  const [phase, setPhase] = useState("workout"); // workout | feedback | done
  const [statuses, setStatuses] = useState({}); // { [exercise index]: "done" | "skipped" } — an exercise is never both
  const [current, setCurrent] = useState(null); // null = before the first exercise, a number, or "end"
  const [collapsed, setCollapsed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState(null);
  const [busyAction, setBusyAction] = useState(null); // "archive" | "delete" | null
  const [actionError, setActionError] = useState(null); // { kind, message }
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAudioSetup, setShowAudioSetup] = useState(false);
  const [lastCommand, setLastCommand] = useState(null); // { heard, message, canUndo }
  const [timeUp, setTimeUp] = useState(null); // { key, text, hint }
  const [infoNotice, setInfoNotice] = useState(null);
  const [savedRating, setSavedRating] = useState(null);
  const [finalCounts, setFinalCounts] = useState(null);
  // True for a person who chose to answer the setup questions by voice: the start screen offers audio coaching first.
  const [preferAudio] = useState(prefersVoice);

  const mountedRef = useRef(true);
  const runCommandRef = useRef(null);
  const latestRef = useRef({});
  const finishGuardRef = useRef(false);
  const lastNavAtRef = useRef(0);
  const lastTapAtRef = useRef({});
  const undoRef = useRef(null);
  const timerWasRunningRef = useRef(false);
  const feedbackActionsRef = useRef(null);
  const headingRefs = useRef([]);
  const cardRefs = useRef([]);
  const titleRef = useRef(null);
  const endHeadingRef = useRef(null);

  const audio = useWorkoutAudio({
    userId: user?.id,
    onCommand: (id, heard) => { if (runCommandRef.current) runCommandRef.current(id, heard); },
  });
  const pictures = useExercisePictures();
  const timer = useExerciseTimer({
    onCue: (secondsLeft) => { if (latestRef.current.onTimerCue) latestRef.current.onTimerCue(secondsLeft); },
    onFinish: (state) => { if (latestRef.current.onTimerEnd) latestRef.current.onTimerEnd(state); },
  });

  const exercises = workoutData?.exercises || NO_EXERCISES;
  const total = exercises.length;
  const title = workout?.title || workoutData?.title || "Your workout";
  const description = workout?.description || workoutData?.description || "";
  let doneCount = 0;
  let skippedCount = 0;
  for (let i = 0; i < total; i++) {
    if (statuses[i] === "done") doneCount += 1;
    else if (statuses[i] === "skipped") skippedCount += 1;
  }
  const canFinish = total === 0 || current === "end" || !!statuses[total - 1];
  const progressKey = workout?.id ? PROGRESS_PREFIX + workout.id : null;

  // ---- Small helpers ---------------------------------------------------------

  // Text for screen readers (used when audio coaching is off, so the two never talk over each other).
  // It goes through the app's one shared announcer, the same one every other page uses.
  const announce = (message) => {
    announceToScreenReader(message);
  };

  // Say something through the coach's voice (with its caption), or announce it when audio coaching is off.
  const say = (message) => {
    if (audio.audioMode) {
      audio.speak([message]).then((result) => {
        if (result === "failed" && mountedRef.current) announce(message);
      });
    } else {
      announce(message);
    }
  };

  // Confirm a voice command in words on screen. The spoken confirmation is sent by the caller.
  const note = (heard, message, canUndo) => {
    setLastCommand({ heard: heard || "", message, canUndo: !!canUndo });
  };

  const positionLines = (target, voiceOn) => {
    if (target === "end") return cooldownSpeechLines(workoutData?.cooldown, { voiceOn });
    if (typeof target === "number") return exerciseSpeechLines(exercises[target], target, total, { voiceOn });
    return warmupSpeechLines(workoutData?.warmup, { voiceOn });
  };

  const navTooSoon = () => {
    const now = Date.now();
    if (now - lastNavAtRef.current < 400) return true; // a double tap must not jump two exercises
    lastNavAtRef.current = now;
    return false;
  };

  // A double tap on a switch-like button (pause, timer, voice) must not switch it on and straight off again.
  const tappedTwice = (name) => {
    const now = Date.now();
    const last = lastTapAtRef.current[name] || 0;
    if (now - last < 400) return true;
    lastTapAtRef.current[name] = now;
    return false;
  };

  // ---- Loading ---------------------------------------------------------------

  const loadWorkout = async () => {
    setLoading(true);
    setLoadError(null);
    let leaving = false;
    try {
      let w = stateWorkout;
      const fromState = !!w;
      if (!w) {
        // Opened without a chosen workout: use today's (local date).
        const today = new Date().toLocaleDateString("en-CA");
        const list = await withTimeout(base44.entities.WorkoutPlan.filter({ date: today, archived: false }), 20000);
        if (!mountedRef.current) return;
        if (!Array.isArray(list) || list.length === 0) { leaving = true; navigate("/", { replace: true }); return; }
        w = list.find((item) => !item.completed) || list[0];
      }
      const data = parseWorkoutData(w.workout_data);
      setWorkout(fromState ? { ...w, completed: false } : w);
      setWorkoutData(data);
      const count = data.exercises.length;
      if (!fromState && w.completed) {
        const finished = Math.min(count, Number.isFinite(w.exercises_completed) ? w.exercises_completed : count);
        setFinalCounts({ done: finished, skipped: count - finished, total: count });
        setSavedRating(w.user_rating || null);
        setPhase("done");
      } else if (!isRestart && w.id) {
        setSavedProgress(readProgress(w.id, count));
      }
    } catch {
      if (mountedRef.current) setLoadError("This workout could not be opened. Check your internet connection, then tap Try again.");
    } finally {
      if (mountedRef.current && !leaving) setLoading(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    loadWorkout();
    return () => { mountedRef.current = false; };
    // Runs once, when the page opens.
  }, []);

  // Workout clock: runs only while the workout is under way and not paused. Stops when the page is left.
  useEffect(() => {
    if (!started || phase !== "workout" || paused || finishing) return undefined;
    const interval = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [started, phase, paused, finishing]);

  // Keep progress on this device so a workout that is left part way through can be continued.
  useEffect(() => {
    if (!started || phase !== "workout" || !progressKey) return;
    const done = [];
    const skipped = [];
    Object.keys(statuses).forEach((k) => {
      if (statuses[k] === "done") done.push(Number(k));
      else if (statuses[k] === "skipped") skipped.push(Number(k));
    });
    try {
      localStorage.setItem(progressKey, JSON.stringify({
        completedExercises: done,
        skippedExercises: skipped,
        expandedExercise: typeof current === "number" ? current : null,
        atEnd: current === "end",
        elapsedSeconds,
      }));
    } catch { /* storage full or switched off: the workout still works */ }
  }, [statuses, current, elapsedSeconds, started, phase, progressKey]);

  // When the exercise changes, move focus to its heading (a screen reader reads it) and bring it into view.
  useEffect(() => {
    if (!started || phase !== "workout") return undefined;
    const t = setTimeout(() => {
      let heading = titleRef.current;
      let block = titleRef.current;
      if (typeof current === "number") { heading = headingRefs.current[current]; block = cardRefs.current[current] || heading; }
      else if (current === "end") { heading = endHeadingRef.current; block = heading; }
      if (!heading) return;
      try { heading.focus({ preventScroll: true }); } catch { /* ignore */ }
      // Glides into view, or jumps there when Reduce motion is on.
      try { (block || heading).scrollIntoView({ behavior: scrollBehavior(), block: "start" }); } catch { /* ignore */ }
    }, 80);
    return () => clearTimeout(t);
  }, [current, started, phase]);

  // Look for a picture that already exists for the open exercise. Never makes one.
  useEffect(() => {
    if (!started || phase !== "workout" || typeof current !== "number" || collapsed) return;
    if (exercises[current]) pictures.lookUp(exercises[current]);
  }, [current, collapsed, started, phase, exercises, pictures.lookUp]);

  // ---- Moving through the workout --------------------------------------------

  const goTo = (target, confirmLine) => {
    setCurrent(target);
    setCollapsed(false);
    setTimeUp(null);
    if (timer.timer && timer.timer.key !== target) timer.clear();
    if (audio.audioMode) {
      const lines = positionLines(target, audio.voiceOn);
      audio.speak(confirmLine ? [[confirmLine], lines] : [lines]);
    }
  };

  // "I can't do this one": it is skipped now and left out of every later workout (the same list
  // the Library's Hide uses). What someone cannot do can change, so Settings can put it back.
  // Exercises from a therapist's plan have no library id and are never hidden this way.
  const cannotDo = (idx) => {
    const ex = exercises[idx];
    if (!ex) return;
    if (ex.exercise_id) {
      base44.entities.DeletedExercise.create({ exercise_id: ex.exercise_id, exercise_name: ex.name })
        .then(() => setInfoNotice(`${shownName(ex.name)} will not be in your workouts again. You can put it back in Settings.`))
        .catch(() => setInfoNotice("That could not be saved, so this exercise may come up again. It is skipped for today."));
    }
    markAndAdvance(idx, "skipped", null);
  };

  const markAndAdvance = (idx, status, heard) => {
    if (typeof idx !== "number" || !exercises[idx]) return;
    if (!heard && navTooSoon()) return;
    undoRef.current = { statuses, current };
    setStatuses((prev) => ({ ...prev, [idx]: status })); // one state per exercise: done replaces skipped and the other way round
    if (heard) note(heard, status === "done" ? `Exercise ${idx + 1} is marked as done.` : `Exercise ${idx + 1} is skipped.`, true);
    else setLastCommand(null);
    goTo(idx + 1 < total ? idx + 1 : "end", heard ? (status === "done" ? "Done." : "Skipped.") : null);
  };

  const goBack = (heard) => {
    let target = null;
    if (current === "end" && total > 0) target = total - 1;
    else if (typeof current === "number" && current > 0) target = current - 1;
    if (target === null) {
      const message = "This is the first exercise. There is nothing before it.";
      if (heard) { note(heard, message, false); say(message); }
      return;
    }
    if (!heard && navTooSoon()) return;
    undoRef.current = { statuses, current };
    if (heard) note(heard, `Going back to exercise ${target + 1}.`, true);
    else setLastCommand(null);
    goTo(target, heard ? "Going back." : null);
  };

  const startFirst = (heard) => {
    if (!heard && navTooSoon()) return;
    undoRef.current = { statuses, current };
    if (heard) note(heard, total > 0 ? "Starting the first exercise." : "This workout has no exercises.", true);
    else setLastCommand(null);
    goTo(total > 0 ? 0 : "end", heard ? "Starting." : null);
  };

  const repeatCurrent = (heard) => {
    if (heard) note(heard, "Reading it again.", false);
    if (!audio.audioMode) return;
    const lines = positionLines(current, audio.voiceOn);
    audio.speak(heard ? [["Repeating."], lines] : [lines]);
  };

  const undoLast = (heard) => {
    const snapshot = undoRef.current;
    if (!snapshot) {
      const message = "There is nothing to undo.";
      note(heard, message, false);
      say(message);
      return;
    }
    undoRef.current = null;
    setStatuses(snapshot.statuses);
    setCurrent(snapshot.current);
    setCollapsed(false);
    setTimeUp(null);
    timer.clear();
    let where = "You are back at the start of the workout.";
    if (typeof snapshot.current === "number" && exercises[snapshot.current]) {
      where = `You are back on exercise ${snapshot.current + 1}: ${shownName(exercises[snapshot.current].name)}.`;
    } else if (snapshot.current === "end") {
      where = "You are back at the end of the workout.";
    }
    const message = `Undone. ${where}`;
    note(heard, message, false);
    say(message);
  };

  const handleHeaderTap = (idx) => {
    if (idx === current) { setCollapsed((c) => !c); return; }
    if (navTooSoon()) return;
    undoRef.current = null;
    setLastCommand(null);
    goTo(idx, null);
  };

  // ---- Pause, timer ----------------------------------------------------------

  const pauseWorkout = () => {
    if (paused) return;
    setPaused(true);
    timerWasRunningRef.current = timer.pause();
    audio.stopAudio();
  };

  const resumeWorkout = () => {
    if (!paused) return;
    setPaused(false);
    if (timerWasRunningRef.current) timer.resume();
    timerWasRunningRef.current = false;
  };

  const startTimer = (idx, heard) => {
    const ex = exercises[idx];
    if (!ex || !ex.duration_seconds) return;
    if (paused) { setPaused(false); timerWasRunningRef.current = false; }
    setTimeUp(null);
    const sameFinished = timer.timer && timer.timer.key === idx && timer.timer.finished;
    const round = sameFinished ? timer.timer.round + 1 : 1;
    timer.start(idx, ex.duration_seconds);
    const message = `Timer started. ${formatDuration(ex.duration_seconds)}.`;
    if (heard) note(heard, message, false);
    if (audio.audioMode) {
      audio.speak([message]);
      // Get the short timer announcements ready now, so they are heard on time.
      const end = timeUpLines(ex, round, audio.voiceOn);
      audio.prefetch([[end.text, end.hint]]);
      cuePoints(ex.duration_seconds).forEach((point) => audio.prefetch([`${formatDuration(point)} left.`]));
    } else {
      announce(message);
    }
  };

  const pauseTimer = (heard) => {
    if (!timer.pause()) return;
    const message = "Timer paused.";
    if (heard) note(heard, message, false);
    say(message);
  };

  const resumeTimer = (heard) => {
    if (paused) { setPaused(false); timerWasRunningRef.current = false; }
    if (!timer.resume()) return;
    const message = "Timer running again.";
    if (heard) note(heard, message, false);
    say(message);
  };

  // Time left is announced only at a few moments (see cuePoints), never every second.
  const onTimerCue = (secondsLeft) => {
    const message = `${formatDuration(secondsLeft)} left.`;
    if (audio.audioMode) {
      if (!audio.speaking && !audio.preparing) audio.speak([message]); // do not cut into instructions being read
    } else {
      announce(message);
    }
  };

  // End of a countdown: shown in large text with what to do next, vibration, three beeps, and the coach says it.
  const onTimerEnd = (state) => {
    const ex = exercises[state.key];
    const end = timeUpLines(ex, state.round, audio.voiceOn);
    setTimeUp({ key: state.key, text: end.text, hint: end.hint });
    vibrate([400, 150, 400, 150, 400]);
    playBeeps(3);
    if (audio.audioMode) audio.speak([[end.text, end.hint]]);
  };

  // ---- Finishing, archive, delete ---------------------------------------------

  const handleFinish = async (heard) => {
    if (finishGuardRef.current) return; // a second tap while saving does nothing
    if (!workout?.id) {
      setFinishError("This workout could not be saved because it was not opened fully. Go back to Home and open it again.");
      return;
    }
    finishGuardRef.current = true;
    setFinishing(true);
    setFinishError(null);
    if (heard) note(heard, "Saving your workout.", false);
    timer.clear();
    setTimeUp(null);
    audio.stopAudio();
    const counts = { done: doneCount, skipped: total - doneCount, total };
    try {
      await withTimeout(base44.entities.WorkoutPlan.update(workout.id, {
        completed: true,
        completed_date: new Date().toISOString(),
        exercises_completed: doneCount, // skipped exercises are never counted as completed
      }), 20000);
    } catch {
      finishGuardRef.current = false;
      if (!mountedRef.current) return;
      setFinishing(false);
      const message = "Your workout could not be saved. Your results are still here. Check your internet connection, then tap Try again.";
      setFinishError(message);
      if (latestRef.current.audio && latestRef.current.audio.audioMode) latestRef.current.audio.speak([message]);
      return;
    }
    finishGuardRef.current = false;
    if (!mountedRef.current) return;
    try { if (progressKey) localStorage.removeItem(progressKey); } catch { /* ignore */ }
    noteWorkoutFinished(); // the save-your-progress pop-up can now come, once they leave the workout
    setFinalCounts(counts);
    setFinishing(false);
    setLastCommand(null);
    setPhase("feedback");
  };

  const finishFeedback = (rating) => {
    setSavedRating(rating);
    setPhase("done");
    const a = latestRef.current.audio;
    if (a && a.audioMode) {
      a.setVoiceOn(false); // the workout is over: switch the microphone off
      a.speak([[rating ? "Your rating is saved." : "No rating was saved.", "Your workout is complete. Well done."]]);
    }
  };

  const handleArchive = async () => {
    if (busyAction || !workout?.id) return;
    setBusyAction("archive");
    setActionError(null);
    audio.stopAudio();
    try {
      await withTimeout(base44.entities.WorkoutPlan.update(workout.id, { archived: true }), 20000);
      if (mountedRef.current) navigate("/", { replace: true });
    } catch {
      if (!mountedRef.current) return;
      setBusyAction(null);
      setActionError({ kind: "archive", message: "This workout could not be moved to your archive. Check your internet connection, then tap Try again." });
    }
  };

  const handleDelete = async () => {
    if (busyAction || !workout?.id) return;
    setConfirmDelete(false);
    setBusyAction("delete");
    setActionError(null);
    audio.stopAudio();
    try {
      await withTimeout(base44.entities.WorkoutPlan.delete(workout.id), 20000);
      try { if (progressKey) localStorage.removeItem(progressKey); } catch { /* ignore */ }
      if (mountedRef.current) navigate("/", { replace: true });
    } catch {
      if (!mountedRef.current) return;
      setBusyAction(null);
      setActionError({ kind: "delete", message: "This workout could not be deleted. Check your internet connection, then tap Try again." });
    }
  };

  // ---- Starting, audio on and off ----------------------------------------------

  const beginWorkout = (mode, heard) => {
    let target = null;
    if (mode === "continue" && savedProgress) {
      setStatuses(savedProgress.statuses);
      setCurrent(savedProgress.current);
      setElapsedSeconds(savedProgress.elapsed);
      target = savedProgress.current;
    } else {
      try { if (progressKey) localStorage.removeItem(progressKey); } catch { /* ignore */ }
      setSavedProgress(null);
      setStatuses({});
      setCurrent(null);
      setElapsedSeconds(0);
    }
    setCollapsed(false);
    if (heard) note(heard, "Starting your workout.", false);
    else setLastCommand(null);
    undoRef.current = null;
    setStarted(true);
    if (audio.audioMode) {
      if (target !== null) audio.speak([["Welcome back."], positionLines(target, audio.voiceOn)]);
      else audio.speak([welcomeLines(title, { voiceOn: audio.voiceOn, sideNote: workoutData?.side_note, placeWords: placeWords(workoutData?.place) }), positionLines(null, audio.voiceOn)]);
    }
  };

  const handleAudioConfirm = ({ voiceCommands }) => {
    setShowAudioSetup(false);
    setInfoNotice(null);
    const voice = !!voiceCommands && audio.voiceSupported;
    audio.enableAudioMode({ voice }); // the microphone is asked for here, only if voice commands were chosen
    if (!started) {
      audio.speak([[
        "Audio coaching is on.",
        voice ? "Tap Start workout, or say the word start." : "Tap Start workout when you are ready.",
      ]]);
    } else {
      audio.speak([welcomeLines(title, { voiceOn: voice, sideNote: workoutData?.side_note, placeWords: placeWords(workoutData?.place) }), positionLines(current, voice)]);
    }
  };

  const turnAudioOff = (heard) => {
    audio.disableAudioMode();
    setLastCommand(null);
    if (typeof heard === "string" && heard) {
      // Turned off by voice: the caption box is gone, so confirm it in words that stay on screen.
      setInfoNotice(`You said “${heard}”. Audio coaching is off. To turn it on again, use the Turn on audio coaching button.`);
    } else {
      announce("Audio coaching is off.");
    }
  };

  const toggleVoice = () => {
    if (tappedTwice("voice")) return;
    const next = !audio.voiceOn;
    audio.setVoiceOn(next);
    announce(next ? "Voice commands are on." : "Voice commands are off.");
  };

  // ---- Voice commands -----------------------------------------------------------
  // Every recognised command is confirmed in words on screen (note) and by the coach's voice.

  const runCommand = (id, heard) => {
    // A command was heard: one beep, one short buzz, and the words "You said ..." on screen.
    playBeeps(1);
    vibrate(60);

    if (phase === "feedback") {
      const actions = feedbackActionsRef.current;
      if (!actions) return;
      if (id === "done" || id === "finish" || id === "next") actions.save();
      else if (id === "skip" || id === "cancel" || id === "quit") actions.skip();
      else if (id === "repeat") actions.repeat();
      else if (id === "stop") audio.stopAudio();
      return;
    }
    if (phase !== "workout" || loading) return;

    if (!started) {
      if (id === "start" || id === "next" || id === "resume") {
        beginWorkout(savedProgress && !isRestart ? "continue" : "fresh", heard);
      } else if (id === "quit") {
        turnAudioOff(heard);
      } else if (id === "stop") {
        audio.stopAudio();
      }
      return;
    }

    const onExercise = typeof current === "number";
    const left = total - doneCount - skippedCount;

    switch (id) {
      case "next":
      case "done": {
        if (current === "end") {
          if (id === "done") { handleFinish(heard); return; }
          const message = "There are no more exercises. To complete your workout, say the word finish.";
          note(heard, message, false);
          say(message);
          return;
        }
        if (current === null) { startFirst(heard); return; }
        markAndAdvance(current, "done", heard);
        return;
      }
      case "finish": {
        if (canFinish) { handleFinish(heard); return; }
        if (onExercise && current === total - 1) { markAndAdvance(current, "done", heard); return; }
        const message = `You still have ${left} ${left === 1 ? "exercise" : "exercises"} to go. Say next to move on, or say skip to leave one out.`;
        note(heard, message, false);
        say(message);
        return;
      }
      case "skip": {
        if (onExercise) { markAndAdvance(current, "skipped", heard); return; }
        const message = "There is no exercise to skip right now.";
        note(heard, message, false);
        say(message);
        return;
      }
      case "back":
        goBack(heard);
        return;
      case "repeat":
        repeatCurrent(heard);
        return;
      case "stop": {
        const stoppedTimer = timer.pause();
        audio.stopAudio();
        const message = stoppedTimer ? "Stopped. The timer is paused." : "Stopped.";
        note(heard, message, false);
        audio.speak([message]);
        return;
      }
      case "pause": {
        if (paused) { const m = "The workout is already paused."; note(heard, m, false); say(m); return; }
        pauseWorkout();
        const message = "Paused. When you are ready to go on, say the word resume.";
        note(heard, message, false);
        audio.speak([message]);
        return;
      }
      case "resume": {
        if (paused) {
          resumeWorkout();
          const message = "Carrying on.";
          note(heard, message, false);
          audio.speak([message]);
          return;
        }
        if (timer.timer && !timer.timer.running && !timer.timer.finished) { resumeTimer(heard); return; }
        const message = "The workout is not paused.";
        note(heard, message, false);
        say(message);
        return;
      }
      case "start": {
        if (current === null) { startFirst(heard); return; }
        if (onExercise && exercises[current].duration_seconds && !exercises[current].reps) {
          if (timer.timer && timer.timer.key === current && !timer.timer.running && !timer.timer.finished) resumeTimer(heard);
          else startTimer(current, heard);
          return;
        }
        const message = "This exercise has no timer. When you have finished it, say the word done.";
        note(heard, message, false);
        say(message);
        return;
      }
      case "howmany": {
        let message = "There is no count for this part of the workout.";
        if (onExercise) {
          const t = timer.timer;
          if (t && t.key === current && !t.finished) message = `${formatDuration(t.remaining)} left on the timer.`;
          else message = countSentence(exercises[current]) || "This exercise has no set count. Do what feels right for you.";
        }
        note(heard, message, false);
        say(message);
        return;
      }
      case "commands":
        note(heard, "Reading the list of commands.", false);
        audio.speak([commandsHelpLines({ canInterrupt: audio.canInterruptByVoice })]);
        return;
      case "quit":
        turnAudioOff(heard);
        return;
      case "cancel":
        undoLast(heard);
        return;
      default:
        return;
    }
  };

  // Callbacks that are called later (voice, timers) always use the newest version of these.
  runCommandRef.current = runCommand;
  latestRef.current = { audio, onTimerCue, onTimerEnd };

  // ---- Screens -----------------------------------------------------------------

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3" role="status">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
        <p className="text-base text-foreground">Opening your workout.</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-sm flex-col justify-center px-4">
        <WorkoutNotice
          message={loadError}
          actionLabel="Try again"
          onAction={loadWorkout}
          secondaryLabel="Go back to Home"
          onSecondary={() => navigate("/")}
        />
      </div>
    );
  }

  const audioDialog = (
    <WorkoutAudioModal
      isOpen={showAudioSetup}
      onClose={() => setShowAudioSetup(false)}
      onConfirm={handleAudioConfirm}
      voiceSupported={audio.voiceSupported}
    />
  );

  if (phase === "done") {
    const counts = finalCounts || { done: doneCount, skipped: total - doneCount, total };
    return (
      <>
        {audio.audioMode && audio.caption ? (
          <div className="mx-auto max-w-sm px-4 pt-4">
            <CoachCaption audio={audio} lastCommand={null} onStop={audio.stopAudio} onRepeat={() => audio.speak(["Your workout is complete. Well done."])} />
          </div>
        ) : null}
        <WorkoutDoneScreen
          doneCount={counts.done}
          skippedCount={counts.skipped}
          total={counts.total}
          rating={savedRating}
          onHome={() => navigate("/")}
        />
      </>
    );
  }

  if (phase === "feedback") {
    return (
      <>
        <WorkoutFeedbackScreen
          workoutId={workout?.id}
          fromTherapist={workoutData?.from_therapist === true}
          audio={audio}
          actionsRef={feedbackActionsRef}
          onDone={finishFeedback}
        />
      </>
    );
  }

  if (!started) {
    return (
      <>
        {audioDialog}
        {infoNotice ? (
          <div className="mx-auto max-w-sm px-4 pt-4">
            <WorkoutNotice tone="info" message={infoNotice} secondaryLabel="Close this message" onSecondary={() => setInfoNotice(null)} />
          </div>
        ) : null}
        {audio.audioMode ? (
          <div className="mx-auto max-w-sm px-4 pt-4">
            <CoachControls
              audio={audio}
              onToggleVoice={toggleVoice}
              onHelp={() => audio.speak([commandsHelpLines({ canInterrupt: audio.canInterruptByVoice })])}
              onTurnOff={() => turnAudioOff(null)}
              onRetryAudio={() => audio.speak(["Audio coaching is on."])}
            />
            {audio.caption ? (
              <CoachCaption audio={audio} lastCommand={lastCommand} onStop={audio.stopAudio} onRepeat={() => audio.speak(["Audio coaching is on."])} />
            ) : null}
          </div>
        ) : null}
        <WorkoutStartScreen
          title={title}
          minutes={workout?.total_duration_minutes}
          level={workout?.difficulty_level}
          exerciseCount={total || workout?.exercises_total || 0}
          savedDoneCount={savedProgress ? Object.values(savedProgress.statuses).filter((s) => s === "done").length : 0}
          hasSavedProgress={!!savedProgress}
          isRestart={isRestart}
          audioOn={audio.audioMode}
          voiceOn={audio.voiceOn}
          preferAudio={preferAudio}
          exercises={exercises}
          warmup={workoutData?.warmup}
          cooldown={workoutData?.cooldown}
          sideNote={workoutData?.side_note}
          place={workoutData?.place}
          fromTherapist={workoutData?.from_therapist === true}
          onStart={() => beginWorkout("fresh")}
          onContinue={() => beginWorkout("continue")}
          onStartOver={() => beginWorkout("fresh")}
          onAudioOn={() => setShowAudioSetup(true)}
          onAudioOff={() => turnAudioOff(null)}
          onBack={() => navigate("/")}
        />
      </>
    );
  }

  const scrollClass = audio.audioMode ? "scroll-mt-80" : "scroll-mt-24";
  const details = [
    workout?.total_duration_minutes ? `${workout.total_duration_minutes} minutes` : null,
    workout?.difficulty_level || null,
  ].filter(Boolean).join(", ");
  const warmup = workoutData?.warmup;
  const cooldown = workoutData?.cooldown;
  const iconButton = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted disabled:opacity-50";

  return (
    <div>
      {audioDialog}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this workout?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              The workout and your progress in it will be removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11 text-base">Keep the workout</AlertDialogCancel>
            <AlertDialogAction className="min-h-11 bg-destructive text-base text-destructive-foreground hover:bg-destructive/90" onClick={handleDelete}>
              Yes, delete it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Header */}
      <div className="mb-3 flex items-center gap-2">
        <button type="button" onClick={() => navigate("/")} aria-label="Go back to Home" className={iconButton}>
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 ref={titleRef} tabIndex={-1} className="scroll-mt-24 font-heading text-xl font-bold leading-tight text-foreground focus:outline-none">
            {title}
          </h1>
          {details ? <p className="text-base text-muted-foreground">{details}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => { if (!tappedTwice("audio")) { if (audio.audioMode) turnAudioOff(null); else setShowAudioSetup(true); } }}
          aria-label={audio.audioMode ? "Turn off audio coaching" : "Turn on audio coaching"}
          aria-pressed={audio.audioMode}
          className={`${iconButton} ${audio.audioMode ? "bg-primary text-primary-foreground hover:bg-primary/90" : ""}`}
        >
          {audio.audioMode ? <Volume2 className="h-6 w-6" aria-hidden="true" /> : <VolumeX className="h-6 w-6" aria-hidden="true" />}
        </button>
        <button type="button" onClick={handleArchive} disabled={!!busyAction} aria-label="Move this workout to your archive" className={iconButton}>
          {busyAction === "archive" ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> : <Archive className="h-6 w-6" aria-hidden="true" />}
        </button>
        <button type="button" onClick={() => setConfirmDelete(true)} disabled={!!busyAction} aria-label="Delete this workout" className={iconButton}>
          {busyAction === "delete" ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> : <Trash2 className="h-6 w-6" aria-hidden="true" />}
        </button>
      </div>

      {actionError ? (
        <WorkoutNotice
          className="mb-3"
          message={actionError.message}
          actionLabel="Try again"
          onAction={actionError.kind === "delete" ? handleDelete : handleArchive}
          busy={!!busyAction}
          secondaryLabel="Close this message"
          onSecondary={() => setActionError(null)}
        />
      ) : null}

      {infoNotice ? (
        <WorkoutNotice className="mb-3" tone="info" message={infoNotice} secondaryLabel="Close this message" onSecondary={() => setInfoNotice(null)} />
      ) : null}

      <Link
        to="/coach"
        className="mb-4 flex min-h-11 w-full items-center justify-center rounded-xl bg-primary/10 px-3 py-2 text-center text-base font-medium text-primary hover:bg-primary/15"
      >
        Too hard or too easy? Tell your Coach. It adjusts your future workouts.
      </Link>

      {audio.audioMode ? (
        <CoachControls
          audio={audio}
          onToggleVoice={toggleVoice}
          onHelp={() => audio.speak([commandsHelpLines({ canInterrupt: audio.canInterruptByVoice })])}
          onTurnOff={() => turnAudioOff(null)}
          onRetryAudio={() => repeatCurrent(null)}
        />
      ) : null}

      {/* Stays in view while scrolling: the coach's words as text, and the "time is up" signal. */}
      {(audio.audioMode || timeUp) ? (
        <div className="sticky top-16 z-30 mb-4 space-y-2">
          {timeUp ? (
            <div role="alert" className="flex items-center gap-3 rounded-xl border-4 border-foreground bg-foreground p-4 text-background shadow-md">
              <BellRing className="h-8 w-8 shrink-0" aria-hidden="true" />
              <p className="min-w-0 flex-1">
                <span className="block text-2xl font-bold">{timeUp.text}</span>
                {timeUp.hint ? <span className="mt-1 block text-base font-medium">{timeUp.hint}</span> : null}
              </p>
              <button
                type="button"
                onClick={() => setTimeUp(null)}
                className="min-h-11 rounded-lg border-2 border-background px-4 text-base font-semibold"
              >
                OK
              </button>
            </div>
          ) : null}
          {audio.audioMode ? (
            <CoachCaption
              audio={audio}
              lastCommand={lastCommand}
              onStop={audio.stopAudio}
              onRepeat={() => repeatCurrent(null)}
              onUndo={() => undoLast("")}
            />
          ) : null}
        </div>
      ) : null}

      {description ? <p className="mb-4 rounded-xl bg-muted/50 p-4 text-base text-foreground">{description}</p> : null}

      {/* Workout clock and progress */}
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Timer className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium text-muted-foreground">{paused ? "Workout paused" : "Workout time"}</p>
            <p role="timer" aria-live="off" aria-label={`Workout time ${formatDuration(elapsedSeconds)}`} className="text-2xl font-bold tabular-nums text-foreground">
              {clockTime(elapsedSeconds)}
            </p>
          </div>
        </div>
        <div className="min-w-[8rem] flex-1">
          <p className="mb-1 text-base font-semibold text-foreground">
            {doneCount} of {total} done{skippedCount > 0 ? `, ${skippedCount} skipped` : ""}
          </p>
          <div className="h-3 rounded-full bg-muted" aria-hidden="true">
            <div className="h-3 rounded-full bg-primary" style={{ width: `${total ? (doneCount / total) * 100 : 0}%` }} />
          </div>
        </div>
        <Button
          type="button"
          variant={paused ? "default" : "outline"}
          aria-pressed={paused}
          className="min-h-11 h-auto whitespace-normal px-4 py-2 text-base"
          onClick={() => {
            if (tappedTwice("pause")) return;
            if (paused) { resumeWorkout(); announce("Workout running again."); }
            else { pauseWorkout(); announce("Workout paused."); }
          }}
        >
          {paused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
          {paused ? "Resume workout" : "Pause workout"}
        </Button>
      </div>

      {/* Warm-up */}
      {(warmup || current === null) ? (
        <div className={`mb-4 rounded-xl border-2 p-4 ${current === null ? "border-primary bg-primary/5" : "border-border bg-card"}`}>
          {warmup ? (
            <>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                <Sunrise className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
                Warm-up{warmup.name ? `: ${shownName(warmup.name)}` : ""}
              </h2>
              {warmup.duration_minutes ? <p className="mt-1 text-base font-medium text-foreground">About {formatDuration(warmup.duration_minutes * 60)}</p> : null}
              {warmup.instructions ? <p className="mt-1 whitespace-pre-line text-base leading-relaxed text-foreground">{warmup.instructions}</p> : null}
            </>
          ) : null}
          {current === null && total > 0 ? (
            <Button type="button" className={`min-h-14 h-auto w-full whitespace-normal py-3 text-lg ${warmup ? "mt-3" : ""}`} onClick={() => startFirst(null)}>
              <Play className="h-5 w-5" aria-hidden="true" />
              Start first exercise
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Exercises */}
      <div className="space-y-3">
        {exercises.map((ex, idx) => {
          const isCurrent = current === idx;
          return (
            <ExerciseCard
              key={idx}
              exercise={ex}
              index={idx}
              total={total}
              status={statuses[idx] || null}
              isCurrent={isCurrent}
              expanded={isCurrent && !collapsed}
              headingRef={(el) => { headingRefs.current[idx] = el; }}
              cardRef={(el) => { cardRefs.current[idx] = el; }}
              scrollClass={scrollClass}
              onHeaderTap={() => handleHeaderTap(idx)}
              picture={pictures.pictures[exercisePictureKey(ex.name)]}
              onShowPicture={() => pictures.generate(ex)}
              onPictureBroken={() => pictures.markBroken(ex)}
              timer={timer.timer && timer.timer.key === idx ? timer.timer : null}
              onTimerStart={() => { if (!tappedTwice("timer")) startTimer(idx, null); }}
              onTimerPause={() => { if (!tappedTwice("timer")) pauseTimer(null); }}
              onTimerResume={() => { if (!tappedTwice("timer")) resumeTimer(null); }}
              audioOn={audio.audioMode}
              onRepeat={() => repeatCurrent(null)}
              onBack={() => goBack(null)}
              onSkip={() => markAndAdvance(idx, "skipped", null)}
              onDone={() => markAndAdvance(idx, "done", null)}
              onCannot={ex.exercise_id && !ex.from_therapist ? () => cannotDo(idx) : undefined}
            />
          );
        })}
      </div>

      {/* Cool-down and the end of the workout */}
      {(cooldown || current === "end") ? (
        <div className={`mt-4 rounded-xl border-2 p-4 ${scrollClass} ${current === "end" ? "border-primary bg-primary/5" : "border-border bg-card"}`}>
          <h2 ref={endHeadingRef} tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold text-foreground focus:outline-none">
            <Flag className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
            {cooldown ? `Cool-down${cooldown.name ? `: ${shownName(cooldown.name)}` : ""}` : "All exercises are finished"}
          </h2>
          {cooldown && cooldown.duration_minutes ? <p className="mt-1 text-base font-medium text-foreground">About {formatDuration(cooldown.duration_minutes * 60)}</p> : null}
          {cooldown && cooldown.instructions ? <p className="mt-1 whitespace-pre-line text-base leading-relaxed text-foreground">{cooldown.instructions}</p> : null}
          {current === "end" ? (
            <p className="mt-2 text-base font-medium text-foreground">When you are ready, tap Complete workout below to save it.</p>
          ) : null}
          {current === "end" && total > 0 ? (
            <Button type="button" variant="outline" className="mt-3 min-h-11 h-auto w-full whitespace-normal py-2 text-base" onClick={() => goBack(null)}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              Back to the last exercise
            </Button>
          ) : null}
        </div>
      ) : null}

      <WorkoutFinishBar
        canFinish={canFinish}
        finishing={finishing}
        error={finishError}
        doneCount={doneCount}
        skippedCount={skippedCount}
        total={total}
        onFinish={() => handleFinish(null)}
      />
    </div>
  );
}
