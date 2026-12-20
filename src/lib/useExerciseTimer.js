import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The seconds-left moments at which the time is announced. Not every second:
 * each whole minute for long timers, the half-way point for medium ones, then
 * 30 seconds and 10 seconds. Moments closer than 8 seconds apart are merged.
 */
export function cuePoints(total) {
  const points = new Set();
  if (total > 120) {
    for (let m = 60; m < total; m += 60) points.add(m);
  } else if (total >= 40) {
    points.add(Math.round(total / 2 / 5) * 5);
  }
  if (total >= 60) points.add(30);
  if (total >= 20) points.add(10);
  const sorted = Array.from(points).filter((p) => p > 0 && p <= total - 5).sort((a, b) => b - a);
  const out = [];
  sorted.forEach((p) => {
    if (out.length === 0 || out[out.length - 1] - p >= 8) out.push(p);
  });
  return out;
}

/**
 * A countdown for one timed exercise at a time.
 * timer = null, or { key, total, remaining, running, finished, round }.
 * It counts from the clock (not from ticks), so it stays right if the phone
 * is busy, and it stops by itself when the page is left.
 */
export function useExerciseTimer({ onCue, onFinish } = {}) {
  const [timer, setTimer] = useState(null);
  const stateRef = useRef(null);
  const endsAtRef = useRef(0);
  const leftMsRef = useRef(0);
  const cuesRef = useRef([]);
  const intervalRef = useRef(null);
  const onCueRef = useRef(onCue);
  onCueRef.current = onCue;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const update = useCallback((next) => {
    stateRef.current = next;
    setTimer(next);
  }, []);

  const stopTicking = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const tick = useCallback(() => {
    const st = stateRef.current;
    if (!st || !st.running) return;
    const remaining = Math.max(0, Math.ceil((endsAtRef.current - Date.now()) / 1000));
    if (remaining === st.remaining) return;
    if (remaining <= 0) {
      stopTicking();
      const done = { ...st, remaining: 0, running: false, finished: true };
      update(done);
      if (onFinishRef.current) onFinishRef.current(done);
      return;
    }
    update({ ...st, remaining });
    while (cuesRef.current.length > 0 && remaining <= cuesRef.current[0]) {
      const point = cuesRef.current.shift();
      // Skip a moment that is already well in the past (for example after the phone was asleep).
      // The announced number is the planned moment itself (for example 30), so the same words are reused every time.
      if (remaining >= point - 2 && onCueRef.current) onCueRef.current(point, st);
    }
  }, [stopTicking, update]);

  const startTicking = useCallback(() => {
    stopTicking();
    intervalRef.current = setInterval(tick, 250);
  }, [stopTicking, tick]);

  const start = useCallback((key, totalSeconds) => {
    const total = Math.max(1, Math.round(totalSeconds || 0));
    const prev = stateRef.current;
    const round = prev && prev.key === key && prev.finished ? prev.round + 1 : 1;
    cuesRef.current = cuePoints(total);
    endsAtRef.current = Date.now() + total * 1000;
    update({ key, total, remaining: total, running: true, finished: false, round });
    startTicking();
  }, [startTicking, update]);

  const pause = useCallback(() => {
    const st = stateRef.current;
    if (!st || !st.running) return false;
    stopTicking();
    leftMsRef.current = Math.max(0, endsAtRef.current - Date.now());
    update({ ...st, running: false, remaining: Math.max(1, Math.ceil(leftMsRef.current / 1000)) });
    return true;
  }, [stopTicking, update]);

  const resume = useCallback(() => {
    const st = stateRef.current;
    if (!st || st.running || st.finished) return false;
    endsAtRef.current = Date.now() + leftMsRef.current;
    update({ ...st, running: true });
    startTicking();
    return true;
  }, [startTicking, update]);

  const clear = useCallback(() => {
    stopTicking();
    if (stateRef.current) update(null);
  }, [stopTicking, update]);

  // Leaving the page stops the countdown.
  useEffect(() => stopTicking, [stopTicking]);

  return { timer, start, pause, resume, clear };
}
