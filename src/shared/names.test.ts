import { describe, expect, it } from 'vitest';
import { undoubleName } from './names';

describe('undoubleName', () => {
  it.each([
    ['Mark ToddMark Todd', 'Mark Todd'],
    ['Mike Medford Mike Medford', 'Mike Medford'],
    ['  Ana  ', 'Ana'],
    ['Hieu Nguyen', 'Hieu Nguyen'],
    ['Bob Bobson', 'Bob Bobson'],
    ['Ann Ann', 'Ann'],
  ])('%j -> %j', (raw, name) => {
    expect(undoubleName(raw)).toBe(name);
  });
});
