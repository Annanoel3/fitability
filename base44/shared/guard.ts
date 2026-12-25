// Shared sign-in check, daily limits and safe error answers for every backend function.
// Imported as "../../shared/guard.ts". Never import this from src/.

export const LIMIT_MESSAGE = "You have reached today's limit for this feature. It resets tomorrow.";

// Calls (or pictures) one person may use per UTC day. Admins skip the limits.
export const DAILY_LIMITS = {
  openaiChat: 40,
  coachChat: 60,
  // The setup conversation: one call per message the person sends while setting up.
  setupChat: 150,
  openaiTTS: 400,
  // Voice commands send one short clip every few seconds while listening, so a voice-led
  // workout can use several hundred. 1500 is about an hour of listening a day.
  transcribeAudio: 1500,
  openaiImage: 12,
  notifyDeveloper: 10,
  // Reading a therapist's exercise sheet (text and up to 3 photos per call).
  ptPlan: 10,
};

export function jsonAnswer(body, status = 200) {
  return Response.json(body, { status });
}

export function signedOutAnswer() {
  return jsonAnswer({ error: "You are signed out. Please sign in and try again." }, 401);
}

export function limitAnswer() {
  return jsonAnswer({ error: LIMIT_MESSAGE }, 429);
}

export function badRequest(message) {
  return jsonAnswer({ error: message }, 400);
}

function statusOf(error) {
  if (!error) return 0;
  return Number(error.status || (error.response && error.response.status) || 0);
}

function isSignedOutError(error) {
  const status = statusOf(error);
  if (status === 401 || status === 403) return true;
  const text = String((error && error.message) || "").toLowerCase();
  return text.includes("authentication required") || text.includes("unauthorized") || text.includes("not authenticated");
}

// The signed-in user, or null when the caller is signed out.
// `auth.me()` rejects with a 401 error when signed out, so that one case becomes null.
export async function getSignedInUser(base44) {
  const user = await base44.auth.me().catch((error) => (isSignedOutError(error) ? null : Promise.reject(error)));
  if (!user || !user.id) return null;
  return user;
}

export function isAdmin(user) {
  return !!user && user.role === "admin";
}

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

// Checks today's count for this person and feature, and adds `amount` to it when there is room.
// Returns true when the call may go ahead. Uses the service role: AiUsage is closed to the browser.
export async function takeDailyAllowance(base44, user, kind, amount = 1) {
  if (isAdmin(user)) return true;
  const limit = DAILY_LIMITS[kind];
  if (!limit) return false;
  const day = utcDay();
  const usage = base44.asServiceRole.entities.AiUsage;
  const found = await usage.filter({ user_id: user.id, day, kind }, "-created_date", 20);
  const rows = Array.isArray(found) ? found : [];
  const used = rows.reduce((sum, row) => sum + (Number(row.count) || 0), 0);
  if (used + amount > limit) return false;
  if (rows.length > 0) {
    await usage.update(rows[0].id, { count: (Number(rows[0].count) || 0) + amount });
  } else {
    await usage.create({ user_id: user.id, day, kind, count: amount });
  }
  return true;
}

// Reads the JSON body. A missing or broken body becomes an empty object.
export async function readJsonBody(req) {
  const body = await req.json().catch(() => ({}));
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}

// Removes control characters and HTML tags, trims, and cuts to `max` characters.
export function cleanText(value, max) {
  let text = typeof value === "string" ? value : "";
  text = text.replace(/\r\n?/g, "\n");
  // deno-lint-ignore no-control-regex
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  text = text.replace(/<[^>]{0,200}>/g, " ");
  text = text.replace(/[<>]/g, "");
  text = text.replace(/\n{4,}/g, "\n\n\n").trim();
  if (text.length > max) text = text.slice(0, max);
  return text;
}

// One-line version of cleanText, for names and other short values.
export function cleanLine(value, max) {
  return cleanText(value, max * 2).replace(/\s+/g, " ").trim().slice(0, max);
}

// Turns a thrown error into a plain answer. Logs only the function name, the kind of
// error and a status code: never the error text of an outside service, which can echo keys.
export function failureAnswer(functionName, error) {
  const name = String((error && error.name) || "Error");
  const status = statusOf(error);
  if (name === "TimeoutError" || name === "AbortError") {
    console.error(`[${functionName}] timed out`);
    return jsonAnswer({ error: "That took too long. Please try again in a moment." }, 504);
  }
  if (error && error.isUpstream) {
    console.error(`[${functionName}] outside service failed (status ${status || "unknown"})`);
    if (status === 429) {
      return jsonAnswer({ error: "The service is busy right now. Please try again in a minute." }, 503);
    }
    return jsonAnswer({ error: "Something went wrong on our side. Please try again in a moment." }, 502);
  }
  console.error(`[${functionName}] failed: ${name}${status ? " (status " + status + ")" : ""}`);
  return jsonAnswer({ error: "Something went wrong on our side. Please try again in a moment." }, 500);
}
