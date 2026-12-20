// Says a short message to screen readers through one shared live region.
// Use it for changes that matter when the thing that changed leaves the screen
// (a card that was archived or deleted, a banner that was closed).
// The same message should also be visible on screen wherever that is possible.

const REGION_ID = "fitability-live-region";

function getRegion(assertive) {
  const id = assertive ? `${REGION_ID}-assertive` : REGION_ID;
  let region = document.getElementById(id);
  if (!region) {
    region = document.createElement("div");
    region.id = id;
    region.setAttribute("aria-live", assertive ? "assertive" : "polite");
    region.setAttribute("aria-atomic", "true");
    region.setAttribute("role", assertive ? "alert" : "status");
    // Visually hidden, still read aloud.
    Object.assign(region.style, {
      position: "absolute",
      width: "1px",
      height: "1px",
      margin: "-1px",
      padding: "0",
      overflow: "hidden",
      clip: "rect(0, 0, 0, 0)",
      whiteSpace: "nowrap",
      border: "0",
    });
    document.body.appendChild(region);
  }
  return region;
}

export function announce(message, { assertive = false } = {}) {
  if (typeof document === "undefined" || !message) return;
  const region = getRegion(assertive);
  // Clear first so the same message said twice in a row is read again.
  region.textContent = "";
  window.setTimeout(() => { region.textContent = message; }, 50);
}
