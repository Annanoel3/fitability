// Small OpenAI helper shared by the AI functions. Every call has a timeout, and
// errors never carry the outside service's own text (it can echo part of a key).
import { secrets } from "base44:runtime";

const OPENAI_API = "https://api.openai.com/v1";

function upstreamError(message, status) {
  return Object.assign(new Error(message), { name: "UpstreamError", isUpstream: true, status });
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
    // Log only the short machine codes of the refusal (for example "model_not_found"), never its
    // message text, so the cause can be found without any key or user text reaching the logs.
    let reason = "";
    try {
      const failure = await response.json();
      const detail = (failure && failure.error) || {};
      reason = [detail.type, detail.code, detail.param]
        .map((part) => String(part || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60))
        .filter(Boolean)
        .join(" / ");
    } catch (_e) {
      try { await response.body?.cancel(); } catch (_e2) { /* nothing to clean up */ }
    }
    console.error("[openai] " + path + " refused with status " + response.status + (reason ? " (" + reason + ")" : ""));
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
