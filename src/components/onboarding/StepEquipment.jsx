import React from "react";
import { Check } from "lucide-react";
import { EQUIPMENT_OPTIONS } from "@/lib/constants";
import { normalizeEquipment, toggleEquipment } from "@/components/onboarding/onboardingData";

export default function StepEquipment({ data, onChange }) {
  const equipment = normalizeEquipment(data.equipment);

  // Choosing "none" clears the rest; choosing anything else clears "none".
  const toggle = (id) => onChange({ equipment: toggleEquipment(equipment, id) });

  return (
    <div className="space-y-6">
      <div className="text-center mb-6">
        <h2 id="equipment-heading" className="text-2xl font-heading font-bold text-foreground">What equipment do you have?</h2>
        <p className="text-muted-foreground mt-2">
          Pick everything you can use. Your workouts will only use what you pick. A chair and a wall are always enough to start.
        </p>
      </div>

      <div role="group" aria-labelledby="equipment-heading" className="grid grid-cols-2 gap-2">
        {EQUIPMENT_OPTIONS.map((option) => {
          const selected = equipment.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              onClick={() => toggle(option.id)}
              className={`min-h-11 p-3 rounded-xl border-2 text-left transition-all flex items-start gap-2 ${
                selected
                  ? "border-primary bg-primary/10"
                  : "border-border bg-card hover:border-primary/40"
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center flex-shrink-0 ${
                  selected ? "bg-primary text-primary-foreground" : "border border-muted-foreground/40"
                }`}
              >
                {selected && <Check className="w-3.5 h-3.5" />}
              </span>
              <span>
                <span className="block text-sm font-semibold text-foreground">{option.label}</span>
                {option.desc ? <span className="block text-xs text-muted-foreground mt-0.5">{option.desc}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
