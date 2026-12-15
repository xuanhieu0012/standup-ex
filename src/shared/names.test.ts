import { describe, expect, it } from 'vitest';
import { cleanName } from './names';

describe('cleanName', () => {
  it('undoes a name Meet repeated', () => {
    expect(cleanName('Mark ToddMark Todd')).toBe('Mark Todd');
    expect(cleanName('Ana Ana')).toBe('Ana');
    expect(cleanName('  Sammantha   Swauger ')).toBe('Sammantha Swauger');
  });

  it('leaves ordinary names alone', () => {
    expect(cleanName('Mike Medford')).toBe('Mike Medford');
    expect(cleanName('Bob Bobson')).toBe('Bob Bobson');
    expect(cleanName('')).toBe('');
  });
});
