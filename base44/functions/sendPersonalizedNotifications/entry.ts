// sendPersonalizedNotifications: sends each person at most one gentle push notification a day,
// during the day in their own time zone. Run twice a day by the workflow
// "Send Personalized Notifications Daily".
// Who may call: admins only (the workflow runs as an admin). No daily limit: it makes no AI calls.
// Request: nothing. Answer: { success, version, checked, sent, not_delivered }.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { failureAnswer, getSignedInUser, isAdmin, jsonAnswer, signedOutAnswer } from '../../shared/guard.ts';
import { chooseNotification } from './schedule.ts';

const PAGE_SIZE = 200;
const TIME_BUDGET_MS = 4 * 60 * 1000;

// The same id the app registers with OneSignal when someone signs in.
function externalIdFor(userId, email) {
  if (typeof email === 'string' && email.includes('@')) return email;
  return `${userId}@fitability.app`;
}

async function inBatches(items, size, work) {
  const results = [];
  for (let i = 0; i < items.length; i += size) {
    const settled = await Promise.allSettled(items.slice(i, i + size).map(work));
    results.push(...settled);
  }
  return results;
}

async function loadEmails(base44, userIds) {
  const emails = Object.fromEntries([]);
  const ids = [...new Set(userIds)].map((id) => String(id));
  if (ids.length === 0) return emails;
  try {
    const found = await base44.asServiceRole.entities.User.filter({ id: { $in: ids } }, '-created_date', ids.length);
    for (const user of Array.isArray(found) ? found : []) {
      if (user && user.id && ids.includes(user.id)) emails[user.id] = user.email;
    }
  } catch (_error) {
    // Fall through to one lookup per person.
  }
  const missing = ids.filter((id) => !Object.hasOwn(emails, id));
  await inBatches(missing, 6, async (id) => {
    const user = await base44.asServiceRole.entities.User.get(id);
    if (user && user.id === id) emails[id] = user.email;
  });
  return emails;
}

// True when OneSignal accepted the notification for at least one device.
async function sendPush(appId, apiKey, externalId, message, kind) {
  const response = await fetch('https://onesignal.com/api/v1/notifications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: `Basic ${apiKey}`,
    },
    body: JSON.stringify({
      app_id: appId,
      include_external_ids: [externalId],
      headings: { en: 'FitAbility' },
      contents: { en: message },
      data: { notification_type: kind },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch (_e) { /* nothing to clean up */ }
    console.error(`[sendPersonalizedNotifications] push service answered with status ${response.status}`);
    return false;
  }
  const result = await response.json().catch(() => ({}));
  return !!(result && result.id);
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getSignedInUser(base44);
    if (!user) return signedOutAnswer();
    if (!isAdmin(user)) return jsonAnswer({ error: 'Only an admin can run this.' }, 403);

    const appId = secrets.get('ONESIGNAL_APP_ID');
    const apiKey = secrets.get('ONESIGNAL_REST_API_KEY');
    if (!appId || !apiKey) return jsonAnswer({ error: 'Notifications are not set up.' }, 500);

    const started = Date.now();
    const now = new Date();
    const sent = { coach: 0, gentle_1: 0, gentle_2: 0, gentle_3: 0 };
    let checked = 0;
    let notDelivered = 0;
    let finished = false;

    for (let skip = 0; Date.now() - started < TIME_BUDGET_MS; skip += PAGE_SIZE) {
      const page = await base44.asServiceRole.entities.UserProfile.list('-created_date', PAGE_SIZE, skip);
      const profiles = Array.isArray(page) ? page : [];
      if (profiles.length === 0) { finished = true; break; }
      checked += profiles.length;

      const due = [];
      for (const profile of profiles) {
        if (!profile || !profile.id || !profile.created_by_id) continue;
        const pick = chooseNotification(profile, now);
        if (pick) due.push({ profile, pick });
      }

      if (due.length > 0) {
        const emails = await loadEmails(base44, due.map((item) => item.profile.created_by_id));
        const outcomes = await inBatches(due, 6, async ({ profile, pick }) => {
          const externalId = externalIdFor(profile.created_by_id, emails[profile.created_by_id]);
          const delivered = await sendPush(appId, apiKey, externalId, pick.message, pick.kind);
          if (!delivered) return null;
          await base44.asServiceRole.entities.UserProfile.update(profile.id, { [pick.field]: now.toISOString() });
          return pick.kind;
        });
        for (const outcome of outcomes) {
          if (outcome.status === 'fulfilled' && outcome.value) sent[outcome.value]++;
          else notDelivered++;
        }
      }

      if (profiles.length < PAGE_SIZE) { finished = true; break; }
    }

    const totalSent = sent.coach + sent.gentle_1 + sent.gentle_2 + sent.gentle_3;
    // Counts only: no names, addresses or message text in the logs.
    console.log(`[sendPersonalizedNotifications] profiles checked: ${checked}, sent: ${totalSent}, not delivered: ${notDelivered}, finished: ${finished}`);
    return jsonAnswer({ success: true, version: 2, finished, checked, sent, not_delivered: notDelivered });
  } catch (error) {
    return failureAnswer('sendPersonalizedNotifications', error);
  }
}
