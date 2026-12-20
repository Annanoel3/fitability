// Decides whether one person gets a notification right now, and which one.
// Pure logic, no network: easy to test.
//
// Rules:
// - Only during the day in the person's own time zone (8 AM to 8 PM), and at most one
//   notification per local day. The job runs twice a day (03:00 and 15:00 UTC) so that one of
//   the two runs falls in the daytime everywhere in the world, without paying for hourly runs.
// - Nothing for people who have not opened the app for more than 21 days.
// - The wording never says how long someone has been away, never praises or blames,
//   and never mentions health, conditions or pain (it shows on the lock screen).
// - Ability answers are never read here at all.

const DEFAULT_TIME_ZONE = "America/Chicago";
const DAY_STARTS_HOUR = 8;
const DAY_ENDS_HOUR = 20;
const QUIET_AFTER_DAYS = 21;

export const NOTIFICATION_FIELDS = [
  "last_inactivity_notification_3d",
  "last_inactivity_notification_5d",
  "last_inactivity_notification_weekly",
  "last_coach_reminder_notification",
];

// Local calendar day (YYYY-MM-DD) and hour (0-23) for a moment in a time zone. Null if the zone is not valid.
export function localParts(date, timeZone) {
  try {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const get = (type) => (parts.find((part) => part.type === type) || {}).value;
    const day = `${get("year")}-${get("month")}-${get("day")}`;
    const hour = Number(get("hour")) % 24;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(hour)) return null;
    return { day, hour };
  } catch (_error) {
    return null;
  }
}

// Whole days from dayA to dayB, both YYYY-MM-DD.
export function daysBetween(dayA, dayB) {
  const a = Date.parse(dayA + "T00:00:00Z");
  const b = Date.parse(dayB + "T00:00:00Z");
  return Math.round((b - a) / 86400000);
}

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function greeting(profile) {
  const name = String(profile.display_name || "")
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001F\u007F<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 30);
  return name ? `Hi ${name}.` : "Hi there.";
}

const MESSAGES = {
  coach: "Your coach is here whenever you want to talk about how your workouts feel.",
  gentle_1: "You can get a workout made for you any time you feel like moving.",
  gentle_2: "Short sessions are fine too. Your workouts are here when you want them.",
  gentle_3: "Your FitAbility workouts are here whenever you want them. There is no rush.",
};

// Returns null (send nothing) or { kind, field, message }.
export function chooseNotification(profile, now) {
  if (!profile || profile.onboarding_completed !== true) return null;

  const timeZone = typeof profile.timezone === "string" && profile.timezone ? profile.timezone : DEFAULT_TIME_ZONE;
  const local = localParts(now, timeZone);
  if (!local || local.hour < DAY_STARTS_HOUR || local.hour > DAY_ENDS_HOUR) return null;

  const lastActive = toDate(profile.last_activity_date) || toDate(profile.created_date);
  if (!lastActive) return null;
  const lastActiveLocal = localParts(lastActive, timeZone);
  if (!lastActiveLocal) return null;
  const quietDays = Math.max(0, daysBetween(lastActiveLocal.day, local.day));
  if (quietDays > QUIET_AFTER_DAYS) return null;

  // At most one notification per local day, whichever kind it was.
  const sentDates = {};
  for (const field of NOTIFICATION_FIELDS) {
    const sent = toDate(profile[field]);
    sentDates[field] = sent;
    if (sent) {
      const sentLocal = localParts(sent, timeZone);
      if (sentLocal && sentLocal.day === local.day) return null;
    }
  }

  const daysSince = (field) => {
    const sent = sentDates[field];
    if (!sent) return Infinity;
    const sentLocal = localParts(sent, timeZone);
    return sentLocal ? daysBetween(sentLocal.day, local.day) : Infinity;
  };
  const sentSinceLastActive = (field) => !!sentDates[field] && sentDates[field].getTime() > lastActive.getTime();

  let kind = null;
  let field = null;
  if (quietDays <= 2) {
    if (daysSince("last_coach_reminder_notification") >= 7) {
      kind = "coach";
      field = "last_coach_reminder_notification";
    }
  } else if (quietDays <= 4) {
    if (!sentSinceLastActive("last_inactivity_notification_3d")) {
      kind = "gentle_1";
      field = "last_inactivity_notification_3d";
    }
  } else if (quietDays <= 9) {
    if (!sentSinceLastActive("last_inactivity_notification_5d")) {
      kind = "gentle_2";
      field = "last_inactivity_notification_5d";
    }
  } else if (!sentSinceLastActive("last_inactivity_notification_weekly") || daysSince("last_inactivity_notification_weekly") >= 7) {
    kind = "gentle_3";
    field = "last_inactivity_notification_weekly";
  }
  if (!kind) return null;

  return { kind, field, message: `${greeting(profile)} ${MESSAGES[kind]}` };
}
