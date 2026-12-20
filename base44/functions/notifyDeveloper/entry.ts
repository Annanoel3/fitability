// notifyDeveloper: saves a feedback message as a Feedback record and mails a copy to the developer
// (the address is set once, in base44/shared/feedback.ts).
// Who may call: any signed-in user. Limit: 10 messages a day per user (admins skip it).
// Request: { message, category?, source?, app_version? }. Answer: { success: true }.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  badRequest,
  cleanText,
  failureAnswer,
  getSignedInUser,
  jsonAnswer,
  limitAnswer,
  readJsonBody,
  signedOutAnswer,
  takeDailyAllowance,
} from '../../shared/guard.ts';
import { FEEDBACK_MAX_LENGTH, recordFeedback } from '../../shared/feedback.ts';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getSignedInUser(base44);
    if (!user) return signedOutAnswer();

    const body = await readJsonBody(req);
    const message = cleanText(body.message, FEEDBACK_MAX_LENGTH);
    if (!message) return badRequest('Please write a message first, then send it again.');

    if (!(await takeDailyAllowance(base44, user, 'notifyDeveloper'))) return limitAnswer();

    const result = await recordFeedback(base44, user, {
      source: body.source === 'coach' ? 'coach' : 'feedback page',
      category: body.category,
      message,
      appVersion: body.app_version,
    });
    if (!result.saved && !result.emailed) {
      return jsonAnswer({ error: 'Your message could not be sent. Please try again in a moment.' }, 500);
    }
    return jsonAnswer({ success: true });
  } catch (error) {
    return failureAnswer('notifyDeveloper', error);
  }
}
