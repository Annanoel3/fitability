// Uploads generated pictures and speech to the app's public storage bucket.
import { secrets } from "base44:runtime";

const BUCKET = "FitAbility exercises";

function storageBase() {
  const url = String(secrets.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  if (!url) {
    const error = new Error("File storage is not set up.");
    error.name = "UpstreamError";
    error.isUpstream = true;
    error.status = 500;
    throw error;
  }
  return url;
}

// Start of every public file address this app creates. Used to tell our own files from others.
export function publicFilePrefix() {
  return storageBase() + "/storage/v1/object/public/" + encodeURIComponent(BUCKET) + "/";
}

// Stores the bytes under a random name and returns the permanent public address.
export async function uploadPublicFile(bytes, contentType, extension) {
  const base = storageBase();
  const key = secrets.get("SUPABASE_SERVICE_ROLE_KEY");
  const filename = crypto.randomUUID() + "." + extension;
  const response = await fetch(base + "/storage/v1/object/" + encodeURIComponent(BUCKET) + "/" + filename, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      apikey: key,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body: bytes,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch (_e) { /* nothing to clean up */ }
    const error = new Error("File storage answered with status " + response.status + ".");
    error.name = "UpstreamError";
    error.isUpstream = true;
    error.status = response.status;
    throw error;
  }
  try { await response.body?.cancel(); } catch (_e) { /* nothing to clean up */ }
  return publicFilePrefix() + filename;
}
