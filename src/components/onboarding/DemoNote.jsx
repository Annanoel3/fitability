import React from "react";

/**
 * The one strip shown while the tour plays a demo by itself (choosing a workout, creating an
 * exercise, logging progress). It says plainly that this is a demo and that there is nothing
 * to tap, names the step being shown, and has the way out. Kept to two short lines so the
 * screen under it does not get crowded (owner's ask, Dec 24 2026).
 */
export default function DemoNote({ text, onSkip, className = "" }) {
  return (
    <div
      className={`relative z-[70] flex items-center gap-2 rounded-xl px-3 py-2 ${className}`}
      style={{ backgroundColor: "var(--tour-navy)", color: "var(--tour-ink)" }}
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold tracking-wide">DEMO · Just watch. Nothing to tap.</p>
        <p className="text-sm" role="status" aria-live="polite">{text}</p>
      </div>
      {onSkip && (
        <button
          type="button"
          onClick={onSkip}
          className="flex-shrink-0 min-h-[2.75rem] px-2 text-xs font-medium underline underline-offset-4 rounded-lg"
        >
          Skip demo
        </button>
      )}
    </div>
  );
}
