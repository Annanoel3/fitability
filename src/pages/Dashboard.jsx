import React, { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import CheckInCard from "@/components/dashboard/CheckInCard";
import StreakCard from "@/components/dashboard/StreakCard";
import EmergencyBanner from "@/components/dashboard/EmergencyBanner";
import { Sparkles, Loader2, TrendingUp, BookOpen, AlertTriangle, Stethoscope } from "lucide-react";
import WorkoutPickerModal from "@/components/dashboard/WorkoutPickerModal";
import StaleWorkoutCard from "@/components/dashboard/StaleWorkoutCard.jsx";
import TodayWorkoutCard from "@/components/dashboard/TodayWorkoutCard";
import ArchivedWorkouts from "@/components/dashboard/ArchivedWorkouts";
import PtPlansCard from "@/components/dashboard/PtPlansCard";
import { ptTodayWorkout } from "@/lib/ptPlan";
import { lostParts } from "@/lib/sidePlan";
import { todayLocal } from "@/components/shared/dates";
import { useAuth } from "@/lib/AuthContext";
import { SaveProgressNudge } from "@/components/account/SaveProgressPrompt";
import { announce } from "@/components/shared/announce";
import { buildContext, selectPools, buildWithoutAi, buildAiRequest, buildFromAiAnswer } from "@/lib/workoutBuilder";
import { placesFor } from "@/lib/workoutPlace";
import { firstWorkoutPrefs, clearTourSkipsWorkout } from "@/components/onboarding/firstWorkout";

// Workouts are put together in src/lib/workoutBuilder.js. Only exercises from the checked
// library are used; the AI chooses among them and sets the amounts.

const AI_WAIT_MS = 45000;

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

async function loadLibrary() {
  const first = await base44.entities.Exercise.list("name", 500, 0);
  if (!Array.isArray(first) || first.length < 500) return first || [];
  const second = await base44.entities.Exercise.list("name", 500, 500).catch(() => []);
  return [...first, ...(Array.isArray(second) ? second : [])];
}

// "Welcome back" reads wrong on the day someone first sets the app up.
function isFirstDay(profile) {
  // created_date comes back in UTC without a zone mark; read without one it is taken as local time,
  // which pushed evening sign-ups (US time) into "tomorrow" and showed "Welcome back" on day one.
  const raw = String(profile?.created_date || "");
  const made = raw ? new Date(/(?:Z|[+-]\d{2}:?\d{2})$/.test(raw) ? raw : `${raw}Z`) : null;
  if (!made || Number.isNaN(made.getTime())) return false;
  return Date.now() - made.getTime() < 20 * 60 * 60 * 1000 && made.toDateString() === new Date().toDateString();
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // The check-in from the end of setup, which asks Home to build the first workout. Read once.
  const firstWorkoutRef = useRef(location.state?.firstWorkout || null);
  const [profile, setProfile] = useState(null);
  const [workouts, setWorkouts] = useState([]);
  const [todayCheckin, setTodayCheckin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [emergency, setEmergency] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState("");
  const [startingPt, setStartingPt] = useState(""); // the id of the PT plan being opened
  const [lastRequest, setLastRequest] = useState(null);
  const [showWorkoutPicker, setShowWorkoutPicker] = useState(false);
  const [savingClearance, setSavingClearance] = useState(false);
  const [clearanceError, setClearanceError] = useState("");
  const [tourStep, setTourStep] = useState(window.fitabilityTourStep || null);
  const pageVisibleRef = useRef(true);
  const mountedRef = useRef(true);
  const generatingRef = useRef(false);

  const loadData = useCallback(async () => {
    setLoadError("");
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const profiles = await base44.entities.UserProfile.filter({});
      if (!mountedRef.current) return;
      if (profiles.length === 0 || !profiles[0].onboarding_completed) {
        navigate("/onboarding");
        return;
      }
      const prof = profiles[0];
      setProfile(prof);

      const [allWorkouts, todayLogs] = await Promise.all([
        base44.entities.WorkoutPlan.filter({ archived: false }, "-date", 30),
        base44.entities.PainLog.filter({ date: todayLocal() }),
      ]);
      if (!mountedRef.current) return;
      setWorkouts(allWorkouts);
      if (todayLogs.length > 0) {
        setTodayCheckin(todayLogs[0]);
        if (todayLogs[0].mood === "Severe pain") setEmergency(true);
      }
      setLoading(false);

      base44.entities.UserProfile.update(prof.id, {
        last_activity_date: new Date().toISOString(),
        timezone: tz,
      }).catch(() => {});
    } catch {
      if (!mountedRef.current) return;
      setLoading(false);
      setLoadError("Your home screen could not load. Check your internet connection and try again.");
    }
  }, [navigate]);

  useEffect(() => {
    mountedRef.current = true;
    loadData();
    const tourHandler = (e) => {
      const newStep = e.detail?.tourStep || null;
      setTourStep(newStep);
      window.fitabilityTourStep = newStep;
    };
    const refreshWorkouts = () => {
      base44.entities.WorkoutPlan.filter({ archived: false }, "-date", 30)
        .then((list) => { if (mountedRef.current) setWorkouts(list); })
        .catch(() => {});
    };
    const handleVisibilityChange = () => { pageVisibleRef.current = !document.hidden; };
    window.addEventListener("fitability-tour-step-change", tourHandler);
    window.addEventListener("fitability-workouts-changed", refreshWorkouts);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    pageVisibleRef.current = !document.hidden;
    localStorage.removeItem("fitability_generating");
    return () => {
      mountedRef.current = false;
      window.removeEventListener("fitability-tour-step-change", tourHandler);
      window.removeEventListener("fitability-workouts-changed", refreshWorkouts);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loadData]);

  // A person who said a doctor told them not to exercise, or who gets chest pain, fainting or
  // severe breathlessness with activity, is not given workouts until they confirm their doctor
  // has said they can exercise.
  const needsDoctorFirst = !!profile && profile.needs_clearance === true && !profile.clearance_ack_date;

  const confirmClearance = async () => {
    if (savingClearance || !profile) return;
    setSavingClearance(true);
    setClearanceError("");
    try {
      const today = todayLocal();
      await base44.entities.UserProfile.update(profile.id, { clearance_ack_date: today });
      setProfile((prev) => ({ ...prev, clearance_ack_date: today }));
      announce("Thank you. You can choose a workout now.");
    } catch {
      setClearanceError("That could not be saved. Check your internet connection and try again.");
    } finally {
      setSavingClearance(false);
    }
  };

  const handleCheckIn = (checkin) => {
    setTodayCheckin(checkin);
    if (checkin.mood === "Severe pain") {
      setEmergency(true);
    } else if (!needsDoctorFirst) {
      setShowWorkoutPicker(true);
    }
  };

  const handleWorkoutPickerConfirm = (preferences) => {
    setShowWorkoutPicker(false);
    if (tourStep === "workout" || tourStep === "workout_picking") {
      window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "workout_generated" }));
    }
    handleGenerateWorkout(todayCheckin, preferences);
  };

  const handleGenerateWorkout = async (checkin, preferences = {}, opts = {}) => {
    if (generatingRef.current || !profile) return;
    if (needsDoctorFirst) return;
    const isFirst = opts.first === true;
    generatingRef.current = true;
    setGenerating(true);
    setGenerateError("");
    setLastRequest({ checkin, preferences });
    announce("Building your workout.");
    const startedDuringTour = !!window.fitabilityTourStep && window.fitabilityTourStep !== "done";
    const today = todayLocal();

    try {
      // What the person did recently and what they hid, so the session has some variety.
      const [recentWorkouts, deletedRecs, library] = await Promise.all([
        base44.entities.WorkoutPlan.filter({ completed: true }, "-date", 5).catch(() => []),
        base44.entities.DeletedExercise.filter({}).catch(() => []),
        loadLibrary(),
      ]);
      const recentNames = [];
      recentWorkouts.forEach((w) => {
        try {
          const data = JSON.parse(w.workout_data || "{}");
          (Array.isArray(data.exercises) ? data.exercises : []).forEach((ex) => { if (ex?.name) recentNames.push(ex.name); });
        } catch { /* an unreadable old workout is skipped */ }
      });
      const hiddenIds = new Set(deletedRecs.map((d) => d.exercise_id).filter(Boolean));

      const ctx = buildContext(profile, { hiddenIds });
      const pools = selectPools(library, ctx, preferences, checkin || todayCheckin, recentNames, profile.goals || []);
      if (pools.main.length === 0) {
        throw Object.assign(new Error("nothing fits"), { plain: "No exercises fit your profile and equipment for that choice. Try a different type of workout, or add equipment in Settings." });
      }

      // Ask the AI to choose among the checked exercises. If that fails for any reason,
      // the same list is used without it.
      let workout = null;
      try {
        const request = buildAiRequest(profile, pools, ctx, preferences, checkin || todayCheckin);
        const res = await withTimeout(
          base44.functions.invoke("openaiChat", { prompt: request.prompt, response_json_schema: request.response_json_schema }),
          AI_WAIT_MS,
        );
        workout = buildFromAiAnswer(res?.data, request.offered, pools, ctx, preferences);
      } catch {
        workout = null;
      }
      if (!workout) workout = buildWithoutAi(pools, ctx, preferences);
      if (!workout || workout.exercises.length === 0) {
        throw Object.assign(new Error("nothing fits"), { plain: "No exercises fit your profile and equipment for that choice. Try a different type of workout, or add equipment in Settings." });
      }

      const created = await base44.entities.WorkoutPlan.create({
        title: workout.title,
        description: workout.description,
        plan_type: "Daily",
        date: today,
        total_duration_minutes: workout.total_duration_minutes,
        difficulty_level: workout.difficulty_level,
        safety_validated: true,
        safety_notes: workout.safety_review,
        pre_checkin_mood: (checkin || todayCheckin)?.mood,
        pre_checkin_energy: (checkin || todayCheckin)?.energy,
        exercises_total: workout.exercises.length,
        workout_data: JSON.stringify(workout),
      });

      if (!mountedRef.current) return;
      const updated = await base44.entities.WorkoutPlan.filter({ archived: false }, "-date", 30).catch(() => null);
      if (mountedRef.current && updated) setWorkouts(updated);
      announce("Your workout is ready.");
      // The first workout starts while the tour may be opening, so it checks for a running tour
      // when it is ready: with the tour on screen it waits on Home; otherwise it opens.
      const tourRunningNow = !!window.fitabilityTourStep && window.fitabilityTourStep !== "done";
      if (mountedRef.current && pageVisibleRef.current && !startedDuringTour && !(isFirst && tourRunningNow)) {
        navigate("/workout", { state: { workout: { ...created, workout_data: JSON.stringify(workout) } } });
      }
    } catch (e) {
      // No first workout: the tour keeps its own "Make a workout" stop.
      if (isFirst) clearTourSkipsWorkout(profile.id);
      if (mountedRef.current) {
        setGenerateError(e?.plain || "Your workout could not be made. Check your internet connection and try again.");
      }
    } finally {
      generatingRef.current = false;
      localStorage.removeItem("fitability_generating");
      if (mountedRef.current) setGenerating(false);
    }
  };

  // "Start my PT plan": today's workout is made from the saved plan, exactly as the therapist
  // gave it, and opened. One that was already made today and is not finished is opened again.
  const startPtPlan = async (plan) => {
    if (startingPt) return;
    setStartingPt(plan.id);
    setGenerateError("");
    try {
      const today = todayLocal();
      let w = workouts.find((x) => x.saved_workout_id === plan.id && x.date === today && !x.completed && !x.archived);
      if (!w) {
        w = await base44.entities.WorkoutPlan.create(ptTodayWorkout(plan, today));
        if (mountedRef.current) setWorkouts((prev) => [w, ...prev]);
      }
      if (mountedRef.current) navigate("/workout", { state: { workout: w } });
    } catch {
      if (mountedRef.current) setGenerateError("Your PT plan could not be opened. Check your internet connection and try again.");
    } finally {
      if (mountedRef.current) setStartingPt("");
    }
  };

  // The end of setup sent today's check-in: build the first workout from it, once.
  useEffect(() => {
    const req = firstWorkoutRef.current;
    if (!req || loading || !profile) return;
    firstWorkoutRef.current = null;
    // Clear it from the page's history, so a reload or Back never builds it again.
    navigate(location.pathname, { replace: true, state: null });
    setTodayCheckin((prev) => prev || req);
    if (req.mood === "Severe pain") { setEmergency(true); return; }
    if (needsDoctorFirst) { clearTourSkipsWorkout(profile.id); return; }
    if (workouts.some((w) => w.date === todayLocal())) return;
    handleGenerateWorkout(req, firstWorkoutPrefs(profile), { first: true });
  }, [loading, profile]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]" role="status" aria-live="polite">
        <Loader2 className="w-8 h-8 animate-spin text-primary" aria-hidden="true" />
        <span className="sr-only">Loading your home screen</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-md mx-auto mt-12 bg-card rounded-2xl border border-border p-6 text-center space-y-4" role="alert">
        <AlertTriangle className="w-8 h-8 mx-auto text-destructive dark:text-red-300" aria-hidden="true" />
        <p className="text-base text-foreground">{loadError}</p>
        <Button className="w-full h-12" onClick={() => { setLoading(true); loadData(); }}>Try again</Button>
      </div>
    );
  }

  const today = todayLocal();
  const todayWorkouts = workouts.filter((w) => w.date === today);
  const hasTodaysWorkout = todayWorkouts.length > 0;
  const staleWorkouts = workouts.filter((w) => w.date < today);
  const openPicker = () => {
    if (tourStep === "workout" || tourStep === "workout_picking") {
      window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "workout_button_clicked" }));
      window.dispatchEvent(new CustomEvent("fitability-tour-step-change", { detail: { tourStep: "workout_picking" } }));
      window.fitabilityTourStep = "workout_picking";
    }
    setShowWorkoutPicker(true);
  };

  return (
    <div className="space-y-6">
      {showWorkoutPicker && (
        <WorkoutPickerModal
          places={profile ? placesFor(buildContext(profile)) : []}
          onConfirm={handleWorkoutPickerConfirm}
          onClose={() => setShowWorkoutPicker(false)}
        />
      )}

      <div>
        <h1 className="text-2xl md:text-3xl font-heading font-bold text-foreground">
          {isFirstDay(profile) ? "Welcome" : "Welcome back"}{profile?.display_name ? ", " + profile.display_name : ""}
        </h1>
        <p className="text-muted-foreground mt-1">
          {hasTodaysWorkout ? "Your workout is ready." : "Check in, then choose today's workout."}
        </p>
      </div>

      <SaveProgressNudge user={user} />

      {emergency && <EmergencyBanner onDismiss={() => setEmergency(false)} />}

      {needsDoctorFirst && (
        <section className="bg-card rounded-2xl border-2 border-primary p-5 space-y-3" aria-labelledby="doctor-first-title">
          <div className="flex items-start gap-3">
            <Stethoscope className="w-6 h-6 text-primary flex-shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-2">
              <h2 id="doctor-first-title" className="font-heading font-bold text-lg text-foreground">Talk to your doctor before you start</h2>
              <p className="text-base text-foreground">
                You told us a doctor has advised you not to exercise, or that you get chest pain, fainting or severe breathlessness with activity.
                Please ask your doctor what kind of exercise is safe for you. Workouts open here once your doctor says you can exercise.
              </p>
              <p className="text-sm text-muted-foreground">You can change this answer any time in Settings, under Update Health Info.</p>
            </div>
          </div>
          {clearanceError && <p className="text-sm text-destructive dark:text-red-300" role="alert">{clearanceError}</p>}
          <Button className="w-full h-12" onClick={confirmClearance} disabled={savingClearance}>
            {savingClearance ? "Saving…" : "My doctor says I can exercise"}
          </Button>
        </section>
      )}

      {generating && (
        <div className="bg-card rounded-2xl border border-border p-8 text-center space-y-4" role="status" aria-live="polite">
          <div className="w-16 h-16 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
            <Sparkles className="w-8 h-8 text-primary" aria-hidden="true" />
          </div>
          <h2 className="font-heading font-bold text-lg">Building your workout…</h2>
          <p className="text-sm text-muted-foreground">
            Choosing exercises that fit your profile, your equipment and how you feel today. This can take up to a minute.
          </p>
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" aria-hidden="true" />
        </div>
      )}

      {!generating && generateError && (
        <div className="bg-card rounded-2xl border-2 border-destructive p-5 space-y-3" role="alert">
          <p className="text-base text-foreground">{generateError}</p>
          <div className="flex flex-col sm:flex-row gap-2">
            {lastRequest && (
              <Button className="h-12 flex-1" onClick={() => handleGenerateWorkout(lastRequest.checkin, lastRequest.preferences)}>Try again</Button>
            )}
            <Button variant="outline" className="h-12 flex-1" onClick={() => { setGenerateError(""); setShowWorkoutPicker(true); }}>Choose something else</Button>
          </div>
        </div>
      )}

      {!generating && staleWorkouts.map((sw) => (
        <StaleWorkoutCard
          key={sw.id}
          workout={sw}
          onDone={() => setWorkouts((prev) => prev.filter((pw) => pw.id !== sw.id))}
        />
      ))}

      {!generating && !emergency && (
        <>
          {!todayCheckin && !hasTodaysWorkout && (
            <CheckInCard
              onCheckInComplete={handleCheckIn}
              tourActive={tourStep === "workout"}
              onTourWorkoutClick={openPicker}
            />
          )}

          {todayWorkouts.map((w) => (
            <TodayWorkoutCard
              key={w.id}
              workout={w}
              onArchived={() => setWorkouts((prev) => prev.filter((pw) => pw.id !== w.id))}
              onDeleted={() => setWorkouts((prev) => prev.filter((pw) => pw.id !== w.id))}
            />
          ))}

          {(hasTodaysWorkout || todayCheckin) && !needsDoctorFirst && (
            <Button
              data-tour-start-workout={tourStep === "workout" ? "true" : undefined}
              onClick={openPicker}
              variant={tourStep === "workout" ? "default" : "outline"}
              className="w-full h-12"
            >
              <Sparkles className="w-4 h-4 mr-2" aria-hidden="true" /> Make a workout
            </Button>
          )}
          {!hasTodaysWorkout && !todayCheckin && tourStep !== "workout" && (
            <p className="text-center text-sm text-muted-foreground">Finish the check-in above to choose today's workout.</p>
          )}
        </>
      )}

      {!generating && !emergency && (
        <PtPlansCard inTherapy={profile?.in_pt === true} lostMovement={lostParts(profile).length > 0} onStart={startPtPlan} starting={startingPt} />
      )}

      <ArchivedWorkouts />

      <StreakCard workouts={workouts} />

      <div className="grid grid-cols-2 gap-3 simplified-hide">
        <Link to="/exercises" className="bg-card rounded-2xl border border-border p-5 hover:border-primary transition-colors">
          <BookOpen className="w-6 h-6 text-primary mb-2" aria-hidden="true" />
          <div className="font-semibold text-sm">Exercise Library</div>
          <div className="text-xs text-muted-foreground mt-1">See the exercises that fit you</div>
        </Link>
        <Link to="/progress" className="bg-card rounded-2xl border border-border p-5 hover:border-primary transition-colors">
          <TrendingUp className="w-6 h-6 text-primary mb-2" aria-hidden="true" />
          <div className="font-semibold text-sm">Track Progress</div>
          <div className="text-xs text-muted-foreground mt-1">See how you are doing</div>
        </Link>
      </div>
    </div>
  );
}
