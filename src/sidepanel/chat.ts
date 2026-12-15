import { browser } from 'wxt/browser';

export type ChatApp = 'chatgpt' | 'claude';

export const CHAT_APPS: Record<ChatApp, { label: string; newChatUrl: string; promptParam: string }> = {
  chatgpt: { label: 'ChatGPT', newChatUrl: 'https://chatgpt.com/', promptParam: 'q' },
  claude: { label: 'Claude', newChatUrl: 'https://claude.ai/new', promptParam: 'q' },
};

/**
 * Longest URL to open with the prompt in it. Longer prompts would be cut off
 * or refused by the site, so they go through the clipboard only.
 */
export const MAX_PREFILL_URL_LENGTH = 12_000;

/** The new-chat URL with the prompt pre-filled, or null if it's too long. */
export function prefillUrl(app: ChatApp, prompt: string): string | null {
  const { newChatUrl, promptParam } = CHAT_APPS[app];
  const url = `${newChatUrl}?${promptParam}=${encodeURIComponent(prompt)}`;
  return url.length <= MAX_PREFILL_URL_LENGTH ? url : null;
}

/**
 * Copies the prompt, then opens a new chat in a tab: with the prompt filled
 * in when it fits in the URL, otherwise empty, for the user to paste into.
 * Returns whether the prompt was pre-filled.
 */
export async function openInChat(app: ChatApp, prompt: string): Promise<boolean> {
  await navigator.clipboard.writeText(prompt);
  const url = prefillUrl(app, prompt);
  await browser.tabs.create({ url: url ?? CHAT_APPS[app].newChatUrl });
  return url !== null;
}
