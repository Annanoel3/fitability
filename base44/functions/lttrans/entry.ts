// transcribeAudio (temporary test copy, delete after testing): turns a short voice recording into text.
// Who may call: any signed-in user. Limit: 120 calls a day per user (admins skip it).
// Request: { audio_base64, filename?, mimeType? } (audio up to 10 MB). Answer: { text }.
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
import { openaiForm } from '../../shared/openai.ts';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
// Base64 uses 4 characters for every 3 bytes.
const MAX_BASE64_CHARS = Math.ceil(MAX_AUDIO_BYTES / 3) * 4;

function audioType(mimeType) {
  const mt = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
  if (mt.includes('webm')) return { type: 'audio/webm', extension: 'webm' };
  if (mt.includes('wav')) return { type: 'audio/wav', extension: 'wav' };
  if (mt.includes('mp3') || mt.includes('mpeg')) return { type: 'audio/mpeg', extension: 'mp3' };
  return { type: 'audio/mp4', extension: 'm4a' };
}

function safeFilename(filename, extension) {
  const name = typeof filename === 'string' ? filename.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 60) : '';
  return /\.[A-Za-z0-9]{2,5}$/.test(name) ? name : 'audio.' + extension;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getSignedInUser(base44);
    if (!user) return signedOutAnswer();

    const { audio_base64, filename, mimeType } = await readJsonBody(req);
    if (typeof audio_base64 !== 'string' || !audio_base64) return badRequest('Missing audio_base64');
    if (audio_base64.length > MAX_BASE64_CHARS) {
      return jsonAnswer({ error: 'That recording is too long. Please record a shorter one (up to 10 MB) and try again.' }, 413);
    }

    let bytes;
    try {
      const binary = atob(audio_base64);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    } catch (_error) {
      return badRequest('The recording could not be read. Please record it again.');
    }
    if (bytes.length === 0) return badRequest('The recording was empty. Please record it again.');
    if (bytes.length > MAX_AUDIO_BYTES) {
      return jsonAnswer({ error: 'That recording is too long. Please record a shorter one (up to 10 MB) and try again.' }, 413);
    }

    if (!(await takeDailyAllowance(base44, user, 'transcribeAudio'))) return limitAnswer();

    const { type, extension } = audioType(mimeType);
    const form = new FormData();
    form.append('file', new File([bytes], safeFilename(filename, extension), { type }));
    // GPT Transcribe replaces whisper-1, which OpenAI shuts down on Feb 26, 2027 (owner's choice, Dec 20, 2026).
    form.append('model', 'gpt-transcribe');
    const result = await openaiForm('/audio/transcriptions', form, 90000);
    return jsonAnswer({ text: (result && typeof result.text === 'string') ? result.text : '' });
  } catch (error) {
    return failureAnswer('transcribeAudio', error);
  }
}
