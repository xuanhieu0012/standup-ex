import { describe, expect, it } from 'vitest';
import { collapseRepeats, mergeCaptionText } from './caption-text';

describe('mergeCaptionText', () => {
  it.each([
    ['', 'hello', 'hello'],
    ['hello', 'hello there', 'hello there'],
    ['I worked on the logn page', 'I worked on the login page today', 'I worked on the login page today'],
    ['hello there', '', 'hello there'],
    ['hello there friend', 'there friend', 'hello there friend'],
    ['Day. I was', 'Day I was trying to upgrade', 'Day I was trying to upgrade'],
    ['Day I was trying. Sorry', 'Day I was trying. Oh sorry, the charts', 'Day I was trying. Oh sorry, the charts'],
    ['Samantha.', 'Sammantha.', 'Sammantha.'],
  ])('%j + %j -> %j', (previous, next, expected) => {
    expect(mergeCaptionText(previous, next)).toBe(expected);
  });

  it('keeps the start when Meet drops the first lines of a long turn', () => {
    const previous = 'Yesterday I finished the migration script and started on the review';
    const next = 'started on the review of the API changes for billing';
    expect(mergeCaptionText(previous, next)).toBe(
      'Yesterday I finished the migration script and started on the review of the API changes for billing',
    );
  });

  it('appends unrelated new text', () => {
    expect(mergeCaptionText('First sentence here.', 'Totally different words')).toBe(
      'First sentence here. Totally different words',
    );
  });

  it('follows a caption that Meet keeps correcting without repeating it', () => {
    const updates = [
      'Yesterday.',
      'Yesterday I',
      'Yesterday, I wrapped',
      'Yesterday, I wrapped up the. Chart',
      'Yesterday, I wrapped up the chart upgrade, um',
      'Yesterday, I wrapped up the chart upgrade. Um, and today the release notes.',
    ];
    const merged = updates.reduce(mergeCaptionText, '');
    expect(merged).toBe('Yesterday, I wrapped up the chart upgrade. Um, and today the release notes.');
  });
});

describe('collapseRepeats', () => {
  it('keeps the last, complete copy of a sentence stored many times', () => {
    const stored =
      'Day. I was Day I was trying to upgrade Day I was trying to upgrade the. Charts ' +
      'Day I was trying to upgrade the charts, and it is a lot. That is all';
    expect(collapseRepeats(stored)).toBe('Day I was trying to upgrade the charts, and it is a lot. That is all');
  });

  it('leaves ordinary turns alone, repeated phrases included', () => {
    for (const text of [
      'Yesterday I fixed the search chips and put them behind a flag. Today I look at the failing tests.',
      'I think we ship it. I think the docs can wait until Friday though.',
      'Samantha. Sammantha.',
    ]) {
      expect(collapseRepeats(text)).toBe(text);
    }
  });
});
