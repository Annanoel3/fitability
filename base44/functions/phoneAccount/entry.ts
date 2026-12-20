// phoneAccount: lets the phone app be used with no sign-up ("the phone's own account").
//
// WHY. The owner asked for "the new login thing where no login is required", the same way
// her app ADHDone does it, plus "an occasional popup reminding people that uninstalling
// will delete progress unless an account is created" (that popup is in
// src/components/account/SaveProgressPrompt.jsx).
//
// WHAT IT DOES. A new phone opens the app and goes straight in. The account it lands in is
// an ordinary Base44 account; only the way in differs. The phone makes a random key and a
// random secret and keeps both (src/lib/phoneAccount.js and the Android NotifyBridge).
// This function makes the account (p-<key>@phones.mediocreatbestdev.com, an address nobody
// can receive mail at or sign in with) and hands the phone a session for it. When that
// session ends (Base44 sessions last 90 days) the phone shows its secret and gets a new one.
//
// HOW A SESSION IS MADE. Two calls from Base44's public API reference:
// "Provision an app user" (POST /api/apps/{app_id}/users/provisions) and
// "Create an embed sign-in token" (POST /api/apps/{app_id}/embed-url). The second gives a
// link that works once, for 60 seconds. This function opens the link itself and reads the
// session off the answer (a redirect to /?access_token=...), so the phone never sees the
// link. This was proven on ADHDone on Dec 19 2026. Base44 does not promise in writing that
// the link answers with that redirect. If it ever changes, `start` and `renew` begin to
// fail: new phones see the sign-in screen, and phones already in keep working until their
// session ends. That is why the phone renews at 30 days, not 90. `selftest` checks the
// whole path on a throwaway account.
//
// THE KEY TO BASE44. Both calls need a Base44 personal access token (Workspace settings >
// API keys and tokens > Personal access tokens), limited to this one app. The owner makes
// it and saves it in this app's secrets as BASE44_PERSONAL_TOKEN. It is never written in
// code, never logged, never returned and never sent to a phone. With no token saved, every
// action that needs one answers { off: true } and the app shows its sign-in screen as before.
//
// CREATING AN ACCOUNT LATER ("add a sign-in"). A Base44 account's email cannot be changed
// and its records cannot be handed to another account, so nothing is moved. The person
// creates an ordinary account on the sign-up screen; that account owns nothing. `link`
// ties it to the phone's account. From then on, signing in with it on any phone lands in
// the same progress: `enter` swaps the sign-in's session for the phone account's. A sign-in
// that already has its own FitAbility data is refused, never merged.
//
// ACTIONS (POST, JSON body { action, ... }):
//   start    {key, secret, plat}  signed out. Makes the account the first time (under the
//            limits below) and gives a session. Asked again with the same key and secret it
//            only gives a session.
//   renew    {key, secret}        signed out. A new session for that account.
//   link     {key, secret}        signed in as the new sign-in. Ties it on.
//   enter    {}                   signed in as a sign-in that is tied on.
//   close    {}                   signed in as the phone's account: no more sessions for it.
//   status   {}                   admin only. On or off, and counts.
//   selftest {}                   admin only. Makes a throwaway account, signs in as it,
//            checks the session reads back, removes it. No AI calls, no email.
// Answers: { ok: true, token } or { ok: false, off | busy | closed | unknown | none | reason }.
//
// WHAT IS KEPT (PhoneAccount, readable only by the server): the key, a SHA-256 of the
// secret (never the secret), the made-up address, "android" or "ios", when it was last
// renewed, the sign-in tied to it, and `place`: a hash of where the request came from, used
// only to count how many accounts one place makes in a day. Never an IP address.
//
// LIMITS: at most START_PER_HOUR and START_PER_DAY new accounts in all, START_PER_PLACE a
// day from one place, RENEW_PER_DAY sessions a day for one account. Over a limit the answer
// is { busy: true } and a new phone sees the sign-in screen instead.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

const APP_ID = '6a2e01da2bef77611a127149';
const PLATFORM = 'https://app.base44.com';
const APP_API = 'https://base44.app';
const DOMAIN = '@phones.mediocreatbestdev.com';
const TOKEN_SECRET = 'BASE44_PERSONAL_TOKEN';

const KEY = /^[a-f0-9]{32}$/;
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const SESSION = /^[\w-]+\.[\w-]+\.[\w-]+$/;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const START_PER_HOUR = 60;
const START_PER_DAY = 300;
const START_PER_PLACE = 6;
const RENEW_PER_DAY = 24;

// A sign-in that has any of these already has its own FitAbility data. It is never tied to
// a phone's account (nothing is ever merged or hidden).
const OWN_BY_CREATOR = ['UserProfile', 'WorkoutPlan', 'SavedWorkout', 'ProgressLog', 'PainLog', 'SymptomLog'];

const ACTIONS = ['start', 'renew', 'link', 'enter', 'close', 'status', 'selftest'];

// Base44 timestamps can come back without a zone marker; they are UTC.
function utcMs(v) {
  if (!v) return NaN;
  const s = String(v);
  return Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const emailFor = (key) => `p-${key}${DOMAIN}`;
const isPhoneEmail = (email) => String(email || '').toLowerCase().endsWith(DOMAIN);
const lower = (v) => String(v || '').trim().toLowerCase();

function readSecret(name) {
  try { return String(secrets.get(name) || ''); } catch (_e) { return ''; }
}
const hasKey = () => !!readSecret(TOKEN_SECRET);

// Where a request came from, as a hash that cannot be turned back into an address.
async function placeOf(req) {
  const from = (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  if (!from) return '';
  return (await sha(`${from}|${APP_ID}`)).slice(0, 20);
}

// One call to Base44's own API with the owner's personal access token.
async function platform(path, method, body) {
  const token = readSecret(TOKEN_SECRET);
  if (!token) return { status: 0, data: null };
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const workspace = readSecret('BASE44_WORKSPACE_ID');
  if (workspace) headers['X-Active-Workspace-Id'] = workspace;
  const r = await fetch(`${PLATFORM}/api/apps/${APP_ID}${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => null);
  return { status: r.status, data };
}

// Why a platform call was refused, in Base44's own short word when it gives one.
const why = (data) => String(data?.error_type || data?.detail?.error_type || data?.detail?.code || data?.code || '').slice(0, 60);

// A session for `email`: the one-time link is made and opened right here. Nothing with the
// link or the session in it is ever logged or thrown.
async function sessionFor(email) {
  const made = await platform('/embed-url', 'POST', { email, target: 'live_site' });
  const link = String(made.data?.embed_url || '');
  let host = '';
  try { host = new URL(link).hostname; } catch (_e) { host = ''; }
  if (made.status !== 200 || !host.endsWith('.base44.app')) throw new Error(`link ${made.status} ${why(made.data)}`.trim());
  const r = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  const to = r.headers.get('location') || '';
  try { await r.body?.cancel(); } catch (_e) { /* nothing to drop */ }
  let session = '';
  try { session = new URL(to, link).searchParams.get('access_token') || ''; } catch (_e) { session = ''; }
  if (!SESSION.test(session)) throw new Error(`open ${r.status}`);
  return session;
}

// Does this sign-in already have FitAbility data of its own?
async function hasOwnThings(svc, me) {
  for (const name of OWN_BY_CREATOR) {
    const got = (await svc.entities[name].filter({ created_by_id: me.id }, '-created_date', 1)) || [];
    if (got.length) return true;
  }
  return false;
}

const no = (status, extra = {}) => Response.json({ ok: false, ...extra }, { status });

export default async function (req) {
  let action = '';
  try {
    if (req.method !== 'POST') return no(405);
    const body = await req.json().catch(() => ({}));
    action = String(body?.action || '');
    if (!ACTIONS.includes(action)) return no(400);

    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;
    const rows = svc.entities.PhoneAccount;
    const key = String(body?.key || '');
    const secret = String(body?.secret || '');

    const rowFor = async (k) => ((await rows.filter({ account_key: k }, '-created_date', 1)) || [])[0] || null;

    if (action === 'start' || action === 'renew') {
      if (!KEY.test(key) || !SECRET.test(secret)) return no(400);
      const hash = await sha(secret);
      let row = await rowFor(key);
      if (row && row.secret_hash !== hash) return no(403);
      if (row?.closed) return no(200, { closed: true });
      if (!hasKey()) return no(200, { off: true });
      const now = Date.now();

      if (!row) {
        // renew for a key the server has never seen: the phone forgets it.
        if (action === 'renew') return no(200, { unknown: true });
        const recent = ((await rows.list('-created_date', START_PER_DAY + 1)) || [])
          .filter((r) => now - utcMs(r.created_date) < DAY);
        if (recent.length >= START_PER_DAY) return no(200, { busy: true });
        if (recent.filter((r) => now - utcMs(r.created_date) < HOUR).length >= START_PER_HOUR) return no(200, { busy: true });
        const place = await placeOf(req);
        if (place && recent.filter((r) => r.place === place).length >= START_PER_PLACE) return no(200, { busy: true });

        const email = emailFor(key);
        const made = await platform('/users/provisions', 'POST', { email, role: 'user' });
        if (made.status !== 200 || !['created', 'exists'].includes(String(made.data?.status))) {
          console.error('[phoneAccount] provision', made.status, why(made.data));
          return no(502);
        }
        row = await rows.create({
          account_key: key,
          secret_hash: hash,
          email,
          platform: ['android', 'ios'].includes(String(body?.plat)) ? String(body.plat) : '',
          place,
          linked_email: '',
          closed: false,
          renewed_day: '',
          renewed_count: 0,
        });
      } else {
        const today = new Date(now).toISOString().slice(0, 10);
        const count = row.renewed_day === today ? Number(row.renewed_count || 0) : 0;
        if (count >= RENEW_PER_DAY) return no(200, { busy: true });
        await rows.update(row.id, { renewed_day: today, renewed_count: count + 1, renewed_at: new Date(now).toISOString() }).catch(() => {});
      }

      const token = await sessionFor(row.email);
      return Response.json({ ok: true, token });
    }

    // Everything below needs a sign-in.
    const me = await base44.auth.me().catch(() => null);
    if (!me?.id || !me?.email) return no(401);

    if (action === 'link') {
      if (isPhoneEmail(me.email)) return no(400, { reason: 'not_a_signin' });
      if (!KEY.test(key) || !SECRET.test(secret)) return no(400);
      const row = await rowFor(key);
      if (!row || row.secret_hash !== (await sha(secret))) return no(403);
      if (row.closed) return no(200, { closed: true });
      if (!hasKey()) return no(200, { off: true });
      const mine = lower(me.email);
      if (row.linked_email && lower(row.linked_email) !== mine) return no(200, { reason: 'has_signin' });
      if (!row.linked_email) {
        const elsewhere = ((await rows.filter({ linked_email: mine }, '-created_date', 5)) || [])
          .filter((r) => r.id !== row.id && !r.closed);
        if (elsewhere.length) return no(200, { reason: 'signin_used' });
        if (await hasOwnThings(svc, me)) return no(200, { reason: 'own_data' });
        const at = new Date().toISOString();
        await rows.update(row.id, { linked_email: mine, linked_at: at });
        await svc.entities.User.update(me.id, { signin_key_for: key });
        const owner = ((await svc.entities.User.filter({ email: row.email })) || [])[0];
        if (owner?.id) await svc.entities.User.update(owner.id, { signin_added_at: at });
      }
      const token = await sessionFor(row.email);
      return Response.json({ ok: true, token });
    }

    if (action === 'enter') {
      if (isPhoneEmail(me.email)) return no(200, { none: true });
      const tied = ((await rows.filter({ linked_email: lower(me.email) }, '-created_date', 5)) || [])
        .filter((r) => !r.closed);
      if (!tied.length) return no(200, { none: true });
      if (!hasKey()) return no(200, { off: true });
      const token = await sessionFor(tied[0].email);
      return Response.json({ ok: true, token });
    }

    if (action === 'close') {
      if (!isPhoneEmail(me.email)) return no(400);
      const mine = ((await rows.filter({ email: lower(me.email) }, '-created_date', 1)) || [])[0];
      if (mine?.id) await rows.update(mine.id, { closed: true, closed_at: new Date().toISOString() });
      return Response.json({ ok: true });
    }

    // status, selftest: the owner only.
    if (me.role !== 'admin') return no(403);

    if (action === 'status') {
      const recent = (await rows.list('-created_date', 500)) || [];
      const now = Date.now();
      return Response.json({
        ok: true,
        has_token: hasKey(),
        accounts: recent.length,
        made_last_day: recent.filter((r) => now - utcMs(r.created_date) < DAY).length,
        with_signin: recent.filter((r) => !!r.linked_email).length,
        closed: recent.filter((r) => !!r.closed).length,
      });
    }

    // selftest: every step this function leans on, on an account made for the test and
    // removed at the end. Says which step failed, never a value.
    if (!hasKey()) return no(200, { off: true, step: `no ${TOKEN_SECRET} secret` });
    const probe = Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, '0')).join('');
    const email = `p-selftest-${probe}${DOMAIN}`;
    const steps = {};
    try {
      const made = await platform('/users/provisions', 'POST', { email, role: 'user' });
      steps.provision = made.status === 200 ? String(made.data?.status) : `${made.status} ${why(made.data)}`.trim();
      if (made.status === 200) {
        const session = await sessionFor(email);
        steps.session = 'ok';
        const r = await fetch(`${APP_API}/api/apps/${APP_ID}/entities/User/me`, {
          headers: { Authorization: `Bearer ${session}`, 'X-App-Id': APP_ID },
          signal: AbortSignal.timeout(15000),
        });
        const who = await r.json().catch(() => null);
        steps.reads_back = r.status === 200 && lower(who?.email) === email;
        try {
          const claims = JSON.parse(atob(session.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
          steps.session_days = Math.round((Number(claims.exp) - Number(claims.iat)) / 86400);
        } catch (_e) {
          steps.session_days = null;
        }
      }
    } catch (e) {
      steps.failed = String(e?.message || e).slice(0, 80);
    }
    const gone = await platform('/users/provisions', 'DELETE', { email });
    steps.removed = gone.status === 200 ? String(gone.data?.status || 'ok') : `${gone.status} ${why(gone.data)}`.trim();
    const ok = steps.session === 'ok' && steps.reads_back === true && gone.status === 200;
    return Response.json({ ok, steps });
  } catch (e) {
    console.error('[phoneAccount]', action, String(e?.message || e).slice(0, 120));
    return no(500);
  }
}
