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

// What the first workout asks for: a bit of everything, steered by the person's goals.
// Easy for most people; Moderate for someone active most days or who called themselves
// Strong or Athletic, so it is not insultingly easy. The usual safety caps (risk factors,
// pain, today's check-in) and the difficulty floor still apply on top of this.
export function firstWorkoutPrefs(profile) {
  const active = profile?.activity_level === "Active";
  const strong = ["Strong", "Athletic"].includes(profile?.self_reported_fitness);
  return { workoutTypes: ["mixed"], intensity: active || strong ? "moderate" : "easy" };
}
