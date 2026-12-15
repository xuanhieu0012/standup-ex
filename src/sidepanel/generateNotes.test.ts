import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import type { StandupNotes } from '@/shared/notes';
import { buildUserMessage, generateNotes, NOTES_MODEL, NotesError } from './generateNotes';

const NOTES: StandupNotes = {
  members: [{ name: 'Ana', yesterday: ['Login'], today: ['Billing'], blockers: [] }],
  other_notes: [],
};

const input = {
  apiKey: ' sk-ant-test ',
  segments: [
    { id: '1', speaker: 'You', text: 'I fixed login', startedAt: Date.UTC(2026, 11, 15, 9, 0, 5) },
    { id: '2', speaker: 'Ana', text: 'Billing today', startedAt: Date.UTC(2026, 11, 15, 9, 1, 0) },
  ],
  startedAt: Date.UTC(2026, 11, 15, 9, 0, 0),
  meetingCode: 'abc-defg-hij',
  userName: 'Sam',
};

function fakeClient(parse: (params: unknown) => Promise<unknown>) {
  const fake: unknown = { beta: { messages: { parse } } };
  return vi.fn((_apiKey: string): Anthropic => fake as Anthropic);
}

describe('buildUserMessage', () => {
  it('replaces "You" with the user name and adds date and meeting', () => {
    expect(buildUserMessage(input)).toBe(
      [
        'Standup on 2026-12-15 (Google Meet abc-defg-hij).',
        '',
        '<transcript>',
        '[00:05] Sam: I fixed login',
        '[01:00] Ana: Billing today',
        '</transcript>',
      ].join('\n'),
    );
  });

  it('keeps "You" when no name is set', () => {
    expect(buildUserMessage({ ...input, userName: ' ' })).toContain('] You: I fixed login');
  });
});

describe('generateNotes', () => {
  it('sends a structured-output request and returns the parsed notes', async () => {
    const parse = vi.fn().mockResolvedValue({ stop_reason: 'end_turn', parsed_output: NOTES });
    const create = fakeClient(parse);

    await expect(generateNotes(input, create)).resolves.toEqual(NOTES);

    expect(create).toHaveBeenCalledWith('sk-ant-test');
    const params = parse.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(params).toMatchObject({
      model: NOTES_MODEL,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
    });
    expect(params.output_config).toHaveProperty('format');
  });

  it('requires an API key and a transcript before calling the API', async () => {
    const parse = vi.fn();
    await expect(generateNotes({ ...input, apiKey: '' }, fakeClient(parse))).rejects.toThrow(/API key/);
    await expect(generateNotes({ ...input, segments: [] }, fakeClient(parse))).rejects.toThrow(/empty/);
    expect(parse).not.toHaveBeenCalled();
  });

  it.each([
    [{ stop_reason: 'refusal', parsed_output: null }, /declined/],
    [{ stop_reason: 'max_tokens', parsed_output: null }, /cut off/],
    [{ stop_reason: 'end_turn', parsed_output: null }, /unexpected format/],
  ])('reports %j', async (response, message) => {
    const parse = vi.fn().mockResolvedValue(response);
    await expect(generateNotes(input, fakeClient(parse))).rejects.toThrow(message);
  });

  it('turns an authentication error into a settings hint', async () => {
    const parse = vi
      .fn()
      .mockRejectedValue(new Anthropic.AuthenticationError(401, undefined, 'invalid x-api-key', new Headers()));
    const error = await generateNotes(input, fakeClient(parse)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotesError);
    expect((error as Error).message).toMatch(/rejected/);
  });
});
