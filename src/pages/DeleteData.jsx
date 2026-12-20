import React from "react";
import DeleteFlow from "@/components/settings/DeleteFlow";
import { useAuth } from "@/lib/AuthContext";

const DELETED = [
  "Your profile: your name, age, height, weight, goals, health details and equipment.",
  "Your workouts and workout history.",
  "Your pain, mood and energy check-ins.",
  "Your progress logs and symptom logs.",
  "Your saved workouts, the exercises you made yourself and the list of exercises you removed.",
  "The saved copies of the feedback you sent from the app.",
  "What the coach remembers about you, and the coach chat and setup answers saved on this device.",
];

const KEPT = [
  "Your account: your email address and your sign-in. You stay signed in.",
  "The display settings on this device: text size, high contrast, reduce motion, simplified layout and dark mode.",
];

// Removes this person's app data saved on this device: the coach chat and the setup answers.
// The sign-in and the display settings stay.
function clearSavedAppData(userId) {
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i++) keys.push(window.localStorage.key(i));
    const mine = userId
      ? [
          `fitability_chat_messages_${userId}`,
          `fitability_chat_timestamp_${userId}`,
          `fitability_onboarding_draft_${userId}`,
        ]
      : null;
    keys.forEach(key => {
      if (!key) return;
      const isMine = mine
        ? mine.includes(key)
        // Signed-in person not known: clear every copy of these on this device.
        : key.startsWith("fitability_chat_") || key.startsWith("fitability_onboarding_draft_");
      // The two older chat keys were shared by everyone on the device and are no longer used.
      const isOldSharedChat = key === "fitability_chat_messages" || key === "fitability_chat_timestamp";
      // Unfinished workout progress and saved coach audio belong to the deleted workouts.
      const isWorkoutLeftover = key.startsWith("workout_progress_") || (userId ? key.startsWith(`fit_tts_v1:${userId}:`) : key.startsWith("fit_tts_v1:"));
      if (isMine || isOldSharedChat || isWorkoutLeftover || key === "fitability_generating") {
        window.localStorage.removeItem(key);
      }
    });
  } catch {
    // Storage is not available. There is nothing more to clear.
  }
}

export default function DeleteData() {
  const { user } = useAuth();

  return (
    <DeleteFlow
      scope="data"
      title="Delete my data"
      intro="This deletes everything you have saved in FitAbility but keeps your account. Afterwards you answer the setup questions again to start fresh."
      deletedItems={DELETED}
      keptItems={KEPT}
      startLabel="Delete my data"
      confirmTitle="Delete all your data?"
      confirmText="Your profile, workouts, check-ins and logs will be deleted now. This cannot be undone. Your account stays."
      confirmLabel="Yes, delete my data"
      cancelLabel="No, keep my data"
      workingText="Deleting your data. Please keep the app open."
      doneTitle="Your data was deleted"
      doneText="Your account is still here. Answer the setup questions to start again."
      doneButtonLabel="Go to the setup questions"
      onSuccess={() => clearSavedAppData(user?.id)}
      onContinue={() => window.location.assign("/onboarding")}
    />
  );
}
