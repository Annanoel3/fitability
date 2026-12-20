// Date helpers that always use the DEVICE'S LOCAL calendar day.
// Never use toISOString().split("T")[0] for "today": that is the UTC day, which is
// already tomorrow in the evening in the Americas.

/** A Date as local "YYYY-MM-DD". */
export function localDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Today as local "YYYY-MM-DD". */
export function todayLocal() {
  return localDay(new Date());
}

/** The local day `offset` days before today (0 = today, 1 = yesterday). */
export function daysAgoLocal(offset, now = new Date()) {
  return localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset));
}

/**
 * Turn a stored "YYYY-MM-DD" into a Date at local midnight.
 * (new Date("YYYY-MM-DD") would be read as UTC and can show the day before.)
 */
export function parseLocalDay(value) {
  const [y, m, d] = String(value || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/** A stored "YYYY-MM-DD" as readable text, for example "Mon, Dec 14". */
export function formatDay(value, options = { weekday: "short", month: "short", day: "numeric" }) {
  const date = parseLocalDay(value);
  return date ? date.toLocaleDateString("en-US", options) : "";
}

/**
 * The local day a finished workout counts for: the day it was finished
 * (completed_date), or the workout's own date when no finish time was saved.
 */
export function workoutDay(workout) {
  if (workout?.completed_date) {
    const finished = new Date(workout.completed_date);
    if (!Number.isNaN(finished.getTime())) return localDay(finished);
  }
  const date = parseLocalDay(workout?.date);
  return date ? localDay(date) : null;
}

/**
 * Streak = local calendar days in a row, ending today or yesterday, that each have
 * at least one finished workout. A missed day ends the streak.
 * `days` is a Set of local "YYYY-MM-DD" strings.
 */
export function computeStreak(days, now = new Date()) {
  let offset;
  if (days.has(daysAgoLocal(0, now))) offset = 0;
  else if (days.has(daysAgoLocal(1, now))) offset = 1;
  else return 0;
  let streak = 0;
  while (days.has(daysAgoLocal(offset, now))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}
