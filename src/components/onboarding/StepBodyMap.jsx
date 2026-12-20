import React, { useState, useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import { Shield, AlertCircle, Check } from "lucide-react";
import {
  ZONES,
  BODY_PICTURE_RATIO,
  zoneLabel,
  markZone,
  unmarkZone,
  clearAllZones,
} from "@/components/onboarding/onboardingData";
import { scrollBehavior } from "@/lib/motion";

const FRONT_SVG = "https://media.base44.com/images/public/6a2e01da2bef77611a127149/e4407373c_bodyfront.svg";
const BACK_SVG = "https://media.base44.com/images/public/6a2e01da2bef77611a127149/a805393a8_bodyback.svg";

// The picture is 35rem tall so that every zone gets its own 44px tap target with no overlap
// (the closest zones are 8% of the height apart). rem lets the Large Text setting scale it.
const PICTURE_H_REM = 35;
const PICTURE_W_REM = PICTURE_H_REM * BODY_PICTURE_RATIO;

// A small question box: used before something the person wrote would be removed,
// and for the "check the back view" reminder. Focus moves into it and Escape closes it.
function ConfirmBox({ title, text, primary, secondary, onEscape }) {
  const firstRef = useRef(null);
  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") onEscape(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="bodymap-confirm-title"
        aria-describedby="bodymap-confirm-text"
        className="bg-card rounded-2xl p-6 max-w-sm w-full text-center shadow-xl border border-border space-y-4"
      >
        <div className="flex justify-center">
          <AlertCircle className="w-10 h-10 text-accent" aria-hidden="true" />
        </div>
        <h3 id="bodymap-confirm-title" className="text-lg font-heading font-bold text-foreground">{title}</h3>
        <p id="bodymap-confirm-text" className="text-sm text-muted-foreground">{text}</p>
        <div className="flex flex-col gap-2">
          <button
            ref={firstRef}
            type="button"
            onClick={primary.onClick}
            className="w-full min-h-11 py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm"
          >
            {primary.label}
          </button>
          <button
            type="button"
            onClick={secondary.onClick}
            className="w-full min-h-11 py-3 rounded-xl border border-border font-semibold text-sm text-foreground"
          >
            {secondary.label}
          </button>
        </div>
      </div>
    </div>
  );
}

const StepBodyMap = forwardRef(function StepBodyMap({ data, onChange, onAdvance }, ref) {
  const [view, setView] = useState("front");
  const [viewedBack, setViewedBack] = useState(false);
  const [showBackConfirm, setShowBackConfirm] = useState(false);
  // People who come back with areas already marked (resume or edit) are not reminded again.
  const [skipBackNudge, setSkipBackNudge] = useState(() => (data.marked_zones || []).length > 0);
  const [pendingRemoval, setPendingRemoval] = useState(null); // { kind: "zone", id } | { kind: "all" }
  const [announcement, setAnnouncement] = useState("");
  const marked = data.marked_zones || [];
  const descriptions = data.zone_descriptions || {};
  const noBodyAreas = data.no_body_areas || false;
  const toggleRef = useRef(null);

  const backOnlyMarked = marked.some((id) => {
    const zone = ZONES.find((z) => z.id === id);
    return zone && zone.back && !zone.front;
  });

  useImperativeHandle(ref, () => ({
    requestAdvance: () => {
      if (skipBackNudge || viewedBack || backOnlyMarked || noBodyAreas) return true;
      setShowBackConfirm(true);
      return false;
    },
  }));

  // No scrollIntoView on mount — the parent Onboarding.jsx handles scroll reset.

  const showView = (v) => {
    setView(v);
    if (v === "back") setViewedBack(true);
  };

  // One zone is either marked or not, on both views and in the list.
  // Un-marking also clears that zone's pain rating and description.
  const toggle = (id) => {
    const label = zoneLabel(id);
    if (!marked.includes(id)) {
      onChange(markZone(data, id));
      setAnnouncement(`${label} marked.`);
      return;
    }
    if ((descriptions[id] || "").trim()) {
      // Something was written about this area. Ask before it is removed.
      setPendingRemoval({ kind: "zone", id });
      return;
    }
    onChange(unmarkZone(data, id));
    setAnnouncement(`${label} removed.`);
  };

  const chooseNoAreas = () => {
    if (noBodyAreas) {
      onChange({ no_body_areas: false });
      setAnnouncement("No affected areas is off.");
      return;
    }
    if (marked.length > 0) {
      setPendingRemoval({ kind: "all" });
      return;
    }
    onChange({ ...clearAllZones(data), no_body_areas: true });
    setAnnouncement("No affected areas is on.");
  };

  const confirmRemoval = () => {
    const pending = pendingRemoval;
    setPendingRemoval(null);
    if (!pending) return;
    if (pending.kind === "all") {
      onChange({ ...clearAllZones(data), no_body_areas: true });
      setAnnouncement("All areas removed. No affected areas is on.");
    } else {
      onChange(unmarkZone(data, pending.id));
      setAnnouncement(`${zoneLabel(pending.id)} removed.`);
    }
  };

  const visibleZones = ZONES.filter((z) => (view === "front" ? z.front !== null : z.back !== null));

  return (
    <div className="space-y-4">
      <div className="text-center">
        <h2 className="text-2xl font-heading font-bold text-foreground">Where do you have pain or issues?</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Tap a body part on the picture to mark it, or pick it from the list under the picture. We'll ask about each area next.
        </p>
      </div>

      <div className="bg-secondary/50 rounded-xl p-3 flex items-start gap-3">
        <Shield className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" aria-hidden="true" />
        <p className="text-xs text-muted-foreground">Used <strong>only</strong> to keep unsafe exercises out of your workouts.</p>
      </div>

      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>

      <button
        type="button"
        aria-pressed={noBodyAreas}
        onClick={chooseNoAreas}
        className={`w-full min-h-11 p-4 rounded-xl border-2 transition-all font-medium text-sm flex items-center justify-center gap-2 ${
          noBodyAreas
            ? "border-primary bg-primary/10 text-foreground"
            : "border-border bg-card text-foreground hover:border-primary/30"
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 ${
            noBodyAreas ? "bg-primary text-primary-foreground" : "border border-muted-foreground/40"
          }`}
        >
          {noBodyAreas && <Check className="w-3.5 h-3.5" />}
        </span>
        No affected areas
      </button>

      <div ref={toggleRef} className="space-y-2 relative z-10">
        <p className="text-center text-xs text-muted-foreground">
          The picture has a front and a back. Tap <span className="font-semibold text-foreground">Back</span> to mark areas on your back.
        </p>
        <div role="group" aria-label="Which side of the body to show" className="flex justify-center gap-0 rounded-xl border-2 border-border overflow-hidden">
          {["front", "back"].map((v) => {
            const isActive = view === v;
            return (
              <button
                key={v}
                type="button"
                aria-pressed={isActive}
                onClick={() => showView(v)}
                className={`flex-1 min-h-11 px-6 py-3 text-sm font-bold transition-all ${
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <span className="flex items-center justify-center gap-1.5">
                  <span aria-hidden="true">{v === "front" ? "👤" : "🔄"}</span> {v === "front" ? "Front" : "Back"}
                  {v === "back" && !isActive && !viewedBack && (
                    <span aria-hidden="true" className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-accent text-accent-foreground text-xs font-bold">!</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-center">
        <div
          role="group"
          aria-label={`Body picture, ${view} view. Each dot is a body area. The same areas are in the list below.`}
          className="relative select-none"
          style={{ height: `${PICTURE_H_REM}rem`, width: `${PICTURE_W_REM}rem` }}
        >
          <img
            src={view === "front" ? FRONT_SVG : BACK_SVG}
            alt=""
            style={{ position: "absolute", left: view === "back" ? "24.4%" : 0, top: 0, width: "100%", height: "100%", transform: view === "back" ? "scale(1.3)" : "scale(1)", transformOrigin: "center" }}
            draggable={false}
          />
          {visibleZones.map((zone) => {
            const pos = view === "front" ? zone.front : zone.back;
            const isMarked = marked.includes(zone.id);
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => toggle(zone.id)}
                aria-label={`${zone.label}, ${isMarked ? "marked" : "not marked"}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                style={{ left: `${pos[0]}%`, top: `${pos[1]}%` }}
              >
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full flex items-center justify-center transition-all"
                  style={{
                    background: isMarked ? "hsla(0, 72%, 51%, 0.9)" : "hsla(174, 58%, 39%, 0.18)",
                    border: isMarked ? "2px solid hsl(0, 72%, 41%)" : "2px solid hsla(174, 58%, 39%, 0.6)",
                  }}
                >
                  {isMarked && <Check className="w-4 h-4 text-white" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* The same zones as a plain list, so the step can be done without the picture. */}
      <div className="space-y-2">
        <h3 id="zone-list-heading" className="text-sm font-semibold text-foreground">Or pick from this list</h3>
        <p className="text-xs text-muted-foreground">These are the same areas as on the picture. Tap one to mark it. Tap it again to remove it.</p>
        <ul aria-labelledby="zone-list-heading" className="grid grid-cols-2 gap-2">
          {ZONES.map((zone) => {
            const isMarked = marked.includes(zone.id);
            return (
              <li key={zone.id}>
                <button
                  type="button"
                  onClick={() => toggle(zone.id)}
                  aria-label={`${zone.label}, ${isMarked ? "marked" : "not marked"}`}
                  className={`w-full min-h-11 px-3 py-2 rounded-xl border-2 text-left text-sm font-medium flex items-center gap-2 transition-all ${
                    isMarked ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-foreground hover:border-primary/30"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 ${
                      isMarked ? "bg-primary text-primary-foreground" : "border border-muted-foreground/40"
                    }`}
                  >
                    {isMarked && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <span>{zone.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {marked.length > 0 ? (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground text-center font-medium">
            Rate the pain for each area you marked. 0 means no pain. 10 means severe pain.
          </p>
          <div className="space-y-2">
            {marked.map((id) => {
              const label = zoneLabel(id);
              const painLevel = data.pain_areas?.[id] ?? 0;
              return (
                <div key={id} className="bg-secondary/30 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor={`pain-${id}`} className="text-sm font-medium text-foreground">{label} pain</label>
                    <span className="text-sm font-bold text-primary" aria-hidden="true">{painLevel} / 10</span>
                  </div>
                  <input
                    id={`pain-${id}`}
                    type="range"
                    min="0"
                    max="10"
                    step="1"
                    value={painLevel}
                    aria-valuetext={`${painLevel} out of 10`}
                    onChange={(e) => {
                      const newLevel = parseInt(e.target.value, 10);
                      onChange({ pain_areas: { ...(data.pain_areas || {}), [id]: newLevel } });
                    }}
                    className="w-full h-11"
                  />
                  <div className="flex justify-between text-xs text-muted-foreground" aria-hidden="true">
                    <span>0 = none</span>
                    <span>10 = severe</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(id)}
                    aria-label={`Remove ${label}`}
                    className="min-h-11 px-2 text-sm text-muted-foreground underline hover:text-destructive transition-colors"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-center text-sm text-muted-foreground">
          {noBodyAreas
            ? "No areas marked. Tap Continue to go on."
            : "Nothing is marked yet. Mark an area, or choose “No affected areas” above."}
        </p>
      )}

      {pendingRemoval && (
        <ConfirmBox
          title={pendingRemoval.kind === "all" ? "Remove all marked areas?" : `Remove ${zoneLabel(pendingRemoval.id)}?`}
          text={
            pendingRemoval.kind === "all"
              ? "This removes every area you marked, their pain ratings and what you wrote about them."
              : "This also removes its pain rating and what you wrote about it."
          }
          primary={{ label: pendingRemoval.kind === "all" ? "Keep my areas" : "Keep it", onClick: () => setPendingRemoval(null) }}
          secondary={{ label: pendingRemoval.kind === "all" ? "Remove them all" : "Remove it", onClick: confirmRemoval }}
          onEscape={() => setPendingRemoval(null)}
        />
      )}

      {showBackConfirm && (
        <ConfirmBox
          title="Check the back view?"
          text="You have not looked at the back of the body yet. Do you want to check it before you go on?"
          primary={{
            label: "Show the back",
            onClick: () => {
              setShowBackConfirm(false);
              showView("back");
              toggleRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
            },
          }}
          secondary={{
            label: "Continue without it",
            onClick: () => {
              setShowBackConfirm(false);
              setSkipBackNudge(true);
              if (onAdvance) onAdvance();
            },
          }}
          onEscape={() => setShowBackConfirm(false)}
        />
      )}
    </div>
  );
});

export default StepBodyMap;
