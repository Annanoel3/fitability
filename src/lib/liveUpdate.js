/* global __FITABILITY_BUNDLE__ */
// LIVE UPDATES: NOT IN USE SINCE DEC 21 2026.
//
// The Android app now loads the website with an offline copy, the same way as ADHDone and
// GenCare (capacitor.config.ts has the story), so a Publish reaches phones without this.
// The updater plugin is left out of the Android build, and liveUpdatesOn() below is true
// only for pages packed inside an app, so nothing here runs anywhere today. Kept in case
// a pages-inside Android build is ever made again.
//
// LIVE UPDATES (Android phone app only, pages inside the app)
//
// The pages are inside the phone app. Without this file, a change to a page would
// reach phones only with a new app build from Play. With it, the Android app can
// pick up new pages on its own:
//
//   1. When the app opens, it reads https://fitability.base44.app/updates/latest.json
//      (written by `npm run publish-update`, which also writes the bundle zip next to it).
//   2. If that bundle is newer than the pages the phone is running, and the phone app
//      is new enough for it, the zip is downloaded quietly in the background.
//   3. The NEXT time the app is opened from scratch, the new pages are switched in
//      before anything is shown. Nobody is ever reloaded in the middle of using the app.
//
// Safety:
//   - The zip's SHA-256 must match latest.json, or it is thrown away.
//   - The new pages must start up (notifyAppReady) within 10 seconds, or the plugin
//     goes back to the pages that came with the app and marks the bundle as failed,
//     and this file never tries that bundle again.
//   - A new app build from Play always wins: its own pages are newer than any older
//     bundle (resetWhenUpdate in capacitor.config.ts, and the version check below).
//   - iPhone: this never runs. Apple's review rules (2.5.2) are strict about code
//     that changes after review, so the iPhone app only changes through App Store builds.
//
// Nothing about the person is sent anywhere: it is one plain download of a public file.

import { Capacitor } from "@capacitor/core";
import { pagesInsideApp } from "@/lib/phonePlatform";

const UPDATE_BASE = "https://fitability.base44.app/updates";
const PENDING_KEY = "fitability_live_update_pending"; // { id, version }

// The version stamp of the pages that are running right now (set at build time in
// vite.config.js). Stamps are YYYYMMDDHHmmss, so newer always sorts later.
export const RUNNING_BUNDLE = typeof __FITABILITY_BUNDLE__ !== "undefined" ? String(__FITABILITY_BUNDLE__) : "0";

function liveUpdatesOn() {
  try {
    return Capacitor.isNativePlatform()
      && Capacitor.getPlatform() === "android"
      && pagesInsideApp()
      && Capacitor.isPluginAvailable("CapacitorUpdater");
  } catch {
    return false;
  }
}

async function updater() {
  const mod = await import("@capgo/capacitor-updater");
  return mod.CapacitorUpdater;
}

function readPending() {
  try { return JSON.parse(localStorage.getItem(PENDING_KEY) || "null"); } catch { return null; }
}
function writePending(value) {
  try {
    if (value) localStorage.setItem(PENDING_KEY, JSON.stringify(value));
    else localStorage.removeItem(PENDING_KEY);
  } catch { /* storage blocked */ }
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
}

// Step 3, run before the app shows anything. If a new bundle finished downloading
// last time, switch to it now (the app reloads once, behind the splash screen).
// Resolves when the app should go on starting normally.
export async function applyPendingUpdate() {
  if (!liveUpdatesOn()) return;
  const pending = readPending();
  if (!pending || !pending.id) return;
  try {
    await withTimeout((async () => {
      const CapacitorUpdater = await updater();
      const { bundle } = await CapacitorUpdater.current();
      if (bundle && bundle.id === pending.id) { writePending(null); return; } // already running it
      if (String(pending.version) <= RUNNING_BUNDLE) { writePending(null); return; } // pages are already newer
      const { bundles } = await CapacitorUpdater.list();
      const found = (bundles || []).find((b) => b.id === pending.id);
      if (!found || found.status === "error" || found.status === "deleted" || found.status === "deleting") {
        writePending(null);
        return;
      }
      writePending(null); // one try only: if it fails to start, the plugin rolls back and we don't loop
      await CapacitorUpdater.set({ id: pending.id }); // reloads the app into the new pages
    })(), 3000);
  } catch {
    writePending(null);
  }
}

// Steps 1 and 2, run after the app is on screen.
export async function startLiveUpdates() {
  if (!liveUpdatesOn()) return;
  let CapacitorUpdater;
  try {
    CapacitorUpdater = await updater();
    // These pages started fine: keep them (otherwise the plugin rolls back after 10 s).
    await CapacitorUpdater.notifyAppReady();
  } catch {
    return;
  }
  try {
    const res = await fetch(`${UPDATE_BASE}/latest.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const latest = await res.json(); // { version, file, sha256, minNative }
    if (!latest || typeof latest.version !== "string" || !/^\d{14}$/.test(latest.version)) return;
    if (typeof latest.file !== "string" || !/^bundle-\d{14}\.zip$/.test(latest.file)) return;
    if (typeof latest.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(latest.sha256)) return;
    if (latest.version <= RUNNING_BUNDLE) return; // already running these pages or newer

    // The phone app must have every native piece these pages use.
    const { App } = await import("@capacitor/app");
    const info = await App.getInfo();
    if (Number(info.build) < Number(latest.minNative || 0)) return;

    // Already downloaded on an earlier open? Then it just waits for the next open.
    const pending = readPending();
    if (pending && pending.version === latest.version) return;
    const { bundles } = await CapacitorUpdater.list();
    const have = (bundles || []).find((b) => b.version === latest.version);
    if (have && have.status === "error") return; // this one failed before: never again
    let bundle = have && (have.status === "pending" || have.status === "success") ? have : null;
    if (!bundle) {
      bundle = await CapacitorUpdater.download({
        url: `${UPDATE_BASE}/${latest.file}`,
        version: latest.version,
        checksum: latest.sha256,
      });
    }
    if (bundle && bundle.id) writePending({ id: bundle.id, version: latest.version });
  } catch {
    // No connection, or the file isn't there: try again next time the app opens.
  }
}
