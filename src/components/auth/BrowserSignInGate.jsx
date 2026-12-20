import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, WifiOff } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { trapTabKey } from "@/lib/dialogFocus";
import {
  pendingBrowserSignIn, onBrowserSignInChange, checkBrowserSignIn, cancelBrowserSignIn, reopenBrowserSignIn,
  closeBrowserSheet,
} from "@/lib/browserSignIn";

/*
 * THE APP'S HALF OF "CONTINUE WITH GOOGLE" INSIDE THE ANDROID APP
 * (src/lib/browserSignIn.js has the story; ported from the owner's ADHDone app).
 *
 * While the app is waiting for a sign-in that is happening in the browser sheet on top of
 * it, this covers whatever sign-up or log-in screen is underneath with one plain message,
 * and keeps asking whether the browser has finished. When the sign-in arrives the app
 * opens signed in. It also works if the phone closed the app while the sheet was in
 * front: what it is waiting for is kept on the phone.
 *
 * THE SHEET (way "tab"). The browser is a sheet on top of the app, so the person only sees
 * this screen again when the sheet is gone.
 *  - Under the sheet it keeps asking (two minutes at most). The moment the sign-in is
 *    there it closes the sheet itself, in case the page's own "back to the app" did not go
 *    through.
 *  - Back on screen with the sign-in there: signed in, straight away.
 *  - Back on screen without it: they closed the sheet. It looks a few more seconds (the
 *    page may have been half way through leaving it), then steps aside, and the sign-up or
 *    log-in screen is there again as it was.
 *  - Back on screen with no internet: it says so, with a Try again button. The sign-in
 *    waits on the server for a few minutes, so Try again finishes it.
 *
 * NO SHEET ON THIS PHONE (way "browser"): the phone opened its browser app instead. This
 * screen asks the moment the person is back, then every few seconds for two minutes;
 * after that it waits for a tap, so a phone left on this screen is not calling the server
 * all day.
 *
 * Shows nothing at all unless a sign-in through the browser is under way.
 */

const EVERY_MS = 4000;
const QUICK_FOR_MS = 2 * 60 * 1000;
// The sheet: once the app is back on screen, when it looks again, and when it decides the
// sheet was closed without a sign-in.
const SHEET_LOOKS_MS = [1500, 3500];
const SHEET_GIVE_UP_MS = 6000;

const hidden = () => document.visibilityState === "hidden";
const BIG = "w-full min-h-12 h-auto whitespace-normal py-3 text-base font-medium";

export default function BrowserSignInGate() {
  const { isAuthenticated } = useAuth();
  const [pending, setPending] = useState(() => pendingBrowserSignIn());
  // waiting | slow | offline | gone | done
  const [state, setState] = useState("waiting");
  // The sheet covered the app and the app is on screen again.
  const [sheetBack, setSheetBack] = useState(false);
  // "Open it again" could not open the sheet.
  const [notOpened, setNotOpened] = useState(false);
  const startedRef = useRef(Date.now());
  // A sign-in that was already waiting when the app opened: the sheet is long gone.
  const coveredRef = useRef(pending?.way === "tab");
  const idRef = useRef(pending?.id || null);
  const cardRef = useRef(null);

  useEffect(() => onBrowserSignInChange(() => {
    const p = pendingBrowserSignIn();
    // A new sign-in (not the same one learning which way it opened).
    if (p && p.id !== idRef.current) {
      startedRef.current = Date.now();
      coveredRef.current = false;
      setSheetBack(false);
      setNotOpened(false);
      setState("waiting");
    }
    idRef.current = p?.id || null;
    setPending(p);
  }), []);

  // Signed in some other way while one was waiting: it is no longer wanted.
  useEffect(() => {
    if (isAuthenticated && pendingBrowserSignIn()) cancelBrowserSignIn();
  }, [isAuthenticated]);

  // Coming back to the app fires more than one "you're back" signal at the same moment,
  // and each one looks. They all get the same answer, so the ending is acted on once per
  // sign-in, not once per signal. Answers what it found.
  const endedRef = useRef(null);
  const look = useCallback(async () => {
    const id = pendingBrowserSignIn()?.id;
    if (!id) return "none";
    const r = await checkBrowserSignIn();
    if (r.state === "done" || r.state === "gone") {
      if (endedRef.current === id) return r.state;
      endedRef.current = id;
    }
    if (r.state === "done") {
      setState("done");
      closeBrowserSheet();
      // The same way an email sign-in on these pages ends: the app reloads signed in.
      window.location.replace(r.returnTo || "/");
    } else if (r.state === "gone") {
      closeBrowserSheet();
      setState("gone");
    } else if (r.state === "none") {
      setPending(null);
    }
    return r.state;
  }, []);

  // Nothing came and the sheet is gone: the sign-in screen underneath is there again.
  const stepAside = useCallback(() => {
    cancelBrowserSignIn();
    setState("waiting");
    setSheetBack(false);
    setPending(null);
  }, []);

  const viaSheet = pending?.way === "tab";
  const halted = state === "gone" || state === "done" || state === "offline";
  useEffect(() => {
    if (!pending || isAuthenticated || halted) return undefined;
    let timers = [];
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    // The sheet was closed and no sign-in came: one last look, then step aside. With no
    // internet it says so instead, and the sign-in keeps waiting for Try again.
    const closedSheet = async () => {
      const found = await look();
      if (!pendingBrowserSignIn()) return;
      if (found === "offline") { setState("offline"); return; }
      stepAside();
    };
    const back = () => {
      if (hidden()) {
        coveredRef.current = true;
        clear();
        setSheetBack(false);
        return;
      }
      look();
      if (viaSheet && coveredRef.current && !timers.length) {
        setSheetBack(true);
        timers = [
          ...SHEET_LOOKS_MS.map((ms) => setTimeout(look, ms)),
          setTimeout(closedSheet, SHEET_GIVE_UP_MS),
        ];
      }
    };
    back();
    document.addEventListener("visibilitychange", back);
    document.addEventListener("resume", back);
    window.addEventListener("focus", back);
    // The phone's own word that the page sent the person back (NotifyBridge, "signInReturn").
    // Only one more look: the timers above decide everything else.
    let returned = null;
    try {
      returned = window.Capacitor?.Plugins?.NotifyBridge?.addListener?.("signInReturn", () => { look(); }) || null;
    } catch {
      returned = null;
    }
    const timer = setInterval(() => {
      const quick = Date.now() - startedRef.current <= QUICK_FOR_MS;
      if (hidden()) {
        coveredRef.current = true;
        // Under the sheet: keep asking, so the app can close it itself.
        if (viaSheet && quick) look();
        return;
      }
      // Back from the sheet: the timers above have it.
      if (viaSheet && coveredRef.current) return;
      if (!quick) { setState("slow"); return; }
      look();
    }, EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", back);
      document.removeEventListener("resume", back);
      window.removeEventListener("focus", back);
      Promise.resolve(returned).then((h) => h?.remove?.()).catch(() => {});
      clearInterval(timer);
      clear();
    };
  }, [pending, viaSheet, isAuthenticated, halted, look, stepAside]);

  const showing = !isAuthenticated && (!!pending || state === "gone" || state === "done");
  // A screen reader, switch or keyboard lands on this message, not on the screen behind it.
  useEffect(() => {
    if (showing) cardRef.current?.focus?.();
  }, [showing, state, sheetBack]);

  if (!showing) return null;

  const useEmail = () => { stepAside(); };
  const close = () => { setState("waiting"); setPending(null); };
  const again = async () => {
    startedRef.current = Date.now();
    coveredRef.current = false;
    setSheetBack(false);
    setNotOpened(false);
    setState("waiting");
    const opened = await reopenBrowserSignIn().catch(() => false);
    if (!opened) setNotOpened(true);
  };
  // "I've signed in", and Try again on the "No connection" message.
  const checkNow = async () => {
    startedRef.current = Date.now();
    setState("waiting");
    const found = await look();
    if (found === "offline") { setState("offline"); return; }
    // The server answered and nothing was left, and there is no sheet to wait for.
    if (found === "waiting" && viaSheet && coveredRef.current) stepAside();
  };

  const checking = (state === "waiting" || state === "slow") && viaSheet && sheetBack;
  const asking = (state === "waiting" || state === "slow") && !checking;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-background px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="browser-signin-title"
      onKeyDown={(e) => trapTabKey(e, cardRef.current)}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        className="w-full max-w-md bg-card rounded-2xl shadow-sm border border-border p-8 text-center focus:outline-none"
      >
        <div role="status" aria-live="polite">
          {state === "done" && (
            <>
              <CheckCircle2 className="w-12 h-12 mx-auto mb-4 text-primary" aria-hidden="true" />
              <h1 id="browser-signin-title" className="text-2xl font-bold text-foreground">You're signed in</h1>
              <p className="text-base text-muted-foreground mt-2">Opening FitAbility.</p>
            </>
          )}
          {state === "gone" && (
            <>
              <h1 id="browser-signin-title" className="text-2xl font-bold text-foreground">That took too long</h1>
              <p className="text-base text-muted-foreground mt-2">
                Nothing is wrong. Tap OK, then tap Continue with Google again, or use your email address.
              </p>
            </>
          )}
          {state === "offline" && (
            <>
              <WifiOff className="w-10 h-10 mx-auto mb-4 text-muted-foreground" aria-hidden="true" />
              <h1 id="browser-signin-title" className="text-2xl font-bold text-foreground">No connection</h1>
              <p className="text-base text-muted-foreground mt-2">
                FitAbility could not reach the internet to finish signing you in. Check your Wi-Fi or mobile data, then tap Try again.
              </p>
            </>
          )}
          {checking && (
            <>
              <Loader2 className="w-10 h-10 mx-auto mb-4 animate-spin motion-reduce:animate-none text-muted-foreground" aria-hidden="true" />
              <h1 id="browser-signin-title" className="text-2xl font-bold text-foreground">One moment</h1>
              <p className="text-base text-muted-foreground mt-2">Checking whether you signed in.</p>
            </>
          )}
          {asking && (
            <>
              {state === "waiting" && (
                <Loader2 className="w-10 h-10 mx-auto mb-4 animate-spin motion-reduce:animate-none text-muted-foreground" aria-hidden="true" />
              )}
              <h1 id="browser-signin-title" className="text-2xl font-bold text-foreground">
                {viaSheet ? "Sign in with Google" : "Finish in your browser"}
              </h1>
              <p className="text-base text-muted-foreground mt-2">
                {viaSheet
                  ? "Pick your Google account in the window that just opened. This screen signs you in on its own."
                  : "Sign in with Google in the browser that just opened, then come back to FitAbility. This screen signs you in on its own."}
              </p>
            </>
          )}
        </div>

        {state === "gone" && (
          <Button type="button" className={`${BIG} mt-6`} onClick={close}>OK</Button>
        )}
        {state === "offline" && (
          <>
            <Button type="button" className={`${BIG} mt-6`} onClick={checkNow}>Try again</Button>
            <Button type="button" variant="ghost" className={`${BIG} mt-2`} onClick={useEmail}>Use email instead</Button>
          </>
        )}
        {asking && (
          <>
            {notOpened && (
              <p role="alert" className="mt-4 text-sm font-medium text-destructive">
                That did not open. Tap {viaSheet ? "Open it again" : "Open the browser again"}, or tap Use email instead.
              </p>
            )}
            {state === "slow" && (
              <Button type="button" className={`${BIG} mt-6`} onClick={checkNow}>I've signed in</Button>
            )}
            <Button type="button" variant="outline" className={`${BIG} mt-6`} onClick={again}>
              {viaSheet ? "Open it again" : "Open the browser again"}
            </Button>
            <Button type="button" variant="ghost" className={`${BIG} mt-2`} onClick={useEmail}>Use email instead</Button>
          </>
        )}
      </div>
    </div>
  );
}
