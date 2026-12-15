import { describe, expect, it, vi } from 'vitest';
import { getActiveMeetTab, toActiveMeetTab } from './active-meet-tab';

describe('toActiveMeetTab', () => {
  it('reports a Meet call with its tab and meeting code', () => {
    expect(
      toActiveMeetTab({ id: 4, url: 'https://meet.google.com/abc-defg-hij' }),
    ).toEqual({ kind: 'meet-call', tabId: 4, meetingCode: 'abc-defg-hij' });
  });

  it('reports the Meet home page', () => {
    expect(toActiveMeetTab({ id: 4, url: 'https://meet.google.com/' })).toEqual(
      { kind: 'meet-home', tabId: 4 },
    );
  });

  it('reports no-meet when Chrome withholds the URL (other sites)', () => {
    expect(toActiveMeetTab({ id: 4 })).toEqual({ kind: 'no-meet' });
  });

  it('reports no-meet when there is no tab or tab id', () => {
    expect(toActiveMeetTab(undefined)).toEqual({ kind: 'no-meet' });
    expect(
      toActiveMeetTab({ url: 'https://meet.google.com/abc-defg-hij' }),
    ).toEqual({ kind: 'no-meet' });
  });
});

describe('getActiveMeetTab', () => {
  it('queries the given window', async () => {
    const query = vi.fn().mockResolvedValue({
      id: 9,
      url: 'https://meet.google.com/xyz-abcd-efg',
    });
    await expect(getActiveMeetTab(2, query)).resolves.toEqual({
      kind: 'meet-call',
      tabId: 9,
      meetingCode: 'xyz-abcd-efg',
    });
    expect(query).toHaveBeenCalledWith(2);
  });
});
