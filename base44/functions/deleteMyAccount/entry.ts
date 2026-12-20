// deleteMyAccount: deletes the caller's own data, and for scope "account" also their push
// subscription and their account.
// Who may call: any signed-in user, for themselves only. No daily limit: it makes no AI calls.
// Request: { scope: "data" | "account" }.
// Answer: { ok: true, deleted: { <entity>: <count> }, account_removed?, push_removed? }
//      or { ok: false, error: "plain message", deleted? }.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { getSignedInUser, isAdmin, jsonAnswer, readJsonBody } from '../../shared/guard.ts';

// Accounts made with no sign-up live under this made-up address ending (phoneAccount function).
const PHONE_DOMAIN = '@phones.mediocreatbestdev.com';
const PAGE_SIZE = 100;
const TIME_BUDGET_MS = 4 * 60 * 1000;

// Every record is matched to the caller by this field before it is deleted.
const OWNED_BY_CREATOR = ['WorkoutPlan', 'SavedWorkout', 'PainLog', 'ProgressLog', 'SymptomLog', 'DeletedExercise', 'CaregiverLink'];
const OWNED_BY_USER_ID = ['AiUsage', 'Feedback'];

// Deletes every record of one entity that matches `query` and passes `isMine`, page by page.
// Records are deleted one by one by id: a delete-by-filter is never used with the service role.
async function deleteOwned(base44, entityName, query, isMine, deadline) {
  const entity = base44.asServiceRole.entities[entityName];
  let deleted = 0;
  let complete = false;
  while (Date.now() < deadline) {
    const found = await entity.filter(query, '-created_date', PAGE_SIZE);
    const mine = (Array.isArray(found) ? found : []).filter((row) => row && row.id && isMine(row));
    if (mine.length === 0) { complete = true; break; }
    let deletedThisPage = 0;
    for (let i = 0; i < mine.length; i += 6) {
      const settled = await Promise.allSettled(mine.slice(i, i + 6).map((row) => entity.delete(row.id)));
      deletedThisPage += settled.filter((result) => result.status === 'fulfilled').length;
    }
    deleted += deletedThisPage;
    if (deletedThisPage === 0) break; // nothing could be deleted: stop instead of looping forever
  }
  return { deleted, complete };
}

// The same id the app registers with OneSignal when someone signs in.
function externalIdFor(user) {
  if (typeof user.email === 'string' && user.email.includes('@')) return user.email;
  return `${user.id}@fitability.app`;
}

// Removes the person and their push subscriptions from OneSignal. True when OneSignal confirmed it.
async function removePushSubscription(user) {
  const appId = secrets.get('ONESIGNAL_APP_ID');
  const apiKey = secrets.get('ONESIGNAL_REST_API_KEY');
  if (!appId || !apiKey) return false;
  const url = `https://api.onesignal.com/apps/${encodeURIComponent(appId)}/users/by/external_id/${encodeURIComponent(externalIdFor(user))}`;
  for (const scheme of ['Basic', 'Key']) {
    const response = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `${scheme} ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    try { await response.body?.cancel(); } catch (_e) { /* nothing to clean up */ }
    if (response.ok) return true;
    if (response.status !== 401 && response.status !== 403) return false;
  }
  return false;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getSignedInUser(base44);
    if (!user) return jsonAnswer({ ok: false, error: 'You are signed out. Please sign in and try again.' }, 401);

    const { scope } = await readJsonBody(req);
    if (scope !== 'data' && scope !== 'account') {
      return jsonAnswer({ ok: false, error: 'Please choose what to delete: your data, or your whole account.' }, 400);
    }
    if (scope === 'account' && isAdmin(user)) {
      return jsonAnswer({ ok: false, error: 'An admin account cannot be deleted here. Ask the app owner to remove it from the dashboard.' }, 400);
    }

    const deadline = Date.now() + TIME_BUDGET_MS;
    const deleted = {};
    let allComplete = true;
    const run = async (entityName, query, isMine) => {
      const result = await deleteOwned(base44, entityName, query, isMine, deadline);
      deleted[entityName] = result.deleted;
      if (!result.complete) allComplete = false;
    };
    const createdByMe = (row) => row.created_by_id === user.id;
    const userIdIsMine = (row) => row.user_id === user.id;

    for (const entityName of OWNED_BY_CREATOR) {
      await run(entityName, { created_by_id: user.id }, createdByMe);
    }
    for (const entityName of OWNED_BY_USER_ID) {
      await run(entityName, { user_id: user.id }, userIdIsMine);
    }
    // Only the person's own custom exercises. Shared library exercises are never touched.
    await run('Exercise', { is_custom: true, created_by_id: user.id }, (row) => row.is_custom === true && row.created_by_id === user.id);
    // The profile goes last, so a run that stops early can be started again from Settings.
    await run('UserProfile', { created_by_id: user.id }, createdByMe);

    if (!allComplete) {
      console.error('[deleteMyAccount] some records could not be deleted');
      return jsonAnswer({ ok: false, error: 'Some of your data could not be deleted yet. Please try again to finish.', deleted }, 500);
    }
    if (scope === 'data') return jsonAnswer({ ok: true, deleted });

    let pushRemoved = false;
    try {
      pushRemoved = await removePushSubscription(user);
    } catch (_error) {
      console.error('[deleteMyAccount] could not reach the push service');
    }

    // Someone who used the app with no sign-up (a phone's own account; see the phoneAccount
    // function): close it so no new session is ever given out for it, and remove the real
    // sign-in they created for it later, if any. That sign-in owns nothing of its own: it is
    // only the way in.
    try {
      const myEmail = String(user.email || '').toLowerCase();
      if (myEmail.endsWith(PHONE_DOMAIN)) {
        const phoneRows = base44.asServiceRole.entities.PhoneAccount;
        const found = await phoneRows.filter({ email: myEmail }, '-created_date', 5);
        for (const row of (Array.isArray(found) ? found : [])) {
          if (!row || !row.id || String(row.email || '').toLowerCase() !== myEmail) continue;
          await phoneRows.update(row.id, { closed: true, closed_at: new Date().toISOString() });
          const linked = String(row.linked_email || '').toLowerCase();
          if (linked && !linked.endsWith(PHONE_DOMAIN)) {
            const signIns = await base44.asServiceRole.entities.User.filter({ email: linked });
            for (const signIn of (Array.isArray(signIns) ? signIns : [])) {
              // Only an account that is marked as this phone account's sign-in, and never an admin.
              if (signIn && signIn.id && signIn.signin_key_for === row.account_key && signIn.role !== 'admin') {
                await base44.asServiceRole.entities.User.delete(signIn.id);
              }
            }
          }
        }
      }
    } catch (_error) {
      console.error('[deleteMyAccount] the phone account could not be closed');
    }

    // A person who removes their own account is removed for good right away.
    let accountRemoved = false;
    try {
      await base44.entities.User.delete(user.id);
      accountRemoved = true;
    } catch (_error) {
      try {
        await base44.asServiceRole.entities.User.delete(user.id);
        accountRemoved = true;
      } catch (_error2) {
        console.error('[deleteMyAccount] the account itself could not be removed');
      }
    }

    if (!accountRemoved) {
      return jsonAnswer({
        ok: false,
        error: 'Your data is deleted, but your account could not be removed. Please try again, or send us a message from the Feedback page.',
        deleted,
        account_removed: false,
        push_removed: pushRemoved,
      }, 500);
    }
    return jsonAnswer({ ok: true, deleted, account_removed: true, push_removed: pushRemoved });
  } catch (_error) {
    console.error('[deleteMyAccount] failed');
    return jsonAnswer({ ok: false, error: 'Something went wrong on our side. Please try again in a moment.' }, 500);
  }
}
