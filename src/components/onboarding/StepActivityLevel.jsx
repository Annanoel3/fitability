import React from "react";
import { ACTIVITY_LEVELS } from "@/lib/constants";

// What each choice means for the person's workouts, in plain words.
// The first three choices mean workouts are never done standing, so the wording
// has to make sure someone who only sits a lot at work does not pick them by mistake.
export const ACTIVITY_MEANINGS = {
  "Bedridden": "You spend most of the day in bed. Workouts will be done lying down or sitting up in bed.",
  "Mostly seated": "Choose this only if you cannot exercise standing up. Workouts will be done sitting. If you sit a lot during the day but can stand to exercise, pick one of the choices below instead.",
  "Wheelchair user": "You use a wheelchair to get around. Workouts will be done sitting in your chair.",
  "Limited walking": "You can stand and walk short distances. Workouts can include standing exercises.",
  "Light activity": "You move around a little each day. Workouts can include standing exercises.",
  "Moderate activity": "You do some light exercise most weeks. Workouts can include standing exercises.",
  "Active": "You are active most days. Workouts can include standing exercises.",
};

export default function StepActivityLevel({ data, onChange }) {
  return (
    <div className="space-y-6">
      <div className="text-center mb-8">
        <h2 id="activity-heading" className="text-2xl font-heading font-bold text-foreground">Your current activity level</h2>
        <p className="text-muted-foreground mt-2">
          There is no wrong answer. Pick the one that fits you best. Each choice says what it means for your workouts.
        </p>
      </div>

      <div role="radiogroup" aria-labelledby="activity-heading" className="space-y-3">
        {ACTIVITY_LEVELS.map((level) => {
          const active = data.activity_level === level.value;
          return (
            <button
              key={level.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange({ activity_level: level.value })}
              className={`w-full min-h-11 flex items-center gap-4 p-5 rounded-xl border-2 text-left transition-all ${
                active
                  ? "border-primary bg-secondary"
                  : "border-border bg-card hover:border-primary/30"
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-full flex-shrink-0 ${
                  active ? "bg-primary ring-4 ring-primary/20" : "border-2 border-muted-foreground/30"
                }`}
              />
              <span>
                <span className="block font-semibold text-foreground">{level.label}</span>
                <span className="block text-sm text-muted-foreground">
                  {ACTIVITY_MEANINGS[level.value] || level.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
