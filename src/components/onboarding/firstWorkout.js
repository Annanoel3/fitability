// The end of setup makes the person's first workout (or, after a "Severe pain" check-in,
// shows the safety banner instead). Either way the tour must not ask them to make a
// workout a second time, so its "Make a workout" stop is skipped for that profile.
// Kept on this device, keyed by profile, so a reloaded tour still skips it.
const KEY = "fitability_tour_skip_workout";

export function markTourSkipsWorkout(profileId) {
  try { if (profileId) localStorage.setItem(KEY, String(profileId)); } catch { /* storage blocked */ }
}

// Building the first workout failed: the tour keeps its stop, so they can still make one there.
export function clearTourSkipsWorkout(profileId) {
  try { if (!profileId || localStorage.getItem(KEY) === String(profileId)) localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

export function tourSkipsWorkout(profileId) {
  try { return !!profileId && localStorage.getItem(KEY) === String(profileId); } catch { return false; }
}

// What the first workout asks for: a bit of everything at Easy, the same choice the tour's
// demo made. The person's goals still steer which exercises are picked, and the usual
// safety caps and difficulty floor still apply.
export const FIRST_WORKOUT_PREFS = { workoutTypes: ["mixed"], intensity: "easy" };
