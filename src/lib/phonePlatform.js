// Where the pages are running.
//
// FitAbility's pages run in two places:
//   1. on the website (fitability.base44.app), in a browser;
//   2. inside the phone app. The app carries its own copy of the pages (the phone serves
//      them at https://localhost on Android, capacitor://localhost on iPhone) and only the
//      data comes over the internet from Base44.
//
// Inside the app a few things cannot work the way they do on a website, because the pages
// are not at a web address a sign-in service could send the person back to. Each of those
// places asks pagesInsideApp():
//   talking to Base44            src/api/base44Client.js (a full address, not a relative one)
//   signing out                  src/lib/signOut.js
//   "Continue with Google"       src/pages/Login.jsx, Register.jsx (in the app it goes through the
//                                phone's browser: src/lib/browserSignIn.js)
//   no signal when the app opens src/lib/AuthContext.jsx ("No connection" screen)
//
// A page change reaches the website at the next Publish, and phones at their next app build.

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
