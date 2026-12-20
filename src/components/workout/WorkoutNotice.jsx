import React from "react";
import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A plain message with an icon and, when given, a large button for the next step.
 * tone "error" is announced at once by screen readers; tone "info" is announced politely.
 */
export default function WorkoutNotice({ tone = "error", message, actionLabel, onAction, busy = false, secondaryLabel, onSecondary, className = "" }) {
  if (!message) return null;
  const isError = tone === "error";
  const Icon = isError ? AlertTriangle : Info;
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`rounded-xl border-2 p-4 ${isError ? "border-destructive bg-destructive/10" : "border-primary/40 bg-primary/5"} ${className}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-6 w-6 shrink-0 ${isError ? "text-destructive" : "text-primary"}`} aria-hidden="true" />
        <p className="text-base font-medium text-foreground">{message}</p>
      </div>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {actionLabel && (
            <Button type="button" className="min-h-11 h-auto flex-1 whitespace-normal py-2 text-base" onClick={onAction} disabled={busy}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
              {actionLabel}
            </Button>
          )}
          {secondaryLabel && (
            <Button type="button" variant="outline" className="min-h-11 h-auto flex-1 whitespace-normal py-2 text-base" onClick={onSecondary} disabled={busy}>
              {secondaryLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
