import { describe, expect, it } from 'vitest';
import { buildRewritePrompt, notesToMarkdown, REWRITE_INSTRUCTIONS } from './notes';

const NOTES = {
  members: [
    { name: 'Ana', yesterday: ['Login page'], today: [], blockers: [], unsorted: [] },
    { name: 'Ben', yesterday: [], today: ['Billing'], blockers: ['Needs DB access'], unsorted: ['Flaky tests'] },
  ],
};

describe('notesToMarkdown', () => {
  it('renders members, omits empty blockers, includes unsorted', () => {
    expect(notesToMarkdown(NOTES, 'Standup 2026-12-15')).toBe(
      [
        '# Standup 2026-12-15',
        '## Ana',
        '**Yesterday**\n- Login page',
        '**Today**\n- (nothing mentioned)',
        '## Ben',
        '**Yesterday**\n- (nothing mentioned)',
        '**Today**\n- Billing',
        '**Blockers**\n- Needs DB access',
        '**Unsorted**\n- Flaky tests',
      ].join('\n\n'),
    );
  });
});

describe('buildRewritePrompt', () => {
  it('puts instructions, notes and transcript in that order', () => {
    const prompt = buildRewritePrompt(NOTES, 'Standup', '[00:01] Ana: hi');
    expect(prompt.startsWith(REWRITE_INSTRUCTIONS)).toBe(true);
    const notesAt = prompt.indexOf('--- NOTES ---\n# Standup');
    const transcriptAt = prompt.indexOf('--- TRANSCRIPT ---\n[00:01] Ana: hi');
    expect(notesAt).toBeGreaterThan(0);
    expect(transcriptAt).toBeGreaterThan(notesAt);
  });

  it('adds the team hints after the instructions and before the transcript', () => {
    const prompt = buildRewritePrompt(NOTES, 'Standup', '[00:01] Ana: hi', ['- spell Munkith this way;']);
    const hintAt = prompt.indexOf('- spell Munkith this way;');
    expect(hintAt).toBeGreaterThan(REWRITE_INSTRUCTIONS.length - 1);
    expect(hintAt).toBeLessThan(prompt.indexOf('--- NOTES ---'));
  });
});
