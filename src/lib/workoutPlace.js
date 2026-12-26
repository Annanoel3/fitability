// Where a workout is done. One workout stays in one spot (Anna, Dec 25 2026): nobody is sent from a
// chair to a bed to the floor in the middle of a session. The person picks the spot when they
// build the workout, from the spots their profile allows.
// The Stroke Association's "Getting active after a stroke" leaflet groups its exercises the same
// way ("On a bed", "In a chair"). No React here, so it can be tested on its own.

export const PLACES = {
  chair: { label: "In a chair or wheelchair", desc: "Seated the whole time", words: "sitting in a chair or wheelchair" },
  bed: { label: "On a bed", desc: "Lying down or sitting on the bed", words: "on a bed" },
  standing: { label: "Standing up", desc: "On your feet the whole time", words: "standing up" },
  frame: { label: "In my standing frame", desc: "Standing in the frame the whole time", words: "in your standing frame" },
  floor: { label: "On the floor or a mat", desc: "Down on a mat the whole time", words: "on the floor or a mat" },
};

const has = (ctx, tag) => !!(ctx && ctx.restriction && ctx.restriction.has(tag));

// The spots this person can choose from, the usual one first.
export function placesFor(ctx) {
  if (has(ctx, "bedridden")) return ["bed"];
  let list;
  if (has(ctx, "cannot_stand")) list = ["chair", "bed"];
  else if (has(ctx, "holding_on")) list = ["chair", "standing", "bed"];
  else {
    list = ["standing", "chair", "bed"];
    if (!has(ctx, "no_floor")) list.push("floor");
  }
  // A standing frame is a spot of its own: getting into it is not something to do mid-workout.
  if (ctx && ctx.equipment && ctx.equipment.has("standing_frame") && !has(ctx, "no_standing_frame")) list.splice(1, 0, "frame");
  return list;
}

export function defaultPlace(ctx) { return placesFor(ctx)[0]; }

// A saved or passed choice, or the usual spot when it is missing or not allowed for this person.
export function cleanPlace(value, ctx) {
  const list = placesFor(ctx);
  return list.includes(value) ? value : list[0];
}

// Can this exercise be done in that spot without moving somewhere else?
export function fitsPlace(ex, place) {
  const pos = (ex && ex.position) || "";
  if (!PLACES[place] || !pos) return true;
  const suit = Array.isArray(ex.suitable_for_tags) ? ex.suitable_for_tags : [];
  const inFrame = Array.isArray(ex.equipment_tags) && ex.equipment_tags.includes("standing_frame");
  if (place === "frame") return inFrame || pos === "Any";
  if (inFrame) return false;
  // Written for a bed or a sofa only (leaning onto pillows): never offered in a chair.
  if (suit.includes("bed_only") && place !== "bed") return false;
  if (place === "standing") return pos === "Standing" || pos === "Any";
  if (place === "chair") return pos === "Seated" || pos === "Wheelchair" || pos === "Any";
  if (place === "floor") return pos === "Lying down" || pos === "Any";
  // On a bed: only what was checked as doable on a bed, lying or sitting on it.
  return suit.includes("bed_friendly") && pos !== "Standing" && pos !== "Wheelchair";
}

export function placeWords(place) { return PLACES[place] ? PLACES[place].words : ""; }

const KEY = "fitability_workout_place";
export function rememberedPlace() { try { return window.localStorage.getItem(KEY) || ""; } catch { return ""; } }
export function rememberPlace(place) { try { window.localStorage.setItem(KEY, place); } catch { /* storage is off */ } }
