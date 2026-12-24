import React, { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, TrendingUp, Dumbbell, Calendar, Activity, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import TapIndicator from "@/components/onboarding/TapIndicator";
import { scrollBehavior } from "@/lib/motion";
import DemoNote from "@/components/onboarding/DemoNote";
import NumberStepper from "@/components/shared/NumberStepper";
import ProgressCharts from "@/components/shared/ProgressCharts";
import { announce } from "@/components/shared/announce";
import { daysAgoLocal, formatDay, todayLocal, workoutDay } from "@/components/shared/dates";

const MOODS = [
  { emoji: "😞", label: "Very low" },
  { emoji: "😕", label: "Low" },
  { emoji: "😐", label: "Okay" },
  { emoji: "🙂", label: "Good" },
  { emoji: "😄", label: "Great" },
];

// Where a daily check-in's energy word sits on the 0 to 10 scale used by the chart.
const ENERGY_SCORE = { High: 9, Medium: 6, Low: 3, Exhausted: 1 };

const isNumber = (n) => typeof n === "number" && !Number.isNaN(n);
const average = (list) => (list.length ? Math.round((list.reduce((s, n) => s + n, 0) / list.length) * 10) / 10 : null);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const oldestFirst = (a, b) => String(a.created_date || a.date || "").localeCompare(String(b.created_date || b.date || ""));

export default function ProgressPage() {
  const [painLogs, setPainLogs] = useState([]);
  const [workouts, setWorkouts] = useState([]);
  const [progressLogs, setProgressLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showLogForm, setShowLogForm] = useState(false);
  const [logData, setLogData] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [tourStep, setTourStep] = useState(null);
  const [demoCaption, setDemoCaption] = useState("");
  const [demoPressing, setDemoPressing] = useState(false);
  const [tapTarget, setTapTarget] = useState(null);
  const demoTimersRef = useRef([]);
  const skipDemoRef = useRef(null);
  const isTourProgressLog = tourStep === "progress_log";

  // Refs for each element the demo "taps" during the tour
  const demoRefs = {
    activityYes: useRef(null),
    energy: useRef(null),
    pain: useRef(null),
    mood: useRef(null),
    save: useRef(null),
  };

  // Loads everything the page shows. Answers true when it worked.
  const loadData = useCallback(async () => {
    setLoadError(false);
    try {
      const [pain, work, prog] = await Promise.all([
        base44.entities.PainLog.filter({}, "-date", 200),
        // Every finished workout, archived ones too: archiving must not remove credit.
        base44.entities.WorkoutPlan.filter({ completed: true }, "-date", 500),
        base44.entities.ProgressLog.filter({}, "-date", 200),
      ]);
      setPainLogs(pain);
      setWorkouts(work);
      setProgressLogs(prog);
      return true;
    } catch {
      setLoadError(true);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handleTourChange = (e) => {
      setTourStep(e.detail.tourStep);
      if (e.detail.tourStep === "progress_log") {
        setShowLogForm(false);
      }
    };
    window.addEventListener("fitability-tour-step-change", handleTourChange);
    if (window.fitabilityTourStep) setTourStep(window.fitabilityTourStep);
    return () => window.removeEventListener("fitability-tour-step-change", handleTourChange);
  }, []);

  // Demo auto-fill when log form opens during the tour
  useEffect(() => {
    if (!showLogForm || tourStep !== "progress_log") return;
    demoTimersRef.current.forEach(clearTimeout);
    // The tour hides its bar while this form fills itself in, so nothing covers it.
    window.dispatchEvent(new CustomEvent("fitability-tour-demo", { detail: true }));
    setDemoCaption("This is how you log a day.");

    // About two and a half seconds for each answer, and the strip at the top names each step,
    // so the wait reads as a demo and not as the app being stuck (owner's worry, Dec 24 2026).
    // The form is part of the page, so the page itself scrolls to each answer as it is filled in.
    const flashTap = (key, at) => setTimeout(() => {
      setTapTarget(key);
      const el = demoRefs[key]?.current;
      if (el) el.scrollIntoView({ block: "center", behavior: scrollBehavior() });
      setTimeout(() => setTapTarget(null), 1500);
    }, at);
    const say = (text, at) => setTimeout(() => setDemoCaption(text), at);

    const c1 = say("Step 1 of 5: did you do any activity today?", 1500);
    const tap1 = flashTap("activityYes", 2000);
    const t1 = setTimeout(() => setLogData(p => ({ ...p, activity_pct: 100 })), 2500);
    const c2 = say("Step 2 of 5: your energy level.", 4000);
    const tap2 = flashTap("energy", 4500);
    const t2 = setTimeout(() => setLogData(p => ({ ...p, energy_level: 7 })), 5000);
    const c3 = say("Step 3 of 5: your pain level.", 6500);
    const tap3 = flashTap("pain", 7000);
    const t3 = setTimeout(() => setLogData(p => ({ ...p, overall_pain: 2 })), 7500);
    const c4 = say("Step 4 of 5: your mood.", 9000);
    const tap4 = flashTap("mood", 9500);
    const t4 = setTimeout(() => setLogData(p => ({ ...p, mood_score: 4 })), 10000);
    const c5 = say("Step 5 of 5: tapping Save.", 11500);
    const tap5 = flashTap("save", 12000);
    const t5 = setTimeout(() => setDemoPressing(true), 12500);
    const finish = () => {
      demoTimersRef.current.forEach(clearTimeout);
      setDemoPressing(false);
      setDemoCaption("");
      setTapTarget(null);
      setShowLogForm(false);
      setLogData({});
      window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "progress_logged" }));
    };
    const t6 = setTimeout(finish, 15000);
    skipDemoRef.current = finish;
    demoTimersRef.current = [t1, t2, t3, t4, t5, t6, tap1, tap2, tap3, tap4, tap5, c1, c2, c3, c4, c5];
    return () => { demoTimersRef.current.forEach(clearTimeout); skipDemoRef.current = null; };
  }, [showLogForm, tourStep]);

  const openOrCloseForm = () => {
    setSaveError("");
    setSavedNote("");
    setShowLogForm(v => !v);
  };

  const saveProgress = async () => {
    if (saving) return;
    const notes = (logData.notes || "").trim();
    const hasAnswer = isNumber(logData.activity_pct) || isNumber(logData.energy_level)
      || isNumber(logData.overall_pain) || isNumber(logData.mood_score) || notes.length > 0;
    if (!hasAnswer) {
      setSaveError("Nothing to save yet. Answer at least one question, then tap Save.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const entry = { ...logData, date: todayLocal() }; // local day, never the UTC day
      if (notes) entry.notes = notes; else delete entry.notes;
      await base44.entities.ProgressLog.create(entry);
    } catch {
      setSaving(false);
      setSaveError("Your progress was not saved. Check your connection, then tap Save again. Your answers are still here.");
      return;
    }
    setShowLogForm(false);
    setLogData({});
    setSaving(false);
    setSavedNote("Your progress for today was saved.");
    announce("Your progress for today was saved.");
    await loadData();

    // Advance tour after saving
    if (tourStep === "progress_log") {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("fitability-tour-action", { detail: "progress_logged" }));
      }, 500);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 min-h-[60vh]" role="status">
        <Loader2 className="w-8 h-8 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Loading your progress…</p>
      </div>
    );
  }

  // ── Numbers ─────────────────────────────────────────────────────────────
  const finished = workouts.filter(w => w.completed);
  const totalMinutes = finished.reduce((sum, w) => sum + (Number(w.total_duration_minutes) || 0), 0);
  const loggedDays = new Set(
    [...painLogs, ...progressLogs].map(l => String(l.date || "").slice(0, 10)).filter(Boolean)
  ).size;

  // Last 7 local days, oldest first. A workout counts for the day it was finished.
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const day = daysAgoLocal(i);
    const dayWorkouts = finished.filter(w => workoutDay(w) === day);
    last7.push({
      day,
      label: formatDay(day, { weekday: "short" }),
      fullLabel: i === 0 ? `Today, ${formatDay(day, { month: "short", day: "numeric" })}` : formatDay(day),
      count: dayWorkouts.length,
      minutes: dayWorkouts.reduce((s, w) => s + (Number(w.total_duration_minutes) || 0), 0),
    });
  }
  const weekCount = last7.reduce((s, d) => s + d.count, 0);
  const weekMinutes = last7.reduce((s, d) => s + d.minutes, 0);
  const topMinutes = Math.max(...last7.map(d => d.minutes));
  const topDays = last7.filter(d => d.minutes === topMinutes && topMinutes > 0);
  // Only name a "most active day" when one day clearly had the most minutes.
  const bestDay = topDays.length === 1 ? topDays[0] : null;
  const activitySummary = weekCount === 0
    ? "You have not finished a workout in the last 7 days. Finish one and it will show here."
    : `In the last 7 days you finished ${plural(weekCount, "workout", "workouts")}, about ${plural(weekMinutes, "minute", "minutes")} in total.`
      + (bestDay && weekCount > 1 ? ` Your most active day was ${bestDay.fullLabel.replace(/^Today, .*/, "today")}, with ${plural(bestDay.minutes, "minute", "minutes")}.` : "")
      + " Minutes use each workout's planned length.";

  // Pain and energy per local day. Daily check-ins first, then progress logs,
  // so a number the person typed in a progress log wins for that day.
  const byDay = new Map();
  const put = (day, key, value) => {
    if (!day || !isNumber(value)) return;
    const row = byDay.get(day) || { day };
    row[key] = value;
    byDay.set(day, row);
  };
  [...painLogs].sort(oldestFirst).forEach(l => {
    const day = String(l.date || "").slice(0, 10);
    put(day, "pain", l.overall_pain);
    put(day, "energy", ENERGY_SCORE[l.energy]);
  });
  [...progressLogs].sort(oldestFirst).forEach(l => {
    const day = String(l.date || "").slice(0, 10);
    put(day, "pain", l.overall_pain);
    put(day, "energy", l.energy_level);
  });
  const trend = [...byDay.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-14)
    .map(r => ({ ...r, label: formatDay(r.day, { month: "short", day: "numeric" }), fullLabel: formatDay(r.day) }));
  const avgPain = average(trend.map(r => r.pain).filter(isNumber));
  const avgEnergy = average(trend.map(r => r.energy).filter(isNumber));
  const latest = trend[trend.length - 1];
  const describe = (value, word) => (isNumber(value) ? `${word} ${value} out of 10` : `${word} not logged`);
  const trendSummary = trend.length === 0
    ? "No pain or energy logged yet. Tap Log Progress, or do your daily check-in on Home, and it will show here."
    : `Over your last ${plural(trend.length, "logged day", "logged days")}, `
      + [
        avgPain !== null ? `your pain averaged ${avgPain} out of 10` : null,
        avgEnergy !== null ? `your energy averaged ${avgEnergy} out of 10` : null,
      ].filter(Boolean).join(" and ")
      + `. Your latest log, ${latest.fullLabel}: ${describe(latest.pain, "pain")}, ${describe(latest.energy, "energy")}.`;

  const summaryTiles = [
    { icon: Dumbbell, value: finished.length, label: finished.length === 1 ? "workout finished" : "workouts finished" },
    { icon: Activity, value: totalMinutes, label: "workout minutes in total" },
    { icon: Calendar, value: loggedDays, label: loggedDays === 1 ? "day with a check-in or log" : "days with a check-in or log" },
    { icon: TrendingUp, value: progressLogs.length, label: progressLogs.length === 1 ? "progress log saved" : "progress logs saved" },
  ];

  return (
    <div className="space-y-6">

      {/* The button drops under the words when there is no room beside them (large text, narrow phone). */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-[11rem] flex-1">
          <h1 className="text-2xl font-heading font-bold text-foreground">Progress</h1>
          <p className="text-muted-foreground mt-1">See how you are doing over time.</p>
        </div>
        {isTourProgressLog && (
          <style>{`
            @keyframes log-btn-pulse {
              0%   { transform: scale(1);    box-shadow: 0 0 0 0   hsl(var(--primary) / 0.7), 0 0 20px hsl(var(--primary) / 0.4); }
              50%  { transform: scale(1.04); box-shadow: 0 0 0 16px hsl(var(--primary) / 0),  0 0 40px hsl(var(--primary) / 0.2); }
              100% { transform: scale(1);    box-shadow: 0 0 0 0   hsl(var(--primary) / 0.7), 0 0 20px hsl(var(--primary) / 0.4); }
            }
            [data-tour-log-button="true"] {
              animation: log-btn-pulse 1.1s ease-in-out infinite !important; position: relative !important; z-index: 101 !important;
            }
          `}</style>
        )}
        <Button
          onClick={openOrCloseForm}
          variant={isTourProgressLog ? "default" : "outline"}
          aria-expanded={showLogForm}
          aria-controls="progress-log-form"
          data-tour-log-button={isTourProgressLog ? "true" : undefined}
          style={isTourProgressLog ? { fontSize: "1rem", fontWeight: 700, letterSpacing: "0.01em" } : undefined}
          className="flex-shrink-0 min-h-[2.75rem]"
        >
          Log Progress
        </Button>
      </div>

      <div aria-live="polite">
        {savedNote && !showLogForm && (
          <p className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground">
            <Check className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" /> {savedNote}
          </p>
        )}
      </div>

      {loadError && (
        <div role="alert" className="rounded-2xl border-2 border-destructive bg-card p-5 space-y-3">
          <p className="text-foreground">
            Your progress did not load, so the numbers below may be missing or out of date. Check your connection, then tap Try again.
          </p>
          <Button onClick={() => { setLoading(true); loadData(); }} className="min-h-[2.75rem]">Try again</Button>
        </div>
      )}

      {showLogForm && (
        <section id="progress-log-form" aria-labelledby="progress-log-heading" className="bg-card rounded-2xl border border-border p-6 space-y-5">
          {/* Fixed to the top of the screen, because the page scrolls to each answer during the demo. */}
          {isTourProgressLog && demoCaption && (
            <div className="fixed left-0 right-0 top-0 z-[110] flex justify-center px-3 pt-2">
              <DemoNote className="w-full max-w-md shadow-xl" text={demoCaption} onSkip={() => skipDemoRef.current && skipDemoRef.current()} />
            </div>
          )}
          <h2 id="progress-log-heading" className="font-heading font-semibold text-foreground">Log today's progress</h2>
          <p className="text-sm text-muted-foreground">Answer as many as you like. Anything you skip is left out.</p>

          <div role="group" aria-labelledby="log-activity-label">
            <p id="log-activity-label" className="text-sm font-medium text-foreground">Did you do any activity today?</p>
            <div className="flex gap-3 mt-2">
              <button
                type="button"
                ref={demoRefs.activityYes}
                aria-pressed={logData.activity_pct === 100}
                onClick={() => setLogData(p => ({ ...p, activity_pct: 100 }))}
                className={`flex-1 min-h-[2.75rem] inline-flex items-center justify-center gap-2 rounded-lg border-2 text-sm font-medium transition-colors ${logData.activity_pct === 100 ? "bg-primary text-primary-foreground border-primary" : "border-border text-foreground hover:border-primary"}`}
              >
                <Check className="w-4 h-4" aria-hidden="true" /> Yes
              </button>
              <button
                type="button"
                aria-pressed={logData.activity_pct === 0}
                onClick={() => setLogData(p => ({ ...p, activity_pct: 0 }))}
                className={`flex-1 min-h-[2.75rem] inline-flex items-center justify-center gap-2 rounded-lg border-2 text-sm font-medium transition-colors ${logData.activity_pct === 0 ? "bg-primary text-primary-foreground border-primary" : "border-border text-foreground hover:border-primary"}`}
              >
                <X className="w-4 h-4" aria-hidden="true" /> No
              </button>
            </div>
            <p className="text-xs text-muted-foreground mt-1" aria-live="polite">
              {logData.activity_pct === 100 ? "Chosen: Yes" : logData.activity_pct === 0 ? "Chosen: No" : "Not answered"}
            </p>
          </div>

          <div ref={demoRefs.energy}>
            <NumberStepper
              id="log-energy"
              label="Energy level"
              value={logData.energy_level}
              min={1}
              max={10}
              startAt={5}
              onChange={v => setLogData(p => ({ ...p, energy_level: v }))}
            />
          </div>

          <div ref={demoRefs.pain}>
            <NumberStepper
              id="log-pain"
              label="Pain level"
              value={logData.overall_pain}
              min={0}
              max={10}
              startAt={0}
              onChange={v => setLogData(p => ({ ...p, overall_pain: v }))}
            />
          </div>

          <div role="group" aria-labelledby="log-mood-label">
            <p id="log-mood-label" className="text-sm font-medium text-foreground">Mood</p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-2 mt-2">
              {MOODS.map((mood, i) => {
                const selected = logData.mood_score === i + 1;
                return (
                  <button
                    key={mood.label}
                    type="button"
                    ref={i === 3 ? demoRefs.mood : null}
                    aria-pressed={selected}
                    onClick={() => setLogData(p => ({ ...p, mood_score: i + 1 }))}
                    className={`min-h-[4rem] flex flex-col items-center justify-center gap-1 rounded-lg border-2 p-2 transition-colors ${selected ? "border-primary bg-primary/10" : "border-border hover:border-primary"}`}
                  >
                    <span className="text-2xl" aria-hidden="true">{mood.emoji}</span>
                    <span className="text-xs font-medium text-foreground">{mood.label}{selected ? " ✓" : ""}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Label htmlFor="log-notes" className="text-sm">Notes <span className="text-muted-foreground">(you can leave this empty)</span></Label>
            <Textarea
              id="log-notes"
              value={logData.notes || ""}
              onChange={e => setLogData(p => ({ ...p, notes: e.target.value }))}
              maxLength={1000}
              className="mt-1 resize-none"
              rows={2}
            />
          </div>

          {isTourProgressLog && (
            <style>{`
              @keyframes save-btn-pulse {
                0%, 100% { box-shadow: 0 0 0 0 hsl(var(--primary) / 0.7), 0 0 16px hsl(var(--primary) / 0.4); }
                50%      { box-shadow: 0 0 0 10px hsl(var(--primary) / 0), 0 0 32px hsl(var(--primary) / 0.2); }
              }
              [data-tour-save-btn="true"] {
                outline: 3px solid hsl(var(--primary-strong)) !important;
                outline-offset: 3px !important;
                animation: save-btn-pulse 1.1s ease-in-out infinite !important; position: relative !important; z-index: 101 !important;
              }
            `}</style>
          )}
          {isTourProgressLog && showLogForm && <div className="fixed inset-0 z-[60]" aria-hidden="true" />}

          {saveError && <p role="alert" className="text-sm font-medium text-destructive dark:text-red-300">{saveError}</p>}

          <div className="flex gap-2">
            <Button
              ref={demoRefs.save}
              onClick={saveProgress}
              disabled={saving}
              data-tour-save-btn={isTourProgressLog ? "true" : undefined}
              className={`min-h-[2.75rem] ${demoPressing ? "tour-done-btn" : ""}`}
            >
              {demoPressing ? (
                <>
                  <Check className="w-4 h-4 mr-2" aria-hidden="true" />
                  Saved!
                </>
              ) : saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                "Save"
              )}
            </Button>
            <Button variant="ghost" className="min-h-[2.75rem]" onClick={() => { setShowLogForm(false); setSaveError(""); }}>Cancel</Button>
          </div>
        </section>
      )}

      {/* Tap indicators — rendered above everything during demo */}
      {isTourProgressLog && showLogForm && (
        <>
          <TapIndicator targetRef={demoRefs.activityYes} active={tapTarget === "activityYes"} />
          <TapIndicator targetRef={demoRefs.energy} active={tapTarget === "energy"} />
          <TapIndicator targetRef={demoRefs.pain} active={tapTarget === "pain"} />
          <TapIndicator targetRef={demoRefs.mood} active={tapTarget === "mood"} />
          <TapIndicator targetRef={demoRefs.save} active={tapTarget === "save"} />
        </>
      )}

      {/* Summary numbers */}
      <ul className="grid grid-cols-2 md:grid-cols-4 gap-3" aria-label="Your totals">
        {summaryTiles.map(tile => (
          <li key={tile.label} className="bg-card rounded-2xl border border-border p-4 text-center">
            <tile.icon className="w-6 h-6 text-primary mx-auto mb-2" aria-hidden="true" />
            <p>
              <span className="block text-2xl font-bold text-foreground">{tile.value}</span>
              <span className="block text-xs text-muted-foreground">{tile.label}</span>
            </p>
          </li>
        ))}
      </ul>

      <ProgressCharts
        last7={last7}
        trend={trend}
        activitySummary={activitySummary}
        trendSummary={trendSummary}
      />
    </div>
  );
}
