import React, { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { X, Dumbbell, Heart, Wind, Layers, Zap, Check } from "lucide-react";
import TapIndicator from "@/components/onboarding/TapIndicator";
import DemoNote from "@/components/onboarding/DemoNote";
import { scrollIntoScrollableParent, slowScrollTo } from "@/lib/tourScroll";
import { isOwnKey, trapTabKey } from "@/lib/dialogFocus";
import { PLACES, rememberedPlace, rememberPlace } from "@/lib/workoutPlace";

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

export default function WorkoutPickerModal({ onConfirm, onClose, places = [] }) {
  // The spot the whole workout is done in. Starts on the one they used last time, or their usual one.
  const [place, setPlace] = useState(() => (places.includes(rememberedPlace()) ? rememberedPlace() : places[0] || ""));
  const [types, setTypes] = useState([]);
  const [intensity, setIntensity] = useState(null);
  const [demoCaption, setDemoCaption] = useState("");
  const [demoPressing, setDemoPressing] = useState(false);
  const [tapTarget, setTapTarget] = useState(null); // "strength" | "cardio" | "easy" | "generate"
  const [demoClosing, setDemoClosing] = useState(false); // the demo fades out instead of vanishing
  const timersRef = useRef([]);
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  const listRef = useRef(null);
  const skipDemoRef = useRef(null);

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
    // Helper: show the tap pointer on a button for a second and a half
    const flashTap = (key, at) => setTimeout(() => {
      setTapTarget(key);
      scrollIntoScrollableParent(btnRefs[key]?.current);
      setTimeout(() => setTapTarget(null), 1500);
    }, at);

    // Slow on purpose (a tester asked for it, Dec 24 2026): some people need longer to read and
    // take in each step. First the whole list scrolls by, so nothing looks left out, then each
    // tap gets about three seconds, and the pressed button stays for two and a half.
    let stopScroll = () => {};
    const t0 = setTimeout(() => setDemoCaption("Step 1 of 4: a look at everything you can choose."), 300);
    const s1 = setTimeout(() => { const el = listRef.current; if (el) stopScroll = slowScrollTo(el, el.scrollHeight, 3000); }, 2500);
    const s2 = setTimeout(() => { stopScroll(); const el = listRef.current; if (el) stopScroll = slowScrollTo(el, 0, 2000); }, 8000);
    const t1 = setTimeout(() => setDemoCaption("Step 2 of 4: picking the kinds of movement. You can choose more than one."), 10500);
    const tap1 = flashTap("strength", 13400);
    const t2 = setTimeout(() => setTypes(["strength"]), 13600);
    const tap2 = flashTap("cardio", 16400);
    const t3 = setTimeout(() => setTypes(["strength", "cardio"]), 16600);
    const t4 = setTimeout(() => setDemoCaption("Step 3 of 4: choosing how hard to push today."), 19500);
    const tap3 = flashTap("easy", 22400);
    const t5 = setTimeout(() => setIntensity("easy"), 22600);
    const t6a = setTimeout(() => setDemoCaption("Step 4 of 4: tapping Build my workout."), 25500);
    const tap4 = flashTap("generate", 28300);
    const t6 = setTimeout(() => setDemoPressing(true), 28500);
    const t6b = setTimeout(() => setDemoClosing(true), 31000);
    const finish = () => {
      stopScroll();
      timersRef.current.forEach(clearTimeout);
      // If the tour was skipped while this demo was running, just close without making a workout.
      const stillInTour = window.fitabilityTourStep === "workout_picking" || window.fitabilityTourStep === "workout";
      if (stillInTour) onConfirm({ workoutTypes: ["strength", "cardio"], intensity: "easy" });
      onClose();
    };
    const t7 = setTimeout(finish, 31500);
    timersRef.current = [t0, s1, s2, t1, t2, t3, t4, t5, t6a, t6, t6b, t7, tap1, tap2, tap3, tap4];
    // "Skip this demo" in the corner ends it early, for anyone who does not want to watch it all.
    skipDemoRef.current = finish;
    return () => { stopScroll(); timersRef.current.forEach(clearTimeout); skipDemoRef.current = null; };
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
    if (place) rememberPlace(place);
    onConfirm({ workoutTypes: types, intensity, place });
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
          <DemoNote className="mx-4 mt-4" text={demoCaption || "Starting…"} onSkip={() => skipDemoRef.current && skipDemoRef.current()} />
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

        <div ref={listRef} className="overflow-y-auto flex-1 px-5 pt-1 space-y-5">
          {/* Where: one workout stays in one spot */}
          {places.length > 1 && !isTourPicking && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2">Where will you do it? The whole workout stays in one spot.</p>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
                {places.map((id) => {
                  const selected = place === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPlace(id)}
                      className={`min-h-[2.75rem] p-3 rounded-xl border-2 text-left transition-all ${
                        selected ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/40"
                      }`}
                    >
                      <div className={`flex items-center gap-1.5 text-sm font-semibold ${selected ? "text-foreground" : "text-muted-foreground"}`}>
                        {selected && <Check className="w-4 h-4 flex-shrink-0 text-primary" aria-hidden="true" />}
                        {PLACES[id].label}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">{PLACES[id].desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Workout Type */}
          <div>
            <p className="text-sm font-semibold text-foreground mb-2">What type of workout? Choose one or more.</p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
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
                    } ${t.id === "mixed" ? "col-span-full" : ""}`}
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
            <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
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