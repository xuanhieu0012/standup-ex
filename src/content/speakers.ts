/**
 * Reads who is in the call and who Meet marks as speaking, from the page.
 *
 * Meet has no API for this and its markup is obfuscated, so every Meet-specific
 * selector is kept here. Update SPEAKER_SELECTORS when Meet changes. Nothing
 * here analyses video: it only reads the page's elements.
 */

import { undoubleName } from '@/shared/names';

export const SPEAKER_SELECTORS = {
  /** One element per participant tile. */
  tile: ['[data-participant-id]', '[data-requested-participant-id]'],
  /** The participant's display name inside a tile. */
  name: ['[data-self-name]', '.zWGUib', '.XEazBc', '.dwSJ2e', '.notranslate'],
  /**
   * Present inside a tile only while that person is speaking (the animated
   * outline / sound bars). Best known guesses; verify against live Meet.
   */
  speaking: ['[data-is-speaking="true"]', '.IisKdb.GF8M7d', '.kssMZb', '.oZRSLe'],
} as const;

/** Labels Meet uses for your own tile; your voice comes from the mic instead. */
const SELF_LABELS = new Set(['you', '(you)']);

const MAX_NAME_LENGTH = 60;

function first(root: ParentNode, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    const found = root.querySelector(selector);
    if (found) return found;
  }
  return null;
}

function tiles(doc: ParentNode): Element[] {
  for (const selector of SPEAKER_SELECTORS.tile) {
    const found = [...doc.querySelectorAll(selector)];
    if (found.length > 0) return found;
  }
  return [];
}

function tileName(tile: Element): string | null {
  const el = first(tile, SPEAKER_SELECTORS.name);
  const raw = undoubleName(el?.getAttribute('data-self-name') ?? el?.textContent ?? '');
  if (raw === '' || raw.length > MAX_NAME_LENGTH) return null;
  return raw;
}

function isSelf(tile: Element, name: string): boolean {
  return tile.querySelector('[data-self-name]') !== null || SELF_LABELS.has(name.toLowerCase());
}

/** Names of the other participants visible in the call. */
export function readParticipants(doc: ParentNode): string[] {
  const names = new Set<string>();
  for (const tile of tiles(doc)) {
    const name = tileName(tile);
    if (name && !isSelf(tile, name)) names.add(name);
  }
  return [...names];
}

/**
 * Names of the other participants Meet currently marks as speaking.
 *
 * Each speaking selector is checked on its own. One that matches most of the
 * other people's tiles at once (two or more, and over half) is something
 * every tile has, not the speaking highlight, so it is ignored for that
 * reading.
 */
export function readActiveSpeakers(doc: ParentNode): string[] {
  const all = tiles(doc)
    .map((tile) => ({ tile, name: tileName(tile) }))
    .filter((t): t is { tile: Element; name: string } => t.name !== null && !isSelf(t.tile, t.name));
  const speaking = new Set<string>();
  for (const selector of SPEAKER_SELECTORS.speaking) {
    const marked = all.filter(({ tile }) => tile.matches(selector) || tile.querySelector(selector) !== null);
    if (marked.length >= 2 && marked.length * 2 > all.length) continue;
    for (const { name } of marked) speaking.add(name);
  }
  return [...speaking];
}
