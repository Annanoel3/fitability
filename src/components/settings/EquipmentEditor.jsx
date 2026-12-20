import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Check, Loader2 } from "lucide-react";
import { EQUIPMENT_OPTIONS } from "@/lib/constants";

const KNOWN_IDS = EQUIPMENT_OPTIONS.map(o => o.id);

// Keep only ids from the shared list, in the shared list's order.
const cleanList = (list) => KNOWN_IDS.filter(id => (list || []).includes(id));

/**
 * Lets a person choose the equipment they have.
 * `onUpdate` receives ONLY the fields that changed ({ equipment }); the parent merges
 * them into its profile state.
 */
export default function EquipmentEditor({ profile, onUpdate }) {
  const savedKey = cleanList(profile?.equipment).join(",");
  const [equipment, setEquipment] = useState(() => cleanList(profile?.equipment));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedNote, setSavedNote] = useState("");

  // Follow the profile if it is reloaded or changed somewhere else.
  useEffect(() => {
    setEquipment(savedKey ? savedKey.split(",") : []);
  }, [savedKey]);

  const toggleEquipment = (id) => {
    setError("");
    setSavedNote("");
    setEquipment(prev => {
      if (id === "none") return prev.includes("none") ? [] : ["none"];
      const withoutNone = prev.filter(e => e !== "none");
      const next = withoutNone.includes(id)
        ? withoutNone.filter(e => e !== id)
        : [...withoutNone, id];
      return cleanList(next);
    });
  };

  const dirty = equipment.join(",") !== savedKey;

  const handleSave = async () => {
    if (!profile?.id) {
      setError("Your profile has not loaded yet. Go back to Home, then open Settings again.");
      return;
    }
    setSaving(true);
    setError("");
    setSavedNote("");
    try {
      await base44.entities.UserProfile.update(profile.id, { equipment });
      onUpdate?.({ equipment });
      setSavedNote("Your equipment is saved.");
    } catch (e) {
      setError("Your equipment was not saved. Check your connection, then tap Save equipment again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="equipment-heading" className="bg-card rounded-2xl border border-border p-6 space-y-4">
      <h2 id="equipment-heading" className="font-heading font-semibold text-lg text-foreground">Equipment you have</h2>
      <p className="text-sm text-muted-foreground">
        Choose everything you can use. Your workouts only use what you choose here. A chair and a wall are always assumed.
      </p>

      <div role="group" aria-labelledby="equipment-heading" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {EQUIPMENT_OPTIONS.map(option => {
          const selected = equipment.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              onClick={() => toggleEquipment(option.id)}
              className={`min-h-[2.75rem] p-3 rounded-xl border-2 text-left flex items-start gap-3 transition-colors ${
                selected
                  ? "border-primary bg-primary/10"
                  : "border-border bg-background hover:border-primary"
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded border-2 ${
                  selected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground"
                }`}
              >
                {selected && <Check className="h-3.5 w-3.5" />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">{option.label}</span>
                {option.desc && <span className="block text-xs text-muted-foreground mt-0.5">{option.desc}</span>}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={saving || !dirty}
        className="w-full min-h-[2.75rem] px-4 py-2 rounded-lg bg-primary text-primary-foreground font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        {saving ? "Saving…" : "Save equipment"}
      </button>

      <div aria-live="polite">
        {dirty && !saving && !error && (
          <p className="text-sm text-muted-foreground">You have changes that are not saved yet.</p>
        )}
        {savedNote && !dirty && <p className="text-sm text-foreground font-medium">{savedNote}</p>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive dark:text-red-300 font-medium">{error}</p>}
    </section>
  );
}
