import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { signedOutState, backToOwnAccount, startWithoutAccount } from "@/lib/phoneAccount";

/*
 * THE BAR OVER THE SIGN-IN SCREENS (using the app with no sign-up; src/lib/phoneAccount.js).
 * Only in the phone app, and only while signed out:
 *   'link'   the person tapped "Create an account": the sign-up and log-in screens are up.
 *            "Not now" calls it off and goes back into their progress.
 *   'other'  the person chose to use a different account on this phone. "Open it" goes
 *            back into the phone's own progress.
 *   'fresh'  no account on this phone. "Start" goes in with no sign-up.
 * On the website nothing is drawn.
 */
const PAGES = ["/login", "/register", "/forgot-password", "/reset-password"];

const WORDS = {
  link: { text: "Creating an account. Your progress stays as it is.", button: "Not now" },
  other: { text: "This phone has its own saved progress too.", button: "Open it" },
  fresh: { text: "New here? You can use FitAbility without an account.", button: "Start" },
};

export default function PhoneAccountBar() {
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const { pathname } = useLocation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");

  if (isAuthenticated || isLoadingAuth || !PAGES.includes(pathname)) return null;
  const state = signedOutState();
  if (!state) return null;

  const go = async () => {
    if (busy) return;
    setBusy(true);
    setFailed("");
    const got = state === "fresh" ? await startWithoutAccount() : await backToOwnAccount();
    if (!got.ok) {
      setBusy(false);
      setFailed(
        got.why === "no_answer"
          ? "That did not go through. Check your connection, then tap the button again."
          : state === "fresh"
            ? "Starting without an account is not available right now. Please create an account or log in below."
            : "That did not go through. Close the app, open it again, and try once more."
      );
    }
  };

  return (
    <div
      role="region"
      aria-label="Use the app without an account"
      className="bg-primary text-primary-foreground text-sm"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="max-w-md mx-auto flex items-center justify-between gap-3 px-4 py-2.5">
        <span className="min-w-0" role={failed ? "alert" : undefined}>
          {failed || WORDS[state].text}
        </span>
        <button
          type="button"
          onClick={go}
          disabled={busy}
          className="flex-shrink-0 min-h-[2.75rem] px-3 font-semibold underline underline-offset-2 disabled:opacity-60"
        >
          {busy ? "One moment…" : WORDS[state].button}
        </button>
      </div>
    </div>
  );
}
