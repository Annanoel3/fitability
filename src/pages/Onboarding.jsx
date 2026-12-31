import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ArrowLeft, ArrowRight, Heart } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import StepBasicInfo from "@/components/onboarding/StepBasicInfo";
import StepGoals from "@/components/onboarding/StepGoals";
import StepActivityLevel from "@/components/onboarding/StepActivityLevel";
import StepBodyMap from "@/components/onboarding/StepBodyMap";
import StepZoneConditions from "@/components/onboarding/StepZoneConditions";
import StepAbilities from "@/components/onboarding/StepAbilities";
import StepRiskFactors from "@/components/onboarding/StepRiskFactors";
import StepVeteran from "@/components/onboarding/StepVeteran";
import StepEquipment from "@/components/onboarding/StepEquipment";
import VoiceOnboarding from "@/components/onboarding/VoiceOnboarding";
import StepAboutYou from "@/components/onboarding/StepAboutYou";
import SetupChat from "@/components/onboarding/SetupChat";
import CheckInCard from "@/components/dashboard/CheckInCard";
import { markTourSkipsWorkout } from "@/components/onboarding/firstWorkout";
import { buildAboutRequest, readAboutAnswer, applyAbout } from "@/components/onboarding/aboutYou";
import {
  STEP_KEYS,
  EDIT_STEP_KEYS,
  readEditMode,
  profileToForm,
  buildProgressProfile,
  buildFinalProfile,
  buildEditProfile,
  buildDetectionText,
  buildDetectionRequest,
  applyDetection,
  stepProblem,
  readDraft,
  writeDraft,
  clearDraft,
  withTimeout,
} from "@/components/onboarding/onboardingData";

const STEP_META = {
  veteran: { label: "Veteran", component: StepVeteran },
  basic: { label: "About You", component: StepBasicInfo },
  about: { label: "In Your Words", component: StepAboutYou },
  goals: { label: "Goals", component: StepGoals },
  activity: { label: "Activity", component: StepActivityLevel },
  disabilities: { label: "Body Map", component: StepBodyMap },
  limitations: { label: "Your Body", component: StepZoneConditions },
  risk: { label: "Risk Factors", component: StepRiskFactors },
  abilities: { label: "Abilities", component: StepAbilities },
  equipment: { label: "Equipment", component: StepEquipment },
};

const EDIT_TITLES = {
  all: "Editing your profile",
  goals: "Editing your goals",
  health: "Editing your health information",
};

const OFFLINE_NOTICE =
  "We could not reach the server just now. Your answers are kept on this device and will be sent again at the next step.";
const SAVE_FAILED =
  "Your answers could not be saved. They are still here and are kept on this device. Check your internet connection, then tap Try again.";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clampStep = (n, count) => Math.max(0, Math.min(count - 1, Number(n) || 0));

export default function Onboarding() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id || null;
  // ?edit=all | goals | health comes from Settings. Read once when the page opens.
  const requestedEdit = useMemo(() => readEditMode(window.location.search), []);

  const [phase, setPhase] = useState("loading"); // loading | error | resume | chat | steps
  const [resumeChat, setResumeChat] = useState(false); // the half-finished setup was the chat
  const [backToChat, setBackToChat] = useState(false); // came back to the chat from the step-by-step screens
  const [editMode, setEditMode] = useState(null); // null = first-time onboarding
  const [step, setStep] = useState(0);
  const [data, setData] = useState({});
  const [savedStep, setSavedStep] = useState(0);
  const [confirmStartOver, setConfirmStartOver] = useState(false);
  const [startOverError, setStartOverError] = useState("");
  const [busy, setBusy] = useState(""); // "" | "next" | "save" | "startover"
  // After first-time setup is saved: the check-in that makes the person's first workout.
  const [firstWorkout, setFirstWorkout] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [spokenHint, setSpokenHint] = useState(""); // read out when Continue is tapped too early

  const dataRef = useRef(data);
  const stepIndexRef = useRef(0);
  const editModeRef = useRef(null);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const dirtyRef = useRef(false);
  const profileIdRef = useRef(null);
  const createUnsureRef = useRef(false);
  const loadedRef = useRef({ activity: undefined, fitnessMode: undefined, needsClearance: undefined });
  const chainRef = useRef(Promise.resolve());
  const progressQueuedRef = useRef(false);
  const progressStepRef = useRef(0);
  const pendingSyncRef = useRef(false);
  const finishingRef = useRef(false);
  const lastDetectTextRef = useRef("");
  const lastAboutRef = useRef(""); // the "in your own words" text that was last read into the steps
  const detectingRef = useRef(false);
  const voiceModeRef = useRef(false);
  const bodyMapRef = useRef(null);
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const firstStepShownRef = useRef(false);

  const stepKeys = editMode ? EDIT_STEP_KEYS[editMode] : STEP_KEYS;
  const stepKey = stepKeys[Math.min(step, stepKeys.length - 1)];
  const isLastStep = step >= stepKeys.length - 1;
  stepIndexRef.current = step;
  editModeRef.current = editMode;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  /* ───────────── loading ───────────── */

  const load = useCallback(async () => {
    setPhase("loading");
    let profiles = null;
    for (let attempt = 0; attempt < 4 && profiles === null; attempt++) {
      try {
        profiles = await base44.entities.UserProfile.filter({});
      } catch (e) {
        console.error("Loading the profile failed:", e);
        if (attempt < 3) await wait(1000 * (attempt + 1));
      }
    }
    if (!mountedRef.current) return;
    if (Array.isArray(profiles) && profiles.length === 0) {
      // Base44 answers a read with no sign-in with an empty list, not an error. An empty list
      // only means "no profile yet" when someone is signed in.
      const me = await base44.auth.me().catch(() => null);
      if (!mountedRef.current) return;
      if (!me || !me.id) profiles = null;
    }
    if (!Array.isArray(profiles)) {
      // Never start a blank onboarding when the profile could not be read:
      // saving it would make a second profile.
      setPhase("error");
      return;
    }

    const profile = profiles[0] || null;
    const draft = readDraft(userId);

    if (profile && profile.onboarding_completed === true) {
      if (!requestedEdit) {
        if (draft) clearDraft(userId);
        navigate("/", { replace: true });
        return;
      }
      // Edit mode: load the whole finished profile into the form and do not redirect.
      let form = profileToForm(profile);
      let startAt = 0;
      if (draft && draft.mode === requestedEdit && draft.profileId === profile.id) {
        form = { ...form, ...draft.data };
        startAt = clampStep(draft.step, EDIT_STEP_KEYS[requestedEdit].length);
        dirtyRef.current = true;
        setNotice("We brought back the changes you had not saved yet.");
      } else if (draft) {
        clearDraft(userId);
      }
      profileIdRef.current = profile.id;
      loadedRef.current = { activity: profile.activity_level, fitnessMode: profile.fitness_mode, needsClearance: profile.needs_clearance };
      dataRef.current = form;
      setData(form);
      setEditMode(requestedEdit);
      setStep(startAt);
      setPhase("steps");
      return;
    }

    // First-time onboarding (also when an edit link is opened before onboarding was finished).
    let form = profile ? profileToForm(profile) : {};
    let resumeAt = profile ? clampStep(profile.onboarding_step, STEP_KEYS.length) : 0;
    let hasSaved = !!profile;
    const draftFits =
      draft && draft.mode === "new" && (!profile || !draft.profileId || draft.profileId === profile.id);
    const serverIsAhead = profile && draft && (Number(profile.onboarding_step) || 0) > (Number(draft.step) || 0);
    if (draftFits && !serverIsAhead) {
      // Answers kept on this device that did not reach the server yet.
      form = { ...form, ...draft.data };
      resumeAt = Math.max(resumeAt, clampStep(draft.step, STEP_KEYS.length));
      hasSaved = true;
      dirtyRef.current = true;
      pendingSyncRef.current = true;
    } else if (draft) {
      clearDraft(userId);
    }
    profileIdRef.current = profile ? profile.id : null;
    lastAboutRef.current = typeof form.about_me === "string" ? form.about_me.trim() : "";
    dataRef.current = form;
    setData(form);
    setEditMode(null);
    setStep(0);
    setSavedStep(resumeAt);
    // A setup that has not reached the step-by-step screens goes back to the chat.
    const wasChat = draftFits && !serverIsAhead ? draft.phase === "chat" : resumeAt === 0;
    setResumeChat(wasChat);
    setPhase(hasSaved ? "resume" : "chat");
  }, [userId, requestedEdit, navigate]);

  useEffect(() => {
    load();
  }, []);

  /* ───────────── form state ───────────── */

  const handleChange = useCallback((updates) => {
    const current = dataRef.current;
    let next = updates;
    if (
      Object.prototype.hasOwnProperty.call(updates, "activity_level") &&
      updates.activity_level !== current.activity_level
    ) {
      // A fitness mode saved earlier belonged to the old activity level.
      next = { ...updates, fitness_mode: undefined };
    }
    dirtyRef.current = true;
    dataRef.current = { ...current, ...next };
    setData(dataRef.current);
  }, []);

  // Keep the answers on the device as they change, so nothing typed is lost if the
  // network fails or the app closes. The draft is removed after a good save or Cancel.
  useEffect(() => {
    if ((phase !== "steps" && phase !== "chat") || !dirtyRef.current || !userId) return;
    writeDraft(userId, {
      mode: editMode || "new",
      profileId: profileIdRef.current,
      phase,
      step,
      data,
    });
  }, [data, step, phase, editMode, userId]);

  // Scroll to the top whenever the step changes so the heading shows first.
  useEffect(() => {
    const reset = () => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
      window.scrollTo(0, 0);
    };
    reset();
    requestAnimationFrame(() => requestAnimationFrame(reset));
    const t = setTimeout(reset, 150);
    return () => clearTimeout(t);
  }, [step, phase]);

  // Move focus to the new step so screen readers announce it.
  useEffect(() => {
    if (phase !== "steps") return;
    if (!firstStepShownRef.current) {
      firstStepShownRef.current = true;
      return;
    }
    contentRef.current?.focus({ preventScroll: true });
  }, [step, phase]);

  /* ───────────── saving ───────────── */

  // All writes go through one queue, one after the other, so an older save can
  // never land on top of a newer one.
  const enqueue = useCallback((fn) => {
    const result = chainRef.current.then(fn, fn);
    chainRef.current = result.catch(() => {});
    return result;
  }, []);

  const writeProfile = useCallback(async (payload) => {
    if (!profileIdRef.current) {
      // Look on the server before making a profile, every time. A profile can already be
      // there even though this screen started without one: an earlier "create" that failed
      // here but reached the server, or a load that ran before the sign-in was in place
      // (Base44 answers a read with no sign-in with an empty list, not an error). Making a
      // second profile would split the person's answers between two (seen Dec 20, 2026).
      // Same read as everywhere else in the app, so every page means the same profile.
      const found = await base44.entities.UserProfile.filter({});
      createUnsureRef.current = false;
      if (found[0]) {
        if (found[0].onboarding_completed === true && payload.onboarding_completed === false) {
          // Setup is already finished on the server. Half-filled answers from this screen must
          // not overwrite it or mark it unfinished: go to the home screen, as a fresh load would.
          clearDraft(userId);
          window.location.replace("/");
          return;
        }
        profileIdRef.current = found[0].id;
        // Only a brand-new profile is written as "not completed". Updates leave that field alone.
        if (payload.onboarding_completed === false) delete payload.onboarding_completed;
      }
    }
    if (profileIdRef.current) {
      await base44.entities.UserProfile.update(profileIdRef.current, payload);
      return;
    }
    createUnsureRef.current = true;
    const created = await base44.entities.UserProfile.create(payload);
    createUnsureRef.current = false;
    profileIdRef.current = created.id;
  }, [userId]);

  // Saves the answers so far (first-time onboarding only). Edit mode writes nothing
  // until Save, so partial progress there can never set onboarding_completed to false.
  const queueProgressSave = useCallback((nextIndex) => {
    if (editModeRef.current || finishingRef.current) return;
    progressStepRef.current = nextIndex;
    if (progressQueuedRef.current) return; // one is already waiting and will send the newest answers
    progressQueuedRef.current = true;
    enqueue(async () => {
      progressQueuedRef.current = false;
      if (editModeRef.current || finishingRef.current) return;
      const payload = buildProgressProfile(dataRef.current, progressStepRef.current);
      // Only a brand-new profile is written as "not completed". Updates leave that field alone.
      if (profileIdRef.current) delete payload.onboarding_completed;
      await writeProfile(payload);
    }).then(
      () => {
        pendingSyncRef.current = false;
        if (mountedRef.current) setNotice((n) => (n === OFFLINE_NOTICE ? "" : n));
      },
      (e) => {
        console.error("Onboarding step save failed (answers kept on this device):", e);
        pendingSyncRef.current = true;
        if (mountedRef.current) setNotice(OFFLINE_NOTICE);
      }
    );
  }, [enqueue, writeProfile]);

  // When the connection comes back, send what could not be sent before.
  useEffect(() => {
    const onOnline = () => {
      if (pendingSyncRef.current) queueProgressSave(progressStepRef.current);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [queueProgressSave]);

  // ONE call to openaiChat reads what the person wrote and returns both the preset
  // risk factors and the conditions (labels from CONDITION_LABELS, saved as `disabilities`).
  // It runs again whenever the text has changed. If it fails, onboarding carries on:
  // the app also has word rules for the same text.
  const runDetection = useCallback(async (applyRiskFactors) => {
    if (detectingRef.current) return;
    const text = buildDetectionText(dataRef.current);
    if (!text || text === lastDetectTextRef.current) return;
    detectingRef.current = true;
    try {
      const res = await withTimeout(base44.functions.invoke("openaiChat", buildDetectionRequest(text)), 25000);
      const parsed = res && res.data ? res.data : null;
      if (parsed && !parsed.error) {
        const updates = applyDetection(parsed, dataRef.current, { applyRiskFactors });
        if (Object.keys(updates).length > 0) handleChange(updates);
        lastDetectTextRef.current = buildDetectionText(dataRef.current);
      }
    } catch (e) {
      console.error("Reading the health notes failed (continuing without it):", e);
    } finally {
      detectingRef.current = false;
    }
  }, [handleChange]);

  // "In your own words": one AI call reads what was written and fills in the later steps.
  // Runs only when the text changed. If it fails, setup carries on and the steps are answered by hand.
  const readAboutText = useCallback(async () => {
    const text = typeof dataRef.current.about_me === "string" ? dataRef.current.about_me.trim() : "";
    if (!text || text === lastAboutRef.current) return;
    try {
      const req = buildAboutRequest(text);
      const res = await withTimeout(base44.functions.invoke("openaiChat", req), 35000);
      const value = readAboutAnswer(res && res.data);
      if (value) {
        handleChange(applyAbout({ ...value, saidText: text }, dataRef.current));
        lastAboutRef.current = text;
      }
    } catch (e) {
      console.error("Reading the own-words answer failed (continuing without it):", e);
    }
  }, [handleChange]);

  const goNext = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("next");
    const keys = editModeRef.current ? EDIT_STEP_KEYS[editModeRef.current] : STEP_KEYS;
    const index = stepIndexRef.current;
    const key = keys[index];
    try {
      if (key === "about") await readAboutText();
      else if (key === "limitations") await runDetection(true);
      else if (key === "risk") await runDetection(false);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) {
        queueProgressSave(index + 1);
        setStep(Math.min(index + 1, keys.length - 1));
        setBusy("");
      }
    }
  }, [runDetection, readAboutText, queueProgressSave]);

  const finish = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    finishingRef.current = true;
    setBusy("save");
    setSaveError("");
    const slowTimer = setTimeout(() => {
      if (mountedRef.current) setNotice("This is taking longer than usual. Please keep the app open.");
    }, 15000);
    const mode = editModeRef.current;
    let savedPayload = null;
    try {
      if (mode !== "goals") await runDetection(false);
      await enqueue(() => {
        const current = dataRef.current;
        const payload = mode
          ? buildEditProfile(mode, current, {
              activityChanged: current.activity_level !== loadedRef.current.activity,
              savedFitnessMode: loadedRef.current.fitnessMode,
              savedNeedsClearance: loadedRef.current.needsClearance,
            })
          : buildFinalProfile(current);
        // The tour does not speak its cards, so it is not started for people who used voice onboarding.
        if (!mode && voiceModeRef.current) payload.onboarding_tour_completed = true;
        savedPayload = payload;
        return writeProfile(payload);
      });
      dirtyRef.current = false;
      clearDraft(userId);
      // First-time setup ends by making the first workout, unless the person must talk to a
      // doctor first (Home then shows that message and offers no workouts).
      if (!mode && savedPayload && savedPayload.needs_clearance !== true) {
        if (mountedRef.current) setFirstWorkout(true);
      } else {
        navigate(mode ? "/settings" : "/");
      }
    } catch (e) {
      console.error("Onboarding save failed:", e);
      finishingRef.current = false;
      if (mountedRef.current) {
        setNotice("");
        setSaveError(SAVE_FAILED);
      }
    } finally {
      clearTimeout(slowTimer);
      busyRef.current = false;
      if (mountedRef.current) setBusy("");
    }
  }, [enqueue, writeProfile, runDetection, navigate, userId]);

  const cancelEdit = useCallback(() => {
    dirtyRef.current = false;
    clearDraft(userId);
    navigate("/settings");
  }, [navigate, userId]);

  const startOver = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("startover");
    setStartOverError("");
    try {
      await chainRef.current;
      if (profileIdRef.current) {
        // Already gone (deleted on another screen or an earlier try) is what we wanted, not a failure.
        await base44.entities.UserProfile.delete(profileIdRef.current).catch((e) => {
          const status = e && (e.status || (e.response && e.response.status));
          if (status === 404 || /not found/i.test(String((e && e.message) || ""))) return;
          throw e;
        });
      }
      profileIdRef.current = null;
      createUnsureRef.current = false;
      pendingSyncRef.current = false;
      dirtyRef.current = false;
      lastDetectTextRef.current = "";
      lastAboutRef.current = "";
      clearDraft(userId);
      dataRef.current = {};
      setData({});
      setStep(0);
      setConfirmStartOver(false);
      setPhase("chat");
    } catch (e) {
      console.error("Start over failed:", e);
      setStartOverError("Your saved answers could not be deleted. Check your internet connection, then tap the button again.");
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  };

  /* ───────────── navigation ───────────── */

  const problem = phase === "steps" ? stepProblem(stepKey, data) : "";

  const handleMainButton = () => {
    if (busy) return;
    if (problem) {
      // The hint is already on screen. Announce it too, so it is clear why nothing happened.
      setSpokenHint("");
      setTimeout(() => { if (mountedRef.current) setSpokenHint(problem); }, 50);
      return;
    }
    if (isLastStep) {
      finish();
      return;
    }
    if (stepKey === "disabilities" && bodyMapRef.current?.requestAdvance && !bodyMapRef.current.requestAdvance()) {
      return;
    }
    goNext();
  };

  const goBack = useCallback(() => {
    if (busyRef.current) return;
    setStep((s) => Math.max(0, s - 1));
  }, []);

  // Voice onboarding moves on by itself after the last question of a step.
  const handleVoiceAdvance = useCallback(() => {
    const keys = editModeRef.current ? EDIT_STEP_KEYS[editModeRef.current] : STEP_KEYS;
    if (stepIndexRef.current >= keys.length - 1) finish();
    else goNext();
  }, [finish, goNext]);

  const handleVoiceMode = useCallback((on) => {
    voiceModeRef.current = !!on;
  }, []);

  const getData = useCallback(() => dataRef.current, []);

  // From the chat: carry on with the step-by-step screens at the first one that still needs an answer.
  const goStepByStep = useCallback(() => {
    const d = dataRef.current;
    lastAboutRef.current = typeof d.about_me === "string" ? d.about_me.trim() : "";
    const open = STEP_KEYS.findIndex((key) => stepProblem(key, d));
    setStep(open === -1 ? STEP_KEYS.length - 1 : open);
    setPhase("steps");
  }, []);

  const saveChatProgress = useCallback(() => queueProgressSave(0), [queueProgressSave]);

  // From the step-by-step screens back to the chat (owner's request, Dec 24, 2026: someone who
  // tapped "Answer step by step instead" by accident must be able to get back). Everything
  // answered on the screens is kept; the chat asks only about what is still open.
  const goToChat = useCallback(() => {
    if (busyRef.current || editModeRef.current) return;
    queueProgressSave(0);
    setBackToChat(true);
    setPhase("chat");
  }, [queueProgressSave]);

  /* ───────────── screens ───────────── */

  if (phase === "loading") {
    return (
      <div className="fixed inset-0 flex items-center justify-center" role="status" aria-label="Loading your answers">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-primary rounded-full animate-spin" aria-hidden="true"></div>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6">
        <div className="max-w-sm w-full text-center space-y-4 bg-card border border-border rounded-2xl p-6" role="alert">
          <p className="text-lg font-heading font-semibold">We could not load your answers</p>
          <p className="text-muted-foreground text-sm">
            Check your internet connection, then tap Try again. Nothing has been changed.
          </p>
          <Button type="button" className="w-full h-11" onClick={load}>Try again</Button>
        </div>
      </div>
    );
  }

  // End of first-time setup: today's check-in, then Home builds the first workout from it.
  // The tour then skips its own "Make a workout" stop, so nobody makes one twice.
  if (firstWorkout) {
    const startFirstWorkout = (checkin) => {
      markTourSkipsWorkout(profileIdRef.current);
      navigate("/", { replace: true, state: { firstWorkout: { mood: checkin.mood, energy: checkin.energy } } });
    };
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4 py-8">
        <div className="max-w-lg w-full space-y-4">
          <div className="flex items-center justify-center gap-2">
            <Heart className="w-7 h-7 text-primary fill-[hsl(var(--primary))]" aria-hidden="true" />
            <span className="font-heading font-bold text-xl">FitAbility</span>
          </div>
          <p className="text-center text-muted-foreground">You're set up. Last thing: tell us how you feel today, and we'll make your first workout.</p>
          <CheckInCard
            onCheckInComplete={startFirstWorkout}
            title="How are you feeling today?"
            buttonLabel="Make my first workout"
          />
        </div>
      </div>
    );
  }

  // Resume prompt — shown when a half-finished onboarding is found
  if (phase === "resume") {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6">
        <div className="max-w-sm w-full text-center space-y-6">
          <div className="flex items-center justify-center gap-2 mb-2">
            <Heart className="w-7 h-7 text-primary fill-[hsl(var(--primary))]" aria-hidden="true" />
            <span className="font-heading font-bold text-xl">FitAbility</span>
          </div>
          {!confirmStartOver ? (
            <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
              <h1 className="text-lg font-heading font-semibold">Welcome back!</h1>
              <p className="text-muted-foreground text-sm">
                {resumeChat
                  ? "You were telling us about yourself. Do you want to pick up where you left off?"
                  : <>You were on step {savedStep + 1} of {STEP_KEYS.length}, <strong>{STEP_META[STEP_KEYS[savedStep]]?.label}</strong>. Do you want to pick up where you left off?</>}
              </p>
              <Button type="button"
                className="w-full gap-2 h-11"
                onClick={() => { setStep(savedStep); setPhase(resumeChat ? "chat" : "steps"); }}
              >
                Continue where I left off <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button type="button"
                variant="ghost"
                className="w-full h-11 text-muted-foreground text-sm"
                onClick={() => { setStartOverError(""); setConfirmStartOver(true); }}
              >
                Start over from the beginning
              </Button>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-2xl p-6 space-y-4" role="alertdialog" aria-labelledby="startover-title" aria-describedby="startover-text">
              <h1 id="startover-title" className="text-lg font-heading font-semibold">Start over?</h1>
              <p id="startover-text" className="text-muted-foreground text-sm">
                This deletes the answers you have given so far. You cannot get them back.
              </p>
              {startOverError && <p role="alert" className="text-sm font-medium text-destructive">{startOverError}</p>}
              <Button type="button"
                variant="outline"
                className="w-full h-11"
                autoFocus
                disabled={busy === "startover"}
                onClick={() => setConfirmStartOver(false)}
              >
                No, keep my answers
              </Button>
              <Button type="button"
                variant="destructive"
                className="w-full h-11"
                disabled={busy === "startover"}
                onClick={startOver}
              >
                {busy === "startover" ? "Deleting…" : "Yes, delete my answers and start over"}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (phase === "chat") {
    return (
      <SetupChat
        getData={getData}
        onChange={handleChange}
        onSaveProgress={saveChatProgress}
        onFinish={finish}
        onStepByStep={goStepByStep}
        onVoiceModeChange={handleVoiceMode}
        saving={busy === "save"}
        saveError={saveError}
        returning={backToChat}
      />
    );
  }

  const StepComponent = STEP_META[stepKey].component;
  const progress = ((step + 1) / stepKeys.length) * 100;
  const singleStep = stepKeys.length === 1;
  const stepTitle = singleStep
    ? STEP_META[stepKey].label
    : `Step ${step + 1} of ${stepKeys.length}: ${STEP_META[stepKey].label}`;
  const mainLabel = isLastStep
    ? busy === "save"
      ? (editMode ? "Saving…" : "Setting up your plan…")
      : saveError
        ? "Try again"
        : (editMode ? "Save" : "Start My Journey")
    : busy === "next"
      ? "One moment…"
      : "Continue";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Fixed Header */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur-sm border-b border-border px-4 py-3">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <Heart className="w-6 h-6 text-primary fill-[hsl(var(--primary))] flex-shrink-0" aria-hidden="true" />
              <span className="font-heading font-bold text-lg truncate">
                {editMode ? EDIT_TITLES[editMode] : "FitAbility"}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {!singleStep && (
                <span className="text-sm text-muted-foreground">
                  Step {step + 1} of {stepKeys.length}
                </span>
              )}
              {editMode && (
                <Button type="button" variant="outline" className="h-11" onClick={cancelEdit} disabled={busy === "save"}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
          {!singleStep && <Progress value={progress} className="h-2" aria-label="How far you are through the questions" />}
        </div>
      </div>

      {/* Scrollable Step Content */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto onboarding-scroll">
        <style>{`
          .onboarding-scroll { scroll-padding-bottom: 16rem; }
          .onboarding-scroll input,
          .onboarding-scroll select,
          .onboarding-scroll textarea,
          .onboarding-scroll [tabindex]:not([tabindex="-1"]) {
            scroll-margin-bottom: 16rem;
          }
        `}</style>
        <div className="max-w-2xl mx-auto px-4 py-6 pb-72">
          <VoiceOnboarding
            stepKey={stepKey}
            isFirstStep={step === 0}
            isLastStep={isLastStep}
            isEditing={!!editMode}
            getData={getData}
            onChange={handleChange}
            onAdvance={handleVoiceAdvance}
            onBack={goBack}
            onVoiceModeChange={handleVoiceMode}
            saveError={saveError}
            onRetrySave={finish}
          />
          <div ref={contentRef} tabIndex={-1} role="group" aria-label={stepTitle} className="outline-none">
            <StepComponent
              ref={stepKey === "disabilities" ? bodyMapRef : null}
              onAdvance={stepKey === "disabilities" ? goNext : undefined}
              oneAtATime={stepKey === "abilities" && !editMode ? true : undefined}
              data={data}
              onChange={handleChange}
            />
          </div>
        </div>
      </div>

      {/* Fixed Footer Navigation */}
      <div className="fixed bottom-0 left-0 right-0 z-10 bg-background/95 backdrop-blur-sm border-t border-border px-4 py-3">
        <div className="max-w-2xl mx-auto">
          <p role="status" aria-live="polite" className="text-xs text-center text-foreground px-2 empty:hidden mb-2">{notice}</p>
          <p role="status" aria-live="assertive" className="sr-only">{problem ? spokenHint : ""}</p>
          {saveError && (
            <p role="alert" className="text-sm text-center text-destructive font-medium px-2 mb-2">{saveError}</p>
          )}
          {problem && !saveError && (
            <p id="onboarding-next-hint" className="text-xs text-center text-muted-foreground mb-2 px-2">{problem}</p>
          )}
          {!editMode && !problem && !saveError && (
            <p className="text-xs text-center text-muted-foreground mb-2 px-2">You can change any of these answers later in Settings.</p>
          )}
          <div className="flex justify-between items-center gap-2">
            {singleStep ? (
              <span />
            ) : (
              <Button type="button"
                variant="ghost"
                onClick={goBack}
                disabled={step === 0 || !!busy}
                className="gap-2 h-11"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back
              </Button>
            )}

            <Button type="button"
              onClick={handleMainButton}
              aria-disabled={!!problem || !!busy}
              aria-describedby={problem && !saveError ? "onboarding-next-hint" : undefined}
              className={`gap-2 px-6 h-11 text-sm ${problem || busy ? "opacity-50" : ""}`}
            >
              {mainLabel}
              {!isLastStep && !busy && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
            </Button>
          </div>
          {!editMode && (
            <button type="button" onClick={goToChat} disabled={!!busy} className="mt-1 w-full min-h-11 text-sm text-muted-foreground underline">
              Go back to the chat instead
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
