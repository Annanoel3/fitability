import React, { useState } from "react";
import { AlertTriangle, Phone } from "lucide-react";
import { announce } from "@/components/shared/announce";

/**
 * Shown on Home when today's check-in says "Severe pain".
 * It is read out at once (role="alert"), gives the next steps in plain words, and
 * cannot be closed with one tap: the person has to say twice that they are okay.
 * Closing it is said out loud too, so it never just disappears.
 */
export default function EmergencyBanner({ onDismiss }) {
  const [askingToClose, setAskingToClose] = useState(false);

  const close = () => {
    announce("Safety message closed. If your pain comes back, stop and rest.");
    onDismiss?.();
  };

  return (
    <section
      role="alert"
      aria-labelledby="emergency-heading"
      className="bg-card border-4 border-destructive rounded-2xl p-6 space-y-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-8 h-8 text-destructive dark:text-red-300 flex-shrink-0" aria-hidden="true" />
        <div>
          <h2 id="emergency-heading" className="font-heading font-bold text-xl text-foreground">
            Stop exercising and rest
          </h2>
          <p className="text-foreground mt-1">
            You told us you are in severe pain. Please do not work out right now.
          </p>
        </div>
      </div>

      <div>
        <h3 className="font-semibold text-foreground">What to do now</h3>
        <ol className="list-decimal pl-6 mt-2 space-y-1 text-foreground">
          <li>Stop exercising.</li>
          <li>Rest in a safe, comfortable position.</li>
          <li>Call your doctor and tell them about your pain.</li>
        </ol>
      </div>

      <div className="rounded-xl border-2 border-destructive p-4">
        <p className="font-semibold text-foreground">
          Call emergency services right away if you have any of these:
        </p>
        <ul className="list-disc pl-6 mt-2 space-y-1 text-foreground">
          <li>Chest pain</li>
          <li>Trouble breathing</li>
          <li>Fainting</li>
          <li>Sudden weakness or numbness</li>
        </ul>
        <a
          href="tel:911"
          className="mt-4 inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl bg-destructive px-6 py-3 font-semibold text-destructive-foreground"
        >
          <Phone className="w-4 h-4" aria-hidden="true" /> Call 911
        </a>
        <p className="text-sm text-muted-foreground mt-2">
          911 is the emergency number in the United States. In another country, call your local emergency number.
        </p>
      </div>

      {!askingToClose ? (
        <button
          type="button"
          onClick={() => setAskingToClose(true)}
          className="min-h-[2.75rem] rounded-xl border-2 border-border bg-background px-6 py-3 font-medium text-foreground"
        >
          My pain has eased
        </button>
      ) : (
        <div className="rounded-xl border-2 border-border p-4 space-y-3" role="group" aria-labelledby="emergency-confirm">
          <p id="emergency-confirm" className="font-medium text-foreground">
            Only go on if your pain has eased and you have none of the signs in the list above. Are you okay to go on?
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => setAskingToClose(false)}
              className="min-h-[2.75rem] flex-1 rounded-xl bg-primary px-6 py-3 font-semibold text-primary-foreground"
            >
              No, keep this message
            </button>
            <button
              type="button"
              onClick={close}
              className="min-h-[2.75rem] flex-1 rounded-xl border-2 border-border bg-background px-6 py-3 font-medium text-foreground"
            >
              Yes, I am okay to go on
            </button>
          </div>
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        FitAbility is not a medical service and cannot judge your pain. Your doctor can.
      </p>
    </section>
  );
}
