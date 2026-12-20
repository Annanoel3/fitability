import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";

/*
 * Sight settings for the whole app.
 *
 * Where they are stored:
 *   1. On the person's profile: UserProfile.accessibility_preferences (follows the account).
 *   2. On this device: localStorage["fitability_accessibility"] (applies at once when the
 *      app opens, before the profile has loaded, and on signed-out pages such as /login).
 *
 * What they do (see src/index.css for the styles):
 *   text_size      "normal" | "large" | "xlarge"  -> html[data-text-size], scales every rem size
 *   high_contrast  true/false                     -> html.high-contrast, full high-contrast colours
 *   reduce_motion  true/false                     -> html.reduce-motion, stops animations and transitions
 *                                                    (also on when the device itself asks for less motion).
 *                                                    Code that scrolls or animates from JavaScript should read
 *                                                    `reduceMotion` from useAccessibility() and skip the motion.
 *   simplified     true/false                     -> html.simplified, hides ".simplified-hide" extras
 *
 * `large_text` (true/false) is the older form of text_size. It is still read, and still
 * written next to text_size, so an older copy of the app keeps working with the same profile.
 */

export const A11Y_STORAGE_KEY = "fitability_accessibility";

export const TEXT_SIZE_OPTIONS = [
  { value: "normal", label: "Normal" },
  { value: "large", label: "Large" },
  { value: "xlarge", label: "Extra large" },
];

export const DEFAULT_A11Y_PREFS = {
  text_size: "normal",
  high_contrast: false,
  reduce_motion: false,
  simplified: false,
};

const TEXT_SIZES = TEXT_SIZE_OPTIONS.map(o => o.value);

/** Turn whatever is stored (old or new shape, or nothing) into the full current shape. */
export function normalizeA11yPrefs(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  let textSize = TEXT_SIZES.includes(r.text_size) ? r.text_size : null;
  if (!textSize) textSize = r.large_text ? "large" : "normal";
  return {
    text_size: textSize,
    high_contrast: !!r.high_contrast,
    reduce_motion: !!r.reduce_motion,
    simplified: !!r.simplified,
  };
}

/** The shape saved on the profile and on the device. */
export function toStoredA11yPrefs(prefs) {
  const p = normalizeA11yPrefs(prefs);
  return { ...p, large_text: p.text_size !== "normal" };
}

function hasStoredPrefs(raw) {
  if (!raw || typeof raw !== "object") return false;
  return ["text_size", "large_text", "high_contrast", "reduce_motion", "simplified"].some(k => k in raw);
}

function readCachedPrefs() {
  try {
    const raw = window.localStorage.getItem(A11Y_STORAGE_KEY);
    return raw ? normalizeA11yPrefs(JSON.parse(raw)) : { ...DEFAULT_A11Y_PREFS };
  } catch (e) {
    return { ...DEFAULT_A11Y_PREFS };
  }
}

function writeCachedPrefs(prefs) {
  try {
    window.localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(toStoredA11yPrefs(prefs)));
  } catch (e) {
    // Storage can be full or switched off. The settings still apply for this visit.
  }
}

function systemPrefersReducedMotion() {
  try {
    return !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
    return false;
  }
}

/** Put the settings on the page. Safe to call before React has started. */
export function applyA11yPrefs(prefs, systemReducedMotion = systemPrefersReducedMotion()) {
  if (typeof document === "undefined") return;
  const p = normalizeA11yPrefs(prefs);
  const root = document.documentElement;
  if (p.text_size === "normal") root.removeAttribute("data-text-size");
  else root.setAttribute("data-text-size", p.text_size);
  root.classList.toggle("high-contrast", p.high_contrast);
  root.classList.toggle("reduce-motion", p.reduce_motion || systemReducedMotion);
  root.classList.toggle("simplified", p.simplified);
}

// Apply the settings saved on this device as soon as this file loads, so the first
// screen (including /login and the loading spinner) already uses them.
if (typeof window !== "undefined") {
  applyA11yPrefs(readCachedPrefs());
}

const AccessibilityContext = createContext({
  prefs: DEFAULT_A11Y_PREFS,
  reduceMotion: false,
  updatePrefs: (next) => normalizeA11yPrefs(next),
});

export function AccessibilityProvider({ children }) {
  const [prefs, setPrefs] = useState(readCachedPrefs);
  const [systemReducedMotion, setSystemReducedMotion] = useState(systemPrefersReducedMotion);
  const prefsRef = useRef(prefs);
  const changedHereRef = useRef(false);

  // Follow the device's own "reduce motion" setting while the app is open.
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e) => setSystemReducedMotion(e.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
    };
  }, []);

  // Load the settings saved on the profile. They win over the device copy, unless the
  // person already changed a setting on this screen while the profile was loading.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const profiles = await base44.entities.UserProfile.filter({});
        if (cancelled || changedHereRef.current) return;
        const stored = profiles?.[0]?.accessibility_preferences;
        if (hasStoredPrefs(stored)) {
          const next = normalizeA11yPrefs(stored);
          prefsRef.current = next;
          setPrefs(next);
          writeCachedPrefs(next);
        }
      } catch (e) {
        // Signed out, or offline: keep using the settings saved on this device.
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    applyA11yPrefs(prefs, systemReducedMotion);
  }, [prefs, systemReducedMotion]);

  /**
   * Change one or more settings. Applies at once and saves on this device.
   * Returns the full settings in the shape to save on the profile
   * (Settings saves it as UserProfile.accessibility_preferences).
   */
  const updatePrefs = useCallback((changes) => {
    const next = normalizeA11yPrefs({ ...toStoredA11yPrefs(prefsRef.current), ...(changes || {}) });
    // If only the old `large_text` flag was passed, let it decide the text size.
    if (changes && "large_text" in changes && !("text_size" in changes)) {
      next.text_size = changes.large_text ? "large" : "normal";
    }
    changedHereRef.current = true;
    prefsRef.current = next;
    setPrefs(next);
    writeCachedPrefs(next);
    applyA11yPrefs(next, systemPrefersReducedMotion());
    return toStoredA11yPrefs(next);
  }, []);

  const reduceMotion = prefs.reduce_motion || systemReducedMotion;

  const value = useMemo(() => ({ prefs, reduceMotion, updatePrefs }), [prefs, reduceMotion, updatePrefs]);

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
}

export const useAccessibility = () => useContext(AccessibilityContext);
