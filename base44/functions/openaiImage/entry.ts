// openaiImage: returns a picture that shows how to do one exercise.
// Who may call: any signed-in user. Limit: 12 new pictures a day per user (admins skip it).
// A picture that already exists for the same exercise name is returned without making a new one.
// Request: { prompt, exercise_name?, position? }. The exercise name is read from `exercise_name`,
// or from the first text in double quotes inside `prompt`. Answer: { url }.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  badRequest,
  cleanLine,
  failureAnswer,
  getSignedInUser,
  jsonAnswer,
  limitAnswer,
  readJsonBody,
  signedOutAnswer,
  takeDailyAllowance,
} from '../../shared/guard.ts';
import { openaiJson } from '../../shared/openai.ts';
import { publicFilePrefix, uploadPublicFile } from '../../shared/storage.ts';

const MAX_PROMPT_CHARS = 2000;

function exerciseNameFrom(body) {
  if (typeof body.exercise_name === 'string' && body.exercise_name.trim()) return body.exercise_name;
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  const afterPerforming = prompt.match(/performing\s+"([^"\n]{1,200})"/i);
  if (afterPerforming) return afterPerforming[1];
  const anyQuoted = prompt.match(/"([^"\n]{1,200})"/);
  return anyQuoted ? anyQuoted[1] : '';
}

function positionFrom(body) {
  if (typeof body.position === 'string' && body.position.trim()) return body.position;
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  const found = prompt.match(/Position:\s*([^.\n]{1,40})/i);
  return found ? found[1] : '';
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getSignedInUser(base44);
    if (!user) return signedOutAnswer();

    const body = await readJsonBody(req);
    if (typeof body.prompt !== 'string' || !body.prompt.trim()) return badRequest('Missing prompt');
    if (body.prompt.length > MAX_PROMPT_CHARS) return badRequest('That request is too long. Please shorten it and try again.');

    // The picture is always drawn from the exercise name and position only, so one person's
    // wording can never change the picture everyone else sees for that exercise.
    const name = cleanLine(exerciseNameFrom(body), 120).replace(/"/g, '');
    if (!name) return badRequest('The exercise name is missing, so a picture cannot be made.');
    const position = cleanLine(positionFrom(body), 40).replace(/"/g, '') || 'standing';
    const key = name.toLowerCase().trim();

    // 1. Use a picture that already exists for this exercise name.
    const images = base44.asServiceRole.entities.ExerciseImage;
    const ownFiles = publicFilePrefix();
    const found = await images.filter({ exercise_name_key: key }, '-created_date', 10);
    const existing = (Array.isArray(found) ? found : []).find(
      (row) => typeof row.image_url === 'string' && row.image_url.startsWith(ownFiles),
    );
    if (existing) return jsonAnswer({ url: existing.image_url, cached: true });

    // 2. Otherwise make one, within today's limit.
    if (!(await takeDailyAllowance(base44, user, 'openaiImage'))) return limitAnswer();

    const result = await openaiJson('/images/generations', {
      model: 'dall-e-3',
      prompt: `Clean instructional fitness illustration showing a person performing "${name}". Position: ${position}. Simple, clear diagram style, white background, no text.`,
      n: 1,
      size: '1024x1024',
      response_format: 'b64_json',
    }, 120000);
    const b64 = result && result.data && result.data[0] && result.data[0].b64_json;
    if (!b64) return jsonAnswer({ error: 'The picture could not be made. Please try again in a moment.' }, 502);

    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const url = await uploadPublicFile(bytes, 'image/png', 'png');

    // 3. Save it for everyone, so the next person gets it without a new picture being made.
    try {
      await images.create({ exercise_name_key: key, image_url: url });
    } catch (_error) {
      console.error('[openaiImage] could not save the ExerciseImage record');
    }
    return jsonAnswer({ url, cached: false });
  } catch (error) {
    return failureAnswer('openaiImage', error);
  }
}
