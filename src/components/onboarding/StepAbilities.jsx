import React, { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Info } from "lucide-react";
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
function ChoiceGroup({ label, labelAfter, strong, options, value, onPick, columns, children, labelRef }) {
  const labelId = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <p id={labelId} ref={labelRef} tabIndex={labelRef ? -1 : undefined} className={`text-sm text-foreground outline-none ${strong ? "font-semibold" : "font-medium"}`}>{label}</p>
        {labelAfter}
      </div>
      {children}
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

// First-time setup shows one question at a time (Anna, Dec 31, 2026: people stopped on this
// screen when it showed all of them at once). Picking an answer moves on to the next
// question that still needs one. Editing from Settings (oneAtATime false) shows them all.
// Voice setup asks the same questions in the same order and fills the same answers, so the
// question on screen follows it.
export default function StepAbilities({ data, onChange, oneAtATime = false }) {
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
  }, [nonAmbulatory, abilities]);

  const setAbility = (key, value) => {
    onChange({ current_abilities: { ...cleanAbilitiesForSet(abilities, nonAmbulatory), [key]: value } });
  };

  const fitnessInfoButton = (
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
  );
  const fitnessInfo = (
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
  );

  // Every question on this screen, in order.
  const questions = [
    {
      key: "fitness",
      label: "How would you describe your fitness right now?",
      strong: true,
      labelAfter: fitnessInfoButton,
      children: fitnessInfo,
      options: FITNESS_OPTIONS,
      value: data.self_reported_fitness,
      onPick: (option) => onChange({ self_reported_fitness: option }),
    },
    ...(showSeverity ? [{
      key: "severity",
      label: "How much do your conditions or pain affect your daily activities?",
      strong: true,
      options: SEVERITY_OPTIONS,
      value: data.condition_severity,
      onPick: (option) => onChange({ condition_severity: option }),
    }] : []),
    ...gradedChecklist.map(({ id, question, options }) => ({
      key: id,
      label: question,
      graded: true,
      columns: true,
      options,
      value: abilities[id],
      onPick: (option) => setAbility(id, option),
    })),
  ];
  const isOpen = (q) => !q.options.includes(q.value);
  const firstOpen = questions.findIndex(isOpen);

  const [index, setIndex] = useState(() => (firstOpen === -1 ? 0 : firstOpen));
  const current = Math.min(Math.max(index, 0), questions.length - 1);
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const labelRef = useRef(null);
  const moveFocusRef = useRef(false);
  const timerRef = useRef(null);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const goTo = (i) => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    moveFocusRef.current = true;
    setIndex(i);
  };

  // After an answer: the next question that still needs one, then any earlier one,
  // else simply the next question (the person is going back over their answers).
  const nextAfter = (from) => {
    const qs = questionsRef.current;
    const after = qs.findIndex((q, i) => i > from && isOpen(q));
    if (after !== -1) return after;
    const before = qs.findIndex(isOpen);
    if (before !== -1) return before;
    return Math.min(from + 1, qs.length - 1);
  };

  const pick = (q, option) => {
    q.onPick(option);
    if (!oneAtATime) return;
    const from = current;
    clearTimeout(timerRef.current);
    // A short pause so the chosen answer shows before the next question.
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const next = nextAfter(from);
      if (next !== from) goTo(next);
    }, 450);
  };

  // An answer that came from voice setup: move on to the question voice asks next.
  useEffect(() => {
    if (!oneAtATime || timerRef.current) return;
    const q = questions[current];
    if (q && !isOpen(q) && firstOpen !== -1 && firstOpen !== current) setIndex(firstOpen);
  }, [firstOpen]);

  useEffect(() => {
    if (moveFocusRef.current && labelRef.current) {
      moveFocusRef.current = false;
      labelRef.current.focus();
    }
  }, [current]);

  const header = (
    <div className="text-center mb-6">
      <h2 className="text-2xl font-heading font-bold text-foreground">Current Abilities</h2>
      <p className="text-muted-foreground mt-2">Tell us what you can do. This sets how hard your workouts are.</p>
    </div>
  );
  const gradedHeading = nonAmbulatory ? "What you can do while sitting:" : "What you can do right now:";

  if (oneAtATime) {
    const q = questions[current];
    const answered = questions.filter((x) => !isOpen(x)).length;
    return (
      <div className="space-y-6">
        {header}
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground text-center" aria-live="polite">
            Question {current + 1} of {questions.length}
          </p>
          <div className="h-1.5 rounded-full bg-muted overflow-hidden" aria-hidden="true">
            <div className="h-full bg-primary transition-all" style={{ width: `${Math.round((answered / questions.length) * 100)}%` }} />
          </div>
        </div>
        {q.graded && <p className="text-sm font-semibold text-foreground">{gradedHeading}</p>}
        <ChoiceGroup
          key={q.key}
          label={q.label}
          labelAfter={q.labelAfter}
          strong={q.strong}
          options={q.options}
          value={q.value}
          onPick={(option) => pick(q, option)}
          columns={q.columns}
          labelRef={labelRef}
        >
          {q.children}
        </ChoiceGroup>
        <div className="flex justify-between gap-2">
          {current > 0 ? (
            <button type="button" onClick={() => goTo(current - 1)} className="min-h-11 px-2 text-sm text-muted-foreground underline flex items-center gap-1">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Previous question
            </button>
          ) : <span />}
          {current < questions.length - 1 && !isOpen(q) && (
            <button type="button" onClick={() => goTo(current + 1)} className="min-h-11 px-2 text-sm text-muted-foreground underline flex items-center gap-1">
              Next question <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}
      {questions.filter((x) => !x.graded).map((x) => (
        <ChoiceGroup
          key={x.key}
          label={x.label}
          labelAfter={x.labelAfter}
          strong={x.strong}
          options={x.options}
          value={x.value}
          onPick={x.onPick}
        >
          {x.children}
        </ChoiceGroup>
      ))}

      {/* Graded questions — the set depends on whether the person exercises standing or sitting */}
      <div className="space-y-5">
        <p className="text-sm font-semibold text-foreground">{gradedHeading}</p>
        {questions.filter((x) => x.graded).map((x) => (
          <ChoiceGroup
            key={x.key}
            label={x.label}
            options={x.options}
            value={x.value}
            onPick={x.onPick}
            columns
          />
        ))}
      </div>
    </div>
  );
}
