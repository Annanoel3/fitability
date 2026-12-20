// signInHandoff: carries a Google sign-in from the phone's browser into the phone app.
//
// WHY. FitAbility's phone app carries its own pages (they are served inside the phone, at
// https://localhost). Google refuses sign-ins inside an app's built-in browser, and a page
// inside the app has no web address Google could send the person back to. So in the
// Android app "Continue with Google" opens the website's page /app-sign-in in a browser
// sheet on top of the app (a Custom Tab: the phone's real browser). The person signs in
// there the ordinary way, and this function carries the sign-in from that browser to the
// app. Ported from the owner's ADHDone app (its signInHandoff function), Android path only.
// The app's side is src/lib/browserSignIn.js and src/components/auth/BrowserSignInGate.jsx;
// the browser's side is src/pages/AppSignIn.jsx.
//
// THREE CALLS (POST, JSON body { action, id, ... }), one SignInHandoff row per sign-in:
//   open  the app, just before it opens the browser: "a sign-in with this id is starting".
//         Nobody is signed in yet, so it takes no sign-in. Under the limits below.
//   put   the browser, right after the person signed in there: leaves the sign-in LOCKED
//         with a key only that phone app holds. The caller has to be signed in, and the id
//         has to have been opened in the last 10 minutes and not filled yet.
//   take  the app, when the person is back in it: gets the locked sign-in, once. The row
//         is emptied as it is handed over.
//
// WHAT THE SERVER HOLDS: the locked sign-in only, for the minutes between the browser and
// the app. It cannot open it, and neither can anyone who reads the row or learns the id:
// the key was made in the app and never leaves it. Nothing about the person is kept, and
// no step here is tied to an account. `place` is a hash of where an "open" came from, used
// only to count how many one place starts in an hour. Never an IP address.
//
// LIMITS: at most OPEN_PER_HOUR sign-ins started in all and OPEN_PER_PLACE from one place
// in an hour (over a limit the answer is { busy: true } and the app says to try again or
// use email); a sign-in must be left within 10 minutes of "open" and taken within 15
// minutes after that; each part of the locked sign-in has a size limit; one use only. A
// locked sign-in that was never taken is emptied the next time anyone starts one.
//
// Free: no AI call, nothing sent to anyone.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { failureAnswer, readJsonBody } from '../../shared/guard.ts';

const APP_ID = '6a2e01da2bef77611a127149';

// How long after "open" the browser may still leave a sign-in.
const OPEN_MS = 10 * 60 * 1000;
// How long a sign-in that was left may wait for the app.
const KEEP_MS = 15 * 60 * 1000;
// The server that answers and the one that stamps the row may disagree by a little.
const SKEW_MS = 2 * 60 * 1000;

const HOUR = 60 * 60 * 1000;
const OPEN_PER_HOUR = 300;
const OPEN_PER_PLACE = 20;

const ACTIONS = ['open', 'put', 'take'];
const ID = /^[a-f0-9]{32}$/;
const B64 = /^[A-Za-z0-9_-]+$/;
const EMPTIED = { epk: '', iv: '', ct: '', taken: true };

// Base44 timestamps can come back without a zone marker; they are UTC.
function utcMs(v) {
  if (!v) return NaN;
  const s = String(v);
  return Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}

// One part of the locked sign-in: web-safe base64, no longer than `max`. Anything else: ''.
const piece = (v, max) => {
  const s = typeof v === 'string' ? v : '';
  return s && s.length <= max && B64.test(s) ? s : '';
};

// A query's answer as a plain list, whichever shape the SDK gives it in.
const listOf = (v) => (Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : []);

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Where a request came from, as a hash that cannot be turned back into an address.
async function placeOf(req) {
  const from = (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  if (!from) return '';
  return (await sha(`${from}|${APP_ID}|signin`)).slice(0, 20);
}

const no = (status, extra = {}) => Response.json({ ok: false, ...extra }, { status });

export default async function (req) {
  try {
    if (req.method !== 'POST') return no(405);
    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : '';
    const id = typeof body.id === 'string' ? body.id : '';
    if (!ACTIONS.includes(action) || !ID.test(id)) return no(400);

    const base44 = createClientFromRequest(req);
    const rows = base44.asServiceRole.entities.SignInHandoff;
    const row = listOf(await rows.filter({ handoff_id: id }, '-created_date', 1))[0] || null;
    const now = Date.now();
    const age = row ? now - utcMs(row.created_date) : NaN;
    // A row with no readable date counts as too old.
    const within = (ms) => age >= -SKEW_MS && age <= ms;

    if (action === 'open') {
      if (row) return Response.json({ ok: true });
      const recent = listOf(await rows.list('-created_date', OPEN_PER_HOUR + 1));
      // A locked sign-in nobody came for: emptied now, so none is kept past its time.
      const stale = recent
        .filter((r) => r.ct && !(now - utcMs(r.created_date) <= OPEN_MS + KEEP_MS))
        .slice(0, 5);
      if (stale.length) await Promise.allSettled(stale.map((r) => rows.update(r.id, EMPTIED)));
      const lastHour = recent.filter((r) => now - utcMs(r.created_date) < HOUR);
      if (lastHour.length >= OPEN_PER_HOUR) return no(200, { busy: true });
      const place = await placeOf(req);
      if (place && lastHour.filter((r) => r.place === place).length >= OPEN_PER_PLACE) return no(200, { busy: true });
      await rows.create({ handoff_id: id, epk: '', iv: '', ct: '', taken: false, place });
      return Response.json({ ok: true });
    }

    if (action === 'put') {
      // Only a browser that has just signed in can leave one.
      const me = await base44.auth.me().catch(() => null);
      if (!me?.id) return no(401);
      const epk = piece(body.epk, 200);
      const iv = piece(body.iv, 40);
      const ct = piece(body.ct, 8000);
      if (!epk || !iv || !ct) return no(400);
      if (!row || !within(OPEN_MS)) return no(410);
      if (row.taken || row.ct) return no(409);
      await rows.update(row.id, { epk, iv, ct });
      return Response.json({ ok: true });
    }

    // take
    if (!row || row.taken) return Response.json({ ok: true, ready: false, gone: true });
    if (!row.ct) return Response.json({ ok: true, ready: false, gone: !within(OPEN_MS) });
    if (!within(OPEN_MS + KEEP_MS)) {
      await rows.update(row.id, EMPTIED).catch(() => {});
      return Response.json({ ok: true, ready: false, gone: true });
    }
    // One use: emptied as it is handed over.
    await rows.update(row.id, EMPTIED);
    return Response.json({ ok: true, ready: true, epk: row.epk, iv: row.iv, ct: row.ct });
  } catch (e) {
    return failureAnswer('signInHandoff', e);
  }
}
