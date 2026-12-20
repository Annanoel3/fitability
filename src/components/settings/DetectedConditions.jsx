import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, X } from "lucide-react";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { announce } from "@/components/shared/announce";

/**
 * Shows the health conditions saved on the profile (`disabilities`) and lets the person
 * remove one that is wrong. The app adds these itself when it reads what the person
 * typed or said about their body and health during the setup questions.
 *
 * `onSave({ disabilities })` saves the new list and answers true when the save worked.
 */
export default function DetectedConditions({ conditions, onSave }) {
  const list = Array.isArray(conditions) ? conditions.filter((c) => typeof c === "string" && c.trim()) : [];
  const [asking, setAsking] = useState(null); // the condition the person is about to remove
  const [removing, setRemoving] = useState(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const remove = async () => {
    const label = asking;
    setAsking(null);
    if (!label || removing) return;
    setRemoving(label);
    setNote("");
    setError("");
    let ok = false;
    try {
      ok = await onSave({ disabilities: list.filter((c) => c !== label) });
    } catch {
      ok = false;
    }
    setRemoving(null);
    if (ok) {
      const text = `${label} was removed.`;
      setNote(text);
      announce(text);
    } else {
      setError(`${label} was not removed. Check your connection, then tap Remove again.`);
    }
  };

  return (
    <div className="border-t border-border pt-4 space-y-3">
      <h3 id="detected-conditions-heading" className="text-sm font-semibold text-foreground">Conditions the app has on file</h3>
      <p className="text-xs text-muted-foreground">
        The app picked these up from what you typed or said about your body and health. It uses them to leave out
        exercises that could be risky for you. If one is wrong, you can remove it here.
      </p>

      {list.length === 0 ? (
        <p className="text-sm text-foreground">No conditions are on file.</p>
      ) : (
        <ul aria-labelledby="detected-conditions-heading" className="space-y-2">
          {list.map((label) => (
            <li key={label} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-1">
              <span className="min-w-0 text-sm font-medium text-foreground">{label}</span>
              <button
                type="button"
                onClick={() => { setNote(""); setError(""); setAsking(label); }}
                disabled={!!removing}
                aria-label={`Remove ${label}`}
                className="inline-flex min-h-[2.75rem] min-w-[2.75rem] flex-shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-foreground underline underline-offset-2 hover:bg-muted disabled:opacity-50"
              >
                {removing === label
                  ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  : <X className="h-4 w-4" aria-hidden="true" />}
                {removing === label ? "Removing…" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        If what you wrote about your body still mentions a condition, the app keeps following it, and may list it here
        again. To change what you wrote, go to{" "}
        <Link to="/onboarding?edit=health" className="font-medium text-foreground underline underline-offset-2">Update health info</Link>.
      </p>

      <div aria-live="polite">
        {note && <p className="text-sm font-medium text-foreground">{note}</p>}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}

      <ConfirmDialog
        open={!!asking}
        onOpenChange={(open) => { if (!open) setAsking(null); }}
        title={asking ? `Remove ${asking}?` : "Remove this condition?"}
        description="Only remove it if you do not have this condition. After it is removed, your workouts stop leaving out exercises because of it."
        confirmLabel="Yes, remove it"
        cancelLabel="No, keep it"
        onConfirm={remove}
        destructive={false}
      />
    </div>
  );
}
