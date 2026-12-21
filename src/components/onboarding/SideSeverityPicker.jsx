import React, { useState } from "react";

// "One side affected" (owner's request, Dec 20, 2026): how well each arm and leg moves, for
// example after a stroke. Saved on the profile as side_severity { left: { arm, leg }, right: {...} }
// with none | mild | moderate | severe. userTags.js turns it into safety tags (a limb that barely
// moves means one-arm or one-leg exercises only), and the workout AI is told about it.
// Used on the "Your Body" step and in Settings.

export const SIDE_LEVEL_LABELS = {
  none: "Not affected",
  mild: "A little weaker",
  moderate: "Clearly weaker",
  severe: "Barely moves or can't move",
};
const LEVELS = Object.keys(SIDE_LEVEL_LABELS);
const LIMBS = [
  ["left", "arm", "Left arm"],
  ["right", "arm", "Right arm"],
  ["left", "leg", "Left leg"],
  ["right", "leg", "Right leg"],
];

const levelOf = (value, side, limb) => {
  const s = value && typeof value === "object" ? value[side] : null;
  return s && LEVELS.includes(s[limb]) ? s[limb] : "none";
};

export function hasSideSet(value) {
  return LIMBS.some(([side, limb]) => levelOf(value, side, limb) !== "none");
}

export default function SideSeverityPicker({ value, onChange, idPrefix = "side" }) {
  const [open, setOpen] = useState(() => hasSideSet(value));

  const setLevel = (side, limb, level) => {
    const current = value && typeof value === "object" ? value : {};
    onChange({ ...current, [side]: { ...(current[side] || {}), [limb]: level } });
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3" aria-labelledby={`${idPrefix}-title`}>
      <h3 id={`${idPrefix}-title`} className="font-semibold text-foreground">Is one side of your body weaker?</h3>
      <p className="text-sm text-muted-foreground">
        For example after a stroke. This keeps exercises that need both arms or both legs out of your plan when one cannot do it.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-11 w-full rounded-xl border border-border px-3 text-sm font-semibold text-foreground"
        >
          Yes, one side is weaker
        </button>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {LIMBS.map(([side, limb, label]) => {
            const id = `${idPrefix}-${side}-${limb}`;
            return (
              <div key={id}>
                <label htmlFor={id} className="block text-sm font-medium text-foreground mb-1">{label}</label>
                <select
                  id={id}
                  value={levelOf(value, side, limb)}
                  onChange={(e) => setLevel(side, limb, e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"
                >
                  {LEVELS.map((level) => <option key={level} value={level}>{SIDE_LEVEL_LABELS[level]}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
