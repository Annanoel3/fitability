import React, { useState } from "react";
import { MOVE_OPTIONS, SIDE_PLAN_LABELS, TIGHT_LABELS, TIGHT_PARTS, cleanSideTight, cleanSideMoves, cleanSidePlan, mayRegainStanding, movePartsFor, planFromProfile, weakerInWords } from "@/lib/sidePlan";

// "One side affected" (owner's request, Dec 20, 2026): how well each arm and leg moves, for
// example after a stroke. Saved on the profile as side_severity { left: { arm, leg }, right: {...} }
// with none | mild | moderate | severe. userTags.js turns it into safety tags (a limb that barely
// moves means one-arm or one-leg exercises only), and the workout AI is told about it.
// Once one side is weaker than the other it also asks what workouts should do with that side
// (side_plan, see src/lib/sidePlan.js): work it at its own level, or go easy on it.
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

const PLAN_CHOICES = [
  ["work", SIDE_PLAN_LABELS.work, "For building it back up, for example after a stroke or in rehab."],
  ["gentle", SIDE_PLAN_LABELS.gentle, "For conditions where weak muscles tire easily or should not be pushed, such as MS, post-polio or muscular dystrophy."],
  ["rest", SIDE_PLAN_LABELS.rest, "A doctor or therapist told me to rest or protect it, or it is freshly injured."],
];

// `profile` is the rest of what is known about the person (their conditions and own words). With
// no choice made, the app reads the plan from it, and this shows which one that is.
export default function SideSeverityPicker({ value, onChange, plan, onPlanChange, moves, onMovesChange, tight, onTightChange, stand, onStandChange, profile, idPrefix = "side" }) {
  // Shown only to someone who exercises seated after a stroke or brain injury (never for a spinal
  // cord injury or leg loss): the same question the setup chat asks, so it can be answered or changed here.
  const seated = !!profile && (profile.activity_level === "Mostly seated" || profile.activity_level === "Wheelchair user");
  const askStand = !!onStandChange && seated && mayRegainStanding(profile);
  const tightNow = cleanSideTight(tight).filter((part) => part !== "none");
  const known = { ...(profile || {}), side_severity: value, side_plan: cleanSidePlan(plan) || undefined };
  const fromConditions = planFromProfile(known) || "work";
  const partsToAsk = onMovesChange ? movePartsFor(known) : [];
  const savedMoves = cleanSideMoves(moves);
  const [open, setOpen] = useState(() => hasSideSet(value));

  const setLevel = (side, limb, level) => {
    const current = value && typeof value === "object" ? value : {};
    onChange({ ...current, [side]: { ...(current[side] || {}), [limb]: level } });
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3" aria-labelledby={`${idPrefix}-title`}>
      <h3 id={`${idPrefix}-title`} className="font-semibold text-foreground">Is one side of your body weaker?</h3>
      <p className="text-sm text-muted-foreground">
        For example after a stroke. Tell us how well each arm and leg moves, so your workouts fit each side.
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
      {open && onPlanChange && weakerInWords(value) ? (
        <fieldset className="space-y-2 pt-1">
          <legend className="text-sm font-medium text-foreground">What should your workouts do with your {weakerInWords(value)}?</legend>
          {PLAN_CHOICES.map(([key, label, hint]) => {
            const picked = cleanSidePlan(plan) === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={picked}
                onClick={() => onPlanChange(key)}
                className={"block w-full min-h-11 rounded-xl border-2 px-3 py-2 text-left " + (picked ? "border-primary bg-primary/10" : "border-border bg-background")}
              >
                <span className="block text-sm font-semibold text-foreground">{label}</span>
                <span className="block text-sm text-muted-foreground">{hint}</span>
              </button>
            );
          })}
          {!cleanSidePlan(plan) && (
            <p className="text-sm text-muted-foreground">
              You do not have to choose. From what you told us, your workouts will use: {SIDE_PLAN_LABELS[fromConditions]}.
            </p>
          )}
        </fieldset>
      ) : null}
      {open && partsToAsk.length > 0 ? (
        <div className="space-y-3 pt-1">
          <p className="text-sm text-muted-foreground">
            What can that side do right now? Every stroke and every injury is different, so your workouts start from here. Small movements count.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {partsToAsk.map(({ part, side }) => {
              const id = `${idPrefix}-move-${part}`;
              return (
                <div key={id}>
                  <label htmlFor={id} className="block text-sm font-medium text-foreground mb-1">Your {side} {part}</label>
                  <select
                    id={id}
                    value={savedMoves[part] || ""}
                    onChange={(e) => {
                      const next = { ...savedMoves };
                      if (e.target.value) next[part] = e.target.value; else delete next[part];
                      onMovesChange(next);
                    }}
                    className="w-full min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"
                  >
                    <option value="">Not sure</option>
                    {MOVE_OPTIONS[part].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      {open && onTightChange && weakerInWords(value) && cleanSidePlan(plan) !== "rest" ? (
        <fieldset className="space-y-2 pt-1">
          <legend className="text-sm font-medium text-foreground">Is anything on that side tight or stiff? Tap all that are.</legend>
          <p className="text-sm text-muted-foreground">For example a hand that stays closed or a foot that points down. Tight parts get slow stretches and slow movements.</p>
          <div className="grid grid-cols-2 gap-2">
            {TIGHT_PARTS.map((part) => {
              const on = tightNow.includes(part);
              return (
                <button
                  key={part}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const next = on ? tightNow.filter((x) => x !== part) : [...tightNow, part];
                    onTightChange(next.length ? next : ["none"]);
                  }}
                  className={"min-h-11 rounded-xl border-2 px-3 py-2 text-sm font-semibold text-foreground " + (on ? "border-primary bg-primary/10" : "border-border bg-background")}
                >
                  {TIGHT_LABELS[part]}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      {askStand ? (
        <fieldset className="space-y-2 pt-1">
          <legend className="text-sm font-medium text-foreground">Can you stand up to move from your chair to a bed or another seat?</legend>
          <p className="text-sm text-muted-foreground">Holding on to something counts. If yes, you can also choose a standing workout with standing-up practice. You can change this at any time.</p>
          <div className="grid grid-cols-2 gap-2">
            {[[true, "Yes, I can"], [false, "Not right now"]].map(([answer, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={stand === answer}
                onClick={() => onStandChange(answer)}
                className={"min-h-11 rounded-xl border-2 px-3 py-2 text-sm font-semibold text-foreground " + (stand === answer ? "border-primary bg-primary/10" : "border-border bg-background")}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
    </section>
  );
}
