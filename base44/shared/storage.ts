// Uploads generated pictures and speech to the app's public storage bucket.
import { secrets } from "base44:runtime";

const BUCKET = "FitAbility exercises";

function storageBase() {
  const url = String(secrets.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  if (!url) {
    throw Object.assign(new Error("File storage is not set up."), { name: "UpstreamError", isUpstream: true, status: 500 });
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
    throw Object.assign(new Error("File storage answered with status " + response.status + "."), {
      name: "UpstreamError",
      isUpstream: true,
      status: response.status,
    });
  }
  try { await response.body?.cancel(); } catch (_e) { /* nothing to clean up */ }
  return publicFilePrefix() + filename;
}
