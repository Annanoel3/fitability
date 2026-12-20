import React, { useEffect, useId, useState } from "react";
import { Check, Info } from "lucide-react";
import {
  activeAbilityChecklist,
  cleanAbilitiesForSet,
  hasConditions,
  isNonAmbulatory,
} from "@/components/onboarding/onboardingData";

// The same rules run here, in voice onboarding and when the profile is saved.
export { isNonAmbulatory, cleanAbilitiesForSet };

export const FITNESS_OPTIONS = ["Just starting out", "Light", "Medium", "Strong", "Athletic"];
export const SEVERITY_OPTIONS = ["Not at all", "A little", "Moderately", "Severely"];

const FITNESS_DESCRIPTIONS = {
  "Just starting out": "New to exercise or returning after a long break; everyday activities can feel tiring.",
  "Light": "You manage daily life fine but rarely exercise; light effort is plenty.",
  "Medium": "You exercise sometimes and can handle moderate effort like brisk walks or bodyweight work.",
  "Strong": "You exercise regularly and can handle challenging strength and cardio.",
  "Athletic": "Very fit; you train hard and can handle intense, advanced workouts.",
};

const sameKeys = (a, b) => {
  const ka = Object.keys(a || {});
  const kb = Object.keys(b || {});
  return ka.length === kb.length && ka.every((k) => (a || {})[k] === (b || {})[k]);
};

// One question with its answers as a group of radio buttons.
function ChoiceGroup({ label, options, value, onPick, columns }) {
  const labelId = useId();
  return (
    <div className="space-y-2">
      <p id={labelId} className="text-sm font-medium text-foreground">{label}</p>
      <div role="radiogroup" aria-labelledby={labelId} className={columns ? "grid grid-cols-2 gap-2" : "space-y-2"}>
        {options.map((option) => {
          const selected = value === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onPick(option)}
              className={`w-full min-h-11 p-3 rounded-xl border-2 transition-all font-medium text-sm flex items-center gap-2 ${
                columns ? "justify-center text-center" : "text-left"
              } ${
                selected
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-card text-foreground hover:border-primary/30"
              }`}
            >
              {selected && <Check className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />}
              <span>{option}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function StepAbilities({ data, onChange }) {
  const [showFitnessInfo, setShowFitnessInfo] = useState(false);
  const infoId = useId();
  const abilities = data.current_abilities || {};

  const nonAmbulatory = isNonAmbulatory(data);
  const gradedChecklist = activeAbilityChecklist(data);
  const showSeverity = hasConditions(data);

  // When the question set changes (for example the activity level was changed),
  // drop the answers that belong to the other set.
  useEffect(() => {
    const cleaned = cleanAbilitiesForSet(abilities, nonAmbulatory);
    if (!sameKeys(cleaned, abilities)) onChange({ current_abilities: cleaned });
  }, [nonAmbulatory, abilities]); // eslint-disable-line react-hooks/exhaustive-deps

  const setAbility = (key, value) => {
    onChange({ current_abilities: { ...cleanAbilitiesForSet(abilities, nonAmbulatory), [key]: value } });
  };

  return (
    <div className="space-y-6">
      <div className="text-center mb-6">
        <h2 className="text-2xl font-heading font-bold text-foreground">Current Abilities</h2>
        <p className="text-muted-foreground mt-2">Tell us what you can do. This sets how hard your workouts are.</p>
      </div>

      {/* Q1: Self-reported fitness level */}
      <div className="space-y-3">
        <div className="flex items-center gap-1">
          <p className="text-sm font-semibold text-foreground">How would you describe your fitness right now?</p>
          <button
            type="button"
            onClick={() => setShowFitnessInfo((v) => !v)}
            aria-expanded={showFitnessInfo}
            aria-controls={infoId}
            aria-label="What each fitness level means"
            className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground flex-shrink-0"
          >
            <span className="w-6 h-6 rounded-full border border-border flex items-center justify-center">
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </button>
        </div>
        <div id={infoId}>
          {showFitnessInfo && (
            <div className="bg-muted/60 border border-border rounded-xl p-3 space-y-1.5">
              {FITNESS_OPTIONS.map((opt) => (
                <p key={opt} className="text-xs text-foreground leading-snug">
                  <span className="font-semibold">{opt}:</span> {FITNESS_DESCRIPTIONS[opt]}
                </p>
              ))}
            </div>
          )}
        </div>
        <ChoiceGroup
          label="Pick one:"
          options={FITNESS_OPTIONS}
          value={data.self_reported_fitness}
          onPick={(option) => onChange({ self_reported_fitness: option })}
        />
      </div>

      {/* Q2: Condition severity — only if the person has conditions or pain */}
      {showSeverity && (
        <div className="space-y-3">
          <ChoiceGroup
            label="How much do your conditions or pain affect your daily activities?"
            options={SEVERITY_OPTIONS}
            value={data.condition_severity}
            onPick={(option) => onChange({ condition_severity: option })}
          />
        </div>
      )}

      {/* Graded questions — the set depends on whether the person exercises standing or sitting */}
      <div className="space-y-5">
        <p className="text-sm font-semibold text-foreground">
          {nonAmbulatory ? "What you can do while sitting:" : "What you can do right now:"}
        </p>
        {gradedChecklist.map(({ id, question, options }) => (
          <ChoiceGroup
            key={id}
            label={question}
            options={options}
            value={abilities[id]}
            onPick={(option) => setAbility(id, option)}
            columns
          />
        ))}
      </div>
    </div>
  );
}
