import { describe, expect, it } from 'vitest';
import { MAX_PREFILL_URL_LENGTH, prefillUrl } from './chat';

describe('prefillUrl', () => {
  it('puts the encoded prompt in the new-chat URL', () => {
    expect(prefillUrl('chatgpt', 'Rewrite: a & b')).toBe('https://chatgpt.com/?q=Rewrite%3A%20a%20%26%20b');
    expect(prefillUrl('claude', 'hi')).toBe('https://claude.ai/new?q=hi');
  });

  it('returns null when the URL would be too long', () => {
    expect(prefillUrl('chatgpt', 'x'.repeat(MAX_PREFILL_URL_LENGTH))).toBeNull();
  });
});
