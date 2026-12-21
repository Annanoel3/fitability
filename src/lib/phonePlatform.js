// Where the pages are running.
//
// FitAbility's pages run in three places:
//   1. on the website (fitability.base44.app), in a browser;
//   2. in the Android app, which loads the website, with a copy of its screens kept on the
//      phone for when there is no signal (since Dec 21 2026, the same way as ADHDone and
//      GenCare: capacitor.config.ts, src/lib/offlineCopy.js);
//   3. packed inside a phone app (Android up to build 10; an iPhone app, when there is
//      one): the phone serves them at https://localhost on Android, capacitor://localhost
//      on iPhone, and only the data comes over the internet from Base44.
//
// "In the phone app" (isNativeApp) is what counts for Continue with Google (a browser
// sheet: Google refuses an app's built-in browser), signing out (on the phone) and "No
// connection" (src/lib/AuthContext.jsx). pagesInsideApp() is only for what depends on the
// pages being packed inside:
//   live updates                 src/lib/liveUpdate.js (off unless the pages are inside)
//   signing out                  src/lib/signOut.js (with isNativeApp)
// Talking to Base44 always uses its full address (src/api/base44Client.js), wherever the
// pages run.
//
// A page change reaches the website and the Android app at the next Publish, and pages
// packed inside an app at that app's next build.

export function phonePlatform() {
  try {
    const p = typeof window !== 'undefined' ? window.Capacitor?.getPlatform?.() : '';
    return p === 'ios' || p === 'android' ? p : 'web';
  } catch {
    return 'web';
  }
}

export function isNativeApp() {
  try {
    return typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

export function pagesInsideApp() {
  try {
    if (typeof window === 'undefined') return false;
    if (window.location.protocol === 'capacitor:') return true;
    return isNativeApp() && window.location.hostname === 'localhost';
  } catch {
    return false;
  }
}

// Base44's own address for this app's data and functions.
export const BACKEND = 'https://base44.app';
// The website's address, for links that have to open in a browser.
export const WEBSITE = 'https://fitability.base44.app';
