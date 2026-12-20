import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { appParams } from "@/lib/app-params";
import { Button } from "@/components/ui/button";
import { Smartphone, Loader2, CheckCircle2 } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import GoogleIcon from "@/components/GoogleIcon";
import {
  BROWSER_SIDE_KEY, HANDOFF_ID, HANDOFF_KEY, WAIT_MS, APP_PACKAGE, RETURN_SCHEME, leaveSignInForApp,
} from "@/lib/browserSignIn";

/*
 * THE BROWSER'S HALF OF "CONTINUE WITH GOOGLE" IN THE ANDROID APP
 * (src/lib/browserSignIn.js and base44/functions/signInHandoff have the story; ported from
 * the owner's ADHDone app). This page is only ever used on the website,
 * fitability.base44.app/app-sign-in, and it must be published there for the app's Google
 * button to work.
 *
 * The app opens this page in a browser sheet on top of itself and says so in two ways: r=1
 * in the address (it can be sent back to), and the sheet's own word that this app opened
 * it (document.referrer, "android-app://" and the app's package: a link somebody was sent
 * can never carry that). Opened that way, the button is skipped: the person goes straight
 * on to Google. Once the sign-in is left for the app, this page sends them back into it (a
 * fitability://signin link that only the FitAbility app on this phone takes; nothing about
 * the sign-in is in it), which closes the sheet. Chrome follows that link by itself when
 * the person tapped something in the last few seconds (they just picked their account);
 * when it doesn't, the "Back to FitAbility" button is there, and so is closing the sheet:
 * the app signs in either way.
 *
 * Two visits to the same address:
 *  1. from the app, with ?p=google&id=...&k=...&r=1 : what the app sent is kept for this
 *     tab. When the sheet did not say the app opened it, nothing is started: a link
 *     somebody was sent must never be able to hand a person's sign-in to anyone.
 *  2. back from Google, with nothing in the address: the sign-in is locked with the app's
 *     key and left with the function. Then: back to the app.
 *
 * Opened any other way, it only says to open the app.
 */

const keep = (v) => { try { sessionStorage.setItem(BROWSER_SIDE_KEY, JSON.stringify(v)); } catch { /* shown as "open the app" below */ } };
const kept = () => { try { return JSON.parse(sessionStorage.getItem(BROWSER_SIDE_KEY) || "null"); } catch { return null; } };
const drop = () => { try { sessionStorage.removeItem(BROWSER_SIDE_KEY); } catch { /* gone with the tab */ } };
// The end of a sign-in, enough to tell a new one from the one this browser already had.
const tail = (t) => (t ? String(t).slice(-24) : "");

// Back into the app. Chrome and the browsers built on it take the first form, which names
// the one app allowed to open; any other browser gets the plain link.
const backLink = () => {
  try {
    if (/Chrome\//.test(navigator.userAgent)) return `intent://signin/done#Intent;scheme=${RETURN_SCHEME};package=${APP_PACKAGE};end`;
  } catch { /* the plain link */ }
  return `${RETURN_SCHEME}://signin/done`;
};
// The app's own sheet opened this page (see the top of the file).
const openedByApp = () => {
  try { return String(document.referrer || "").toLowerCase().startsWith(`android-app://${APP_PACKAGE}`); } catch { return false; }
};
// The app is an Android app, so a link opened on anything else did not come from it.
const onAndroid = () => {
  try { return /Android/i.test(navigator.userAgent); } catch { return false; }
};

function fromApp() {
  try {
    const q = new URLSearchParams(window.location.search);
    const id = q.get("id") || "";
    const k = q.get("k") || "";
    if (q.get("p") !== "google" || !HANDOFF_ID.test(id) || !HANDOFF_KEY.test(k)) return null;
    return { id, k, r: q.get("r") === "1" };
  } catch {
    return null;
  }
}

export default function AppSignIn() {
  // ask | working | done | failed | late | unproven | nothing
  const [state, setState] = useState("working");
  // The app can be sent back to.
  const [canReturn, setCanReturn] = useState(false);
  // The sign-in was refused when it was left (not just a lost connection): Try again goes
  // back to the Google button.
  const [refused, setRefused] = useState(false);

  // Visit 2: locks the sign-in and leaves it for the app, then sends the person back.
  const leave = async (mine, token, stillHere = () => true) => {
    setState("working");
    try {
      const left = await leaveSignInForApp({ id: mine.id, k: mine.k, token });
      if (!stillHere()) return;
      if (!left.ok) {
        // 410, 409: the app stopped waiting, or this sign-in was already used.
        const over = left.status === 410 || left.status === 409;
        if (over) drop();
        setRefused(left.status === 401 || left.status === 403);
        setState(over ? "late" : "failed");
        return;
      }
      drop();
      // A browser that was not signed in to the website before is left that way.
      if (!mine.had) {
        try { localStorage.removeItem("base44_access_token"); localStorage.removeItem("token"); } catch { /* it stays signed in */ }
      }
      setState("done");
      // Back into the app, which closes this sheet. One try; the button on the "done"
      // screen is the second way.
      if (mine.r) {
        try { window.location.href = backLink(); } catch { /* the button */ }
      }
    } catch {
      if (stillHere()) { setRefused(false); setState("failed"); }
    }
  };

  // Runs once, when the page opens.
  useEffect(() => {
    let off = false;
    const sent = fromApp();
    if (sent) {
      // Visit 1. Whoever this browser was already signed in as is noted, so only a
      // sign-in made from here on is ever handed to the app.
      const byApp = sent.r && openedByApp();
      const mine = { ...sent, at: Date.now(), had: tail(appParams.token) };
      keep(mine);
      try { window.history.replaceState({}, document.title, "/app-sign-in"); } catch { /* the address just stays long */ }
      setCanReturn(!!sent.r);
      // This browser keeps nothing between pages (private mode with storage off): the
      // sign-in could not find its way back here, so it is not started.
      if (kept()?.id !== sent.id) { setState("nothing"); return undefined; }
      // The app's own sheet: straight on to Google, no button.
      if (byApp) {
        setState("working");
        keep({ ...mine, started: true });
        base44.auth.loginWithProvider("google", "/app-sign-in");
        return undefined;
      }
      // Anything else (a link somebody was sent, or a browser that does not say who opened
      // it): no sign-in is started at all. FitAbility holds health details, so a sign-in
      // is only ever handed to an app when the sheet itself said the FitAbility app opened
      // this page. (ADHDone shows a button with a warning here; this is stricter on
      // purpose. The cost: on a browser that does not pass that word, Google sign-in in
      // the app is not offered and the person uses their email address.)
      drop();
      setState(onAndroid() ? "unproven" : "nothing");
      return undefined;
    }
    const mine = kept();
    if (!mine?.id || !mine?.k) { setState("nothing"); return undefined; }
    setCanReturn(!!mine.r);
    if (Date.now() - Number(mine.at || 0) > WAIT_MS) { drop(); setState("late"); return undefined; }
    const token = appParams.token;
    // Back here without a new sign-in (they came back from Google's page), or the trip to
    // Google was never started from this page: the button again.
    if (!mine.started || !token || tail(token) === mine.had) { setState("ask"); return undefined; }
    leave(mine, token, () => !off);
    return () => { off = true; };
  }, []);

  const go = () => {
    const mine = kept();
    if (!mine) { setState("nothing"); return; }
    setState("working");
    // The person asked for this trip to Google, and who this browser was signed in as
    // before it is noted again: only the sign-in made on this trip is handed to the app.
    keep({ ...mine, started: true, had: tail(appParams.token) });
    base44.auth.loginWithProvider("google", "/app-sign-in");
  };
  // "Try again" after the sign-in could not be left: leaves it again when this page still
  // holds it and it was only the connection; otherwise the Google button again.
  const again = () => {
    const mine = kept();
    if (!mine) { setState("nothing"); return; }
    const token = appParams.token;
    if (refused || !mine.started || !token || tail(token) === mine.had) { setState("ask"); return; }
    leave(mine, token);
  };

  const backButton = (
    <Button asChild className="w-full h-12 text-base font-medium mt-6">
      <a href={backLink()}>Back to FitAbility</a>
    </Button>
  );

  if (state === "done" && canReturn) {
    return (
      <AuthLayout icon={CheckCircle2} title="You're signed in" subtitle="Taking you back to FitAbility">
        <div className="text-center" role="status">
          <p className="text-base text-muted-foreground">If this page is still here, tap the button.</p>
          {backButton}
        </div>
      </AuthLayout>
    );
  }

  if (state === "done") {
    return (
      <AuthLayout icon={CheckCircle2} title="You're signed in" subtitle="One more step">
        <div className="text-center" role="status">
          <p className="text-lg font-semibold text-foreground">Go back to the FitAbility app</p>
          <p className="text-base text-muted-foreground mt-2">It signs you in on its own as soon as you open it.</p>
        </div>
      </AuthLayout>
    );
  }

  if (state === "working") {
    return (
      <AuthLayout icon={Smartphone} title="Signing you in" subtitle="Just a moment">
        <div className="flex justify-center py-4" role="status">
          <Loader2 className="w-8 h-8 animate-spin motion-reduce:animate-none text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Signing you in. Just a moment.</span>
        </div>
      </AuthLayout>
    );
  }

  if (state === "ask") {
    return (
      <AuthLayout icon={Smartphone} title="Sign in to FitAbility" subtitle="Then you'll go back to the app">
        <Button type="button" variant="outline" className="w-full h-12 text-base font-medium" onClick={go}>
          <GoogleIcon className="w-5 h-5 mr-2" />
          Continue with Google
        </Button>
        <p className="text-sm text-muted-foreground text-center mt-4">
          Only continue if you just tapped Continue with Google in the FitAbility app on this phone.
        </p>
      </AuthLayout>
    );
  }

  if (state === "unproven") {
    return (
      <AuthLayout icon={Smartphone} title="Use your email address instead" subtitle="Google sign-in is not available in this browser">
        <p className="text-base text-muted-foreground text-center" role="status">
          This browser could not confirm that the FitAbility app opened this page. Go back to FitAbility and sign in with your email address.
        </p>
        {canReturn && backButton}
      </AuthLayout>
    );
  }

  if (state === "late") {
    return (
      <AuthLayout icon={Smartphone} title="That took too long" subtitle="Nothing is wrong">
        <p className="text-base text-muted-foreground text-center" role="status">
          Go back to the FitAbility app and tap Continue with Google again.
        </p>
        {canReturn && backButton}
      </AuthLayout>
    );
  }

  if (state === "failed") {
    return (
      <AuthLayout icon={Smartphone} title="That didn't go through" subtitle="You can try again">
        <p className="text-base text-muted-foreground text-center mb-4" role="alert">
          Check your connection, then tap Try again. Or go back to the FitAbility app and use your email address.
        </p>
        <Button type="button" variant="outline" className="w-full h-12 text-base font-medium" onClick={again}>
          Try again
        </Button>
        {canReturn && backButton}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={Smartphone} title="Open the FitAbility app" subtitle="This page is only for signing in from the app">
      <p className="text-base text-muted-foreground text-center">
        Open FitAbility on your phone and sign in there.
      </p>
    </AuthLayout>
  );
}
