import { isAudioPlaying, isMicOn, watchMediaPlayback } from "@/lib/mediaActivity";

/*
 * Full-screen ads. The rules (all of them must hold before an ad is shown):
 *
 *  - never on the very first open of the app, and never right when the app opens
 *    (an ad waits at least AD_DELAY_MS after the open)
 *  - at most one ad per app open
 *  - at most one ad every SHOW_EVERY_N_OPENS opens
 *  - never during the setup questions (onboarding), sign-in screens or the guided tour
 *  - never on the workout page
 *  - never while sound is playing or the microphone is on
 *  - never while the person is typing, or has just touched, scrolled or typed
 *    (the page must have been still for IDLE_MS)
 *  - never while a pop-up (dialog) is open, so a screen-reader user is not trapped
 *  - never while the app is in the background
 *
 * If the moment is not right, the ad waits and checks again every few seconds.
 * If no good moment comes within MAX_WAIT_MS, no ad is shown for this open.
 */

const AD_UNIT_ID = 'ca-app-pub-7979856440890193/3645479960';
const SHOW_EVERY_N_OPENS = 3;
const OPEN_COUNT_KEY = 'admgr_open_count';
const LAST_AD_OPEN_KEY = 'admgr_last_ad_open';
const AD_DELAY_MS = 30000;
const IDLE_MS = 5000;
const CHECK_EVERY_MS = 3000;
const MAX_WAIT_MS = 15 * 60 * 1000;
const NO_AD_PATHS = ['/onboarding', '/workout', '/login', '/register', '/forgot-password', '/reset-password'];

let openCounted = false;     // the open counter goes up once per app open, even if this file is asked twice
let adShownThisOpen = false; // at most one ad per app open
let adInProgress = false;
let lastActivityAt = Date.now();
let activityWatched = false;

function isNative() {
  return window.Capacitor?.isNativePlatform?.() === true;
}

function getAdMob() {
  return window.Capacitor?.Plugins?.AdMob;
}

function readNumber(key) {
  try { return parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch { return 0; }
}

function writeNumber(key, value) {
  try { localStorage.setItem(key, String(value)); } catch { /* ignore */ }
}

function watchActivity() {
  if (activityWatched) return;
  activityWatched = true;
  const touch = () => { lastActivityAt = Date.now(); };
  ['pointerdown', 'touchstart', 'keydown', 'input', 'wheel'].forEach((name) => {
    window.addEventListener(name, touch, { capture: true, passive: true });
  });
  window.addEventListener('scroll', touch, { capture: true, passive: true });
}

export async function initAdMob() {
  if (!isNative() || !getAdMob()) return;
  watchMediaPlayback();
  watchActivity();
  try {
    await getAdMob().initialize({ initializeForTesting: false });
  } catch {
    console.error('[AdMob] initialize failed');
  }
}

function isTyping() {
  const activeEl = document.activeElement;
  if (!activeEl) return false;
  const tag = activeEl.tagName?.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || activeEl.isContentEditable === true;
}

function isOnNoAdPage() {
  const path = (window.location.pathname || '').toLowerCase();
  return NO_AD_PATHS.some((p) => path === p || path.startsWith(p + '/'));
}

function isTourActive() {
  // window.fitabilityTourStep is set while the guided tour runs
  const step = window.fitabilityTourStep;
  return !!step && step !== 'done';
}

function isDialogOpen() {
  return !!document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]');
}

function isIdle() {
  return Date.now() - lastActivityAt >= IDLE_MS;
}

/** True only when every rule at the top of this file allows an ad right now. */
function isGoodMomentForAd() {
  if (document.hidden) return false;
  if (isOnNoAdPage()) return false;
  if (isTourActive()) return false;
  if (isAudioPlaying()) return false;
  if (isMicOn()) return false;
  if (isTyping()) return false;
  if (isDialogOpen()) return false;
  if (!isIdle()) return false;
  return true;
}

export async function showInterstitialAd() {
  if (!isNative() || !getAdMob()) return false;
  if (adShownThisOpen || adInProgress) return false;
  if (!isGoodMomentForAd()) return false;
  adInProgress = true;
  try {
    await getAdMob().prepareInterstitial({ adId: AD_UNIT_ID, isTesting: false });
    // Getting the ad ready takes a moment: check again that nothing has started meanwhile.
    if (!isGoodMomentForAd()) return false;
    await getAdMob().showInterstitial();
    adShownThisOpen = true;
    writeNumber(LAST_AD_OPEN_KEY, readNumber(OPEN_COUNT_KEY));
    return true;
  } catch {
    console.error('[AdMob] interstitial failed');
    return false;
  } finally {
    adInProgress = false;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function maybeShowAdOnOpen() {
  if (!isNative() || !getAdMob()) return;
  if (openCounted) return; // already handled for this app open
  openCounted = true;
  watchMediaPlayback();
  watchActivity();

  const count = readNumber(OPEN_COUNT_KEY) + 1;
  writeNumber(OPEN_COUNT_KEY, count);
  if (count <= 1) return; // never on the very first open

  // Not more than one ad every SHOW_EVERY_N_OPENS opens.
  let lastAdOpen = readNumber(LAST_AD_OPEN_KEY);
  if (lastAdOpen > count) { lastAdOpen = 0; writeNumber(LAST_AD_OPEN_KEY, 0); }
  if (count - lastAdOpen < SHOW_EVERY_N_OPENS) return;

  // Never before the setup questions are finished.
  try {
    const { base44 } = await import('@/api/base44Client');
    const profiles = await base44.entities.UserProfile.filter({});
    if (!profiles[0]?.onboarding_completed) return;
    // Veterans never see ads (owner's rule).
    if (profiles[0]?.is_veteran === true) return;
  } catch { return; }

  // Never right at the open: wait, then wait for a still moment.
  await wait(AD_DELAY_MS);
  const giveUpAt = Date.now() + MAX_WAIT_MS;
  while (Date.now() < giveUpAt && !adShownThisOpen) {
    if (isGoodMomentForAd()) {
      const shown = await showInterstitialAd();
      if (shown) return;
    }
    await wait(CHECK_EVERY_MS);
  }
}
