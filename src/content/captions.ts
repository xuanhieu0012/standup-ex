/**
 * Reads Google Meet's live captions from the page DOM.
 *
 * Meet has no captions API. Its markup uses obfuscated class names that change
 * from time to time, so this module:
 *   1. keeps every Meet-specific selector in CAPTION_SELECTORS (update here
 *      when Meet changes), and
 *   2. falls back to the captions' structure (a block per speaker turn: a
 *      short name followed by the spoken text) when known classes don't match.
 *
 * Meet rewrites a speaker's caption block in place while they talk (adding
 * words, correcting earlier ones, and dropping old lines from long turns).
 * CaptionTracker follows each block element and merges those rewrites into
 * one growing segment.
 */

import { cleanName } from '@/shared/names';
import type { TranscriptSegment } from '@/shared/transcript';

export const CAPTION_SELECTORS = {
  /** Captions container, most specific first. */
  region: [
    'div[role="region"][aria-label="Captions"]',
    'div[role="region"][aria-label="Live captions"]',
    'div[jsname="dsyhDe"]',
    '.a4cQT',
    'div[role="region"][tabindex="0"]',
  ],
  /** Speaker name inside a caption block. */
  speaker: ['.NWpY1d', '.KcIKyf', '.zs7s8d', '[data-speaker-name]'],
  /** Caption text inside a caption block. */
  text: ['.bh44bd', '.ygicle', '.iTTPOb', '[data-caption-text]'],
} as const;

export interface CaptionBlock {
  element: Element;
  speaker: string;
  text: string;
}

const MAX_SPEAKER_LENGTH = 60;

function normalise(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

function queryFirst(root: ParentNode, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    const found = root.querySelector(selector);
    if (found) return found;
  }
  return null;
}

/** Elements with their own non-empty text, in document order. */
function textLeaves(root: Element): Element[] {
  const leaves: Element[] = [];
  const walk = (el: Element) => {
    const ownText = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent ?? '')
      .join('');
    if (normalise(ownText) !== '') leaves.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return leaves;
}

function ownText(el: Element): string {
  return normalise(
    [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent ?? '')
      .join(' '),
  );
}

/** Blocks found through Meet's known class names. */
function readKnownBlocks(region: Element): CaptionBlock[] {
  const speakerSelector = CAPTION_SELECTORS.speaker.join(',');
  const textSelector = CAPTION_SELECTORS.text.join(',');
  const blocks: CaptionBlock[] = [];
  const seen = new Set<Element>();

  for (const speakerEl of region.querySelectorAll(speakerSelector)) {
    // The block is the closest ancestor that also holds caption text.
    let block: Element | null = speakerEl.parentElement;
    while (block && block !== region && !block.querySelector(textSelector)) {
      block = block.parentElement;
    }
    if (!block || block === region || seen.has(block)) continue;
    seen.add(block);

    // The innermost name element: an outer one may hold the name twice.
    let nameEl = speakerEl;
    let inner = nameEl.querySelector(speakerSelector);
    while (inner) {
      nameEl = inner;
      inner = nameEl.querySelector(speakerSelector);
    }
    const speaker = cleanName(nameEl.textContent);
    const text = normalise(
      [...block.querySelectorAll(textSelector)]
        .map((el) => el.textContent)
        .join(' '),
    );
    if (speaker !== '') blocks.push({ element: block, speaker, text });
  }
  return blocks;
}

/**
 * Structural fallback: each child of the region (unwrapping single-child
 * wrappers) whose first text is short enough to be a name.
 */
function readStructuralBlocks(region: Element): CaptionBlock[] {
  let container: Element = region;
  while (container.children.length === 1 && container.firstElementChild) {
    container = container.firstElementChild;
  }

  const blocks: CaptionBlock[] = [];
  for (const child of container.children) {
    const leaves = textLeaves(child);
    const [first, ...rest] = leaves;
    if (!first || rest.length === 0) continue;
    const speaker = cleanName(ownText(first));
    if (speaker.length > MAX_SPEAKER_LENGTH) continue;
    const text = normalise(rest.map(ownText).join(' '));
    blocks.push({ element: child, speaker, text });
  }
  return blocks;
}

export function readCaptionBlocks(region: Element): CaptionBlock[] {
  const known = readKnownBlocks(region);
  return known.length > 0 ? known : readStructuralBlocks(region);
}

/**
 * Finds the captions container. The last, generic selector only counts if
 * captions can actually be read from it, so an unrelated region is not
 * mistaken for captions.
 */
export function findCaptionsRegion(root: ParentNode): Element | null {
  const generic = CAPTION_SELECTORS.region.at(-1);
  for (const selector of CAPTION_SELECTORS.region) {
    for (const candidate of root.querySelectorAll(selector)) {
      if (selector !== generic) return candidate;
      if (queryFirst(candidate, CAPTION_SELECTORS.speaker)) return candidate;
    }
  }
  return null;
}

function longestCommonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

const MIN_OVERLAP = 12;

/**
 * Combines what a caption block said before with what it says now.
 *
 * - Grown or corrected text (shares a substantial prefix): take the new text.
 * - Meet dropped old lines from the start of a long turn: the new text begins
 *   with the end of the old text, so append only the new part.
 * - Anything else: the new text continues the turn, so append it.
 */
export function mergeCaptionText(previous: string, next: string): string {
  if (previous === '') return next;
  if (next === '' || previous.includes(next)) return previous;

  const shorter = Math.min(previous.length, next.length);
  if (longestCommonPrefix(previous, next) >= Math.max(1, Math.floor(shorter / 2))) {
    return next;
  }

  for (let k = Math.min(previous.length, next.length); k >= MIN_OVERLAP; k--) {
    if (previous.endsWith(next.slice(0, k))) return previous + next.slice(k);
  }
  return `${previous} ${next}`;
}

/**
 * Follows caption blocks across DOM updates and turns them into transcript
 * segments. `scan` returns only the segments that changed.
 */
export class CaptionTracker {
  private readonly segments = new WeakMap<Element, TranscriptSegment>();
  private counter = 0;

  constructor(private readonly idPrefix: string) {}

  scan(blocks: readonly CaptionBlock[], now: number): TranscriptSegment[] {
    const changed: TranscriptSegment[] = [];
    for (const block of blocks) {
      const existing = this.segments.get(block.element);
      if (!existing) {
        if (block.text === '') continue;
        const segment: TranscriptSegment = {
          id: `${this.idPrefix}-${this.counter++}`,
          speaker: block.speaker,
          text: block.text,
          startedAt: now,
        };
        this.segments.set(block.element, segment);
        changed.push(segment);
        continue;
      }
      const text = mergeCaptionText(existing.text, block.text);
      if (text !== existing.text || block.speaker !== existing.speaker) {
        const updated = { ...existing, speaker: block.speaker, text };
        this.segments.set(block.element, updated);
        changed.push(updated);
      }
    }
    return changed;
  }
}
