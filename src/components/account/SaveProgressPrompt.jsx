import React, { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { ShieldCheck, LogIn, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import SimpleDialog from "@/components/workout/SimpleDialog";
import { isAudioPlaying, isMicOn } from "@/lib/mediaActivity";
import { needsSignIn, localIdentity, beginAddSignIn, beginOtherAccount, takeNote } from "@/lib/phoneAccount";

/*
 * "CREATE AN ACCOUNT TO KEEP YOUR PROGRESS"
 *
 * The owner's words: "we need to create an occasional popup reminding people that
 * uninstalling will delete progress unless an account is created."
 *
 * WHO SEES IT. Only someone using the app with no sign-up (a phone's own account that has
 * no real sign-in yet: needsSignIn). Everyone with an account sees nothing.
 *
 * HOW OFTEN (the owner's plan, Dec 20, 2026; the numbers below are hers to change):
 *   1. The full pop-up, FULL_PROMPTS (3) times in all: the first right after they finish their first
 *      workout (when they have progress worth saving), then PROMPT_EVERY_DAYS (14) days later, then
 *      14 days after that. Each a little after the app has settled, at most once per open.
 *   2. After the third, a small card at the top of Home (SaveProgressNudge) about once every
 *      CARD_EVERY_DAYS (30) days. It blocks nothing; "Not now" or just leaving it is a full answer.
 *   3. Always, the same offer as a card in Settings (SaveProgressCard).
 * Never during the setup questions, the tour or a workout, never while the app is speaking or
 * listening, and never on top of another pop-up. It never rings, buzzes or sends anything.
 * All of it stops for good the moment they create an account (needsSignIn turns false).
 * The counts are kept on this phone only, which is where the progress is too.
 *
 * This file also holds:
 *   - the dialog that opens when someone with no account taps Log out (they would have no
 *     way back in from anywhere but this phone, so it is never done blind);
 *   - the one message shown after an account was created, or could not be.
 */
export const FULL_PROMPTS = 3;
export const PROMPT_EVERY_DAYS = 14;
export const CARD_EVERY_DAYS = 30;
const SETTLE_MS = 20 * 1000;
const AFTER_WORKOUT_MS = 3 * 1000;
const LOOK_AGAIN_MS = 60 * 1000;
const SEEN_KEY = "fitability_account_prompt_at";
const COUNT_KEY = "fitability_account_prompt_count";
const CARD_KEY = "fitability_account_card_at";
export const FINISHED_KEY = "fitability_workout_finished_at";
const DAY = 24 * 60 * 60 * 1000;
const QUIET_PATHS = ["/onboarding", "/workout", "/login", "/register", "/forgot-password", "/reset-password"];

// THE WORDS (the owner's to change).
export const PROMPT_WORDS = {
  title: "Keep your progress safe",
  body: "Right now your workouts and progress are saved for this phone only. If you uninstall FitAbility or change phones, they will be deleted. Create a free account and you can get them back any time.",
  yes: "Create an account",
  no: "Not now",
};

// What the app says once after an account was created, or could not be.
const AFTER = {
  added: {
    title: "Your account is ready",
    body: "Your progress is now saved to your account. Log in with it on any phone to pick up where you left off.",
  },
  own_data: {
    title: "That account already has its own progress",
    body: "The account you used already has FitAbility workouts or a profile of its own, so it cannot also hold this phone's progress. Nothing was changed. You can create an account with a different email address, or log in to that account from Settings.",
  },
  signin_used: {
    title: "That account belongs to another phone's progress",
    body: "It is already the account for progress made on a different phone, so it cannot be used here. Nothing was changed. You can create an account with a different email address.",
  },
  has_signin: {
    title: "This progress already has an account",
    body: "Nothing was changed. Log in with the account you created before to open this progress on any phone.",
  },
  not_added: {
    title: "That did not go through",
    body: "The account was not linked and nothing was changed. You can try again from Settings.",
  },
};

const CANNOT_START = "That cannot be done on this phone right now. Close the app, open it again, and try once more.";

const readNumber = (key) => {
  try { return Number(localStorage.getItem(key) || 0) || 0; } catch { return 0; }
};
const writeNumber = (key, value) => {
  try { localStorage.setItem(key, String(value)); } catch { /* asked again next open */ }
};

// What this phone remembers about the reminders. A phone that saw the older reminder (a time but
// no count) has had one full pop-up.
export function promptState() {
  const lastShown = readNumber(SEEN_KEY);
  const stored = readNumber(COUNT_KEY);
  return {
    count: stored || (lastShown ? 1 : 0),
    lastShown,
    cardAt: readNumber(CARD_KEY),
    finishedAt: readNumber(FINISHED_KEY),
  };
}

const noAccountYet = (user) => needsSignIn(user) && !!localIdentity();

// Is the full pop-up due? (Exported so it can be checked on its own.)
export function promptDue(user, now = Date.now(), state = promptState()) {
  if (!noAccountYet(user)) return false;
  if (state.count >= FULL_PROMPTS) return false;
  if (state.count === 0) return state.finishedAt > 0; // first: once they have finished a workout
  return now - state.lastShown >= PROMPT_EVERY_DAYS * DAY;
}

// Is the small Home card due? Only after the three pop-ups, about once a month.
export function cardDue(user, now = Date.now(), state = promptState()) {
  if (!noAccountYet(user)) return false;
  if (state.count < FULL_PROMPTS) return false;
  return now - Math.max(state.lastShown, state.cardAt) >= CARD_EVERY_DAYS * DAY;
}

// Called when a workout is saved as finished (WorkoutPage). Starts the first pop-up.
export function noteWorkoutFinished(now = Date.now()) {
  if (!readNumber(FINISHED_KEY)) writeNumber(FINISHED_KEY, now);
}

function isQuietPath(pathname) {
  const path = (pathname || "").toLowerCase();
  return QUIET_PATHS.some((p) => path === p || path.startsWith(p + "/"));
}

// True when showing a pop-up now would cut into something.
function busyNow() {
  if (document.hidden) return true;
  if (isQuietPath(window.location.pathname)) return true;
  const tourStep = window.fitabilityTourStep;
  if (tourStep && tourStep !== "done") return true;
  if (isAudioPlaying() || isMicOn()) return true;
  if (document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return true;
  return false;
}

const BIG_BUTTON = "min-h-12 h-auto w-full whitespace-normal py-3 text-base";

export default function SaveProgressPrompt({ user }) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [after, setAfter] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const shownThisOpen = useRef(false);

  // Once, right after the app reloads from the sign-up screens.
  useEffect(() => {
    if (!user?.id) return;
    const note = takeNote();
    if (AFTER[note]) setAfter(AFTER[note]);
  }, [user?.id]);

  // The occasional reminder.
  useEffect(() => {
    if (!user?.id || shownThisOpen.current) return undefined;
    if (isQuietPath(location.pathname)) return undefined;
    const state = promptState();
    if (!promptDue(user, Date.now(), state)) return undefined;
    let timer = null;
    let looks = 0;
    const look = () => {
      // Not a good moment: look again in a minute, a few times.
      if (busyNow()) {
        if (looks++ < 5) timer = setTimeout(look, LOOK_AGAIN_MS);
        return;
      }
      const fresh = promptState();
      writeNumber(SEEN_KEY, Date.now());
      writeNumber(COUNT_KEY, fresh.count + 1);
      shownThisOpen.current = true;
      setProblem("");
      setOpen(true);
    };
    // The first one comes soon after they leave their finished workout; later ones once the app settles.
    timer = setTimeout(look, state.count === 0 ? AFTER_WORKOUT_MS : SETTLE_MS);
    return () => clearTimeout(timer);
  }, [user?.id, user?.signin_added_at, user?.created_date, user?.email, location.pathname]);

  // A Log out button was tapped on an account with no real sign-in (AuthContext.logout).
  useEffect(() => {
    const ask = () => { setProblem(""); setOpen(false); setLeaveOpen(true); };
    window.addEventListener("fitability-ask-leave", ask);
    return () => window.removeEventListener("fitability-ask-leave", ask);
  }, []);

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    const went = await beginAddSignIn().catch(() => false);
    if (!went) { setBusy(false); setProblem(CANNOT_START); }
  };

  const otherAccount = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    const went = await beginOtherAccount().catch(() => false);
    if (!went) { setBusy(false); setProblem(CANNOT_START); }
  };

  return (
    <>
      <SimpleDialog
        open={open}
        onClose={() => { if (!busy) setOpen(false); }}
        title={PROMPT_WORDS.title}
        description={PROMPT_WORDS.body}
      >
        <div className="space-y-3">
          <Button type="button" className={BIG_BUTTON} onClick={create} disabled={busy}>
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            {busy ? "One moment…" : PROMPT_WORDS.yes}
          </Button>
          <Button type="button" variant="outline" className={BIG_BUTTON} onClick={() => setOpen(false)} disabled={busy}>
            {PROMPT_WORDS.no}
          </Button>
          {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
        </div>
      </SimpleDialog>

      <SimpleDialog
        open={leaveOpen}
        onClose={() => { if (!busy) setLeaveOpen(false); }}
        title="You have no account yet"
        description="Your progress is saved for this phone only. Create an account first and you can log out and get back in any time, on any phone."
      >
        <div className="space-y-3">
          <Button type="button" className={BIG_BUTTON} onClick={create} disabled={busy}>
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            {PROMPT_WORDS.yes}
          </Button>
          <Button type="button" variant="outline" className={BIG_BUTTON} onClick={otherAccount} disabled={busy}>
            <LogIn className="h-5 w-5" aria-hidden="true" />
            Log in to a different account
          </Button>
          <p className="text-sm text-muted-foreground">
            If you log in to a different account, this phone keeps its own progress. The log-in screen will have a button to open it again.
          </p>
          <Button type="button" variant="ghost" className={BIG_BUTTON} onClick={() => setLeaveOpen(false)} disabled={busy}>
            Cancel
          </Button>
          {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
        </div>
      </SimpleDialog>

      <SimpleDialog
        open={!!after}
        onClose={() => setAfter(null)}
        title={after?.title || ""}
        description={after?.body || ""}
      >
        <Button type="button" className={BIG_BUTTON} onClick={() => setAfter(null)}>OK</Button>
      </SimpleDialog>
    </>
  );
}

// HOME: the small card that follows the three pop-ups, about once a month. It blocks nothing.
// Once it appears it stays on Home for CARD_STAYS_HOURS (unless they tap Not now), then waits a month.
const CARD_STAYS_HOURS = 12;
const CARD_DISMISS_KEY = "fitability_account_card_dismissed_at";

// Should the Home card show right now? Marks a new showing when one is due.
export function cardShowing(user, now = Date.now()) {
  if (!noAccountYet(user)) return false;
  const state = promptState();
  if (cardDue(user, now, state)) {
    writeNumber(CARD_KEY, now);
    return true;
  }
  return state.count >= FULL_PROMPTS && state.cardAt > 0 && now - state.cardAt < CARD_STAYS_HOURS * 60 * 60 * 1000 &&
    readNumber(CARD_DISMISS_KEY) < state.cardAt;
}
export const NUDGE_WORDS = {
  title: "Save your progress with an account?",
  body: "Then your workouts stay safe if you change phones or uninstall FitAbility.",
  yes: "Yes",
  no: "Not now",
};

export function SaveProgressNudge({ user }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (user?.id && cardShowing(user)) setShow(true);
  }, [user?.id, user?.signin_added_at, user?.email]);
  if (!show || !needsSignIn(user)) return null;
  const create = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    const went = await beginAddSignIn().catch(() => false);
    if (!went) { setBusy(false); setProblem(CANNOT_START); }
  };
  return (
    <section aria-labelledby="save-nudge-heading" className="bg-card rounded-2xl border border-border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="save-nudge-heading" className="font-heading font-semibold text-foreground">{NUDGE_WORDS.title}</h2>
          <p className="text-sm text-muted-foreground mt-1">{NUDGE_WORDS.body}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="button" onClick={create} disabled={busy} className="flex-1 min-h-[2.75rem] h-auto whitespace-normal">
          {busy ? "One moment…" : NUDGE_WORDS.yes}
        </Button>
        <Button type="button" variant="outline" onClick={() => { writeNumber(CARD_DISMISS_KEY, Date.now()); setShow(false); }} disabled={busy} className="flex-1 min-h-[2.75rem] h-auto whitespace-normal">
          {NUDGE_WORDS.no}
        </Button>
      </div>
      {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
    </section>
  );
}

// SETTINGS: the same offer, always there to tap, for the same people only.
export function SaveProgressCard({ user }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (!needsSignIn(user)) return null;
  const create = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    const went = await beginAddSignIn().catch(() => false);
    if (!went) { setBusy(false); setProblem(CANNOT_START); }
  };
  return (
    <section aria-labelledby="save-progress-heading" className="bg-card rounded-2xl border border-border p-6 space-y-3">
      <div className="flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="save-progress-heading" className="font-heading font-semibold text-foreground">Save my progress</h2>
          <p className="text-sm text-muted-foreground mt-1">{PROMPT_WORDS.body}</p>
        </div>
      </div>
      <Button type="button" onClick={create} disabled={busy} className="w-full min-h-[2.75rem] h-auto whitespace-normal gap-2">
        <UserPlus className="w-4 h-4" aria-hidden="true" />
        {busy ? "One moment…" : PROMPT_WORDS.yes}
      </Button>
      {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
    </section>
  );
}
