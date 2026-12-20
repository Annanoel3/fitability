// Keyboard help for the few pop-ups that are built by hand (not with the shared Dialog parts).
// Call it from the pop-up's onKeyDown. It keeps the Tab key inside the pop-up, so a keyboard,
// switch or screen-reader user cannot land on the page behind it by mistake.

/** True when a key press came from the pop-up itself and nothing else has already used it. */
export function isOwnKey(event, container) {
  return !!event && !!container && !event.defaultPrevented && container.contains(event.target);
}

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function trapTabKey(event, container) {
  if (!event || event.key !== "Tab" || !container) return;
  // A drop-down list that belongs to the pop-up is drawn outside it and handles its own keys.
  if (event.defaultPrevented || !container.contains(event.target)) return;
  const items = Array.from(container.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  const inside = container.contains(active) && items.includes(active);
  if (event.shiftKey && (active === first || !inside)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !inside)) {
    event.preventDefault();
    first.focus();
  }
}
