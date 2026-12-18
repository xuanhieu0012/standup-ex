import { describe, expect, it } from 'vitest';
import { isOwnName, undoubleName } from './names';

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

describe('isOwnName', () => {
  it('matches the name in Settings against the tile name', () => {
    expect(isOwnName('Hieu NguyenHieu Nguyen', 'Hieu')).toBe(true);
    expect(isOwnName('Hieu Nguyen', 'hieu nguyen')).toBe(true);
    expect(isOwnName('Hieu', 'Hieu Nguyen')).toBe(true);
    expect(isOwnName('Hieung Tran', 'Hieu')).toBe(false);
    expect(isOwnName('Mark Todd', '')).toBe(false);
  });
});
