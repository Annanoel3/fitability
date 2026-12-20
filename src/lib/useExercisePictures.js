import { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { exercisePictureKey, withTimeout } from "@/lib/workoutData";

/**
 * Pictures for the exercises in a workout.
 *
 * Nothing is ever generated automatically. For an exercise that is opened, a
 * picture that already exists is shown (the exercise's own diagram, a picture
 * saved earlier for that exercise name, or the library exercise's diagram).
 * A new picture is made only when the person taps "Show a picture", one
 * exercise at a time. This file only READS saved pictures: the openaiImage
 * function saves any new picture itself.
 *
 * pictures[key] = { status: "checking" | "none" | "ready" | "generating" | "error", url, error }
 */

const MSG_FAILED = "The picture could not be made. Check your internet connection, then tap Show a picture to try again. The written steps are below.";
const MSG_LIMIT = "You have reached today's limit for new pictures. You can make more tomorrow. The written steps are below.";
const MSG_BROKEN = "The saved picture could not be loaded. Tap Show a picture to try again.";

function validUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value) ? value : "";
}

function picturePrompt(ex) {
  return `Clean instructional fitness illustration showing a person performing "${ex.name}". Position: ${ex.position || "standing"}. Simple, clear diagram style, white background, no text.`;
}

export function useExercisePictures() {
  const [pictures, setPictures] = useState({});
  const mountedRef = useRef(true);
  const lookedUpRef = useRef(new Set());
  const lookupFailedRef = useRef(new Set());
  const busyRef = useRef(new Set());

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const setOne = useCallback((key, value) => {
    if (mountedRef.current) setPictures((prev) => ({ ...prev, [key]: value }));
  }, []);

  // Read-only search for a picture that already exists.
  const findExisting = useCallback(async (ex, key) => {
    let failed = false;
    let url = "";
    try {
      const rows = await withTimeout(base44.entities.ExerciseImage.filter({ exercise_name_key: key }, "-created_date", 5), 12000);
      const hit = (Array.isArray(rows) ? rows : []).find((row) => validUrl(row && row.image_url));
      if (hit) url = hit.image_url;
    } catch (e) { failed = true; }
    if (!url && ex.exercise_id) {
      try {
        const record = await withTimeout(base44.entities.Exercise.get(ex.exercise_id), 12000);
        url = validUrl(record && record.diagram_url);
      } catch (e) { /* the library exercise may be gone: that is fine */ }
    }
    if (failed && !url) lookupFailedRef.current.add(key);
    else lookupFailedRef.current.delete(key);
    return url;
  }, []);

  /** Call when an exercise is opened. Shows a picture that already exists; never makes one. */
  const lookUp = useCallback(async (ex) => {
    if (!ex) return;
    const key = exercisePictureKey(ex.name);
    if (!key || lookedUpRef.current.has(key)) return;
    lookedUpRef.current.add(key);
    if (ex.diagram_url) { setOne(key, { status: "ready", url: ex.diagram_url }); return; }
    setOne(key, { status: "checking" });
    const url = await findExisting(ex, key);
    setOne(key, url ? { status: "ready", url } : { status: "none" });
  }, [findExisting, setOne]);

  /** Call only from the "Show a picture" button. Makes one picture for this one exercise. */
  const generate = useCallback(async (ex) => {
    if (!ex) return;
    const key = exercisePictureKey(ex.name);
    if (!key || busyRef.current.has(key)) return; // a second tap while one is being made does nothing
    busyRef.current.add(key);
    setOne(key, { status: "generating" });
    try {
      let url = "";
      // If the earlier search could not finish, look again first so an existing picture is never paid for twice.
      if (lookupFailedRef.current.has(key)) url = await findExisting(ex, key);
      if (!url) {
        const res = await withTimeout(
          base44.functions.invoke("openaiImage", { prompt: picturePrompt(ex), exercise_name: ex.name, position: ex.position || "standing" }),
          150000
        );
        url = validUrl(res && res.data && res.data.url);
        if (!url) throw new Error("no picture");
      }
      setOne(key, { status: "ready", url });
    } catch (e) {
      const status = Number((e && (e.status || (e.response && e.response.status))) || 0);
      setOne(key, { status: "error", error: status === 429 ? MSG_LIMIT : MSG_FAILED });
    } finally {
      busyRef.current.delete(key);
    }
  }, [findExisting, setOne]);

  /** Call when a saved picture fails to load. */
  const markBroken = useCallback((ex) => {
    if (!ex) return;
    const key = exercisePictureKey(ex.name);
    if (key) setOne(key, { status: "error", error: MSG_BROKEN });
  }, [setOne]);

  return { pictures, lookUp, generate, markBroken };
}
