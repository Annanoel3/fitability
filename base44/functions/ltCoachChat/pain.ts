// Pain reports from the coach chat. Pure logic, no network: easy to test.
// Zone ids are the same ones the body map uses in onboarding (StepBodyMap).

export const BODY_ZONES = [
  "head", "neck", "left_shoulder", "right_shoulder", "chest", "upper_back", "abdomen", "lower_back",
  "left_arm", "right_arm", "left_forearm", "right_forearm", "left_wrist", "right_wrist",
  "left_hip", "right_hip", "left_thigh", "right_thigh", "left_knee", "right_knee",
  "left_calf", "right_calf", "left_foot", "right_foot",
];

function zoneLabel(zone) {
  return zone.replace(/_/g, " ");
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// A line the coach wrote earlier for exactly this zone, such as "left knee: aches on stairs (pain 6/10)".
// The whole zone name must match from the start of the line, so "head" never matches "overhead".
function isCoachLineFor(line, zone) {
  if (typeof line !== "string") return false;
  const pattern = new RegExp("^" + escapeRegExp(zoneLabel(zone)) + ":\\s.*\\(pain \\d{1,2}(\\.\\d)?/10\\)$", "i");
  return pattern.test(line.trim());
}

function shortText(value, max) {
  return String(value || "")
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001F\u007F<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// Works out the profile change for one pain report.
// Returns { ok: false, message } when the report cannot be used,
// or { ok: true, changes, message } where `changes` holds only the fields to update.
export function buildPainUpdate(profile, args) {
  const zone = args && typeof args.body_zone === "string" ? args.body_zone : "";
  if (!BODY_ZONES.includes(zone)) {
    return { ok: false, message: "Not saved: that body area is not one the app knows. Ask which area it is." };
  }
  // 0 is a real answer (no pain). Only a missing or non-number answer is refused.
  const raw = args ? args.severity : undefined;
  const number = typeof raw === "number" ? raw : (typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN);
  if (!Number.isFinite(number)) {
    return { ok: false, message: "Not saved: the pain number is missing. Ask for a number from 0 to 10." };
  }
  const severity = Math.round(Math.max(0, Math.min(10, number)));
  const label = zoneLabel(zone);
  const description = shortText(args.description, 160) || label + " pain";

  const painAreas = { ...((profile && profile.pain_areas) || {}), [zone]: severity };
  const changes = Object.fromEntries([["pain_areas", painAreas]]);

  // Only this zone's own coach line is touched. Every other line, including the
  // person's own summary from onboarding, stays exactly as it is.
  const limitations = Array.isArray(profile && profile.body_limitations) ? [...profile.body_limitations] : [];
  const index = limitations.findIndex((line) => isCoachLineFor(line, zone));
  if (severity > 0) {
    const line = `${label}: ${description} (pain ${severity}/10)`;
    if (index >= 0) limitations[index] = line;
    else limitations.push(line);
    changes.body_limitations = limitations;

    const marked = Array.isArray(profile && profile.marked_zones) ? profile.marked_zones : [];
    if (!marked.includes(zone)) changes.marked_zones = [...marked, zone];

    const descriptions = (profile && profile.zone_descriptions) || {};
    if (!descriptions[zone]) changes.zone_descriptions = { ...descriptions, [zone]: description };
  } else if (index >= 0) {
    // Pain is gone: remove only the line the coach added for this zone.
    limitations.splice(index, 1);
    changes.body_limitations = limitations;
  }

  return { ok: true, changes, message: `Saved: ${label} pain is now ${severity} out of 10 in their profile.` };
}
