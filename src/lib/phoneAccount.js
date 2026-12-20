import { appParams } from '@/lib/app-params';
import { base44 } from '@/api/base44Client';
import { phonePlatform, isNativeApp, BACKEND } from '@/lib/phonePlatform';

// THE PHONE'S OWN ACCOUNT: using the app with no sign-up.
//
// The owner asked for "the new login thing where no login is required", built the way her
// ADHDone app does it (the phoneAccount backend function has the server's side and the
// whole story), and for "an occasional popup reminding people that uninstalling will
// delete progress unless an account is created" (src/components/account/SaveProgressPrompt.jsx).
//
// WHAT A PHONE HOLDS. A random key and a random secret, made here the first time. With them
// the phoneAccount function gives this phone a session for its own account, now and every
// time a session ends. They are kept in TWO places: this page's storage (so every open is
// instant) and the phone's own storage through the app's NotifyBridge.keepPhoneAccount,
// which is what the phone's backup carries to a new phone and what is still there when the
// page's storage is not. The phone's own copy is the one that counts: an account is only
// ever made in the phone app, and only after the key was written there and read back.
// A browser on the website never gets one: it sees the sign-in screen.
//
// THREE STATES A PHONE WITH A KEY CAN BE SIGNED OUT IN:
//   its own account is the one in use   -> it lets itself back in (whenSignedOut)
//   creating an account (LINK_KEY)      -> the sign-up and log-in screens, with a bar on
//                                          top to call it off
//   using another account (OTHER_KEY)   -> the log-in screen, with a bar on top to open
//                                          the phone's own progress again
// The key is never thrown away while its account exists, whichever state.
//
// A PHONE WITH NO KEY gets its own account by itself only on its very first open
// (SEEN_KEY not set). After someone has logged out, deleted an account or used an ordinary
// account on this phone, the log-in screen shows instead, with a button to start without
// an account. That way an ordinary account whose session ended is never quietly replaced
// by a new empty one.
//
// NOTHING HERE IS TIED TO A PERSON: the key and secret are random, and the only thing sent
// besides them is "android" or "ios".

export const PHONE_DOMAIN = '@phones.mediocreatbestdev.com';

const ID_KEY = 'fitability_phone_account';
const LINK_KEY = 'fitability_signin_link';
const OTHER_KEY = 'fitability_other_account';
const NOTE_KEY = 'fitability_phone_account_note';
const SEEN_KEY = 'fitability_account_seen';
const TOKEN_KEYS = ['base44_access_token', 'token'];

const KEY = /^[a-f0-9]{32}$/;
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const SESSION = /^[\w-]+\.[\w-]+\.[\w-]+$/;

const DAY = 24 * 60 * 60 * 1000;
// Signed out on the sign-up screens while creating an account: this long, then the next
// open goes back to the phone's own progress by itself.
export const LINK_WAIT_MS = 15 * 60 * 1000;
// An account that comes back later than that (the code email took a while) is still tied
// on, up to a day.
const LINK_KEEP_MS = DAY;
// A session lasts 90 days. It is renewed at 30, in the background, so there are always two
// months in hand if the server's way of making sessions ever stops working.
export const RENEW_AFTER_MS = 30 * DAY;

// A call into the phone, or to the server, that never answers must not hold the app on its
// loading screen: after this long it counts as no answer.
const NATIVE_WAIT_MS = 4000;
const SERVER_WAIT_MS = 20000;
const within = (promise, ms = NATIVE_WAIT_MS) => Promise.race([
  Promise.resolve(promise),
  new Promise((_, refuse) => { setTimeout(() => refuse(new Error('no answer')), ms); }),
]);

const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const get = (k) => { try { return store()?.getItem(k) || ''; } catch { return ''; } };
const set = (k, v) => { try { store()?.setItem(k, v); return true; } catch { return false; } };
const drop = (k) => { try { store()?.removeItem(k); } catch { /* nothing kept */ } };

export const isPhoneAccount = (user) => String(user?.email || '').toLowerCase().endsWith(PHONE_DOMAIN);
// A phone's account that has no real sign-in yet: the only way in is this phone.
export const needsSignIn = (user) => isPhoneAccount(user) && !user?.signin_added_at;

const bridge = () => { try { return window.Capacitor?.Plugins?.NotifyBridge || null; } catch { return null; } };
// The phone's own keeper: only an app build that has all three methods.
const keeper = () => {
  const b = bridge();
  return typeof b?.keepPhoneAccount === 'function' && typeof b?.getPhoneAccount === 'function'
    && typeof b?.forgetPhoneAccount === 'function' ? b : null;
};

// Can this phone be given an account of its own with no sign-up?
export function canGoSilent() {
  try {
    return isNativeApp() && !!keeper() && typeof window.crypto?.getRandomValues === 'function';
  } catch {
    return false;
  }
}

const shape = (v) => (v && KEY.test(String(v.k || '')) && SECRET.test(String(v.s || ''))
  ? { k: String(v.k), s: String(v.s), ok: v.ok === true, at: Number(v.at) || 0 }
  : null);

// What this page's storage holds, or null.
export function localIdentity() {
  try { return shape(JSON.parse(get(ID_KEY) || 'null')); } catch { return null; }
}

async function nativeIdentity() {
  const k = keeper();
  if (!k) return null;
  try {
    const r = await within(k.getPhoneAccount());
    return shape({ k: r?.key, s: r?.secret, ok: true });
  } catch {
    return null;
  }
}

// The phone's key: from this page's storage, else from the phone's own (a new phone set up
// from a backup, a reinstall, storage the system cleared).
export async function readIdentity() {
  const here = localIdentity();
  if (here) return here;
  const kept = await nativeIdentity();
  if (kept) set(ID_KEY, JSON.stringify(kept));
  return kept;
}

export async function forgetIdentity() {
  drop(ID_KEY);
  drop(LINK_KEY);
  drop(OTHER_KEY);
  try { await within(keeper()?.forgetPhoneAccount()); } catch { /* nothing was kept there */ }
}

function fresh() {
  const hex = (n) => Array.from(window.crypto.getRandomValues(new Uint8Array(n))).map((b) => b.toString(16).padStart(2, '0')).join('');
  const bytes = window.crypto.getRandomValues(new Uint8Array(32));
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return { k: hex(16), s: btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), ok: false, at: Date.now() };
}

const functionUrl = () => `${appParams.serverUrl || BACKEND}/api/apps/${appParams.appId}/functions/phoneAccount`;

// status 0: no answer at all (no signal).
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

const storedSession = () => get(TOKEN_KEYS[0]);
export const hasStoredSession = () => !!storedSession();
function dropSession() {
  TOKEN_KEYS.forEach(drop);
}

// ---- has this phone ever had an account on it? ------------------------------

export const accountSeen = () => get(SEEN_KEY) === '1';
export const markAccountSeen = () => { set(SEEN_KEY, '1'); };

// ---- the three states --------------------------------------------------------

// Creating an account: null, or { waiting } (waiting: still inside the time the sign-up
// screens stay up for it).
export function pendingLink(now = Date.now()) {
  try {
    const at = Number(JSON.parse(get(LINK_KEY) || 'null')?.at);
    if (!Number.isFinite(at) || now - at > LINK_KEEP_MS || now < at) {
      drop(LINK_KEY);
      return null;
    }
    return { at, waiting: now - at <= LINK_WAIT_MS };
  } catch {
    return null;
  }
}
const clearLink = () => drop(LINK_KEY);
export const usingOtherAccount = () => get(OTHER_KEY) === '1';

// What the bar over the sign-in screens should offer:
//   'link'   creating an account for this phone's progress ("Not now" goes back in)
//   'other'  using another account; this phone's own progress can be opened again
//   'fresh'  no account on this phone; it can start without one
//   ''       nothing (the website, or an app build without the keeper)
export function signedOutState() {
  if (!isNativeApp()) return '';
  if (localIdentity()) {
    if (pendingLink()?.waiting) return 'link';
    return 'other';
  }
  return canGoSilent() ? 'fresh' : '';
}

// One line for the app to say once after it reloads (SaveProgressPrompt.jsx).
const leaveNote = (what) => set(NOTE_KEY, what);
export function takeNote() {
  const what = get(NOTE_KEY);
  if (what) drop(NOTE_KEY);
  return what;
}

// ---- getting in ----------------------------------------------------------------

let starting = null;
// A phone with no account. ok: this phone is signed in to its own new account.
// Not ok: the caller shows the sign-in screen (why: 'not_here', 'not_kept', 'off', 'busy',
// 'closed', 'no_answer', 'refused').
export function startSilent() {
  if (starting) return starting;
  starting = (async () => {
    const k = keeper();
    if (!isNativeApp() || !k || typeof window.crypto?.getRandomValues !== 'function') return { ok: false, why: 'not_here' };
    let id = await readIdentity();
    const made = !id;
    if (!id) id = fresh();
    // Kept on the phone BEFORE the server hears of it, and read back: an account whose key
    // the phone could not keep is never made.
    try {
      await within(k.keepPhoneAccount({ key: id.k, secret: id.s }));
      const back = await nativeIdentity();
      if (!back || back.k !== id.k || back.s !== id.s) throw new Error('not kept');
    } catch {
      return { ok: false, why: 'not_kept' };
    }
    set(ID_KEY, JSON.stringify(id));
    const { status, data } = await call({ action: 'start', key: id.k, secret: id.s, plat: phonePlatform() });
    if (data?.ok && SESSION.test(String(data.token || ''))) {
      set(ID_KEY, JSON.stringify({ ...id, ok: true }));
      drop(OTHER_KEY);
      drop(LINK_KEY);
      base44.auth.setToken(data.token);
      return { ok: true };
    }
    const why = data?.off ? 'off' : data?.busy ? 'busy' : data?.closed ? 'closed' : status === 0 ? 'no_answer' : 'refused';
    // The server made nothing (switched off, over a limit), or the account this key
    // belonged to was deleted: nothing is left to keep a key for.
    if ((made && (data?.off || data?.busy)) || data?.closed || status === 403) await forgetIdentity();
    return { ok: false, why };
  })().finally(() => { starting = null; });
  return starting;
}

let renewing = null;
// A new session for this phone's account. why: 'none' (no key here), 'gone' (the server
// has no such account any more: the key is dropped), 'no_answer', 'refused'.
export function renewSilent() {
  if (renewing) return renewing;
  renewing = (async () => {
    const id = await readIdentity();
    if (!id) return { ok: false, why: 'none' };
    // A key the server never answered for (the first open lost its signal): ask to start.
    const action = id.ok ? 'renew' : 'start';
    const { status, data } = await call({ action, key: id.k, secret: id.s, plat: phonePlatform() });
    if (data?.ok && SESSION.test(String(data.token || ''))) {
      set(ID_KEY, JSON.stringify({ ...id, ok: true }));
      base44.auth.setToken(data.token);
      return { ok: true };
    }
    if (data?.unknown || data?.closed || status === 403 || (!id.ok && (data?.off || data?.busy))) {
      await forgetIdentity();
      return { ok: false, why: 'gone' };
    }
    return { ok: false, why: status === 0 ? 'no_answer' : 'refused' };
  })().finally(() => { renewing = null; });
  return renewing;
}

// AuthContext, with no session or one the server refused. Answers:
//   'ready'    this phone let itself in: ask the server who is signed in
//   'offline'  it has a key (or is brand new) but could not be let in just now (no signal,
//              or the server could not do it): the "No connection" screen
//   'no'       nothing to do here: carry on as signed out (the sign-in screen)
export async function whenSignedOut() {
  try {
    if (!isNativeApp()) return 'no';
    const id = await readIdentity();
    if (!id) {
      // The very first open of the app on this phone: straight in, no sign-up.
      if (accountSeen() || !canGoSilent()) return 'no';
      const started = await startSilent();
      if (started.ok) return 'ready';
      if (started.why === 'no_answer') return 'offline';
      // Switched off, over a limit or refused: the sign-in screen, as before.
      return 'no';
    }
    const link = pendingLink();
    if (link?.waiting) return 'no';
    if (link) clearLink();
    if (usingOtherAccount()) return 'no';
    const r = await renewSilent();
    if (r.ok) return 'ready';
    // The key is still good as far as anyone knows (no answer, or the server could not do
    // it just now): "try again", never a log-in screen this person has nothing to type
    // into. Only a key the server no longer knows ('gone', dropped above) falls through.
    if (r.why === 'gone' || r.why === 'none') {
      markAccountSeen();
      return 'no';
    }
    return 'offline';
  } catch {
    return 'no';
  }
}

function sessionAgeMs(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const iat = Number(JSON.parse(atob(part)).iat);
    return Number.isFinite(iat) ? Date.now() - iat * 1000 : 0;
  } catch {
    return 0;
  }
}

// AuthContext, right after the server said who is signed in and before the app shows
// anything as them. Answers:
//   'swapped'  the session now belongs to the phone account: ask the server again
//   'offline'  a swap was needed and the server could not be reached
//   'stay'     carry on as this user
export async function whenSignedIn(user) {
  try {
    if (!user?.email) return 'stay';
    const id = isNativeApp() ? await readIdentity() : null;

    if (isPhoneAccount(user)) {
      // This phone's own account is the one in use.
      drop(OTHER_KEY);
      if (id) {
        if (!id.ok) set(ID_KEY, JSON.stringify({ ...id, ok: true }));
        // The phone's own storage lost it while the page kept it: put it back.
        const k = keeper();
        if (k) nativeIdentity().then((kept) => { if (!kept) Promise.resolve(k.keepPhoneAccount({ key: id.k, secret: id.s })).catch(() => {}); }).catch(() => {});
        // Renewed early, quietly: no reload, the next open simply uses it.
        if (sessionAgeMs(storedSession()) > RENEW_AFTER_MS) renewSilent().catch(() => {});
      }
      return 'stay';
    }

    // An ordinary account is in use on this phone from here on.
    markAccountSeen();

    // An account someone just created (or logged in to) while "Create an account" was open.
    if (id && pendingLink()) {
      const { status, data } = await call({ action: 'link', key: id.k, secret: id.s }, storedSession());
      if (data?.ok && SESSION.test(String(data.token || ''))) {
        clearLink();
        drop(OTHER_KEY);
        base44.auth.setToken(data.token);
        leaveNote('added');
        return 'swapped';
      }
      if (status === 0) return 'offline';
      clearLink();
      if (data?.closed || status === 403) {
        await forgetIdentity();
        return 'stay';
      }
      // Refused (that account has FitAbility data of its own, or is another phone's sign-in
      // already): back into this phone's own account, and say why.
      const back = await renewSilent();
      if (back.ok) {
        leaveNote(['own_data', 'signin_used', 'has_signin'].includes(data?.reason) ? data.reason : 'not_added');
        return 'swapped';
      }
      if (back.why === 'no_answer') return 'offline';
      set(OTHER_KEY, '1');
      return 'stay';
    }

    // An account that is the way into a phone's progress: go there. Works on any phone
    // and on the website.
    if (user.signin_key_for) {
      const { status, data } = await call({ action: 'enter' }, storedSession());
      if (data?.ok && SESSION.test(String(data.token || ''))) {
        base44.auth.setToken(data.token);
        drop(OTHER_KEY);
        return 'swapped';
      }
      if (status === 0) return 'offline';
      return 'stay';
    }

    // An ordinary account on a phone that also has an account of its own.
    if (id) {
      if (!id.ok) await forgetIdentity();
      else set(OTHER_KEY, '1');
    }
    return 'stay';
  } catch {
    return 'stay';
  }
}

// ---- what the person can tap -----------------------------------------------------

// "Create an account": the sign-up screen opens, and this phone's progress is put back the
// moment they are done or it is called off.
export async function beginAddSignIn() {
  if (!(await readIdentity())) return false;
  set(LINK_KEY, JSON.stringify({ at: Date.now() }));
  dropSession();
  window.location.assign('/register');
  return true;
}

// "Log in to another account": this phone's progress stays, and its key stays on the
// phone; the bar on the log-in screen opens it again.
export async function beginOtherAccount() {
  if (!(await readIdentity())) return false;
  set(OTHER_KEY, '1');
  markAccountSeen();
  clearLink();
  dropSession();
  window.location.assign('/login');
  return true;
}

// The bar's button: back into this phone's own account.
export async function backToOwnAccount() {
  clearLink();
  drop(OTHER_KEY);
  const r = await renewSilent();
  if (r.ok) {
    window.location.replace('/');
    return { ok: true };
  }
  return r;
}

// The bar's button on a phone with no account: start without one.
export async function startWithoutAccount() {
  const r = await startSilent();
  if (r.ok) {
    window.location.replace('/');
    return { ok: true };
  }
  return r;
}

// Log Out on a phone account that has a real sign-in: the phone's key has done its job
// (the sign-in gets back in from any phone), so it goes too.
export async function leaveWithSignIn() {
  markAccountSeen();
  await forgetIdentity();
}

// The account was deleted: the server stops giving sessions for it (the delete function
// closes it too), and this phone stops trying to get back into it.
export async function closeSilent() {
  markAccountSeen();
  if (localIdentity()) await call({ action: 'close' }, storedSession());
  await forgetIdentity();
}
