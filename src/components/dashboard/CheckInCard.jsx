import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Smile, Meh, Frown, AlertCircle, Zap, Battery, BatteryLow, BatteryWarning, Check, Loader2 } from "lucide-react";
import { todayLocal } from "@/components/shared/dates";

const MOODS = [
  { value: "Great", icon: Smile },
  { value: "Good", icon: Smile },
  { value: "Fair", icon: Meh },
  { value: "Bad", icon: Frown },
  { value: "Severe pain", icon: AlertCircle },
];

const ENERGIES = [
  { value: "High", icon: Zap, label: "High" },
  { value: "Medium", icon: Battery, label: "Medium" },
  { value: "Low", icon: BatteryLow, label: "Low" },
  { value: "Exhausted", icon: BatteryWarning, label: "Exhausted" },
];

const PAIN_FOR_MOOD = { "Severe pain": 9, Bad: 7, Fair: 4, Good: 2, Great: 0 };

function ChoiceButton({ selected, onClick, icon: Icon, label }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`relative flex min-h-[4rem] flex-col items-center justify-center gap-1.5 rounded-xl border-2 p-3 transition-colors ${
        selected ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary"
      }`}
    >
      {selected && (
        <span aria-hidden="true" className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="h-3 w-3" />
        </span>
      )}
      <Icon className={`h-6 w-6 ${selected ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" />
      <span className="text-xs font-medium text-foreground">{label}</span>
    </button>
  );
}

// title and buttonLabel let the end of setup reuse this card for the first workout.
export default function CheckInCard({ onCheckInComplete, tourActive, onTourWorkoutClick, title, buttonLabel }) {
  const [mood, setMood] = useState(null);
  const [energy, setEnergy] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!mood || !energy || saving) return;
    setSaving(true);
    setError("");
    try {
      await base44.entities.PainLog.create({
        date: todayLocal(), // the device's local day, so an evening check-in still counts for today
        mood,
        energy,
        overall_pain: PAIN_FOR_MOOD[mood] ?? 0,
      });
    } catch {
      setSaving(false);
      setError("Your check-in was not saved. Check your connection, then tap the button again.");
      return;
    }
    setSaving(false);
    onCheckInComplete({ mood, energy });
  };

  const ready = !!mood && !!energy;

  return (
    <section aria-labelledby="checkin-heading" className="bg-card rounded-2xl border border-border p-6 space-y-6">
      <div>
        <h2 id="checkin-heading" className="font-heading font-bold text-lg text-foreground">{title || "How are you feeling today?"}</h2>
        <p className="text-sm text-muted-foreground mt-1">Your workout is built around how you feel right now.</p>
      </div>

      <div role="group" aria-labelledby="checkin-mood-label">
        <p id="checkin-mood-label" className="text-sm font-medium text-foreground mb-3">Pain and mood</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
          {MOODS.map(m => (
            <ChoiceButton
              key={m.value}
              selected={mood === m.value}
              onClick={() => { setMood(m.value); setError(""); }}
              icon={m.icon}
              label={m.value}
            />
          ))}
        </div>
      </div>

      <div role="group" aria-labelledby="checkin-energy-label">
        <p id="checkin-energy-label" className="text-sm font-medium text-foreground mb-3">Energy</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
          {ENERGIES.map(e => (
            <ChoiceButton
              key={e.value}
              selected={energy === e.value}
              onClick={() => { setEnergy(e.value); setError(""); }}
              icon={e.icon}
              label={e.label}
            />
          ))}
        </div>
      </div>

      {error && <p role="alert" className="text-sm font-medium text-destructive dark:text-red-300">{error}</p>}

      <div>
        <Button
          data-tour-start-workout={tourActive ? "true" : undefined}
          onClick={tourActive && onTourWorkoutClick ? onTourWorkoutClick : handleSubmit}
          disabled={tourActive ? false : (!ready || saving)}
          aria-describedby={!tourActive && !ready ? "checkin-hint" : undefined}
          className="w-full h-12 gap-2"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? "Saving your check-in…" : (buttonLabel || "Make a workout")}
        </Button>
        {!tourActive && !ready && (
          <p id="checkin-hint" className="sr-only">
            Choose one answer for pain and mood and one for energy. Then this button turns on.
          </p>
        )}
      </div>
    </section>
  );
}
