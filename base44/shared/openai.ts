// Small OpenAI helper shared by the AI functions. Every call has a timeout, and
// errors never carry the outside service's own text (it can echo part of a key).
import { secrets } from "base44:runtime";

const OPENAI_API = "https://api.openai.com/v1";

function upstreamError(message, status) {
  const error = new Error(message);
  error.name = "UpstreamError";
  error.isUpstream = true;
  error.status = status;
  return error;
}

function apiKey() {
  const key = secrets.get("OPENAI_API_KEY");
  if (!key) throw upstreamError("The AI service is not set up.", 500);
  return key;
}

async function send(path, init, timeoutMs) {
  const response = await fetch(OPENAI_API + path, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: "Bearer " + apiKey() },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch (_e) { /* nothing to clean up */ }
    throw upstreamError("The AI service answered with status " + response.status + ".", response.status);
  }
  return response;
}

// POST a JSON body, get parsed JSON back.
export async function openaiJson(path, body, timeoutMs) {
  const response = await send(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, timeoutMs);
  return await response.json();
}

// POST a JSON body, get raw bytes back (speech audio).
export async function openaiBytes(path, body, timeoutMs) {
  const response = await send(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, timeoutMs);
  return new Uint8Array(await response.arrayBuffer());
}

// POST a multipart form (audio upload), get parsed JSON back.
export async function openaiForm(path, form, timeoutMs) {
  const response = await send(path, { method: "POST", body: form }, timeoutMs);
  return await response.json();
}
