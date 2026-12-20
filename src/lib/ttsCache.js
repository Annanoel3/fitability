// Saved coach audio, kept on this device.
// Every entry is stored under the signed-in person's own id, plus the voice
// and the exact text, so one person never gets audio made for someone else
// (or for different words). Cleaning up only ever touches the current
// person's own entries.

const PREFIX = "fit_tts_v1";
const MAX_ENTRIES_PER_USER = 250;
const memory = new Map();

// Small, fast text hash (cyrb53). Good enough to tell texts apart.
function hashText(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function userPrefix(userId) {
  return PREFIX + ":" + encodeURIComponent(String(userId)) + ":";
}

export function ttsCacheKey(userId, voice, text) {
  const owner = userId ? String(userId) : "";
  if (!owner) return "";
  return userPrefix(owner) + encodeURIComponent(String(voice || "")) + ":" + hashText(String(text)) + "-" + String(text).length;
}

function storage() {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch (e) { return null; }
}

function ownKeys(store, userId) {
  const prefix = userPrefix(userId);
  const keys = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && k.indexOf(prefix) === 0) keys.push(k);
  }
  return keys;
}

// Remove the oldest saved audio for THIS person only.
function pruneOwn(store, userId, keep) {
  const entries = ownKeys(store, userId).map((k) => {
    const raw = store.getItem(k) || "";
    const at = parseInt(raw.split("|")[0], 10) || 0;
    return { k, at };
  });
  if (entries.length <= keep) return;
  entries.sort((a, b) => a.at - b.at);
  entries.slice(0, entries.length - keep).forEach((e) => { try { store.removeItem(e.k); } catch (err) { /* ignore */ } });
}

export function getCachedTts(userId, voice, text) {
  const key = ttsCacheKey(userId, voice, text);
  const memKey = key || "anon:" + voice + ":" + text;
  if (memory.has(memKey)) return memory.get(memKey);
  if (!key) return null;
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const url = raw.slice(raw.indexOf("|") + 1);
    if (!/^https?:\/\//i.test(url)) return null;
    memory.set(memKey, url);
    return url;
  } catch (e) { return null; }
}

export function setCachedTts(userId, voice, text, url) {
  if (!url) return;
  const key = ttsCacheKey(userId, voice, text);
  memory.set(key || "anon:" + voice + ":" + text, url);
  if (!key) return; // not signed in: keep it for this visit only
  const store = storage();
  if (!store) return;
  const value = Date.now() + "|" + url;
  try {
    store.setItem(key, value);
    pruneOwn(store, userId, MAX_ENTRIES_PER_USER);
  } catch (e) {
    // Storage is full: make room using only this person's own old entries, then try once more.
    try { pruneOwn(store, userId, Math.floor(MAX_ENTRIES_PER_USER / 2)); store.setItem(key, value); } catch (err) { /* keep in memory only */ }
  }
}

export function removeCachedTts(userId, voice, text) {
  const key = ttsCacheKey(userId, voice, text);
  memory.delete(key || "anon:" + voice + ":" + text);
  if (!key) return;
  const store = storage();
  if (!store) return;
  try { store.removeItem(key); } catch (e) { /* ignore */ }
}
