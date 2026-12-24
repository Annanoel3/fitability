import { scrollBehavior, prefersReducedMotion } from "./motion.js";

/**
 * Scrolls an element into view within its nearest scrollable ancestor.
 * Walks up the DOM tree to find the first ancestor whose overflow allows
 * scrolling and that actually has scrollable content, then scrolls just
 * enough to bring the element into view. Never scrolls the outer window.
 *
 * Used during the onboarding tour so the demo pointer stays on screen
 * even when popup content overflows on smaller phones.
 * With Reduce motion on, it jumps there instead of gliding.
 */
export function scrollIntoScrollableParent(el, padding = 16) {
  if (!el) return;
  let parent = el.parentElement;
  while (parent) {
    const style = getComputedStyle(parent);
    const overflowY = style.overflowY;
    const canScroll =
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight;
    if (canScroll) {
      const elRect = el.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      if (elRect.top < parentRect.top + padding) {
        parent.scrollTo({
          top: parent.scrollTop - (parentRect.top + padding - elRect.top),
          behavior: scrollBehavior(),
        });
      } else if (elRect.bottom > parentRect.bottom - padding) {
        parent.scrollTo({
          top: parent.scrollTop + (elRect.bottom - parentRect.bottom + padding),
          behavior: scrollBehavior(),
        });
      }
      return;
    }
    parent = parent.parentElement;
  }
}

/**
 * Scrolls a container to `top` slowly, over `ms`, so a person can read what passes by.
 * (The browser's own "smooth" scroll takes well under a second, too fast for a demo.)
 * With Reduce motion on, it jumps there. Returns a function that stops the scroll.
 */
export function slowScrollTo(el, top, ms = 2500) {
  if (!el) return () => {};
  const from = el.scrollTop;
  const to = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight));
  if (prefersReducedMotion() || Math.abs(to - from) < 2 || typeof requestAnimationFrame !== "function") {
    el.scrollTop = to;
    return () => {};
  }
  let stopped = false;
  const startAt = performance.now();
  const step = (now) => {
    if (stopped) return;
    const k = Math.min(1, (now - startAt) / ms);
    el.scrollTop = from + (to - from) * k;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return () => { stopped = true; };
}
