// THE OFFLINE COPY (Anna, Dec 21 2026: every Android app works the way ADHDone's
// does, "Website + offline copy"). Inside the Android app only, on
// fitability.base44.app: public/sw.js keeps a copy of the app's own screens on
// the phone, so with no signal the app still opens (FitAbility's own "No
// connection" screen, src/lib/AuthContext.jsx) instead of the phone's "No
// Internet Connection" page, and every later open reuses the saved built files.
// The website in a browser, pages packed inside an app and Base44's editor
// preview never register it. A failed registration changes nothing. Same as
// ADHDone's and GenCare's src/lib/offlineCopy.js.
export function startOfflineCopy() {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (window.location.hostname !== 'fitability.base44.app') return;
    // Asked once the page has loaded, when the phone's bridge is surely there.
    const go = () => {
      try {
        if (window.Capacitor?.getPlatform?.() !== 'android') return;
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      } catch {
        // Never in the way of the app opening.
      }
    };
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  } catch {
    // Never in the way of the app opening.
  }
}
