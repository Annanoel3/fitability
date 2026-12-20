// One place to ask "should this move?" for code that scrolls or animates from JavaScript.
//
// The Reduce motion setting (Settings > Sight and display) and the device's own
// "reduce motion" setting both end up as the class "reduce-motion" on <html>
// (see src/lib/AccessibilityContext.jsx). The styles in src/index.css stop CSS
// animations, but a scroll started from JavaScript with behavior "smooth" ignores CSS,
// so every such scroll asks here instead.

/** True when motion should be kept to a minimum. */
export function prefersReducedMotion() {
  try {
    if (typeof document !== "undefined" && document.documentElement.classList.contains("reduce-motion")) return true;
    return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** The `behavior` to pass to scrollIntoView() or scrollTo(): "auto" (jump) or "smooth" (glide). */
export function scrollBehavior() {
  return prefersReducedMotion() ? "auto" : "smooth";
}
