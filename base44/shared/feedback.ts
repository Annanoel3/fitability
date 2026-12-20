// Saves feedback as a Feedback record (so nothing is lost if mail fails) and mails a copy
// to the developer. Used by notifyDeveloper and by the coach.
import { cleanLine, cleanText, utcDay } from "./guard.ts";

export const DEVELOPER_EMAIL = "mediocreatbestdev@outlook.com";
export const FEEDBACK_MAX_LENGTH = 5000;

const CATEGORY_LABELS = {
  out_of_scope: "Request for something the app can't do yet",
  feedback: "Feedback",
};

// Returns { saved, emailed }. Never throws: the caller decides what to tell the person.
export async function recordFeedback(base44, user, input) {
  const source = input.source === "coach" ? "coach" : "feedback page";
  const category = input.category === "out_of_scope" ? "out_of_scope" : "feedback";
  const message = cleanText(input.message, FEEDBACK_MAX_LENGTH);
  const appVersion = cleanLine(input.appVersion, 40) || "unknown";
  const result = { saved: false, emailed: false };
  if (!message) return result;

  try {
    await base44.asServiceRole.entities.Feedback.create({
      user_id: user.id,
      source,
      message,
      app_version: appVersion,
      created_day: utcDay(),
    });
    result.saved = true;
  } catch (_error) {
    console.error("[feedback] could not save the Feedback record");
  }

  try {
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: DEVELOPER_EMAIL,
      subject: "FitAbility: " + CATEGORY_LABELS[category] + " (" + source + ")",
      body:
        "Someone sent a message through FitAbility.\n\n" +
        "Where: " + source + "\n" +
        "Kind: " + CATEGORY_LABELS[category] + "\n" +
        "User id: " + user.id + "\n" +
        "App version: " + appVersion + "\n\n" +
        "Message:\n" + message + "\n\n" +
        "A copy is saved in the Feedback table.",
    });
    result.emailed = true;
  } catch (_error) {
    console.error("[feedback] could not send the mail copy");
  }

  return result;
}
