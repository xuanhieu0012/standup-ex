import { describe, expect, it } from 'vitest';
import { buildWhisperPrompt, normalizeTickets, parseList, vocabularyForPrompt } from './vocabulary';

const team = {
  userName: 'Hieu',
  teamMembers: ['Mark', 'Munkith', 'Mike'],
  vocabulary: ['INT-1234', 'Gantt chart', 'Math.js'],
  ticketPrefixes: ['INT'],
};

describe('parseList', () => {
  it('splits on commas and new lines and drops repeats', () => {
    expect(parseList('Mark, Munkith\n mike \n\nMike,')).toEqual(['Mark', 'Munkith', 'mike']);
  });
});

describe('buildWhisperPrompt', () => {
  it('lists the team and the words to expect', () => {
    expect(buildWhisperPrompt(team)).toBe('Daily standup. Team: Hieu, Mark, Munkith, Mike. Terms: INT-1234, Gantt chart, Math.js.');
  });

  it('stays short', () => {
    const many = { ...team, vocabulary: Array.from({ length: 200 }, (_, i) => `term${String(i)}`) };
    expect(buildWhisperPrompt(many).length).toBeLessThanOrEqual(600);
  });
});

describe('normalizeTickets', () => {
  const fix = (text: string) => normalizeTickets(text, ['INT']);

  it('rebuilds ticket ids that speech-to-text split up', () => {
    expect(fix('Working on I and T 64 80.')).toBe('Working on INT-6480.');
    expect(fix('I and T three four five six')).toBe('INT-3456');
    expect(fix('INT6375 and INT 4556')).toBe('INT-6375 and INT-4556');
    expect(fix('IT 63, 75 is next')).toBe('INT-6375 is next');
    expect(fix('I &T -3456 done')).toBe('INT-3456 done');
  });

  it('leaves ordinary words and numbers alone', () => {
    expect(fix('I gave it to four people')).toBe('I gave it to four people');
    expect(fix('INT 6480 2 PRs today')).toBe('INT-6480 2 PRs today');
    expect(fix('int-12')).toBe('int-12');
  });

  it('does nothing without prefixes', () => {
    expect(normalizeTickets('I and T 64 80', [])).toBe('I and T 64 80');
  });
});

describe('vocabularyForPrompt', () => {
  it('gives the notes writer the names, terms and ticket format', () => {
    const lines = vocabularyForPrompt(team).join('\n');
    expect(lines).toContain('Munkith');
    expect(lines).toContain('Gantt chart');
    expect(lines).toContain('INT-');
  });

  it('adds nothing when the lists are empty', () => {
    expect(vocabularyForPrompt({ userName: '', teamMembers: [], vocabulary: [], ticketPrefixes: [] })).toEqual([]);
  });
});
