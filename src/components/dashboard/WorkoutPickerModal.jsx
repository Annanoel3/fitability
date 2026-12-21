import React, { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { X, Dumbbell, Heart, Wind, Layers, Zap, Check } from "lucide-react";
import TapIndicator from "@/components/onboarding/TapIndicator";
import { scrollIntoScrollableParent } from "@/lib/tourScroll";
import { isOwnKey, trapTabKey } from "@/lib/dialogFocus";

const WORKOUT_TYPES = [
  { id: "strength", label: "Strength", icon: Dumbbell, desc: "Build muscle & power" },
  { id: "cardio", label: "Cardio", icon: Heart, desc: "Heart health & endurance" },
  { id: "flexibility", label: "Flexibility", icon: Wind, desc: "Stretch & mobility" },
  { id: "balance", label: "Balance", icon: Layers, desc: "Stability & coordination" },
  { id: "mixed", label: "Mixed / Surprise me", icon: Zap, desc: "A bit of everything" },
];

const INTENSITIES = [
  { id: "gentle", label: "Gentle", desc: "Very light, restorative" },
  { id: "easy", label: "Easy", desc: "Low effort, comfortable" },
  { id: "moderate", label: "Moderate", desc: "Somewhat challenging" },
  { id: "challenging", label: "Challenging", desc: "Push my limits safely" },
];

export default function WorkoutPickerModal({ onConfirm, onClose }) {
  const [types, setTypes] = useState([]);
  const [intensity, setIntensity] = useState(null);
  const [demoCaption, setDemoCaption] = useState("");
  const [demoPressing, setDemoPressing] = useState(false);
  const [tapTarget, setTapTarget] = useState(null); // "strength" | "cardio" | "easy" | "generate"
  const [demoClosing, setDemoClosing] = useState(false); // the demo fades out instead of vanishing
  const timersRef = useRef([]);
  const dialogRef = useRef(null);
  const titleRef = useRef(null);

  // Refs for each button that gets tapped during the demo
  const btnRefs = {
    strength: useRef(null),
    cardio: useRef(null),
    easy: useRef(null),
    generate: useRef(null),
  };

  const isTourPicking = typeof window !== "undefined" &&
    (window.fitabilityTourStep === "workout_picking" || window.fitabilityTourStep === "workout");

  useEffect(() => {
    if (!isTourPicking) return;
    // Helper: flash tap indicator on a button for 600ms
    const flashTap = (key, at) => setTimeout(() => {
      setTapTarget(key);
      scrollIntoScrollableParent(btnRefs[key]?.current);
      setTimeout(() => setTapTarget(null), 600);
    }, at);

    // Paced so each tap can be followed: about a second and a half between taps, the pressed
    // button stays on screen for two seconds, then the pop-up fades out instead of vanishing.
    const t1 = setTimeout(() => setDemoCaption("Pick the kinds of movement you want. You can choose more than one."), 200);
    const tap1 = flashTap("strength", 1200);
    const t2 = setTimeout(() => setTypes(["strength"]), 1300);
    const tap2 = flashTap("cardio", 2700);
    const t3 = setTimeout(() => setTypes(["strength", "cardio"]), 2800);
    const t4 = setTimeout(() => setDemoCaption("Then choose how hard to push today."), 4000);
    const tap3 = flashTap("easy", 5300);
    const t5 = setTimeout(() => setIntensity("easy"), 5400);
    const t6a = setTimeout(() => setDemoCaption("Now tapping Build my workout…"), 6600);
    const tap4 = flashTap("generate", 7600);
    const t6 = setTimeout(() => setDemoPressing(true), 7700);
    const t6b = setTimeout(() => setDemoClosing(true), 9700);
    const t7 = setTimeout(() => {
      // If the tour was skipped while this demo was running, just close without making a workout.
      const stillInTour = window.fitabilityTourStep === "workout_picking" || window.fitabilityTourStep === "workout";
      if (stillInTour) onConfirm({ workoutTypes: ["strength", "cardio"], intensity: "easy" });
      onClose();
    }, 10200);
    timersRef.current = [t1, t2, t3, t4, t5, t6a, t6, t6b, t7, tap1, tap2, tap3, tap4];
    return () => timersRef.current.forEach(clearTimeout);
  }, []); // Runs once, when the pop-up opens.

  // When the pop-up opens, focus moves to its title (a screen reader reads it).
  // When it closes, focus goes back to the button that opened it.
  useEffect(() => {
    const opener = document.activeElement;
    titleRef.current?.focus();
    return () => {
      try { if (opener && document.contains(opener)) opener.focus(); } catch { /* the button is gone */ }
    };
  }, []);

  const handleKeyDown = (e) => {
    if (e.key === "Escape" && isOwnKey(e, dialogRef.current) && !isTourPicking) { e.stopPropagation(); onClose(); return; }
    trapTabKey(e, dialogRef.current);
  };

  const toggleType = (id) => {
    if (isTourPicking) return;
    setTypes(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);
  };

  const handleConfirm = () => {
    onConfirm({ workoutTypes: types, intensity });
    onClose();
  };

  const canConfirm = types.length > 0 && intensity;

  return (
    <div ref={dialogRef} onKeyDown={handleKeyDown} className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="picker-title" style={{ transition: "opacity 0.45s ease", opacity: demoClosing ? 0 : 1 }}>
      {isTourPicking && <div className="absolute inset-0 z-[60]" aria-hidden="true" />}
      {/* The bottom margin is the real height of the bottom navigation (set by AppLayout), so the last button is never under it. */}
      <div
        className="bg-card rounded-2xl border border-border w-full max-w-md shadow-2xl flex flex-col max-h-[90vh] my-auto md:my-0"
        style={{ marginBottom: "calc(var(--app-bottom-nav-height, 0px) + 0.5rem)" }}
      >
        {isTourPicking && (
          <div className="tour-demo-label mt-3">DEMO</div>
        )}
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 flex-shrink-0">
          <h2 id="picker-title" ref={titleRef} tabIndex={-1} className="font-heading font-bold text-lg outline-none">Choose Your Workout</h2>
          {!isTourPicking && (
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 min-w-[2.75rem] min-h-[2.75rem] flex items-center justify-center rounded-full hover:bg-muted text-muted-foreground">
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>
        {demoCaption && (
          <p className="px-5 pb-2 text-sm text-primary font-medium" role="status" aria-live="polite">{demoCaption}</p>
        )}

        <div className="overflow-y-auto flex-1 px-5 pt-1 space-y-5">
          {/* Workout Type */}
          <div>
            <p className="text-sm font-semibold text-foreground mb-2">What type of workout? Choose one or more.</p>
            <div className="grid grid-cols-2 gap-2">
              {WORKOUT_TYPES.map(t => {
                const Icon = t.icon;
                const selected = types.includes(t.id);
                return (
                  <button
                    key={t.id}
                    ref={btnRefs[t.id]}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleType(t.id)}
                    className={`relative flex flex-col items-start gap-1.5 p-3 pr-9 rounded-xl border-2 text-left transition-all ${
                      selected
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40"
                    } ${t.id === "mixed" ? "col-span-2" : ""}`}
                  >
                    <Icon className={`w-5 h-5 flex-shrink-0 ${selected ? "text-primary" : ""}`} aria-hidden="true" />
                    {/* Icon above the words, so the words get the whole width and never break in the middle. */}
                    <div className="min-w-0 w-full">
                      <div className={`text-sm font-semibold ${selected ? "text-foreground" : ""}`}>{t.label}</div>
                      <div className="text-xs text-muted-foreground">{t.desc}</div>
                    </div>
                    {/* A tick as well as the colour, so the choice does not depend on colour alone. */}
                    {selected && <Check className="absolute top-2.5 right-2.5 w-5 h-5 text-primary" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Intensity */}
          <div>
            <p className="text-sm font-semibold text-foreground mb-2">How intense?</p>
            <div className="grid grid-cols-2 gap-2">
              {INTENSITIES.map(i => {
                const selected = intensity === i.id;
                return (
                  <button
                    key={i.id}
                    ref={btnRefs[i.id]}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setIntensity(i.id)}
                    className={`min-h-[2.75rem] p-3 rounded-xl border-2 text-left transition-all ${
                      selected
                        ? "border-primary bg-primary/10"
                        : "border-border bg-background hover:border-primary/40"
                    }`}
                  >
                    <div className={`flex items-center gap-1.5 text-sm font-semibold ${selected ? "text-foreground" : "text-muted-foreground"}`}>
                      {selected && <Check className="w-4 h-4 flex-shrink-0 text-primary" aria-hidden="true" />}
                      {i.label}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">{i.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>



        </div>

        {/* Sticky footer button */}
         <div className="px-5 pb-5 pt-3 flex-shrink-0 border-t border-border">
           <p id="picker-hint" className="text-xs text-muted-foreground mb-2">{canConfirm ? "Ready when you are." : "Choose at least one type and one intensity."}</p>
           <Button
             ref={btnRefs.generate}
             onClick={handleConfirm}
             disabled={!canConfirm}
             aria-describedby="picker-hint"
             className={demoPressing ? "w-full h-12 text-base tour-done-btn" : "w-full h-12 text-base"}
           >
             {demoPressing ? (
               <>
                 <Check className="w-5 h-5 mr-2" aria-hidden="true" />
                 Got it!
               </>
             ) : (
               "Build my workout"
             )}
           </Button>
         </div>
      </div>

      {/* Tap indicators — rendered above everything during demo */}
      {isTourPicking && (
        <>
          <TapIndicator targetRef={btnRefs.strength} active={tapTarget === "strength"} />
          <TapIndicator targetRef={btnRefs.cardio} active={tapTarget === "cardio"} />
          <TapIndicator targetRef={btnRefs.easy} active={tapTarget === "easy"} />
          <TapIndicator targetRef={btnRefs.generate} active={tapTarget === "generate"} />
        </>
      )}
    </div>
  );
}