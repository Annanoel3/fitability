import React from "react";
import { Minus, Plus } from "lucide-react";

/**
 * A labelled number control that never needs dragging:
 * a minus button, a plus button, and a standard slider in between
 * (the slider also works with a tap on the track and with the arrow keys).
 * `value` may be undefined, which is shown as "not set".
 */
export default function NumberStepper({ id, label, value, min, max, startAt, unit = "out of 10", onChange }) {
  const isSet = typeof value === "number";
  const shown = isSet ? value : (startAt ?? min);
  const clamp = (n) => Math.min(max, Math.max(min, n));
  const step = (delta) => onChange(isSet ? clamp(value + delta) : clamp(shown));
  const valueText = isSet ? `${value} ${unit}` : "not set";

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-foreground">{label}</label>
        <span className="text-sm font-semibold text-foreground" aria-hidden="true">{valueText}</span>
      </div>
      <div className="flex items-center gap-3 mt-2">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={isSet && value <= min}
          aria-label={`Lower ${label}`}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground disabled:opacity-50"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={1}
          value={shown}
          onChange={e => onChange(Number(e.target.value))}
          aria-valuetext={valueText}
          className="h-11 w-full min-w-0 flex-1 accent-primary"
        />
        <button
          type="button"
          onClick={() => step(1)}
          disabled={isSet && value >= max}
          aria-label={`Raise ${label}`}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
