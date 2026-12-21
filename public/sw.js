/* FitAbility's offline copy (Anna, Dec 21 2026: every Android app works the way
 * ADHDone's does, "Website + offline copy": "I don't like having different
 * methods throughout apps"). The same worker as ADHDone's and GenCare's
 * public/sw.js.
 *
 * The Android app loads fitability.base44.app (capacitor.config.ts). This worker
 * keeps a copy of the app's own screens on the phone, so with no signal the app
 * still opens: FitAbility's own "No connection" screen (src/lib/AuthContext.jsx)
 * instead of the phone's "No Internet Connection" page, picking up by itself
 * when the signal is back.
 *
 * Registered only inside the Android app, on fitability.base44.app
 * (src/lib/offlineCopy.js). The website in a browser, pages packed inside an app
 * and Base44's editor preview never register it.
 *
 * WHAT IT TOUCHES, AND NOTHING ELSE:
 *  - opening a page of the app: from the internet first, always, so a Publish shows
 *    on the next open; the saved copy only when the internet doesn't answer in time;
 *  - the app's own built files (/assets/..., icons): saved the first time they load.
 * Every other request (Base44's data and sign-in, OneSignal, exercise pictures on
 * other sites, anything that isn't a plain GET) goes straight to the internet,
 * untouched. The old live-update files (/updates/) are never saved.
 *
 * TO TURN IT OFF for everyone: publish this file with OFF = true. Each phone then
 * removes its copy and this worker the next time the app opens with signal.
 */
const OFF = false;
const VERSION = 'v1';
const SHELL_CACHE = 'fitability-shell-' + VERSION;
const FILES_CACHE = 'fitability-files-' + VERSION;
const SHELL_KEY = '/__fitability_shell__';
// How long a page open waits for the internet before using the saved copy.
const WAIT_MS = 4000;
// Built files not used for this long are cleared (each Publish makes new names).
const FILE_KEEP_MS = 21 * 24 * 60 * 60 * 1000;
const STATIC_FILE = /\.(?:js|css|png|jpg|jpeg|svg|webp|gif|ico|woff2?|ttf|mp3|wav|json)$/i;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = OFF ? [] : [SHELL_CACHE, FILES_CACHE];
    for (const name of await caches.keys()) {
      if (name.startsWith('fitability-') && !keep.includes(name)) await caches.delete(name);
    }
    if (OFF) {
      await self.registration.unregister();
      return;
    }
    await self.clients.claim();
  })());
});

function ownFile(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.search) return false;
  if (url.pathname.startsWith('/updates/')) return false;
  if (url.pathname.startsWith('/assets/')) return true;
  return url.pathname !== '/sw.js' && STATIC_FILE.test(url.pathname) && !url.pathname.startsWith('/api/');
}

self.addEventListener('fetch', (event) => {
  if (OFF) return;
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (req.mode === 'navigate' && url.origin === self.location.origin && !url.pathname.startsWith('/api/')) {
    event.respondWith(openPage(req));
    return;
  }
  if (ownFile(url)) event.respondWith(builtFile(req));
});

// Opening a page: the internet first; the saved copy only when it can't answer.
async function openPage(req) {
  const cache = await caches.open(SHELL_CACHE);
  const fromNet = fetch(req).then(async (res) => {
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.includes('text/html')) {
      // Saved as a plain copy (a redirected answer can't be reused for a page open).
      const copy = res.clone();
      const body = await copy.blob();
      await cache.put(SHELL_KEY, new Response(body, { status: 200, headers: { 'content-type': type } }));
      pruneFiles();
    }
    return res;
  });
  const saved = await cache.match(SHELL_KEY);
  if (!saved) return fromNet;
  try {
    return await Promise.race([
      fromNet,
      new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), WAIT_MS)),
    ]);
  } catch (_) {
    // Let a slow answer still update the copy for next time.
    fromNet.catch(() => {});
    return saved;
  }
}

// A built file: the saved one when there is one (its name changes whenever it
// changes), otherwise from the internet, saved for next time.
async function builtFile(req) {
  const cache = await caches.open(FILES_CACHE);
  const saved = await cache.match(req);
  if (saved) {
    touch(cache, req, saved);
    return saved;
  }
  const res = await fetch(req);
  const type = res.headers.get('content-type') || '';
  // The site answers a missing file with the app's page: never saved as a file.
  if (res.ok && !type.includes('text/html')) {
    const copy = res.clone();
    const headers = new Headers(copy.headers);
    headers.set('x-fitability-saved', String(Date.now()));
    const body = await copy.blob();
    cache.put(req, new Response(body, { status: copy.status, statusText: copy.statusText, headers })).catch(() => {});
  }
  return res;
}

// Marks a saved file as used, at most once a day.
function touch(cache, req, res) {
  const at = Number(res.headers.get('x-fitability-saved') || 0);
  if (Date.now() - at < 24 * 60 * 60 * 1000) return;
  res.clone().blob().then((body) => {
    const headers = new Headers(res.headers);
    headers.set('x-fitability-saved', String(Date.now()));
    return cache.put(req, new Response(body, { status: res.status, statusText: res.statusText, headers }));
  }).catch(() => {});
}

async function pruneFiles() {
  try {
    const cache = await caches.open(FILES_CACHE);
    const now = Date.now();
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      const at = Number(res?.headers.get('x-fitability-saved') || 0);
      if (!at || now - at > FILE_KEEP_MS) await cache.delete(req);
    }
  } catch (_) {
    // Nothing to clear.
  }
}
