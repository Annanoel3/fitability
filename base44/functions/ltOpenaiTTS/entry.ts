// TEMPORARY TEST COPY of openaiTTS (launch check, Dec 20, 2026). Safe to delete.
// openaiTTS: turns text into spoken audio and returns the address of the audio file.
// Who may call: any signed-in user. Limit: 400 calls a day per user (admins skip it).
// Request: { text, voice? }. Answer: { url } (plus truncated: true when the text was cut).
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  badRequest,
  failureAnswer,
  getSignedInUser,
  jsonAnswer,
  limitAnswer,
  readJsonBody,
  signedOutAnswer,
  takeDailyAllowance,
} from '../../shared/guard.ts';
import { openaiBytes } from '../../shared/openai.ts';
import { uploadPublicFile } from '../../shared/storage.ts';

const MAX_TEXT_CHARS = 1500;
const VOICES = ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'];

// Cuts long text at the end of the last full sentence that fits, so speech never stops mid-word.
function capText(text) {
  if (text.length <= MAX_TEXT_CHARS) return { text, truncated: false };
  const head = text.slice(0, MAX_TEXT_CHARS);
  const lastStop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '), head.lastIndexOf('\n'));
  const cut = lastStop > MAX_TEXT_CHARS / 2 ? head.slice(0, lastStop + 1) : head.slice(0, head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : MAX_TEXT_CHARS);
  return { text: cut.trim(), truncated: true };
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getSignedInUser(base44);
    if (!user) return signedOutAnswer();

    const body = await readJsonBody(req);
    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText) return badRequest('Missing text');
    const voice = VOICES.includes(body.voice) ? body.voice : 'nova';
    const { text, truncated } = capText(rawText);

    if (!(await takeDailyAllowance(base44, user, 'openaiTTS'))) return limitAnswer();

    const audio = await openaiBytes('/audio/speech', { model: 'tts-1', voice, input: text }, 60000);
    const url = await uploadPublicFile(audio, 'audio/mpeg', 'mp3');
    return jsonAnswer(truncated ? { url, truncated: true } : { url });
  } catch (error) {
    return failureAnswer('openaiTTS', error);
  }
}
