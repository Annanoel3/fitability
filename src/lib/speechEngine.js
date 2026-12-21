import { base44 } from "@/api/base44Client";
import { micStarted, micStopped } from "@/lib/mediaActivity";
import { createTalkDetector, rmsOf } from "@/lib/endOfTalking";

const CLIP_MS = 2800;
const TARGET_SR = 16000;
const FRAME_MS = 30;
const SPEECH_RMS = 0.03;
const MIN_SPEECH_FRAMES = 3;
// Live recording: a tapped-off recording with anything louder than this is still written down.
const LIVE_MIN_RMS = 0.012;
// Recorder plugin: how long each piece is before it is checked for the end of talking.
const PIECE_MS = 2000;

function getVR() {
  try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.VoiceRecorder) || null; }
  catch { return null; }
}

export function isSpeechSupported() {
  return !!getVR();
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let _ctx = null;
function audioCtx() {
  if (!_ctx) { const AC = window.AudioContext || window.webkitAudioContext; _ctx = new AC(); }
  return _ctx;
}

async function decodeToMono(bytes) {
  const buf = await audioCtx().decodeAudioData(bytes.buffer.slice(0));
  return { data: buf.getChannelData(0), sampleRate: buf.sampleRate };
}

function downsample(data, srcSR) {
  if (srcSR <= TARGET_SR) return data.slice(0);
  const ratio = srcSR / TARGET_SR;
  const outLen = Math.floor(data.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.floor((i + 1) * ratio);
    let sum = 0, n = 0;
    for (let j = start; j < end && j < data.length; j++) { sum += data[j]; n++; }
    out[i] = n ? sum / n : 0;
  }
  return out;
}

function hasSpeech(data, sr) {
  const frame = Math.max(1, Math.floor((FRAME_MS / 1000) * sr));
  let speechFrames = 0;
  for (let i = 0; i + frame <= data.length; i += frame) {
    let sum = 0;
    for (let j = i; j < i + frame; j++) sum += data[j] * data[j];
    if (Math.sqrt(sum / frame) > SPEECH_RMS) { speechFrames++; if (speechFrames >= MIN_SPEECH_FRAMES) return true; }
  }
  return false;
}

function encodeWavBase64(data, sr) {
  const len = data.length;
  const buffer = new ArrayBuffer(44 + len * 2);
  const view = new DataView(buffer);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); view.setUint32(4, 36 + len * 2, true); w(8, "WAVE");
  w(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sr, true); view.setUint32(28, sr * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  w(36, "data"); view.setUint32(40, len * 2, true);
  let off = 44;
  for (let i = 0; i < len; i++) { const s = Math.max(-1, Math.min(1, data[i])); view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true); off += 2; }
  const bytes = new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function concatF32(a, b) {
  const out = new Float32Array(a.length + b.length);
  out.set(a, 0); out.set(b, a.length);
  return out;
}

// Said (and shown) when the recording was fine but could not be turned into words, for example
// when the speech-to-text service is down. Without it the app acted as if nobody had spoken
// (Dec 21, 2026: the OpenAI credit ran out).
export const SPEECH_SERVICE_PROBLEM =
  "Voice answers aren't working right now. It's not you or your microphone. You can type instead, or try again in a little while.";

// captureAnswer() and captureOnce() throw this; every other problem still answers "".
export function isSpeechServiceError(e) {
  return !!(e && e.speechService);
}

async function transcribeOrThrow(wavB64) {
  try {
    return await transcribeWav(wavB64);
  } catch (cause) {
    console.error("The recording could not be turned into words:", cause);
    throw Object.assign(new Error("speech service failed"), { speechService: true });
  }
}

async function transcribeWav(wavB64) {
  const res = await base44.functions.invoke("transcribeAudio", { audio_base64: wavB64, filename: "audio.wav", mimeType: "audio/wav" });
  const data = res && res.data ? res.data : res;
  return ((data && data.text) || "").trim();
}

// Which recognizer currently has the recorder running. A recognizer only ever
// stops a recording it started itself, so stopping one and starting another
// straight away can no longer cut off the new one's recording.
let _recorderOwner = null;

export function createSpeechRecognizer(clipMs) {
  const vr = getVR();
  let aborted = false;
  let finished = false;
  let started = false;
  let micMarked = false;

  const shim = { onstart: null, onresult: null, onerror: null, onend: null,
    async start() {
      aborted = false; finished = false;
      if (!vr) { emitError("audio-capture"); emitEnd(); return; }
      try {
        let granted = (await vr.hasAudioRecordingPermission()).value;
        if (!granted) granted = (await vr.requestAudioRecordingPermission()).value;
        if (!granted) { emitError("not-allowed"); emitEnd(); return; }
      } catch { emitError("not-allowed"); emitEnd(); return; }
      if (aborted) { emitEnd(); return; }
      try { if (audioCtx().state === "suspended") await audioCtx().resume(); } catch {}

      let prev16 = new Float32Array(0);
      let lastText = ""; let lastAt = 0;
      let startFailures = 0;
      let transcribeFailures = 0;

      while (!aborted) {
        try { await vr.startRecording(); _recorderOwner = shim; startFailures = 0; }
        catch {
          startFailures++;
          // The recorder would not start many times in a row: report it instead of retrying forever.
          if (startFailures >= 15) { emitError("audio-capture"); break; }
          // Clear a recorder that was left running, unless another live recognizer owns it.
          if (_recorderOwner === null || _recorderOwner === shim) { try { await vr.stopRecording(); } catch {} }
          await wait(200); continue;
        }
        markMic(true);
        if (aborted) { safeStop(); break; }
        if (!started) { started = true; if (shim.onstart) { try { shim.onstart(); } catch {} } }

        await wait(clipMs || CLIP_MS);
        if (aborted) { safeStop(); break; }

        let val = null;
        if (_recorderOwner === shim) _recorderOwner = null;
        try { const rec = await vr.stopRecording(); val = rec && rec.value ? rec.value : rec; }
        catch { await wait(150); continue; }
        if (aborted) break;

        const b64 = val && val.recordDataBase64;
        if (!b64) continue;

        let cur16 = null;
        try { const dec = await decodeToMono(b64ToBytes(b64)); cur16 = downsample(dec.data, dec.sampleRate); }
        catch { prev16 = new Float32Array(0); continue; }
        if (aborted) break;

        if (hasSpeech(cur16, TARGET_SR)) {
          const merged = concatF32(prev16, cur16);
          let text = "";
          try { text = await transcribeWav(encodeWavBase64(merged, TARGET_SR)); transcribeFailures = 0; }
          catch (e) {
            text = "";
            transcribeFailures++;
            const status = Number((e && (e.status || (e.response && e.response.status))) || 0);
            // Today's limit for turning speech into text is used up: say so and stop recording.
            if (status === 429) { emitError("limit-reached"); break; }
            // Speech could not be turned into text twice in a row (usually no internet): say so, keep listening.
            if (transcribeFailures === 2) emitError("network");
          }
          if (aborted) break;
          if (text) {
            const now = Date.now();
            const norm = text.toLowerCase().replace(/[^a-z ]/g, "").trim();
            if (!(norm === lastText && now - lastAt < 2500)) {
              lastText = norm; lastAt = now;
              if (shim.onresult) { try { shim.onresult({ results: [[{ transcript: text }]] }); } catch {} }
            }
          }
          prev16 = new Float32Array(0);
        } else {
          prev16 = cur16;
        }
      }
      emitEnd();
    },
    abort() { aborted = true; safeStop(); emitEnd(); },
  };

  function markMic(on) {
    if (on && !micMarked) { micMarked = true; micStarted(); }
    else if (!on && micMarked) { micMarked = false; micStopped(); }
  }
  function emitError(code) { if (shim.onerror) { try { shim.onerror({ error: code }); } catch {} } }
  function emitEnd() { markMic(false); if (finished) return; finished = true; if (shim.onend) { try { shim.onend(); } catch {} } }
  // Stop the recorder only if this recognizer is the one that started it.
  function safeStop() {
    if (_recorderOwner !== shim) return;
    _recorderOwner = null;
    try { if (vr) vr.stopRecording().catch(function () {}); } catch {}
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  return shim;
}

export async function recordAndTranscribe(windowMs) {
  const vr = getVR();
  if (!vr) return "";
  try {
    let granted = (await vr.hasAudioRecordingPermission()).value;
    if (!granted) granted = (await vr.requestAudioRecordingPermission()).value;
    if (!granted) return "";
    try { if (audioCtx().state === "suspended") await audioCtx().resume(); } catch {}
    await vr.startRecording();
    micStarted();
    let val = null;
    try {
      await new Promise((r) => setTimeout(r, windowMs || 7000));
      try { const rec = await vr.stopRecording(); val = rec && rec.value ? rec.value : rec; } catch { return ""; }
    } finally { micStopped(); }
    const b64 = val && val.recordDataBase64;
    if (!b64) return "";
    let pcm = null;
    try { const dec = await decodeToMono(b64ToBytes(b64)); pcm = downsample(dec.data, dec.sampleRate); } catch { return ""; }
    if (!hasSpeech(pcm, TARGET_SR)) return "";
    try { return await transcribeWav(encodeWavBase64(pcm, TARGET_SR)); } catch { return ""; }
  } catch { return ""; }
}

export function listenForAnswer(timeoutMs, clipMs) {
  return new Promise((resolve) => {
    const rec = createSpeechRecognizer(clipMs);
    if (!rec) { resolve(""); return; }
    let done = false;
    const finish = (t) => {
      if (done) return;
      done = true;
      rec.onresult = null;
      rec.onend = null;
      rec.onerror = null;
      try { rec.abort(); } catch {}
      resolve(t || "");
    };
    rec.onresult = (e) => {
      try { finish(e.results[0][0].transcript); } catch { finish(""); }
    };
    rec.onerror = () => {};
    rec.onend = () => { finish(""); };
    try { rec.start(); } catch { finish(""); }
    setTimeout(() => finish(""), timeoutMs || 15000);
  });
}

export function listenUntilPause(timeoutMs, clipMs, pauseMs) {
  return new Promise((resolve) => {
    const rec = createSpeechRecognizer(clipMs);
    if (!rec) { resolve(""); return; }
    const parts = [];
    let done = false;
    let pauseTimer = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (pauseTimer) clearTimeout(pauseTimer);
      rec.onresult = null;
      rec.onend = null;
      rec.onerror = null;
      try { rec.abort(); } catch {}
      resolve(parts.join(" ").trim());
    };
    rec.onresult = (e) => {
      try { parts.push(e.results[0][0].transcript); } catch {}
      if (pauseTimer) clearTimeout(pauseTimer);
      pauseTimer = setTimeout(finish, pauseMs || 2500);
    };
    rec.onerror = () => {};
    rec.onend = () => { finish(); };
    try { rec.start(); } catch { finish(); }
    setTimeout(finish, timeoutMs || 20000);
  });
}

// Active capture session — session-based so stopCapture always targets the right
// session (not a shared boolean that a new captureOnce can clobber), and starting a
// new capture stops any existing one (prevents mic conflicts with audio-assist / VoiceOnboarding).
let _activeSession = null;

export function stopCapture() {
  if (_activeSession) _activeSession.aborted = true;
}

/**
 * Records one spoken answer and turns it into text.
 *
 * It stops by itself once the person has spoken and then gone quiet for `pauseMs`,
 * when stopCapture() is called (a tap), or at `maxMs`. `onStopped()` is called the
 * moment the recording stops, before the words are turned into text, so the screen
 * can make a sound straight away instead of staying silent while it works.
 *
 * The recording comes from the page's own microphone stream, which lets the app hear
 * when the person stops talking. Where that stream cannot be opened, the app's recorder
 * plugin records in short pieces and each piece is checked, so nobody ever has to tap.
 */
export async function captureAnswer(maxMs, { minMs, pauseMs, onStopped } = {}) {
  const live = await captureLive(maxMs, { minMs, pauseMs, onStopped });
  if (live !== null) return live;
  return captureInPieces(maxMs, { minMs, pauseMs, onStopped });
}

// Live recording with end-of-talking detection. Answers null when the page's microphone
// stream cannot be used here (the caller then uses the recorder plugin).
async function captureLive(maxMs, { minMs, pauseMs, onStopped }) {
  const media = typeof navigator !== "undefined" ? navigator.mediaDevices : null;
  if (!media || typeof media.getUserMedia !== "function") return null;
  const vr = getVR();
  // The phone asks for the microphone permission through the recorder plugin, as before.
  if (vr) {
    try {
      let granted = (await vr.hasAudioRecordingPermission()).value;
      if (!granted) granted = (await vr.requestAudioRecordingPermission()).value;
      if (!granted) return "";
    } catch { return ""; }
  }
  if (_activeSession) {
    _activeSession.aborted = true;
    await new Promise((r) => setTimeout(r, 300));
  }
  const session = { aborted: false };
  _activeSession = session;

  let stream = null;
  let source = null;
  let proc = null;
  let mute = null;
  let micOn = false;
  const release = () => {
    try { if (proc) { proc.onaudioprocess = null; proc.disconnect(); } } catch { /* already gone */ }
    try { if (source) source.disconnect(); } catch { /* already gone */ }
    try { if (mute) mute.disconnect(); } catch { /* already gone */ }
    try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch { /* already gone */ }
    if (micOn) { micOn = false; micStopped(); }
  };

  try {
    stream = await Promise.race([
      media.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
        .catch(() => media.getUserMedia({ audio: true })),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
    ]);
  } catch {
    if (_activeSession === session) _activeSession = null;
    return null;
  }

  try {
    const ctx = audioCtx();
    try { if (ctx.state === "suspended") await ctx.resume(); } catch { /* checked below */ }
    if (ctx.state !== "running" || typeof ctx.createScriptProcessor !== "function") {
      release();
      if (_activeSession === session) _activeSession = null;
      return null;
    }
    const sr = ctx.sampleRate;
    const chunks = [];
    const talk = createTalkDetector();
    let samplesSoFar = 0;

    source = ctx.createMediaStreamSource(stream);
    proc = ctx.createScriptProcessor(4096, 1, 1);
    mute = ctx.createGain();
    mute.gain.value = 0;
    proc.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(input));
      samplesSoFar += input.length;
      talk.push(rmsOf(input), (samplesSoFar / sr) * 1000);
    };
    source.connect(proc);
    proc.connect(mute);
    mute.connect(ctx.destination);
    micOn = true;
    micStarted();

    const start = Date.now();
    const cap = maxMs || 9000;
    const floorMs = minMs || 900;
    const quietMs = pauseMs || 1500;
    let noAudio = false;
    for (;;) {
      await new Promise((r) => setTimeout(r, 100));
      const now = Date.now();
      if (_activeSession !== session) break;
      // No sound at all, or only perfect silence: this stream is not really hearing the microphone.
      if (now - start > 2000 && talk.loudest() === 0) { noAudio = true; break; }
      if (session.aborted && now - start >= floorMs) break;
      if (now - start >= cap) break;
      if (talk.finished((samplesSoFar / sr) * 1000, quietMs)) break;
    }
    release();
    const takenOver = _activeSession !== session; // another recording started and stopped this one
    if (!takenOver) _activeSession = null;
    if (noAudio && !takenOver) return null; // the stream gave no sound at all here: use the recorder plugin
    if (takenOver) return "";
    // A tap means the person was talking: quiet talking that stayed under the room-based
    // level is still written down when anything was louder than the bare minimum.
    const heardSomething = talk.spoke() || (session.aborted && talk.loudest() > LIVE_MIN_RMS);
    if (onStopped) { try { onStopped(heardSomething); } catch { /* the screen handles its own errors */ } }
    if (!heardSomething) return "";

    let total = 0;
    chunks.forEach((c) => { total += c.length; });
    const all = new Float32Array(total);
    let off = 0;
    chunks.forEach((c) => { all.set(c, off); off += c.length; });
    const pcm = downsample(all, sr);
    return await transcribeOrThrow(encodeWavBase64(pcm, TARGET_SR));
  } catch (e) {
    release();
    if (_activeSession === session) _activeSession = null;
    if (isSpeechServiceError(e)) throw e;
    return "";
  }
}

// The recorder plugin cannot say how loud the sound is while it records. So it records short
// pieces one after the other and stops after a piece shows the person has finished talking.
async function captureInPieces(maxMs, { minMs, pauseMs, onStopped }) {
  const vr = getVR();
  if (!vr) return "";
  if (_activeSession) {
    _activeSession.aborted = true;
    await new Promise((r) => setTimeout(r, 300));
  }
  const session = { aborted: false };
  _activeSession = session;
  const mine = () => _activeSession === session;
  let micOn = false;
  try {
    let granted = (await vr.hasAudioRecordingPermission()).value;
    if (!granted) granted = (await vr.requestAudioRecordingPermission()).value;
    if (!granted) return "";
    try { if (audioCtx().state === "suspended") await audioCtx().resume(); } catch { /* decoding still works */ }
    const talk = createTalkDetector();
    const frame = Math.round((TARGET_SR * 85) / 1000);
    const cap = maxMs || 9000;
    const start = Date.now();
    let all = new Float32Array(0);
    micOn = true;
    micStarted();
    while (mine() && Date.now() - start < cap) {
      try { await vr.startRecording(); } catch { if (!all.length) return ""; break; }
      const pieceStart = Date.now();
      while (mine() && Date.now() - pieceStart < PIECE_MS && Date.now() - start < cap) {
        await new Promise((r) => setTimeout(r, 100));
        if (session.aborted && Date.now() - start >= (minMs || 900)) break;
      }
      let val = null;
      try { const rec = await vr.stopRecording(); val = rec && rec.value ? rec.value : rec; } catch { val = null; }
      if (!mine()) return "";
      if (val && val.recordDataBase64) {
        try {
          const dec = await decodeToMono(b64ToBytes(val.recordDataBase64));
          const piece = downsample(dec.data, dec.sampleRate);
          const before = all.length;
          all = concatF32(all, piece);
          for (let i = 0; i + frame <= piece.length; i += frame) {
            talk.push(rmsOf(piece, i, i + frame), ((before + i + frame) / TARGET_SR) * 1000);
          }
        } catch { /* this piece could not be read: carry on with the next */ }
      }
      if (session.aborted || talk.finished((all.length / TARGET_SR) * 1000, pauseMs || 1500)) break;
    }
    micOn = false;
    micStopped();
    if (!mine()) return "";
    _activeSession = null;
    const heardSomething = talk.spoke() || (session.aborted && talk.loudest() > LIVE_MIN_RMS);
    if (onStopped) { try { onStopped(heardSomething); } catch { /* the screen handles its own errors */ } }
    if (!heardSomething || !all.length) return "";
    return await transcribeOrThrow(encodeWavBase64(all, TARGET_SR));
  } catch (e) {
    if (isSpeechServiceError(e)) throw e;
    return "";
  } finally {
    if (micOn) micStopped();
    if (mine()) _activeSession = null;
  }
}

export async function captureOnce(maxMs, minMs, onStopped) {
  const vr = getVR();
  if (!vr) return "";
  // Stop any existing capture session before starting a new one
  if (_activeSession) {
    _activeSession.aborted = true;
    await new Promise(r => setTimeout(r, 300));
  }
  const session = { aborted: false };
  _activeSession = session;
  try {
    let granted = (await vr.hasAudioRecordingPermission()).value;
    if (!granted) granted = (await vr.requestAudioRecordingPermission()).value;
    if (!granted) return "";
    try { if (audioCtx().state === "suspended") await audioCtx().resume(); } catch {}
    try { await vr.startRecording(); } catch { return ""; }
    micStarted();
    let val = null;
    try {
      const start = Date.now();
      const cap = maxMs || 9000;
      const floor = minMs || 1200;
      while (Date.now() - start < cap) {
        await new Promise((r) => setTimeout(r, 100));
        if (session.aborted && Date.now() - start >= floor) break;
      }
      // If another session took over (it already stopped the recorder), bail out
      if (_activeSession !== session) return "";
      try { const rec = await vr.stopRecording(); val = rec && rec.value ? rec.value : rec; }
      catch { return ""; }
    } finally { micStopped(); }
    if (onStopped) { try { onStopped(true); } catch { /* the screen handles its own errors */ } }
    // Clear the active session if it's still us
    if (_activeSession === session) _activeSession = null;
    const b64 = val && val.recordDataBase64;
    if (!b64) return "";
    let pcm = null;
    try { const dec = await decodeToMono(b64ToBytes(b64)); pcm = downsample(dec.data, dec.sampleRate); }
    catch { return ""; }
    if (!hasSpeech(pcm, TARGET_SR)) return "";
    return await transcribeOrThrow(encodeWavBase64(pcm, TARGET_SR));
  } catch (e) {
    if (isSpeechServiceError(e)) throw e;
    return "";
  }
  finally {
    // Always let go of the session when this capture ends, however it ends.
    if (_activeSession === session) _activeSession = null;
  }
}