import React from "react";
import { Eye } from "lucide-react";
import { TEXT_SIZE_OPTIONS } from "@/lib/AccessibilityContext";
import SettingSwitchRow from "@/components/settings/SettingSwitchRow";

/**
 * The "Sight and display" card in Settings.
 * `prefs` and `reduceMotion` come from useAccessibility(); `onChange` receives only
 * the setting that changed, for example { high_contrast: true }.
 */
export default function SightSettings({ prefs, reduceMotion, onChange, dark, onDarkChange }) {
  return (
    <section aria-labelledby="sight-heading" className="bg-card rounded-2xl border border-border p-6 space-y-4">
      <div className="flex items-center gap-3">
        <Eye className="w-5 h-5 text-primary" aria-hidden="true" />
        <h2 id="sight-heading" className="font-heading font-semibold text-foreground">Sight and display</h2>
      </div>

      <fieldset className="py-2">
        <legend className="font-medium text-sm text-foreground">Text size</legend>
        <p id="text-size-desc" className="text-xs text-muted-foreground mt-1">
          Makes all text, buttons and spacing bigger across the whole app.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
          {TEXT_SIZE_OPTIONS.map(option => {
            const selected = prefs.text_size === option.value;
            return (
              <label key={option.value} className="relative block cursor-pointer">
                <input
                  type="radio"
                  name="text-size"
                  value={option.value}
                  checked={selected}
                  onChange={() => onChange({ text_size: option.value })}
                  aria-describedby="text-size-desc"
                  className="peer sr-only"
                />
                <span
                  className={`flex min-h-[2.75rem] items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-semibold peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring ${
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:border-primary"
                  }`}
                >
                  {selected && <span aria-hidden="true">✓</span>}
                  {option.label}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <SettingSwitchRow
        id="setting-high-contrast"
        label="High contrast"
        description="Uses strong black-and-white colors, solid borders and a thicker focus outline so everything is easier to see."
        checked={prefs.high_contrast}
        onCheckedChange={v => onChange({ high_contrast: v })}
      />

      <SettingSwitchRow
        id="setting-dark-mode"
        label="Dark mode"
        description="Uses a dark background with light text. This one is saved on this device only."
        checked={dark}
        onCheckedChange={onDarkChange}
      />

      <SettingSwitchRow
        id="setting-reduce-motion"
        label="Reduce motion"
        description="Stops animations and sliding effects. Loading icons fade instead of spinning."
        checked={prefs.reduce_motion}
        onCheckedChange={v => onChange({ reduce_motion: v })}
      />
      {reduceMotion && !prefs.reduce_motion && (
        <p className="text-xs text-muted-foreground">
          Your device is already set to reduce motion, so motion is reduced in this app even with this switch off.
        </p>
      )}

      <SettingSwitchRow
        id="setting-simplified"
        label="Simplified layout"
        description="Shows less on each screen. On Home it hides the streak card and earlier and archived workouts. On Progress it hides the chart drawings and keeps the numbers as text."
        checked={prefs.simplified}
        onCheckedChange={v => onChange({ simplified: v })}
      />

      <p className="text-xs text-muted-foreground">
        Text size, high contrast, reduce motion and simplified layout are saved to your account and to this device.
      </p>
    </section>
  );
}
