// "Share FitAbility" and "Rate FitAbility" (Settings), and Google's rating card after a
// good workout. Anna asked for these on Dec 31, 2026, from the Testers Community report.
//
// The Android app loads the website, so this file reaches every phone at the next Publish,
// but the two phone plugins it uses (@capacitor/share and @capacitor-community/in-app-review)
// are only in builds from 1.1.3 (code 13) on. Every call checks that the plugin is really
// there and falls back when it is not:
//   share   plugin -> the browser's own share sheet -> copy the link
//   rate    the Play listing in the Play Store app (works in every build)
//   review  Google's in-app card, or nothing at all (never a popup of our own)
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { InAppReview } from "@capacitor-community/in-app-review";
import { phonePlatform } from "@/lib/phonePlatform";

export const PLAY_LINK = "https://play.google.com/store/apps/details?id=com.fitability.app";
const SHARE_TEXT = "FitAbility makes workouts for all abilities. Get it on Google Play:";

const hasPlugin = (name) => {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(name);
  } catch {
    return false;
  }
};

const cancelled = (e) => /cancel|abort/i.test(String(e?.message || e?.name || e || ""));

async function copyLink() {
  const text = `${SHARE_TEXT} ${PLAY_LINK}`;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older WebViews: a hidden text box and the copy command.
    try {
      const box = document.createElement("textarea");
      box.value = text;
      box.setAttribute("readonly", "");
      box.style.position = "fixed";
      box.style.opacity = "0";
      document.body.appendChild(box);
      box.select();
      const ok = document.execCommand("copy");
      box.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

// Says what happened: "shared", "cancelled", "copied" or "failed".
export async function shareApp() {
  if (hasPlugin("Share")) {
    try {
      await Share.share({ title: "FitAbility", text: SHARE_TEXT, url: PLAY_LINK, dialogTitle: "Share FitAbility" });
      return "shared";
    } catch (e) {
      if (cancelled(e)) return "cancelled";
    }
  } else if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "FitAbility", text: SHARE_TEXT, url: PLAY_LINK });
      return "shared";
    } catch (e) {
      if (cancelled(e)) return "cancelled";
    }
  }
  return (await copyLink()) ? "copied" : "failed";
}

// Opens FitAbility's Play listing, where the person can leave stars and a review. In the
// Android app a link to another site opens outside the app (NotifyBridge.openUrl, or
// MainActivity hands it to the phone), and Android opens Play links in the Play Store app.
export function openPlayListing() {
  try {
    const bridge = window.Capacitor?.Plugins?.NotifyBridge;
    if (Capacitor.isNativePlatform() && typeof bridge?.openUrl === "function") {
      bridge.openUrl({ url: PLAY_LINK }).catch(() => { window.location.href = PLAY_LINK; });
      return;
    }
  } catch {
    // Falls through to the plain link.
  }
  if (Capacitor.isNativePlatform()) window.location.href = PLAY_LINK;
  else window.open(PLAY_LINK, "_blank", "noopener");
}

// Google's rating card, after a finished workout the person rated 4 or 5 stars, that did
// not hurt and was not too hard. At most once every 30 days from our side (Google also
// limits how often the card really shows, and may show nothing). Android app only.
const ASKED_KEY = "fitability_review_asked_at";
const GAP_MS = 30 * 24 * 60 * 60 * 1000;

export function maybeAskForReview({ rating, felt, hurt }) {
  try {
    if (phonePlatform() !== "android" || !hasPlugin("InAppReview")) return;
    if (!(rating >= 4) || hurt === true || felt === "too_hard") return;
    const last = Number(localStorage.getItem(ASKED_KEY) || 0);
    if (last && Date.now() - last < GAP_MS) return;
    localStorage.setItem(ASKED_KEY, String(Date.now()));
    InAppReview.requestReview().catch(() => {});
  } catch {
    // A rating card is never worth an error.
  }
}
