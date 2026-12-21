import { appParams } from '@/lib/app-params';
import { base44 } from '@/api/base44Client';
import { phonePlatform, isNativeApp, WEBSITE, BACKEND } from '@/lib/phonePlatform';

// "CONTINUE WITH GOOGLE" INSIDE THE ANDROID APP: signing in through the phone's browser.
//
// WHY. The phone app carries its own pages (https://localhost inside the phone). Google
// refuses sign-ins inside an app's built-in browser, and a page inside the app has no web
// address Google could send the person back to. So in the Android app the Google button
// opens the WEBSITE's page /app-sign-in in a browser sheet on top of the app (a Custom Tab:
// the phone's real browser, where the person is usually signed in to Google already). The
// person picks their account there, and the page sends them straight back into the app,
// which closes the sheet. Ported from the owner's ADHDone app, Android sheet only.
//
// HOW THE SIGN-IN GETS BACK. The app makes a key pair and an id, and opens
// fitability.base44.app/app-sign-in with the id and the PUBLIC half (NotifyBridge.openSignIn).
// After the person signs in there, that page (src/pages/AppSignIn.jsx) locks the sign-in
// with the public half and leaves it with the signInHandoff function. Only the private
// half, which never leaves this phone app, can open it. Back in the app, the gate
// (src/components/auth/BrowserSignInGate.jsx) asks the function for it, opens it and signs
// in the same way an email sign-in on these pages ends: the session is saved with
// base44.auth.setToken and the app reloads, so AuthContext checks who is signed in (and
// ties the account to this phone's progress when "Create an account" was tapped).
//
// The link that brings the person back (fitability://signin) carries nothing about the
// sign-in. The server holds only the locked sign-in, for the minutes in between.
//
// NOT on the website (its Google button signs in the ordinary way) and not on an app build
// without NotifyBridge.openSignIn (the Google button stays hidden there).

// One switch for the whole thing. false: the Google button is hidden inside the app again.
export const BROWSER_SIGNIN_LIVE = true;

const PENDING_KEY = 'fitability_browser_signin';
// What the browser page keeps between "opened from the app" and "back from Google".
export const BROWSER_SIDE_KEY = 'fitability_app_signin';
// How long the app waits for one sign-in (the function keeps the same clock).
export const WAIT_MS = 10 * 60 * 1000;
// The Android app, and the link that only it takes (AndroidManifest.xml).
export const APP_PACKAGE = 'com.fitability.app';
export const RETURN_SCHEME = 'fitability';

export const HANDOFF_ID = /^[a-f0-9]{32}$/;
export const HANDOFF_KEY = /^[A-Za-z0-9_-]{80,100}$/;
const SESSION = /^[\w-]+\.[\w-]+\.[\w-]+$/;

// ---- the lock (no page, no network: `node` can run this part on its own) ------------
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const AES = { name: 'AES-GCM', length: 256 };

export function toB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64(text) {
  const s = atob(String(text).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

// The app: a key pair for one sign-in. `pub` travels in the page's address; `priv` stays
// on the phone.
export async function makeAppKeys() {
  const subtle = globalThis.crypto.subtle;
  const pair = await subtle.generateKey(CURVE, true, ['deriveKey']);
  return {
    pub: toB64(await subtle.exportKey('raw', pair.publicKey)),
    priv: await subtle.exportKey('jwk', pair.privateKey),
  };
}

// The browser page: locks the sign-in with the app's public half.
export async function lockForApp(k, token) {
  const subtle = globalThis.crypto.subtle;
  const mine = await subtle.generateKey(CURVE, true, ['deriveKey']);
  const apps = await subtle.importKey('raw', fromB64(k), CURVE, false, []);
  const key = await subtle.deriveKey({ name: 'ECDH', public: apps }, mine.privateKey, AES, false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token));
  return { epk: toB64(await subtle.exportKey('raw', mine.publicKey)), iv: toB64(iv), ct: toB64(ct) };
}

// The app: opens what the page locked. Throws when this is not the key it was locked for.
export async function unlockInApp(priv, locked) {
  const subtle = globalThis.crypto.subtle;
  const mine = await subtle.importKey('jwk', priv, CURVE, false, ['deriveKey']);
  const theirs = await subtle.importKey('raw', fromB64(locked.epk), CURVE, false, []);
  const key = await subtle.deriveKey({ name: 'ECDH', public: theirs }, mine, AES, false, ['decrypt']);
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: fromB64(locked.iv) }, key, fromB64(locked.ct));
  return new TextDecoder().decode(plain);
}
// ---- end of the lock ------------------------------------------------------------------

const SERVER_WAIT_MS = 20000;
const functionUrl = () => `${appParams.serverUrl || BACKEND}/api/apps/${appParams.appId}/functions/signInHandoff`;

// status 0: no answer at all (no signal, or the server took too long).
async function call(body, token) {
  const stop = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = stop ? setTimeout(() => stop.abort(), SERVER_WAIT_MS) : null;
  try {
    const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    if (appParams.functionsVersion) headers['Base44-Functions-Version'] = appParams.functionsVersion;
    const r = await fetch(functionUrl(), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      ...(stop ? { signal: stop.signal } : {}),
    });
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data: data || {} };
  } catch {
    return { status: 0, data: {} };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const bridge = () => {
  try { return window.Capacitor?.Plugins?.NotifyBridge || null; } catch { return null; }
};
// The sheet: only an app build that has it. The plugin lists just the methods that build
// really has (src/lib/phoneAccount.js relies on the same thing).
const sheet = () => {
  const b = bridge();
  return typeof b?.openSignIn === 'function' ? b : null;
};

// Can "Continue with Google" sign in through the browser here? Only inside the Android
// app, on a build that can open the sheet. Since Dec 21 2026 the Android app loads the
// website (capacitor.config.ts), and Google still refuses sign-ins inside an app's
// built-in browser, so it is "inside the phone app" that counts here, not where the
// pages come from.
export function canBrowserSignIn() {
  try {
    return BROWSER_SIGNIN_LIVE
      && isNativeApp()
      && phonePlatform() === 'android'
      && !!globalThis.crypto?.subtle
      && !!sheet();
  } catch {
    return false;
  }
}

// The sign-in this app is waiting for, or null. One past its time is dropped.
export function pendingBrowserSignIn() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    if (!p?.id || !p?.priv) return null;
    const waited = Date.now() - Number(p.at || 0);
    if (!(waited >= 0 && waited <= WAIT_MS)) {
      localStorage.removeItem(PENDING_KEY);
      return null;
    }
    return p;
  } catch {
    return null;
  }
}

const listeners = new Set();
const tell = () => { listeners.forEach((fn) => { try { fn(); } catch { /* a listener's own problem */ } }); };
// Told whenever a sign-in starts or ends, so the gate shows and hides itself.
export function onBrowserSignInChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function cancelBrowserSignIn() {
  try { localStorage.removeItem(PENDING_KEY); } catch { /* nothing was kept */ }
  tell();
}

// The page is always the website's. r=1 tells it this app can be sent back to (it takes
// fitability://signin links). Nothing here says anything about the sign-in.
const linkFor = (p) => `${WEBSITE}/app-sign-in?p=google&id=${p.id}&k=${p.pub}&r=1`;

// Opens the sign-in page in the sheet. Says how it opened: 'tab' (a sheet over the app) or
// 'browser' (this phone has no browser that can show a sheet, so the phone opened its
// browser app instead; the page's "Back to FitAbility" button brings the person back).
async function openPage(p) {
  const r = await sheet().openSignIn({ url: linkFor(p) });
  return r?.way === 'tab' ? 'tab' : 'browser';
}

function keepWay(way) {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    if (!p?.id) return;
    p.way = way;
    localStorage.setItem(PENDING_KEY, JSON.stringify(p));
  } catch {
    // The gate then treats it as the browser app, which always works.
  }
}

// Opens the sheet again on the same sign-in (they closed it, or it never opened).
export async function reopenBrowserSignIn() {
  const p = pendingBrowserSignIn();
  if (!p || !sheet()) return false;
  keepWay(await openPage(p));
  tell();
  return true;
}

// The sheet, closed from the app's side: for the moment the app has the sign-in while the
// sheet is still in front. Nothing happens when no sheet is open.
export function closeBrowserSheet() {
  try {
    const b = bridge();
    if (typeof b?.closeSignIn === 'function') Promise.resolve(b.closeSignIn()).catch(() => {});
  } catch {
    // The person closes it, or the page sends them back.
  }
}

// One plain sentence for a sign-in that could not start, with what to do next.
export function browserSignInProblem(error) {
  if (error?.why === 'busy') {
    return 'Google sign-in is busy right now. Wait a minute, then tap Continue with Google again, or use your email address below.';
  }
  return 'Google sign-in did not open. Check your connection, then tap Continue with Google again, or use your email address below.';
}

const problem = (why) => Object.assign(new Error(why), { why });

let startingOne = null;
// Starts one: makes the key pair, tells the function, opens the sheet. Throws (with .why:
// 'not_here', 'busy', 'no_answer', 'refused' or 'not_opened') when any of it can't be done;
// the sign-in screen then says so (browserSignInProblem).
export function startBrowserSignIn(returnTo = '/') {
  if (startingOne) return startingOne;
  startingOne = (async () => {
    if (!canBrowserSignIn()) throw problem('not_here');
    const { pub, priv } = await makeAppKeys();
    const idBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(idBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    const opened = await call({ action: 'open', id });
    if (!opened.data?.ok) throw problem(opened.data?.busy ? 'busy' : opened.status === 0 ? 'no_answer' : 'refused');
    // way: how the page is expected to open (the gate words itself by it); corrected below
    // to how it really did.
    const p = { id, pub, priv, returnTo, at: Date.now(), way: 'tab' };
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    } catch {
      throw problem('not_opened');
    }
    tell();
    try {
      keepWay(await openPage(p));
      tell();
    } catch {
      cancelBrowserSignIn();
      throw problem('not_opened');
    }
    return id;
  })().finally(() => { startingOne = null; });
  return startingOne;
}

let checking = null;
// Asks whether the browser has left the sign-in yet.
//   'none'     nothing is being waited for
//   'waiting'  not yet
//   'offline'  the server could not be reached just now (the sign-in still waits)
//   'gone'     it ran out, or was already used
//   'done'     signed in: the session is saved, go to .returnTo
export function checkBrowserSignIn() {
  if (checking) return checking;
  checking = (async () => {
    const p = pendingBrowserSignIn();
    if (!p) return { state: 'none' };
    const { status, data } = await call({ action: 'take', id: p.id });
    if (status === 0 || status >= 500) return { state: 'offline' };
    if (!data?.ok) return { state: 'waiting' };
    if (!data.ready) {
      if (data.gone) {
        cancelBrowserSignIn();
        return { state: 'gone' };
      }
      return { state: 'waiting' };
    }
    const token = await unlockInApp(p.priv, data);
    if (!SESSION.test(token)) throw new Error('not a session');
    localStorage.removeItem(PENDING_KEY);
    // The same call the sign-up screen makes when an email sign-in ends (Register.jsx).
    base44.auth.setToken(token);
    return { state: 'done', returnTo: p.returnTo || '/' };
  })().catch(() => {
    // The locked sign-in could not be opened (or the answer was cut off after the function
    // had already emptied the row): the next look is told it is gone, and this one is over.
    const still = pendingBrowserSignIn();
    return { state: still ? 'waiting' : 'gone' };
  }).finally(() => { checking = null; });
  return checking;
}

// THE BROWSER'S SIDE (src/pages/AppSignIn.jsx): locks the sign-in with the app's public key
// and leaves it with the function. ok: it was left. status 0: no answer at all.
export async function leaveSignInForApp({ id, k, token }) {
  const locked = await lockForApp(k, token);
  const { status, data } = await call({ action: 'put', id, ...locked }, token);
  return { ok: !!data?.ok, status };
}
