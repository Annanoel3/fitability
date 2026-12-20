import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

/*
 * Dark mode.
 * Stored on this device only: localStorage["fitability_dark_mode"] ("true" / "false").
 * When nothing is stored yet, the device's own light/dark setting is used.
 * Applied by adding the "dark" class to <html> (see src/index.css).
 */

const DARK_MODE_KEY = "fitability_dark_mode";

function readInitialDark() {
  try {
    const stored = window.localStorage.getItem(DARK_MODE_KEY);
    if (stored !== null) return stored === "true";
  } catch (e) {
    // Storage is switched off: fall back to the device setting.
  }
  try {
    return !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch (e) {
    return false;
  }
}

function applyDark(dark) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", !!dark);
}

// Apply as soon as this file loads so the first screen is not shown in the wrong colours.
if (typeof window !== "undefined") {
  applyDark(readInitialDark());
}

const ThemeContext = createContext({ dark: false, setDark: () => {}, toggle: () => {} });

export function ThemeProvider({ children }) {
  const [dark, setDark] = useState(readInitialDark);

  useEffect(() => {
    applyDark(dark);
    try {
      window.localStorage.setItem(DARK_MODE_KEY, String(dark));
    } catch (e) {
      // Storage can be full or switched off. The choice still applies for this visit.
    }
  }, [dark]);

  const value = useMemo(() => ({ dark, setDark, toggle: () => setDark(d => !d) }), [dark]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
