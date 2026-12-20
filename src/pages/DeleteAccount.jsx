import React from "react";
import DeleteFlow from "@/components/settings/DeleteFlow";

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
function clearThisDevice() {
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i++) keys.push(window.localStorage.key(i));
    keys.forEach(key => {
      if (!key) return;
      if (key.startsWith("fitability") || key.startsWith("base44_") || key === "token" || key.startsWith("workout_progress_")) {
        window.localStorage.removeItem(key);
      }
    });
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
