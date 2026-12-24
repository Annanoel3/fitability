import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Bot, BookOpen, TrendingUp, ArrowRight, ArrowLeft, ArrowDown, Move } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tourSkipsWorkout, clearTourSkipsWorkout } from "@/components/onboarding/firstWorkout";

// Shared tour styles, injected once
const ANIM_STYLE = `
  @keyframes tour-pop-in {
    0%   { opacity: 0; transform: scale(0.96) translateY(8px); }
    100% { opacity: 1; transform: scale(1)    translateY(0); }
  }
  .tour-card {
    animation: tour-pop-in 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;
    max-width: 20rem;
    padding: 0 1.25rem 1.25rem 1.25rem;
    font-size: 0.875rem;
    line-height: 1.4;
    margin: 0 auto;
  }
  .tour-card h2 { font-size: 1.0625rem; }
  .tour-card h3 { font-size: 0.9375rem; }
  .tour-card .tour-icon {
    width: 2.25rem; height: 2.25rem;
  }
  .tour-card .tour-icon span { font-size: 1.25rem; }
  @keyframes tour-fade-in {
    0%   { opacity: 0; }
    100% { opacity: 1; }
  }
  .tour-overlay {
    animation: tour-fade-in 0.25s ease both;
  }
  /* Tour action buttons — deep navy with white text (contrast 10:1) */
  .tour-card button.tour-primary,
  .tour-bar button.tour-primary,
  .tour-skip-dialog button.tour-primary {
    background-color: var(--tour-navy) !important;
    color: #ffffff !important;
    box-shadow: 0 0 14px 3px var(--tour-navy-glow) !important;
    border: none !important;
  }
  .tour-card button.tour-primary:hover,
  .tour-bar button.tour-primary:hover,
  .tour-skip-dialog button.tour-primary:hover {
    background-color: var(--tour-navy-hover) !important;
  }
  @keyframes tour-arrow-bounce {
    0%, 100% { transform: translate(-50%, 0); }
    50%      { transform: translate(-50%, 8px); }
  }
  .tour-point-arrow { animation: tour-arrow-bounce 1s ease-in-out infinite; }
  @keyframes tour-demo-pulse {
    /* Size pulses only: fading it made the white text too faint to read. */
    0%, 100% { transform: scale(1); }
    50%      { transform: scale(1.08); }
  }
  .tour-demo-label, .tour-tour-label {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: hsl(var(--foreground));
    animation: tour-demo-pulse 1.5s ease-in-out infinite;
    padding: 0.2rem 0.5rem;
    margin: 0.375rem auto 0.25rem auto;
    background: var(--tour-navy) !important;
    color: #ffffff !important;
    border-radius: 0.375rem;
    width: fit-content;
  }
  @media (prefers-reduced-motion: reduce) {
    .tour-card, .tour-overlay, .tour-demo-label, .tour-tour-label, .tour-point-arrow { animation: none !important; }
  }
`;

if (typeof document !== "undefined" && !document.getElementById("fitability-tour-anim")) {
  const styleEl = document.createElement("style");
  styleEl.id = "fitability-tour-anim";
  styleEl.textContent = ANIM_STYLE;
  document.head.appendChild(styleEl);
}

/* ───────────── keeping the rest of the app in step with the tour ───────────── */

// Other pages read window.fitabilityTourStep and listen for this event. While the step
// is anything other than "done" the navigation is locked, so every way out of the tour
// must end here with "done".
function broadcastStep(step) {
  if (typeof window === "undefined") return;
  window.fitabilityTourStep = step;
  window.dispatchEvent(new CustomEvent("fitability-tour-step-change", { detail: { tourStep: step } }));
}

// Kept on window, not in this file: when this file is swapped while the app is open (the
// Base44 editor does that on every code change), an old copy's unlock guard would otherwise
// still see "not running" and close the new tour (this was the tour "closing by itself" in
// the editor preview). One flag and one guard for every copy.
const TOUR_FLAGS = typeof window !== "undefined"
  ? (window.__fitabilityTourFlags = window.__fitabilityTourFlags || { running: false, guard: false })
  : { running: false, guard: false };

// A page can still send a tour step a moment after the tour has ended (its own timer
// was already running). Without this, that late event would lock the navigation again
// with no tour on screen. The guard answers any such event with "done".
function installUnlockGuard() {
  if (TOUR_FLAGS.guard || typeof window === "undefined") return;
  TOUR_FLAGS.guard = true;
  window.addEventListener("fitability-tour-step-change", (e) => {
    const step = e.detail && e.detail.tourStep;
    if (TOUR_FLAGS.running || !step || step === "done") return;
    setTimeout(() => {
      if (!TOUR_FLAGS.running) broadcastStep("done");
    }, 0);
  });
}

function removeBackdrop() {
  if (typeof document === "undefined") return;
  const el = document.getElementById("tour-backdrop");
  if (el) el.remove();
}

// Keeps the last few ways the tour closed (Skip, Finish, the tour being taken off the screen)
// on this device, with the step and the time, so an unexpected close can be traced.
function logTourClose(how, step) {
  try {
    const key = "fitability_tour_close_log";
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    const entry = { how, step, at: new Date().toISOString(), page: window.location.pathname };
    list.push(entry);
    localStorage.setItem(key, JSON.stringify(list.slice(-10)));
    // Also in the browser console, so a close can be checked from the developer tools.
    console.info("[FitAbility tour closed]", JSON.stringify(entry));
  } catch { /* storage full or blocked: nothing to do */ }
}

// Records that the tour is finished. Runs after the tour has already closed on screen,
// and tries a few times so a short network problem does not bring the tour back.
function saveTourDone(profileId, attempt = 0) {
  if (!profileId) return;
  base44.entities.UserProfile.update(profileId, { onboarding_tour_completed: true }).catch((e) => {
    console.error("Saving that the tour is finished failed:", e);
    if (attempt < 3) setTimeout(() => saveTourDone(profileId, attempt + 1), 3000 * (attempt + 1));
  });
}

const SPOT_NAMES = { middle: "the middle", top: "the top", bottom: "the bottom" };

// ── TOUR CARD — shared wrapper for every tour popup ──
// Centered by default. The move button in the corner works two ways:
//   - a plain tap sends the card to the top, the bottom or the middle of the screen;
//   - dragging it moves the card freely (window-level touch + mouse listeners, because
//     Pointer Events do not fire reliably inside Capacitor WebViews).
// The card is a dialog for screen readers: focus moves into it when it appears.
function TourCard({ tourStep, title, children, primaryLabel, onPrimary, onBack, onSkip, autoDemoDrag = false, onUserDrag, startAtTop = false, focusTarget = "" }) {
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [spot, setSpot] = useState("middle");
  const [moveNote, setMoveNote] = useState("");
  const [demoAnimating, setDemoAnimating] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });
  const isDragging = useRef(false);
  const dragMoved = useRef(false);
  const autoAnimating = useRef(false);
  const userDraggedFired = useRef(false);
  const demoTimersRef = useRef([]);
  const onUserDragRef = useRef(onUserDrag);
  const cardRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    onUserDragRef.current = onUserDrag;
  });

  // Each popup starts centered, and focus moves into it so it is announced. A popup that points
  // at a button on the page (startAtTop) sits at the top instead, and the button is scrolled into
  // view below it, so the glowing button is never hidden under the card or off the screen.
  useEffect(() => {
    setDragOffset({ x: 0, y: 0 });
    setSpot("middle");
    setMoveNote("");
    userDraggedFired.current = false;
    const t = setTimeout(() => dialogRef.current?.focus({ preventScroll: true }), 60);
    let t2 = null;
    if (startAtTop) {
      t2 = setTimeout(() => {
        const card = cardRef.current;
        const height = card ? card.getBoundingClientRect().height : 0;
        const room = Math.max(0, (window.innerHeight - height) / 2);
        setSpot("top");
        setDragOffset({ x: 0, y: -Math.max(0, room - 16) });
        const target = focusTarget ? document.querySelector(focusTarget) : null;
        if (target) {
          const below = (card ? Math.min(height + 32, window.innerHeight * 0.6) : 0);
          const rect = target.getBoundingClientRect();
          // Aim for the space between the card and the bottom menu.
          const wanted = below + (window.innerHeight - below - 80) / 2 - rect.height / 2;
          window.scrollBy({ top: rect.top - wanted, behavior: "auto" });
          const scroller = target.closest("main") || document.scrollingElement;
          if (scroller && scroller !== document.scrollingElement) {
            const r2 = target.getBoundingClientRect();
            scroller.scrollBy({ top: r2.top - wanted, behavior: "auto" });
          }
        }
      }, 120);
    }
    return () => { clearTimeout(t); if (t2) clearTimeout(t2); };
  }, [tourStep, startAtTop, focusTarget]);

  // Short demo: the card moves by itself to show it can be moved. Nothing waits for it.
  useEffect(() => {
    if (!autoDemoDrag) return undefined;
    const reduce = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return undefined;
    autoAnimating.current = true;
    setDemoAnimating(true);
    const t1 = setTimeout(() => setDragOffset({ x: 0, y: -90 }), 900);
    const t2 = setTimeout(() => setDragOffset({ x: 0, y: 90 }), 2000);
    const t3 = setTimeout(() => setDragOffset({ x: 0, y: 0 }), 3100);
    const t4 = setTimeout(() => {
      autoAnimating.current = false;
      setDemoAnimating(false);
    }, 4100);
    demoTimersRef.current = [t1, t2, t3, t4];
    return () => {
      [t1, t2, t3, t4].forEach(clearTimeout);
      autoAnimating.current = false;
    };
  }, [autoDemoDrag]);

  // The person touched the move button while the card was still moving by itself: the
  // self-moving demo stops right there, so the button stays under their finger.
  const stopSelfMove = () => {
    demoTimersRef.current.forEach(clearTimeout);
    demoTimersRef.current = [];
    autoAnimating.current = false;
    setDemoAnimating(false);
  };

  useEffect(() => {
    const doMove = (clientX, clientY) => {
      if (!isDragging.current) return;
      const dx = clientX - dragStart.current.x;
      const dy = clientY - dragStart.current.y;
      if (Math.abs(dx) + Math.abs(dy) < 6) return; // a tap, not a drag
      dragMoved.current = true;
      let newX = dragStart.current.offsetX + dx;
      let newY = dragStart.current.offsetY + dy;

      const card = cardRef.current;
      if (card) {
        const rect = card.getBoundingClientRect();
        const margin = 48;
        const halfW = rect.width / 2;
        const halfH = rect.height / 2;
        const centerX = window.innerWidth / 2;
        const centerY = window.innerHeight / 2;
        const maxX = window.innerWidth - margin - centerX + halfW;
        const minX = margin - centerX - halfW;
        const maxY = window.innerHeight - margin - centerY + halfH;
        const minY = margin - centerY - halfH;
        newX = Math.max(minX, Math.min(maxX, newX));
        newY = Math.max(minY, Math.min(maxY, newY));
      }
      setDragOffset({ x: newX, y: newY });
      if (!userDraggedFired.current && onUserDragRef.current) {
        userDraggedFired.current = true;
        onUserDragRef.current();
      }
    };

    const onTouchMove = (e) => {
      if (!isDragging.current) return;
      e.preventDefault(); // stop the WebView from scrolling during a drag
      const t = e.touches[0];
      doMove(t.clientX, t.clientY);
    };
    const onEnd = () => { isDragging.current = false; };
    const onMouseMove = (e) => doMove(e.clientX, e.clientY);

    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onEnd);
    return () => {
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onEnd);
    };
  }, []);

  const startDrag = (clientX, clientY) => {
    stopSelfMove();
    isDragging.current = true;
    dragMoved.current = false;
    dragStart.current = { x: clientX, y: clientY, offsetX: dragOffset.x, offsetY: dragOffset.y };
  };

  // Plain tap on the move button: top -> bottom -> middle.
  const moveByTap = () => {
    if (dragMoved.current) {
      dragMoved.current = false; // this click is the end of a drag
      return;
    }
    stopSelfMove();
    const card = cardRef.current;
    const height = card ? card.getBoundingClientRect().height : 0;
    const room = Math.max(0, (window.innerHeight - height) / 2);
    const next = spot === "middle" ? "top" : spot === "top" ? "bottom" : "middle";
    const y = next === "top" ? -Math.max(0, room - 16) : next === "bottom" ? Math.max(0, room - 96) : 0;
    setSpot(next);
    setDragOffset({ x: 0, y });
    setMoveNote(`Card moved to ${SPOT_NAMES[next]} of the screen.`);
    // A tap counts as moving the card, so people who cannot drag can do the "move a card" step.
    if (!userDraggedFired.current && onUserDragRef.current) {
      userDraggedFired.current = true;
      onUserDragRef.current();
    }
  };

  const titleId = `tour-title-${tourStep}`;
  const textId = `tour-text-${tourStep}`;

  return (
    <div className="tour-overlay fixed inset-0 z-[100] flex items-center justify-center px-5 pointer-events-none">
      <div
        ref={cardRef}
        className="relative"
        style={{
          transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)`,
          transition: demoAnimating ? "transform 0.9s ease-in-out" : "none",
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          aria-describedby={textId}
          tabIndex={-1}
          className="tour-card bg-card rounded-3xl border border-border shadow-2xl pointer-events-auto outline-none"
        >
          {/* Skip tour always sits in this top corner, never where Next or the main button goes. */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center">
            {onSkip ? (
              <button
                type="button"
                onClick={onSkip}
                className="justify-self-start min-h-11 -ml-2 px-2 text-xs font-medium text-muted-foreground underline underline-offset-4 rounded-lg hover:bg-muted/60 hover:text-foreground"
              >
                Skip tour
              </button>
            ) : <span aria-hidden="true" />}
            <div className="tour-tour-label" aria-hidden="true">DEMO MODE</div>
            <button
              type="button"
              onClick={moveByTap}
              onTouchStart={(e) => { e.stopPropagation(); const t = e.touches[0]; startDrag(t.clientX, t.clientY); }}
              onMouseDown={(e) => { e.stopPropagation(); startDrag(e.clientX, e.clientY); }}
              className="justify-self-end w-11 h-11 -mr-3 flex items-center justify-center rounded-lg cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
              style={{ touchAction: "none" }}
              aria-label={`Move this card. It is at ${SPOT_NAMES[spot]} of the screen. Tap to move it.`}
            >
              <Move className="w-6 h-6" aria-hidden="true" />
            </button>
          </div>
          <p role="status" aria-live="polite" className="sr-only">{moveNote}</p>
          <div className="text-center space-y-3">
            <h2 id={titleId} className="font-heading font-bold text-foreground">{title}</h2>
            <div id={textId} className="text-muted-foreground leading-relaxed space-y-2">{children}</div>
            <div className="space-y-2 pt-1">
              {primaryLabel && (
                <Button type="button" className="tour-primary w-full h-11 gap-2" onClick={onPrimary}>
                  {primaryLabel} <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              )}
              {onBack && (
                <div className="flex items-center justify-start gap-2">
                  <button
                    type="button"
                    onClick={onBack}
                    className="min-h-11 px-3 inline-flex items-center gap-1 text-sm font-medium text-foreground rounded-lg hover:bg-muted/60"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Steps where the person has to tap one glowing thing on the page get this small bar
// instead of a card. It sits at the top or the bottom, whichever is away from the
// glowing thing, so it never covers what it points at.
function TourBar({ tourStep, hint, target, onBack, onNext, onSkip, arrow = false, fixedPlace = "" }) {
  const barRef = useRef(null);
  const [place, setPlace] = useState("top");
  const [arrowAt, setArrowAt] = useState(null); // where the bouncing arrow points: just above the target

  // The glowing thing is brought into view (between the bar and the bottom menu) when the step opens.
  useEffect(() => {
    if (!target) return undefined;
    const t = setTimeout(() => {
      const el = document.querySelector(target);
      if (el) el.scrollIntoView({ block: "center", behavior: "auto" });
    }, 150);
    return () => clearTimeout(t);
  }, [target, tourStep]);

  useEffect(() => {
    const t = setTimeout(() => barRef.current?.focus({ preventScroll: true }), 60);
    return () => clearTimeout(t);
  }, [tourStep]);

  useEffect(() => {
    if (!target) { setPlace("top"); return undefined; }
    const check = () => {
      const el = document.querySelector(target);
      if (!el) { setArrowAt(null); return; }
      const r = el.getBoundingClientRect();
      setPlace(r.top + r.height / 2 < window.innerHeight / 2 ? "bottom" : "top");
      setArrowAt(r.width > 0 ? { x: r.left + r.width / 2, y: r.top - 52 } : null);
    };
    check();
    const id = setInterval(check, 400);
    return () => clearInterval(id);
  }, [target, tourStep]);

  const shownPlace = fixedPlace || place;
  const spotStyle = shownPlace === "bottom"
    ? { bottom: "calc(var(--app-bottom-nav-height, 0px) + 0.5rem)" }
    : { top: 0, paddingTop: "0.5rem" };

  return (
    <>
      {arrow && arrowAt && (
        <div
          className="tour-point-arrow fixed z-[105] pointer-events-none"
          style={{ left: arrowAt.x, top: arrowAt.y }}
          aria-hidden="true"
        >
          <ArrowDown className="w-11 h-11 tour-arrow-icon" strokeWidth={2.75} />
        </div>
      )}
      <div className="fixed left-0 right-0 z-[110] flex justify-center px-3 pointer-events-none" style={spotStyle}>
        <div
          ref={barRef}
          role="region"
          aria-label="App tour"
          tabIndex={-1}
          className="tour-bar pointer-events-auto w-full max-w-md bg-card border border-border rounded-2xl shadow-xl px-3 py-2 outline-none"
        >
          {/* Skip tour always sits in this top corner, never where Next goes. */}
          <div className="flex items-center justify-between gap-2">
            {onSkip ? (
              <button
                type="button"
                onClick={onSkip}
                className="min-h-11 -ml-1 px-2 text-xs font-medium text-muted-foreground underline underline-offset-4 rounded-lg hover:bg-muted/60 hover:text-foreground"
              >
                Skip tour
              </button>
            ) : <span />}
            <span className="tour-demo-label !m-0 flex-shrink-0" aria-hidden="true">DEMO MODE</span>
          </div>
          <p role="status" aria-live="polite" className="text-sm text-foreground">{hint}</p>
          {(onBack || onNext) && (
            <div className="flex items-center justify-between gap-2 mt-1">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-11 px-3 inline-flex items-center gap-1 text-sm font-medium text-foreground rounded-lg hover:bg-muted/60"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back
                </button>
              ) : <span />}
              {onNext ? (
                <Button type="button" className="tour-primary h-11 gap-2" onClick={onNext}>
                  Next <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              ) : <span />}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// Pressing Skip tour asks first, and reminds them the tour can be taken again from Settings.
function SkipTourDialog({ onKeepGoing, onLeave }) {
  const keepRef = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => keepRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center px-6 bg-black/45">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="tour-skip-title"
        aria-describedby="tour-skip-text"
        className="tour-skip-dialog w-full max-w-xs bg-card border border-border rounded-3xl shadow-2xl p-5 text-center space-y-3"
      >
        <h2 id="tour-skip-title" className="font-heading font-bold text-foreground text-lg">Leave the tour?</h2>
        <p id="tour-skip-text" className="text-sm text-muted-foreground">You can take it anytime in Settings.</p>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button type="button" variant="outline" className="h-11" onClick={onLeave}>Leave</Button>
          <Button ref={keepRef} type="button" className="tour-primary h-11" onClick={onKeepGoing}>Keep going</Button>
        </div>
      </div>
    </div>
  );
}

// The steps a person stops on, in order. Back and Next move along this list.
const STOPS = [
  "welcome", "drag_demo", "intro_2", "workout", "coach", "coach_message",
  "library", "library_exercise", "create_exercise", "progress", "progress_log", "home_end",
];

// Welcome, "You're in the tour" and "You're all set" only tell something, so they have their
// own button to go on. Every other step moves on only once the person does what it asks
// (as the tour was first built). Next shows on such a step only after they have done it
// once and came Back to it.

// The page each step belongs on, so Back and Next land on the right screen.
const STEP_PAGE = {
  welcome: "/", drag_demo: "/", intro_2: "/", workout: "/", coach: "/",
  coach_message: "/coach", library: "/coach",
  library_exercise: "/exercises", create_exercise: "/exercises", progress: "/exercises",
  progress_log: "/progress", home_end: "/",
};

// The stops for this person. When the end of setup already made their first workout (or showed
// the safety banner after a "Severe pain" check-in), the tour leaves out its "Make a workout"
// stop so they never make one twice. A step outside the list falls back to the full list.
function stopsAround(profileId, step) {
  const stops = tourSkipsWorkout(profileId) ? STOPS.filter((s) => s !== "workout") : STOPS;
  return stops.includes(stopOf(step)) ? stops : STOPS;
}

// Short in-between steps belong to the step they came from.
function stopOf(step) {
  if (step === "workout_picking" || step === "workout_generated" || step === "workout_ready") return "workout";
  if (step === "coach_replied") return "coach_message";
  if (step === "library_exercise_clicked") return "library_exercise";
  if (step === "navigating_home") return "progress_log";
  return step;
}

// Where the person was in the tour, kept on this device. If the app is reloaded (the phone
// closed it in the background, or the page reloaded), the tour opens again on that step
// instead of starting over or not showing. Cleared when the tour ends.
const RESUME_KEY = "fitability_tour_resume";
const RESUME_DAYS = 14;

function readResumeStop(profileId) {
  try {
    const saved = JSON.parse(localStorage.getItem(RESUME_KEY) || "null");
    if (!saved || !profileId || saved.pid !== profileId) return "welcome";
    if (Date.now() - (saved.at || 0) > RESUME_DAYS * 24 * 60 * 60 * 1000) return "welcome";
    const stop = stopOf(saved.step);
    if (stop === "workout" && tourSkipsWorkout(profileId)) return "coach";
    return STOPS.includes(stop) ? stop : "welcome";
  } catch {
    return "welcome";
  }
}

function saveResumeStop(profileId, step) {
  try {
    if (!profileId) return;
    // A step that waits for Next has already done its part (the workout is made, the message is
    // sent), so a reload goes on to the step after it instead of asking for the same thing twice.
    const resumeAt = PACED_STEPS[step] ? PACED_STEPS[step].next : stopOf(step);
    localStorage.setItem(RESUME_KEY, JSON.stringify({ pid: profileId, step: resumeAt, at: Date.now() }));
  } catch { /* storage full or blocked */ }
}

function clearResumeStop() {
  try { localStorage.removeItem(RESUME_KEY); } catch { /* blocked */ }
}

// While a page plays its own short demo, nothing from the tour is on screen, so nothing
// covers the demo. A screen reader still hears what is happening.
const DEMO_STEPS = {
  workout_picking: "Watch the short demo of choosing a workout.",
  workout_generated: "Your workout is being made.",
  navigating_home: "Going back to Home.",
};

// Steps that show something to read. They used to move on by themselves after a second or
// two, which was too fast to take in (a tester said so, Dec 24 2026). Now each one waits:
// a small bar at the bottom says what is on screen, and Next moves on when the person is ready.
// The page can be scrolled meanwhile; taps on it are held until the tour is done.
const PACED_STEPS = {
  workout_ready: { hint: "Your workout is being made. It shows here on Home when it is ready. Look it over, then tap Next.", next: "coach" },
  // On the Coach page the reply sits at the bottom, so this bar goes at the top.
  coach_replied: { hint: "Read your Coach's reply. When you are ready, tap Next.", next: "library", place: "top" },
  library_exercise_clicked: { hint: "This is what an exercise looks like. Scroll to read it, then tap Next.", next: "create_exercise" },
};

const BAR_STEPS = {
  workout: { hint: "Tap the glowing Make a workout button. Then just watch: the app shows you how it is done.", target: '[data-tour-start-workout="true"]', arrow: true },
  coach_message: { hint: "Tap the glowing Send button to send this message to your Coach.", target: '[data-tour-send-btn="true"]' },
  library_exercise: { hint: "Tap the first exercise in the list to open it.", target: '[data-tour-first-exercise="true"]' },
  create_exercise: { hint: "Tap the glowing Create Exercise button. Then just watch: the app fills it in to show you how.", target: '[data-tour-create-exercise="true"]' },
  progress_log: { hint: "Tap the glowing Log Progress button. Then just watch: the app fills it in to show you how.", target: '[data-tour-log-button="true"]' },
};

export default function OnboardingTour({ profile, onComplete }) {
  const navigate = useNavigate();
  const location = useLocation();
  // A reloaded app picks the tour up on the step the person was on.
  const [startStop] = useState(() => readResumeStop(profile?.id));
  const [tourStep, setTourStep] = useState(startStop);
  const [dragged, setDragged] = useState(false);
  const [demoRunning, setDemoRunning] = useState(false);
  const [askingSkip, setAskingSkip] = useState(false);
  const [, setDoneCount] = useState(0);
  const tourStepRef = useRef(startStop);
  // Steps before the one it reopens on were already done.
  const doneStepsRef = useRef(new Set(STOPS.slice(0, Math.max(0, STOPS.indexOf(startStop)))));
  const endedRef = useRef(false);
  const timersRef = useRef(new Set());
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const profileIdRef = useRef(profile?.id);
  profileIdRef.current = profile?.id;

  // Timers never fire after the tour has ended.
  const later = useCallback((fn, ms) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      if (!endedRef.current) fn();
    }, ms);
    timersRef.current.add(id);
  }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current.clear();
  }, []);

  const goTo = useCallback((path) => {
    if (path && window.location.pathname !== path) navigate(path);
  }, [navigate]);

  // Moving forward from a step means the person did what it asked.
  const noteDone = useCallback((from, to) => {
    const a = STOPS.indexOf(stopOf(from));
    const b = STOPS.indexOf(stopOf(to));
    if (a >= 0 && b > a && !doneStepsRef.current.has(stopOf(from))) {
      doneStepsRef.current.add(stopOf(from));
      setDoneCount((n) => n + 1);
    }
  }, []);

  const showStep = useCallback((step) => {
    tourStepRef.current = step;
    setTourStep(step);
    setDemoRunning(false);
    saveResumeStop(profileIdRef.current, step);
    broadcastStep(step);
  }, []);

  const advance = useCallback((step) => {
    if (endedRef.current) return;
    noteDone(tourStepRef.current, step);
    showStep(step);
    // Make sure the right page is showing for each step
    goTo(STEP_PAGE[step]);
  }, [goTo, noteDone, showStep]);

  // The ONE way out of the tour: Leave (after Skip tour) and the last card both come here.
  // It always unlocks the page first, then closes the tour on screen, and only then
  // saves that the tour is finished — so a failed save can never keep the tour open.
  // Escape does not close the tour (a stray key press should never end it).
  const endTour = useCallback((how = "finish") => {
    if (endedRef.current) return;
    logTourClose(typeof how === "string" ? how : "finish", tourStepRef.current);
    endedRef.current = true;
    TOUR_FLAGS.running = false;
    clearResumeStop();
    clearTimers();
    setAskingSkip(false);
    tourStepRef.current = "done";
    setTourStep("done");
    broadcastStep("done");
    removeBackdrop();
    try {
      if (onCompleteRef.current) onCompleteRef.current();
    } catch (e) {
      console.error("Closing the tour failed:", e);
    }
    saveTourDone(profileIdRef.current);
    // A tour taken again later from Settings shows its "Make a workout" stop again.
    clearTourSkipsWorkout(profileIdRef.current);
  }, [clearTimers]);

  // Back: one step earlier, on the page that step belongs to.
  const goBack = useCallback(() => {
    if (endedRef.current) return;
    const stops = stopsAround(profileIdRef.current, tourStepRef.current);
    const i = stops.indexOf(stopOf(tourStepRef.current));
    if (i <= 0) return;
    const prev = stops[i - 1];
    clearTimers();
    goTo(STEP_PAGE[prev]);
    showStep(prev);
  }, [clearTimers, goTo, showStep]);

  // Next: only on steps that just tell something, or on a step they already did.
  const goNext = useCallback(() => {
    const cur = tourStepRef.current;
    const stops = stopsAround(profileIdRef.current, cur);
    const i = stops.indexOf(stopOf(cur));
    if (cur === "home_end" || i < 0 || i >= stops.length - 1) { endTour(); return; }
    advance(stops[i + 1]);
  }, [advance, endTour]);

  // Start: tell the other pages the tour is on. Leaving without finishing unlocks them again.
  useEffect(() => {
    TOUR_FLAGS.running = true;
    installUnlockGuard();
    broadcastStep(tourStepRef.current);
    // The tour always starts on Home, where its first card belongs.
    goTo(STEP_PAGE[tourStepRef.current]);
    return () => {
      clearTimers();
      removeBackdrop();
      if (!endedRef.current) {
        // The tour was taken off the screen without Skip or Finish: note it, so it can be traced.
        logTourClose("closed without Skip or Finish", tourStepRef.current);
        TOUR_FLAGS.running = false;
        broadcastStep("done");
      }
    };
  }, [clearTimers]);

  // Skip tour asks first; Leave ends the tour, Keep going stays where they were.
  const askSkip = useCallback(() => { if (!endedRef.current) setAskingSkip(true); }, []);
  const leaveTour = useCallback(() => endTour("skip"), [endTour]);
  const keepGoing = useCallback(() => setAskingSkip(false), []);

  // When the person taps a highlighted navigation button, move to the next step
  useEffect(() => {
    const onPage = (path) => window.location.pathname === path;
    if (tourStep === "coach" && location.pathname === "/coach") {
      later(() => { if (tourStepRef.current === "coach" && onPage("/coach")) advance("coach_message"); }, 400);
    }
    if (tourStep === "library" && location.pathname === "/exercises") {
      later(() => { if (tourStepRef.current === "library" && onPage("/exercises")) advance("library_exercise"); }, 400);
    }
    if (tourStep === "progress" && location.pathname === "/progress") {
      later(() => { if (tourStepRef.current === "progress" && onPage("/progress")) advance("progress_log"); }, 100);
    }
  }, [location.pathname, tourStep, advance, later]);

  // Step changes sent by other pages
  useEffect(() => {
    const stepHandler = (e) => {
      if (endedRef.current) return;
      const newStep = e.detail?.tourStep;
      // A "done" from outside never ends this tour: only Leave and the last card do (endTour).
      // When the editor swaps code while the tour is open, React re-runs this tour's effects
      // and the cleanup's "done" would otherwise reach this listener and close the tour.
      if (newStep === "done") return;
      if (newStep !== undefined && newStep !== null && newStep !== tourStepRef.current) {
        noteDone(tourStepRef.current, newStep);
        tourStepRef.current = newStep;
        setTourStep(newStep);
        setDemoRunning(false);
        if (newStep !== "done") saveResumeStop(profileIdRef.current, newStep);
      }
    };
    window.addEventListener("fitability-tour-step-change", stepHandler);
    return () => window.removeEventListener("fitability-tour-step-change", stepHandler);
  }, [noteDone]);

  // A page says its own demo started (true) or stopped (false). The tour hides meanwhile.
  useEffect(() => {
    const onDemo = (e) => { if (!endedRef.current) setDemoRunning(!!e.detail); };
    window.addEventListener("fitability-tour-demo", onDemo);
    return () => window.removeEventListener("fitability-tour-demo", onDemo);
  }, []);

  // Actions done on other pages
  useEffect(() => {
    const handler = (e) => {
      if (endedRef.current) return;
      if (e.detail === "workout_button_clicked" && tourStepRef.current === "workout") {
        advance("workout_picking");
      }
      if (e.detail === "workout_generated" && (tourStepRef.current === "workout" || tourStepRef.current === "workout_picking")) {
        later(() => {
          if (tourStepRef.current === "workout" || tourStepRef.current === "workout_picking") advance("workout_ready");
        }, 600);
      }
      if (e.detail === "coach_message_sent" && tourStepRef.current === "coach_message") {
        advance("coach_replied");
      }
      if (e.detail === "first_exercise_clicked" && tourStepRef.current === "library_exercise") {
        // Waits there for Next (see PACED_STEPS).
        advance("library_exercise_clicked");
      }
      if (e.detail === "create_exercise_filled" && tourStepRef.current === "create_exercise") {
        advance("progress");
      }
      if (e.detail === "progress_logged" && tourStepRef.current === "progress_log") {
        advance("navigating_home");
        later(() => {
          if (tourStepRef.current === "navigating_home") advance("home_end");
        }, 1500);
      }
    };
    window.addEventListener("fitability-tour-action", handler);
    return () => window.removeEventListener("fitability-tour-action", handler);
  }, [advance, later]);

  // Dim + lock overlay: one light scrim behind every tour popup, at z-45 (below the
  // nav at z-50 and below the popup cards / glowing targets) so the rest of the page
  // is dimmed and blocked while the highlighted element stays bright and tappable.
  useEffect(() => {
    if (tourStep === "done") {
      removeBackdrop();
      return;
    }
    let el = document.getElementById("tour-backdrop");
    if (!el) {
      el = document.createElement("div");
      el.id = "tour-backdrop";
      el.setAttribute("aria-hidden", "true");
      el.style.cssText = "position:fixed;inset:0;z-index:45;background:rgba(0,0,0,0);transition:background 0.25s ease;";
      document.body.appendChild(el);
    }
    const hiddenSteps = ["coach_message", "coach_replied", "workout_picking", "workout_generated", "workout_ready", "library_exercise_clicked", "navigating_home", "progress_log"];
    const visible = tourStep && !demoRunning && !hiddenSteps.includes(tourStep);
    el.style.background = visible ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0)";
    const allowScroll = tourStep === "library_exercise" || tourStep === "coach" || tourStep === "coach_message";
    el.style.pointerEvents = (visible && !allowScroll) ? "auto" : "none";
  }, [tourStep, demoRunning]);

  // Moving the card is the action for the "move these cards" step.
  const onCardMoved = useCallback(() => {
    if (tourStepRef.current !== "drag_demo") return;
    setDragged(true);
    later(() => { if (tourStepRef.current === "drag_demo") advance("intro_2"); }, 1500);
  }, [advance, later]);

  useEffect(() => {
    if (tourStep !== "drag_demo") setDragged(false);
  }, [tourStep]);

  if (tourStep === "done") return null;

  return (
    <>
      {renderStep()}
      {askingSkip && <SkipTourDialog onKeepGoing={keepGoing} onLeave={leaveTour} />}
    </>
  );

  function renderStep() {
  const backFor = STOPS.indexOf(stopOf(tourStep)) > 0 ? goBack : undefined;
  const nextFor = doneStepsRef.current.has(tourStep) ? goNext : undefined;

  // ── Something to read: the page stays clear, and a bar at the bottom waits for Next ──
  if (PACED_STEPS[tourStep] && !demoRunning) {
    return (
      <>
        <div
          className="fixed inset-0 z-[100]"
          aria-hidden="true"
          style={{ pointerEvents: "auto", touchAction: "pan-y", userSelect: "none", background: "transparent" }}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        />
        <TourBar
          tourStep={tourStep}
          hint={PACED_STEPS[tourStep].hint}
          onBack={backFor}
          onNext={() => advance(PACED_STEPS[tourStep].next)}
          onSkip={askSkip}
          fixedPlace={PACED_STEPS[tourStep].place || "bottom"}
        />
      </>
    );
  }

  // ── A page is playing its own demo: show nothing over it ──
  if (demoRunning || DEMO_STEPS[tourStep]) {
    const blocksTaps = tourStep === "navigating_home";
    return (
      <>
        {blocksTaps && (
          // Short pause between two steps: scrolling still works, taps on the page do not
          <div
            className="fixed inset-0 z-[100]"
            aria-hidden="true"
            style={{ pointerEvents: "auto", touchAction: "pan-y", userSelect: "none", background: "transparent" }}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          />
        )}
        <p role="status" aria-live="polite" className="sr-only">{DEMO_STEPS[tourStep] || "Watch the short demo."}</p>
      </>
    );
  }

  // ── Steps where they tap one glowing thing on the page: a small bar away from it ──
  if (BAR_STEPS[tourStep]) {
    return (
      <>
        {tourStep === "workout" && (
          <style>{`
            @keyframes workout-btn-pulse {
              0%, 100% { transform: scale(1); }
              50%       { transform: scale(1.04); }
            }
            [data-tour-start-workout="true"] {
              animation: workout-btn-pulse 1.2s ease-in-out infinite !important;
              border: 2px solid var(--tour-glow) !important;
              outline: 2px solid var(--tour-glow) !important;
              outline-offset: 2px !important;
              pointer-events: auto !important;
              position: relative;
              z-index: 50;
            }
          `}</style>
        )}
        {tourStep === "library_exercise" && (
          <style>{`
            @keyframes exercise-pulse {
              0%, 100% { transform: scale(1); }
              50%       { transform: scale(1.04); }
            }
            [data-tour-first-exercise="true"] {
              animation: exercise-pulse 1.5s ease-in-out infinite !important; position: relative !important; z-index: 101 !important;
              border: 2px solid var(--tour-glow) !important;
              outline: 2px solid var(--tour-glow) !important;
              outline-offset: 2px !important;
              pointer-events: auto !important;
            }
            main, main * { pointer-events: auto !important; }
          `}</style>
        )}
        {tourStep === "create_exercise" && (
          <style>{`
            @keyframes create-pulse {
              0%, 100% { transform: scale(1); }
              50%      { transform: scale(1.04); }
            }
            [data-tour-create-exercise="true"] {
              animation: create-pulse 1.3s ease-in-out infinite !important; position: relative !important; z-index: 101 !important;
              border: 2px solid var(--tour-glow) !important;
              outline: 2px solid var(--tour-glow) !important;
              outline-offset: 2px !important;
              pointer-events: auto !important;
            }
            main, main * { pointer-events: auto !important; }
          `}</style>
        )}
        {tourStep === "progress_log" && (
          <style>{`
            @keyframes button-pulse {
              0%, 100% { transform: scale(1); }
              50%       { transform: scale(1.04); }
            }
            [data-tour-log-button="true"] {
              animation: button-pulse 1.5s ease-in-out infinite !important; position: relative !important; z-index: 101 !important;
              border: 2px solid var(--tour-glow) !important;
              outline: 2px solid var(--tour-glow) !important;
              outline-offset: 2px !important;
              pointer-events: auto !important;
            }
            main, main * { pointer-events: auto !important; }
          `}</style>
        )}
        <TourBar
          tourStep={tourStep}
          hint={BAR_STEPS[tourStep].hint}
          target={BAR_STEPS[tourStep].target}
          onBack={backFor}
          onNext={nextFor}
          onSkip={askSkip}
          arrow={!!BAR_STEPS[tourStep].arrow}
        />
      </>
    );
  }

  // ── WELCOME ──
  if (tourStep === "welcome") {
    return (
      <TourCard tourStep={tourStep} title="Welcome to FitAbility!" primaryLabel="Show me around" onPrimary={goNext} onSkip={askSkip}>
        <p>
          This is your Home. Here you check in each day, start your workout and see your streak. Would you like a short tour?
        </p>
        <ul className="space-y-1.5 text-left bg-muted/50 rounded-xl p-2.5 text-foreground">
          <li className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
            <span><strong>Coach</strong>: adjust workouts, ask questions</span>
          </li>
          <li className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
            <span><strong>Library</strong>: browse all safe exercises</span>
          </li>
          <li className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
            <span><strong>Progress</strong>: see your journey over time</span>
          </li>
        </ul>
      </TourCard>
    );
  }

  // ── MOVING THE CARDS — moves on once they move the card (a tap on the button or a drag) ──
  if (tourStep === "drag_demo") {
    return (
      <TourCard
        tourStep={tourStep}
        title="You can move these cards"
        primaryLabel={nextFor ? "Next" : undefined}
        onPrimary={nextFor}
        onBack={backFor}
        onSkip={askSkip}
        autoDemoDrag
        onUserDrag={onCardMoved}
      >
        <p>
          If a card is ever in your way, tap or drag the move button in its top corner. Try it now.
        </p>
        <p role="status" aria-live="polite" className="font-medium text-foreground">{dragged ? "You've got it!" : ""}</p>
      </TourCard>
    );
  }

  // ── EXPLAINER ──
  if (tourStep === "intro_2") {
    return (
      <TourCard tourStep={tourStep} title="You're in the tour" primaryLabel="Got it, let's go" onPrimary={goNext} onBack={backFor} onSkip={askSkip}>
        <p>
          All you do is tap the glowing button on each step. Sometimes the app then plays a short demo by itself: just watch, there is nothing to tap until the next glowing button. Some buttons are paused until the tour is done. Tap Back to go back a step, or Skip tour to leave at any time.
        </p>
      </TourCard>
    );
  }

  // ── COACH ──
  if (tourStep === "coach") {
    return (
      <TourCard tourStep={tourStep} title="Meet your Coach" primaryLabel={nextFor ? "Next" : undefined} onPrimary={nextFor} onBack={backFor} onSkip={askSkip}>
        <p>
          Your Coach adjusts your workouts and remembers your conditions. Tap the glowing Coach button in the menu.
        </p>
      </TourCard>
    );
  }

  // ── LIBRARY ──
  if (tourStep === "library") {
    return (
      <TourCard tourStep={tourStep} title="Your Exercise Library" primaryLabel={nextFor ? "Next" : undefined} onPrimary={nextFor} onBack={backFor} onSkip={askSkip}>
        <p>
          Browse exercises that fit your abilities, and add your own. Tap the glowing Library button in the menu.
        </p>
      </TourCard>
    );
  }

  // ── PROGRESS ──
  if (tourStep === "progress") {
    return (
      <TourCard tourStep={tourStep} title="Track your progress" primaryLabel={nextFor ? "Next" : undefined} onPrimary={nextFor} onBack={backFor} onSkip={askSkip}>
        <p>
          Last stop. Tap the glowing Progress button in the menu to see how to log how things are going.
        </p>
      </TourCard>
    );
  }

  // ── HOME END — the last card. Its button ends the tour. ──
  if (tourStep === "home_end") {
    return (
      <TourCard tourStep={tourStep} title="You're all set!" primaryLabel="Finish the tour" onPrimary={() => endTour("finish")} onBack={backFor}>
        <p>
          You now know the main parts of the app. Check in each day, start your workout from Home, and ask your Coach when you have a question or want to change your plan.
        </p>
      </TourCard>
    );
  }

  // An unknown step can never leave the page locked: show a way out.
  return <TourBar tourStep={tourStep} hint="The tour is running." onBack={backFor} onSkip={askSkip} />;
  }
}
