import { describe, expect, it } from 'vitest';
import type { TimedWord } from '@/shared/attribution';
import { dropLoops, loopedWordCount } from './loops';

const words = (text: string): TimedWord[] =>
  text.split(' ').map((w, i) => ({ text: w, start: i * 100, end: i * 100 + 100 }));
const text = (list: TimedWord[]) => list.map((w) => w.text).join(' ');

describe('loops', () => {
  it('drops a word Whisper repeated over and over', () => {
    const stuck = words(`Item price editing is slow. ${'I. '.repeat(40)}That's all.`.trim());
    expect(loopedWordCount(stuck)).toBe(40);
    expect(text(dropLoops(stuck))).toBe("Item price editing is slow. That's all.");
  });

  it('drops a repeated phrase, punctuation and case aside', () => {
    expect(text(dropLoops(words(`Thank you. ${'P -P '.repeat(10)}The next one.`)))).toBe('Thank you. The next one.');
    expect(text(dropLoops(words('the next one. The next one. the next one, The next one. Done.')))).toBe('Done.');
  });

  it('keeps the repeats people really say', () => {
    const said = words('I retested it a little bit a little bit and it is fine fine');
    expect(loopedWordCount(said)).toBe(0);
    expect(dropLoops(said)).toEqual(said);
  });
});
