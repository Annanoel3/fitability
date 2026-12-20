// openaiChat (temporary test copy): answers one prompt as a JSON object.
// Who may call: any signed-in user. Limit: 40 calls a day per user (admins skip it).
// Request: { prompt, response_json_schema? }. Answer: the parsed JSON object itself.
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
import { openaiJson } from '../../shared/openai.ts';

const MAX_PROMPT_CHARS = 60000;
const MAX_SCHEMA_CHARS = 20000;
const MAX_OUTPUT_TOKENS = 4000;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await getSignedInUser(base44);
    if (!user) return signedOutAnswer();

    const { prompt, response_json_schema } = await readJsonBody(req);
    if (typeof prompt !== 'string' || !prompt.trim()) return badRequest('prompt is required');
    if (prompt.length > MAX_PROMPT_CHARS) {
      return badRequest('That request is too long. Please shorten it and try again.');
    }

    let schemaText = '';
    if (response_json_schema && typeof response_json_schema === 'object') {
      schemaText = JSON.stringify(response_json_schema);
      if (schemaText.length > MAX_SCHEMA_CHARS) {
        return badRequest('That request is too long. Please shorten it and try again.');
      }
    }

    if (!(await takeDailyAllowance(base44, user, 'openaiChat'))) return limitAnswer();

    const fullPrompt = schemaText
      ? prompt + '\n\nRespond with ONLY a valid JSON object that exactly matches this JSON schema (no markdown, no extra text):\n' + schemaText
      : prompt + '\n\nRespond with ONLY a valid JSON object (no markdown, no extra text).';

    const completion = await openaiJson('/chat/completions', {
      // GPT-6 Sol replaces gpt-4o, which OpenAI shuts down on Jan 14, 2027 (owner's choice, Dec 20, 2026).
      // Reasoning set to none keeps answers as quick as before.
      model: 'gpt-6-sol',
      reasoning_effort: 'none',
      messages: [{ role: 'user', content: fullPrompt }],
      response_format: { type: 'json_object' },
      max_completion_tokens: MAX_OUTPUT_TOKENS,
    }, 150000);

    const choice = completion && completion.choices && completion.choices[0];
    const text = (choice && choice.message && choice.message.content) || '';
    if (!text || (choice && choice.finish_reason === 'length')) {
      console.error('[openaiChat] answer was empty or cut short');
      return jsonAnswer({ error: 'The answer was cut short. Please try again.' }, 502);
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_error) {
      console.error('[openaiChat] answer was not valid JSON');
      return jsonAnswer({ error: 'The answer could not be read. Please try again.' }, 502);
    }
    return jsonAnswer(parsed);
  } catch (error) {
    return failureAnswer('openaiChat', error);
  }
}
