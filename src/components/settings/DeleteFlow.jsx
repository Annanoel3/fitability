import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, CheckCircle2, ChevronLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const SUPPORT_EMAIL = "mediocreatbestdev@outlook.com";

/**
 * Shared two-step delete screen for "Delete my data" and "Delete my account".
 *
 * The ONLY thing it does to stored data is call one backend function:
 *   base44.functions.invoke('deleteMyAccount', { scope })   scope: "data" | "account"
 * which answers { ok: true } or { ok: false, error: "plain message" }.
 * There are no direct entity deletes here.
 *
 * Steps: read the list -> tap the delete button -> confirm in a dialog -> spinner -> result screen.
 */
export default function DeleteFlow({
  scope,              // "data" | "account"
  title,              // page heading
  intro,              // one or two plain sentences under the heading
  deletedItems,       // list of strings: what will be deleted
  keptItems = [],     // list of strings: what stays
  startLabel,         // first button, e.g. "Delete my data"
  confirmTitle,       // dialog heading
  confirmText,        // dialog sentence
  confirmLabel,       // dialog yes button
  cancelLabel,        // dialog no button
  workingText,        // shown next to the spinner
  doneTitle,          // result screen heading
  doneText,           // result screen sentence
  doneButtonLabel,    // result screen button
  onSuccess,          // runs once, right after the function answers ok (clear device state here)
  onContinue,         // runs when the person taps the result screen button
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const doneHeadingRef = useRef(null);

  useEffect(() => {
    if (done) doneHeadingRef.current?.focus();
  }, [done]);

  const runDelete = async () => {
    setConfirmOpen(false);
    setWorking(true);
    setError("");
    let data = null;
    try {
      const res = await base44.functions.invoke("deleteMyAccount", { scope });
      data = res?.data;
    } catch (e) {
      // The function may answer with an error status and still send { ok: false, error }.
      data = e?.response?.data || e?.data || null;
    }
    if (data && data.ok === true) {
      try { await onSuccess?.(); } catch { /* clearing this device is best effort */ }
      setWorking(false);
      setDone(true);
      return;
    }
    // The function explains problems it understands in a plain sentence. Use it when there is one.
    const plain = data && typeof data.error === "string" && data.error.trim().length > 0 && data.error.length < 300
      ? data.error.trim()
      : "The delete did not finish, so some things may still be there. Check your connection, then tap Try again.";
    setError(`${plain} If it keeps happening, email ${SUPPORT_EMAIL}.`);
    setWorking(false);
  };

  if (done) {
    return (
      <div className="fixed inset-0 z-[200] bg-background overflow-y-auto">
        <div className="min-h-full flex flex-col items-center justify-center text-center gap-4 px-6 py-10 max-w-md mx-auto" role="status">
          <CheckCircle2 className="w-16 h-16 text-primary" aria-hidden="true" />
          <h1 ref={doneHeadingRef} tabIndex={-1} className="text-2xl font-heading font-bold text-foreground outline-none">
            {doneTitle}
          </h1>
          <p className="text-foreground">{doneText}</p>
          <Button onClick={onContinue} className="min-h-[2.75rem] w-full">{doneButtonLabel}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 pb-20 md:pb-8">
      <Link
        to="/settings"
        className="inline-flex items-center gap-1 min-h-[2.75rem] text-sm text-muted-foreground hover:text-foreground mb-4"
      >
        <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Back to Settings
      </Link>
      <h1 className="text-3xl font-heading font-bold text-foreground mb-2">{title}</h1>
      <p className="text-foreground mb-6">{intro}</p>

      <div className="bg-card border-2 border-destructive rounded-2xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-destructive dark:text-red-300 flex-shrink-0" aria-hidden="true" />
          <p className="font-bold text-foreground">This cannot be undone.</p>
        </div>

        <div>
          <h2 className="font-semibold text-foreground">What will be deleted</h2>
          <ul className="list-disc pl-6 mt-2 text-sm text-foreground space-y-1">
            {deletedItems.map(item => <li key={item}>{item}</li>)}
          </ul>
        </div>

        {keptItems.length > 0 && (
          <div>
            <h2 className="font-semibold text-foreground">What stays</h2>
            <ul className="list-disc pl-6 mt-2 text-sm text-foreground space-y-1">
              {keptItems.map(item => <li key={item}>{item}</li>)}
            </ul>
          </div>
        )}

        {working ? (
          <div role="status" className="flex items-center gap-3 text-foreground font-medium min-h-[2.75rem]">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            <span>{workingText}</span>
          </div>
        ) : (
          <div className="space-y-3">
            {error && (
              <p role="alert" className="text-sm font-medium text-destructive dark:text-red-300">{error}</p>
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                variant="destructive"
                onClick={() => setConfirmOpen(true)}
                className="min-h-[2.75rem] flex-1"
              >
                {error ? "Try again" : startLabel}
              </Button>
              <Button asChild variant="outline" className="min-h-[2.75rem] flex-1">
                <Link to="/settings">Cancel and go back</Link>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Nothing is deleted until you confirm on the next step.</p>
          </div>
        )}
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="min-h-[2.75rem]">{cancelLabel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={runDelete}
              className="min-h-[2.75rem] bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
