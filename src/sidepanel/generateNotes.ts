import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { StandupNotesSchema, type StandupNotes } from '@/shared/notes';
import { formatTranscript, type TranscriptSegment } from '@/shared/transcript';

export const NOTES_MODEL = 'claude-opus-5-5';

/** Meet's caption label for the person running the extension (English UI). */
const SELF_LABEL = 'You';

export const SYSTEM_PROMPT = `You turn daily standup meeting transcripts into concise notes for the team.

The transcript comes from Google Meet's automatic live captions, so expect speech-recognition errors, missing punctuation and broken-up sentences. Read for the intended meaning, conservatively.

For each person who gave a standup update, extract:
- yesterday: what they worked on or finished since the last standup
- today: what they plan to work on next
- blockers: anything blocking them or help they asked for

Rules:
- Only include what was actually said. Never invent or embellish tasks. If a part of an update was not mentioned, leave that list empty.
- Write each item as a short, clear phrase without filler. Keep ticket numbers, product names and technical terms as spoken, fixing obvious caption misspellings only when you are confident.
- Attribute updates by the speaker label. If someone gives an update on behalf of an absent colleague, file it under the colleague and say it was reported by the speaker.
- People who only asked questions or commented on others' updates get no entry of their own. Put decisions, announcements and agreed follow-ups in other_notes.
- Use names as they appear in the speaker labels (fix capitalisation). List members in the order they first gave their update.`;

/**
 * Builds the user message: the transcript with Meet's "You" label replaced by
 * the user's name when they gave one.
 */
export function buildUserMessage(input: {
  segments: readonly TranscriptSegment[];
  startedAt: number;
  meetingCode: string;
  userName: string;
}): string {
  const name = input.userName.trim();
  const segments =
    name === ''
      ? input.segments
      : input.segments.map((s) =>
          s.speaker === SELF_LABEL ? { ...s, speaker: name } : s,
        );
  const date = new Date(input.startedAt).toISOString().slice(0, 10);
  return [
    `Standup on ${date} (Google Meet ${input.meetingCode}).`,
    '',
    '<transcript>',
    formatTranscript(segments, input.startedAt),
    '</transcript>',
  ].join('\n');
}

/** An error whose message can be shown to the user as-is. */
export class NotesError extends Error {}

function describeApiError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) {
    return 'Your Claude API key was rejected. Check it in Settings.';
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return 'Your Claude API key is not allowed to use this model.';
  }
  if (error instanceof Anthropic.RateLimitError) {
    return 'The Claude API is rate-limiting this key. Try again in a minute.';
  }
  if (error instanceof Anthropic.BadRequestError) {
    return `The Claude API rejected the request: ${error.message}`;
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return 'Could not reach the Claude API. Check your connection.';
  }
  if (error instanceof Anthropic.APIError) {
    return `The Claude API returned an error (${String(error.status)}). Try again.`;
  }
  return error instanceof Error ? error.message : String(error);
}

export interface GenerateNotesInput {
  apiKey: string;
  segments: readonly TranscriptSegment[];
  startedAt: number;
  meetingCode: string;
  userName: string;
}

/**
 * Asks Claude for per-member Yesterday/Today/Blockers notes. Uses structured
 * output, so the reply is validated against StandupNotesSchema.
 */
export async function generateNotes(
  input: GenerateNotesInput,
  createClient: (apiKey: string) => Anthropic = (apiKey) =>
    // The key is the user's own, entered by them and kept on their device;
    // the request goes straight from their browser to the Claude API.
    new Anthropic({ apiKey, dangerouslyAllowBrowser: true }),
): Promise<StandupNotes> {
  if (input.apiKey.trim() === '') {
    throw new NotesError('Add your Claude API key in Settings first.');
  }
  if (!input.segments.some((s) => s.text.trim() !== '')) {
    throw new NotesError('The transcript is empty.');
  }

  const client = createClient(input.apiKey.trim());
  let response;
  try {
    response = await client.beta.messages.parse({
      model: NOTES_MODEL,
      max_tokens: 16000,
      // If the model declines, the API retries on a fallback model itself.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'medium',
        format: betaZodOutputFormat(StandupNotesSchema),
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildUserMessage(input) }],
    });
  } catch (error: unknown) {
    throw new NotesError(describeApiError(error));
  }

  if (response.stop_reason === 'refusal') {
    throw new NotesError('Claude declined to summarise this transcript.');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new NotesError('The notes were cut off. Try a shorter transcript.');
  }
  if (!response.parsed_output) {
    throw new NotesError('Claude returned notes in an unexpected format. Try again.');
  }
  return response.parsed_output;
}
