/**
 * Reads who is in the call and who is speaking, from Meet's page.
 *
 * Meet has no API for this and its class names are obfuscated and change, so
 * speaking is detected by behaviour, not by class names: Meet animates the
 * speaking person's tile (outline, sound bars), which shows up as a stream of
 * attribute changes inside that tile. Video frames don't change the page, so
 * a quiet tile has none. Nothing here analyses video or audio.
 */

import { cleanName } from '@/shared/names';

export const SPEAKER_SELECTORS = {
  /** Elements that belong to one participant, all with the same id value. */
  tile: ['[data-participant-id]', '[data-requested-participant-id]'],
  /** The participant's display name inside a tile. */
  name: ['[data-self-name]', '.zWGUib', '.XEazBc', '.dwSJ2e', '.notranslate'],
  /** An explicit speaking flag, if Meet ever exposes one. */
  speaking: ['[data-is-speaking="true"]'],
} as const;

/** Labels Meet uses for your own tile; your voice comes from the mic instead. */
const SELF_LABELS = new Set(['you', '(you)']);
const MAX_NAME_LENGTH = 60;
/** A tile counts as speaking for this long after its last animation change. */
const SPEAKING_HOLD_MS = 500;

const TILE_SELECTOR = SPEAKER_SELECTORS.tile.join(',');

function first(root: ParentNode, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    const found = root.querySelector(selector);
    if (found) return found;
  }
  return null;
}

function tileId(el: Element): string | null {
  for (const attr of ['data-participant-id', 'data-requested-participant-id']) {
    const value = el.getAttribute(attr);
    if (value) return value;
  }
  return null;
}

interface Participant {
  id: string;
  name: string;
  self: boolean;
  elements: Element[];
}

/**
 * Participants on the page, one per id (Meet puts the same id on several
 * nested elements, and on the people list).
 */
export function readParticipantTiles(doc: ParentNode): Participant[] {
  const byId = new Map<string, Element[]>();
  for (const el of doc.querySelectorAll(TILE_SELECTOR)) {
    const id = tileId(el);
    if (id === null) continue;
    byId.set(id, [...(byId.get(id) ?? []), el]);
  }
  const participants: Participant[] = [];
  for (const [id, elements] of byId) {
    let name: string | null = null;
    let self = false;
    for (const el of elements) {
      if (el.querySelector('[data-self-name]') || el.matches('[data-self-name]')) self = true;
      if (name !== null) continue;
      const nameEl = first(el, SPEAKER_SELECTORS.name);
      const raw = cleanName(nameEl?.getAttribute('data-self-name') ?? nameEl?.textContent);
      if (raw !== '' && raw.length <= MAX_NAME_LENGTH) name = raw;
    }
    if (name === null) continue;
    if (SELF_LABELS.has(name.toLowerCase())) self = true;
    participants.push({ id, name, self, elements });
  }
  return participants;
}

/** Names of the other participants in the call. */
export function readParticipants(doc: ParentNode): string[] {
  return [...new Set(readParticipantTiles(doc).filter((p) => !p.self).map((p) => p.name))];
}

/**
 * Watches tiles for the animation Meet shows on whoever is speaking.
 * `activeSpeakers` gives the other participants speaking now.
 */
export class SpeakingDetector {
  private readonly lastChange = new Map<string, number>();
  private observer: MutationObserver | null = null;

  constructor(
    private readonly doc: Document,
    private readonly now: () => number,
  ) {}

  start(): void {
    this.stop();
    this.observer = new MutationObserver((records) => {
      const time = this.now();
      for (const record of records) {
        const target = record.target;
        if (!(target instanceof Element)) continue;
        // Media elements change for reasons that have nothing to do with speech.
        if (target.closest('video, canvas, img')) continue;
        const tile = target.closest(TILE_SELECTOR);
        const id = tile ? tileId(tile) : null;
        if (id !== null) this.lastChange.set(id, time);
      }
    });
    this.observer.observe(this.doc.body, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-is-speaking'],
      subtree: true,
    });
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.lastChange.clear();
  }

  activeSpeakers(): string[] {
    const participants = readParticipantTiles(this.doc);
    const time = this.now();
    const flag = SPEAKER_SELECTORS.speaking.join(',');
    const speaking = participants.filter((p) => {
      const changed = this.lastChange.get(p.id);
      const animating = changed !== undefined && time - changed <= SPEAKING_HOLD_MS;
      const flagged = p.elements.some((el) => el.matches(flag) || el.querySelector(flag) !== null);
      return animating || flagged;
    });
    // Everyone "speaking" at once is a layout change, not speech.
    if (participants.length > 1 && speaking.length >= participants.length) return [];
    return [...new Set(speaking.filter((p) => !p.self).map((p) => p.name))];
  }
}
