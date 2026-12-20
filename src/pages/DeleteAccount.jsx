import React from "react";
import DeleteFlow from "@/components/settings/DeleteFlow";
import { closeSilent } from "@/lib/phoneAccount";

const DELETED = [
  "Your account: your email address and your sign-in.",
  "Your profile: your name, age, height, weight, goals, health details and equipment.",
  "Your workouts and workout history.",
  "Your pain, mood and energy check-ins.",
  "Your progress logs and symptom logs.",
  "Your saved workouts, the exercises you made yourself and the list of exercises you removed.",
  "The saved copies of the feedback you sent from the app.",
  "What the coach remembers about you, and everything the app saved on this device: the coach chat, setup answers, display settings and your sign-in.",
];

// Removes everything this app saved on this device, including the sign-in token.
async function clearThisDevice() {
  // Someone who used the app with no sign-up: the phone also forgets the key to that
  // account (in the page and in the phone's own storage), so it never tries to open it again.
  // This also marks the phone as "has had an account", so the sign-in page shows next.
  try { await closeSilent(); } catch { /* the key is dropped at the next open */ }
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i++) keys.push(window.localStorage.key(i));
    keys.forEach(key => {
      if (!key) return;
      // Everything the app saved here: settings and drafts ("fitability..."), the sign-in,
      // unfinished workout progress, saved coach audio, the notification identity and what was
      // asked about notifications, and the ad counters.
      if (
        key.startsWith("fitability") || key.startsWith("base44_") || key === "token" ||
        key.startsWith("workout_progress_") || key.startsWith("fit_tts_v1:") ||
        key === "fit_push_identity" || key.startsWith("fit_notify_asked:") || key.startsWith("admgr_")
      ) {
        window.localStorage.removeItem(key);
      }
    });
    // Keep one mark: this phone has had an account, so the sign-in page shows next instead
    // of a new account being started by itself.
    window.localStorage.setItem("fitability_account_seen", "1");
  } catch {
    // Storage is not available. There is nothing more to clear.
  }
  // Stop this device being linked to the deleted account for notifications (best effort).
  try {
    const bridge = window.Capacitor?.Plugins?.NotifyBridge;
    if (bridge?.logout) Promise.resolve(bridge.logout()).catch(() => {});
    else if (window.OneSignal?.push) window.OneSignal.push(() => { try { window.OneSignal.logout(); } catch { /* not set up */ } });
  } catch {
    // Notifications were not set up on this device.
  }
}

export default function DeleteAccount() {
  return (
    <DeleteFlow
      scope="account"
      title="Delete my account"
      intro="This deletes your FitAbility account and everything saved in it. After that you cannot sign in with this account again."
      deletedItems={DELETED}
      startLabel="Delete my account"
      confirmTitle="Delete your account for good?"
      confirmText="Your account and everything in it will be deleted now. This cannot be undone."
      confirmLabel="Yes, delete my account"
      cancelLabel="No, keep my account"
      workingText="Deleting your account. Please keep the app open."
      doneTitle="Your account was deleted"
      doneText="Your account and your data are gone, and you are signed out on this device."
      doneButtonLabel="Go to the sign-in page"
      onSuccess={clearThisDevice}
      onContinue={() => window.location.replace("/login?account_deleted=1")}
    />
  );
}
