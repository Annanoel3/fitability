import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Bot, BookOpen, TrendingUp, ArrowRight, ArrowLeft, Move } from "lucide-react";
import { Button } from "@/components/ui/button";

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
  /* Tour action buttons — violet, dark enough for white text to be easy to read */
  .tour-card button.tour-primary,
  .tour-bar button.tour-primary {
    background-color: #6d28d9 !important;
    color: #ffffff !important;
    box-shadow: 0 0 14px 3px rgba(196, 181, 253, 0.45) !important;
    border: none !important;
  }
  .tour-card button.tour-primary:hover,
  .tour-bar button.tour-primary:hover {
    background-color: #5b21b6 !important;
  }
  @keyframes tour-demo-pulse {
    0%, 100% { opacity: 0.6; transform: scale(1); }
    50%      { opacity: 1;   transform: scale(1.08); }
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
    background: rgba(196, 181, 253, 0.18);
    border-radius: 0.375rem;
    width: fit-content;
  }
  @media (prefers-reduced-motion: reduce) {
    .tour-card, .tour-overlay, .tour-demo-label, .tour-tour-label { animation: none !important; }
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

let tourRunning = false;
let guardInstalled = false;

// A page can still send a tour step a moment after the tour has ended (its own timer
// was already running). Without this, that late event would lock the navigation again
// with no tour on screen. The guard answers any such event with "done".
function installUnlockGuard() {
  if (guardInstalled || typeof window === "undefined") return;
  guardInstalled = true;
  window.addEventListener("fitability-tour-step-change", (e) => {
    const step = e.detail && e.detail.tourStep;
    if (tourRunning || !step || step === "done") return;
    setTimeout(() => {
      if (!tourRunning) broadcastStep("done");
    }, 0);
  });
}

function removeBackdrop() {
  if (typeof document === "undefined") return;
  const el = document.getElementById("tour-backdrop");
  if (el) el.remove();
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
    return () => {
      [t1, t2, t3, t4].forEach(clearTimeout);
      autoAnimating.current = false;
    };
  }, [autoDemoDrag]);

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
    autoAnimating.current = false;
    setDemoAnimating(false);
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
    autoAnimating.current = false;
    setDemoAnimating(false);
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
          <div className="flex items-center justify-between">
            <span className="w-11" aria-hidden="true" />
            <div className="tour-tour-label" aria-hidden="true">DEMO MODE</div>
            <button
              type="button"
              onClick={moveByTap}
              onTouchStart={(e) => { e.stopPropagation(); const t = e.touches[0]; startDrag(t.clientX, t.clientY); }}
              onMouseDown={(e) => { e.stopPropagation(); startDrag(e.clientX, e.clientY); }}
              className="w-11 h-11 -mr-3 flex items-center justify-center rounded-lg cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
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
              {(onBack || onSkip) && (
                <div className="flex items-center justify-between gap-2">
                  {onBack ? (
                    <button
                      type="button"
                      onClick={onBack}
                      className="min-h-11 px-3 inline-flex items-center gap-1 text-sm font-medium text-foreground rounded-lg hover:bg-muted/60"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back
                    </button>
                  ) : <span />}
                  {onSkip ? (
                    <button
                      type="button"
                      onClick={onSkip}
                      className="min-h-11 px-3 text-sm font-medium text-foreground underline underline-offset-4 rounded-lg hover:bg-muted/60"
                    >
                      Skip tour
                    </button>
                  ) : <span />}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Steps with no card (a page is showing its own demo, or waiting for one tap) get this
// small bar instead, so "Next" and "Skip tour" are still there and the step is announced.
function TourBar({ tourStep, hint, onNext, onSkip }) {
  const barRef = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => barRef.current?.focus({ preventScroll: true }), 60);
    return () => clearTimeout(t);
  }, [tourStep]);

  return (
    <div className="fixed top-0 left-0 right-0 z-[110] flex justify-center px-3 pt-2 pointer-events-none">
      <div
        ref={barRef}
        role="region"
        aria-label="App tour"
        tabIndex={-1}
        className="tour-bar pointer-events-auto w-full max-w-md bg-card border border-border rounded-2xl shadow-xl px-3 py-2 outline-none"
      >
        <div className="flex items-center gap-2">
          <span className="tour-demo-label !m-0 flex-shrink-0" aria-hidden="true">DEMO MODE</span>
          <p role="status" aria-live="polite" className="flex-1 text-sm text-foreground">{hint}</p>
        </div>
        <div className="flex items-center justify-end gap-2 mt-1">
          <button
            type="button"
            onClick={onSkip}
            className="min-h-11 px-3 text-sm font-medium text-foreground underline underline-offset-4 rounded-lg hover:bg-muted/60"
          >
            Skip tour
          </button>
          <Button type="button" className="tour-primary h-11 gap-2" onClick={onNext}>
            Next <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

const BAR_HINTS = {
  workout_picking: "This is a short demo of choosing a workout. It finishes by itself.",
  coach_message: "Tap the glowing Send button to send this message to your Coach.",
  library_exercise: "Tap the first exercise in the list to open it.",
  library_exercise_clicked: "Take a moment to look at the exercise.",
  create_exercise: "Tap the glowing Create Exercise button to see how to add your own exercise.",
  progress_log: "Tap the glowing Log Progress button to see how to log your day.",
  navigating_home: "Going back to Home.",
};

export default function OnboardingTour({ profile, onComplete }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [tourStep, setTourStep] = useState("welcome");
  const [dragged, setDragged] = useState(false);
  const tourStepRef = useRef("welcome");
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
    if (window.location.pathname !== path) navigate(path);
  }, [navigate]);

  const advance = useCallback((step) => {
    if (endedRef.current) return;
    tourStepRef.current = step;
    setTourStep(step);
    broadcastStep(step);
    // Make sure the right page is showing for each step
    if (step === "intro_2" || step === "welcome" || step === "workout" || step === "drag_demo") goTo("/");
    if (step === "library_exercise") goTo("/exercises");
    if (step === "progress_log") goTo("/progress");
    if (step === "home_end") goTo("/");
  }, [goTo]);

  // The ONE way out of the tour: Skip tour, Escape, and the last card all come here.
  // It always unlocks the page first, then closes the tour on screen, and only then
  // saves that the tour is finished — so a failed save can never keep the tour open.
  const endTour = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    tourRunning = false;
    clearTimers();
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
  }, [clearTimers]);

  // Start: tell the other pages the tour is on. Leaving without finishing unlocks them again.
  useEffect(() => {
    tourRunning = true;
    installUnlockGuard();
    broadcastStep(tourStepRef.current);
    return () => {
      clearTimers();
      removeBackdrop();
      if (!endedRef.current) {
        tourRunning = false;
        broadcastStep("done");
      }
    };
  }, [clearTimers]);

  // Escape closes the tour from any step.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") endTour();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [endTour]);

  // When the person taps a highlighted navigation button, move to the next step
  useEffect(() => {
    if (tourStep === "coach" && location.pathname === "/coach") {
      later(() => { if (tourStepRef.current === "coach") advance("coach_message"); }, 400);
    }
    if (tourStep === "library" && location.pathname === "/exercises") {
      later(() => { if (tourStepRef.current === "library") advance("library_exercise"); }, 400);
    }
    if (tourStep === "progress" && location.pathname === "/progress") {
      later(() => { if (tourStepRef.current === "progress") advance("progress_log"); }, 100);
    }
  }, [location.pathname, tourStep, advance, later]);

  // Step changes sent by other pages
  useEffect(() => {
    const stepHandler = (e) => {
      if (endedRef.current) return;
      const newStep = e.detail?.tourStep;
      if (newStep !== undefined && newStep !== null && newStep !== tourStepRef.current) {
        tourStepRef.current = newStep;
        setTourStep(newStep);
      }
    };
    window.addEventListener("fitability-tour-step-change", stepHandler);
    return () => window.removeEventListener("fitability-tour-step-change", stepHandler);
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
          if (tourStepRef.current === "workout" || tourStepRef.current === "workout_picking") advance("coach");
        }, 1500);
      }
      if (e.detail === "coach_message_sent" && tourStepRef.current === "coach_message") {
        advance("library");
      }
      if (e.detail === "first_exercise_clicked" && tourStepRef.current === "library_exercise") {
        advance("library_exercise_clicked");
        later(() => {
          if (tourStepRef.current === "library_exercise_clicked") advance("create_exercise");
        }, 2000);
      }
      if (e.detail === "create_exercise_filled" && tourStepRef.current === "create_exercise") {
        advance("progress");
      }
      if (e.detail === "progress_logged" && tourStepRef.current === "progress_log") {
        advance("navigating_home");
        later(() => {
          if (tourStepRef.current === "navigating_home") advance("home_end");
        }, 800);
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
    const hiddenSteps = ["coach_message", "workout_picking", "library_exercise_clicked", "navigating_home", "progress_log"];
    const visible = tourStep && !hiddenSteps.includes(tourStep);
    el.style.background = visible ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0)";
    const allowScroll = tourStep === "library_exercise" || tourStep === "coach" || tourStep === "coach_message";
    el.style.pointerEvents = (visible && !allowScroll) ? "auto" : "none";
  }, [tourStep]);

  // "Next" on any card or bar: every step can be passed with a plain tap.
  const goNext = useCallback(() => {
    switch (tourStepRef.current) {
      case "welcome": advance("drag_demo"); break;
      case "drag_demo": advance("intro_2"); break;
      case "intro_2": advance("workout"); break;
      case "workout":
      case "workout_picking":
      case "workout_generated":
        advance("coach");
        break;
      case "coach":
        goTo("/coach");
        advance("coach_message");
        break;
      case "coach_message": advance("library"); break;
      case "library": advance("library_exercise"); break;
      case "library_exercise":
      case "library_exercise_clicked":
        advance("create_exercise");
        break;
      case "create_exercise": advance("progress"); break;
      case "progress": advance("progress_log"); break;
      case "progress_log":
      case "navigating_home":
        advance("home_end");
        break;
      default:
        endTour();
    }
  }, [advance, goTo, endTour]);

  useEffect(() => {
    if (tourStep !== "drag_demo") setDragged(false);
  }, [tourStep]);

  if (tourStep === "done") return null;

  // ── Steps without a card: a small bar with the hint, Next and Skip tour ──
  if (BAR_HINTS[tourStep]) {
    const blocksTaps = tourStep === "library_exercise_clicked" || tourStep === "navigating_home";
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
        {tourStep === "library_exercise" && (
          <style>{`
            @keyframes exercise-pulse {
              0%, 100% { transform: scale(1); }
              50%       { transform: scale(1.04); }
            }
            [data-tour-first-exercise="true"] {
              animation: exercise-pulse 1.5s ease-in-out infinite !important; position: relative !important; z-index: 101 !important;
              border: 2px solid var(--tour-glow, #c4b5fd) !important;
              outline: 2px solid var(--tour-glow, #c4b5fd) !important;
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
              border: 2px solid var(--tour-glow, #c4b5fd) !important;
              outline: 2px solid var(--tour-glow, #c4b5fd) !important;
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
              border: 2px solid var(--tour-glow, #c4b5fd) !important;
              outline: 2px solid var(--tour-glow, #c4b5fd) !important;
              outline-offset: 2px !important;
              pointer-events: auto !important;
            }
            main, main * { pointer-events: auto !important; }
          `}</style>
        )}
        <TourBar tourStep={tourStep} hint={BAR_HINTS[tourStep]} onNext={goNext} onSkip={endTour} />
      </>
    );
  }

  // ── WELCOME ──
  if (tourStep === "welcome") {
    return (
      <TourCard tourStep={tourStep} title="Welcome to FitAbility!" primaryLabel="Show me around" onPrimary={goNext} onSkip={endTour}>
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

  // ── MOVING THE CARDS — a plain tap on the move button is enough; dragging also works ──
  if (tourStep === "drag_demo") {
    return (
      <TourCard
        tourStep={tourStep}
        title="You can move these cards"
        primaryLabel="Next"
        onPrimary={goNext}
        onSkip={endTour}
        autoDemoDrag
        onUserDrag={() => setDragged(true)}
      >
        <p>
          If a card is in your way, tap the move button in its top corner. Each tap sends the card to the top, the bottom or the middle of the screen. You can also drag the button.
        </p>
        <p role="status" aria-live="polite">{dragged ? "You've got it! Tap Next to go on." : ""}</p>
      </TourCard>
    );
  }

  // ── EXPLAINER ──
  if (tourStep === "intro_2") {
    return (
      <TourCard tourStep={tourStep} title="You're in the tour" primaryLabel="Got it, let's go" onPrimary={goNext} onSkip={endTour}>
        <p>
          Follow the glowing buttons. Tap where they point, or tap Next on a card to move on. Some buttons are paused until the tour is done. You can tap Skip tour at any time.
        </p>
      </TourCard>
    );
  }

  // ── WORKOUT — the glowing button on Home stays tappable ──
  if (tourStep === "workout" || tourStep === "workout_generated") {
    return (
      <TourCard tourStep={tourStep} title="Start your first workout" primaryLabel="Next" onPrimary={goNext} onSkip={endTour} startAtTop focusTarget='[data-tour-start-workout="true"]'>
        <style>{`
          @keyframes workout-btn-pulse {
            0%, 100% { transform: scale(1); }
            50%       { transform: scale(1.04); }
          }
          [data-tour-start-workout="true"] {
            animation: workout-btn-pulse 1.2s ease-in-out infinite !important;
            border: 2px solid var(--tour-glow, #c4b5fd) !important;
            outline: 2px solid var(--tour-glow, #c4b5fd) !important;
            outline-offset: 2px !important;
            pointer-events: auto !important;
            position: relative;
            z-index: 50;
          }
        `}</style>
        <p>
          Tap the glowing button below to pick a workout type and how hard it is. Or tap Next to move on.
        </p>
      </TourCard>
    );
  }

  // ── COACH ──
  if (tourStep === "coach") {
    return (
      <TourCard tourStep={tourStep} title="Meet your Coach" primaryLabel="Next" onPrimary={goNext} onSkip={endTour}>
        <p>
          Your Coach adjusts your workouts and remembers your conditions. Tap the glowing Coach button in the menu, or tap Next.
        </p>
      </TourCard>
    );
  }

  // ── LIBRARY ──
  if (tourStep === "library") {
    return (
      <TourCard tourStep={tourStep} title="Your Exercise Library" primaryLabel="Next" onPrimary={goNext} onSkip={endTour}>
        <p>
          Browse exercises that fit your abilities, and add your own. Tap the glowing Library button in the menu, or tap Next.
        </p>
      </TourCard>
    );
  }

  // ── PROGRESS ──
  if (tourStep === "progress") {
    return (
      <TourCard tourStep={tourStep} title="Track your progress" primaryLabel="Next" onPrimary={goNext} onSkip={endTour}>
        <p>
          Last stop. Tap the glowing Progress button in the menu to log how things are going, or tap Next.
        </p>
      </TourCard>
    );
  }

  // ── HOME END — the last card. Its button ends the tour. ──
  if (tourStep === "home_end") {
    return (
      <TourCard tourStep={tourStep} title="You're all set!" primaryLabel="Finish the tour" onPrimary={endTour} onSkip={endTour}>
        <p>
          You now know the main parts of the app. Check in each day, start your workout from Home, and ask your Coach when you have a question or want to change your plan.
        </p>
      </TourCard>
    );
  }

  // An unknown step can never leave the page locked: show a way out.
  return <TourBar tourStep={tourStep} hint="The tour is running." onNext={goNext} onSkip={endTour} />;
}
