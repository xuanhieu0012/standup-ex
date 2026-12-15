import { describe, expect, it } from 'vitest';
import { notesToMarkdown } from './notes';

describe('notesToMarkdown', () => {
  it('renders members, omits empty blockers, includes other notes', () => {
    const md = notesToMarkdown(
      {
        members: [
          { name: 'Ana', yesterday: ['Login page'], today: [], blockers: [] },
          { name: 'Ben', yesterday: [], today: ['Billing'], blockers: ['Needs DB access'] },
        ],
        other_notes: ['Release on Friday'],
      },
      'Standup 2026-12-15',
    );
    expect(md).toBe(
      [
        '# Standup 2026-12-15',
        '## Ana',
        '**Yesterday**\n- Login page',
        '**Today**\n- (nothing mentioned)',
        '## Ben',
        '**Yesterday**\n- (nothing mentioned)',
        '**Today**\n- Billing',
        '**Blockers**\n- Needs DB access',
        '## Other notes\n- Release on Friday',
      ].join('\n\n'),
    );
  });
});
