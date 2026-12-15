/**
 * Sorts a standup transcript into Yesterday / Today / Blockers per person,
 * with plain keyword rules: no AI, nothing leaves the browser.
 *
 * 1. Group what each person said, in the order they first spoke.
 * 2. Split it into sentences, and split sentences again where a new cue
 *    starts ("…the login page today I'll do billing").
 * 3. Each piece goes to the section its cue names. A piece without a cue
 *    continues the previous section ("Yesterday I did X. And Y." -> both
 *    Yesterday). Before any cue, pieces are Unsorted.
 */

import { cleanName } from './names';
import type { MemberUpdate, StandupNotes } from './notes';
import type { TranscriptSegment } from './transcript';

type Section = 'yesterday' | 'today' | 'blockers';

/**
 * Cue phrases per section, checked in this order: blockers first, then the
 * explicit time words, then verb phrases.
 */
const CUES: readonly (readonly [Section, RegExp])[] = [
  [
    'blockers',
    /\b(blocked|blocker|blockers|blocking me|stuck|waiting (?:on|for)|need(?:s)? help|can'?t proceed)\b/i,
  ],
  [
    'yesterday',
    /\b(yesterday|last (?:week|friday|time)|since (?:the )?last (?:standup|stand-up|sync))\b/i,
  ],
  ['today', /\b(today|this (?:morning|afternoon)|tomorrow)\b/i],
  [
    'yesterday',
    /\b(i (?:finished|completed|worked on|fixed|shipped|merged|wrapped up|closed|reviewed|did))\b/i,
  ],
  [
    'today',
    /\b(i'?m going to|i am going to|i'?m gonna|i'?ll|i will|i'?m planning|i plan to|next i|i need to|i have to|i'?m (?:working|picking up|starting|continuing|looking at)|(?:i'?m |going to |gonna )?continu(?:e|ing) (?:on|with|to|working))\b/i,
  ],
];

/** "No blockers", "nothing blocking me", "not blocked": not a blocker item. */
const NO_BLOCKERS =
  /\b(?:no|not|nothing|none|zero|any)\b[\w\s']{0,20}\b(?:block(?:ed|er|ers|ing)?|stuck)\b/i;

const FILLER = /\b(?:um+|uh+|erm|hmm+)\b[,.]?\s*/gi;
const LEADING_JOINERS = /^(?:(?:and|so|then|also|but|okay|ok|well|yeah|right)\b[,\s]*)+/i;

/**
 * Meeting chatter, not part of anyone's update: sign-offs, mic checks,
 * "thank you". Matched against a whole item.
 */
const CHATTER = new RegExp(
  [
    String.raw`(?:(?:yes|yeah|yep|ok(?:ay)?|good|great|cool|nice|thanks?|thank you)[\s,!.]*)+`,
    String.raw`(?:and )?that'?s (?:all|it)(?: for me| from me)?`,
    String.raw`(?:that'?s )?it for me`,
    String.raw`never ?mind`,
    String.raw`we'?ll see`,
    String.raw`am i audible`,
    String.raw`can (?:you|everyone|everybody|y'?all) hear me`,
    String.raw`(?:yes,? )?i'?m ready`,
    String.raw`sorry,? .*\b(?:wrong button|on mute|muted|go ahead)`,
    String.raw`(?:i'?ll|i can|let me) (?:just )?(?:go (?:ahead|first)|start)(?: and| then)?`,
    String.raw`do you mean .*`,
  ]
    .map((p) => `(?:${p})`)
    .join('|')
    .replace(/^/, '^(?:')
    .concat(')[.!?]*$'),
  'i',
);

/**
 * Ends of a sentence that can't really end there ("…a discussion with."):
 * speech-to-text cut it, and a one-word piece after it belongs to it.
 */
const DANGLING = /\b(?:with|to|on|for|of|about|and|or|the|a|an|in|at|from|by|into|is|was|that)[.,]?$/i;

/** Meet's caption label for the person running the extension (English UI). */
export const SELF_LABEL = 'You';

/** Fewer words than this, with nothing sorted, is chatter, not an update. */
const MIN_UNSORTED_WORDS = 15;

function sectionOf(text: string): Section | null {
  for (const [section, cue] of CUES) {
    if (cue.test(text)) return section;
  }
  return null;
}

function cleanItem(text: string): string {
  const cleaned = text
    .replace(FILLER, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(LEADING_JOINERS, '')
    .replace(/[\s,;:-]+$/, '')
    .trim();
  // Punctuation alone ("."), left over from speech-to-text, is not an item.
  if (!/[\p{L}\p{N}]/u.test(cleaned)) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Cue words that often start a new thought mid-sentence: split before them. */
const SPLIT_BEFORE =
  /\b(?:yesterday|today|tomorrow|this (?:morning|afternoon)|last (?:week|friday|time)|since (?:the )?last|blocked|stuck)\b/gi;

/** "I am", "I'm still", "we're": the subject that belongs with "blocked". */
const SUBJECT_BEFORE = /\b(?:(?:i|we)(?:'m|'re|'ve been| am| are| was| were| have been| got)?\s+)?(?:still\s+)?$/i;

/**
 * Where a piece that starts at a cue should really begin: "…billing API I am
 * blocked on…" splits before "I am", not before "blocked".
 */
function subjectStart(sentence: string, cueIndex: number): number {
  const before = sentence.slice(0, cueIndex);
  const match = SUBJECT_BEFORE.exec(before);
  return match ? match.index : cueIndex;
}

/** Splits text into sentences, then splits again where a new cue begins. */
export function splitIntoPieces(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');

  const pieces: string[] = [];
  for (const sentence of sentences) {
    const starts = new Set<number>([0]);
    for (const match of sentence.matchAll(SPLIT_BEFORE)) {
      starts.add(subjectStart(sentence, match.index));
    }
    // "…the billing API no blockers": split "no blockers" off on its own.
    const noBlockers = new RegExp(NO_BLOCKERS.source, 'gi');
    for (const match of sentence.matchAll(noBlockers)) starts.add(match.index);

    const cuts = [...starts].sort((a, b) => a - b);
    const parts = cuts
      .map((start, i) => sentence.slice(start, cuts[i + 1]).trim())
      .filter((part) => part !== '');
    pieces.push(...glueFragments(parts));
  }
  return pieces;
}

/**
 * Splitting mid-sentence can leave a lone word, such as "Today," or "And
 * yesterday". Glue such fragments to the next part of the same sentence.
 * "Today search," or a short complete sentence ("Added filters.") stays.
 */
function glueFragments(parts: readonly string[]): string[] {
  const glued: string[] = [];
  let carry = '';
  parts.forEach((part, i) => {
    const text = carry === '' ? part : `${carry} ${part}`;
    const words = text
      .replace(LEADING_JOINERS, '')
      .replace(/[\s,;:-]+$/, '')
      .split(/\s+/)
      .filter((w) => w !== '');
    const isFragment = words.length <= 1 && !/[.!?]$/.test(text) && i < parts.length - 1;
    if (isFragment) {
      carry = text;
    } else {
      glued.push(text);
      carry = '';
    }
  });
  return glued;
}

function sortPieces(name: string, pieces: readonly string[]): MemberUpdate {
  const member: MemberUpdate = { name, yesterday: [], today: [], blockers: [], unsorted: [] };
  let current: Section | null = null;
  for (const piece of pieces) {
    const cue = sectionOf(piece);
    if (cue === 'blockers' && NO_BLOCKERS.test(piece)) {
      // "No blockers": nothing to record, and it ends any blocker run.
      current = null;
      continue;
    }
    const item = cleanItem(piece);
    if (item === '' || CHATTER.test(item)) continue;

    if (item.split(/\s+/).length === 1) {
      // A lone "Today." just announces the section.
      if (cue !== null) {
        current = cue;
        continue;
      }
      // "…a discussion with." + "Nicole.": finish the cut-off sentence.
      const list = current === null ? member.unsorted : member[current];
      const last = list.at(-1);
      if (last !== undefined && DANGLING.test(last)) {
        list[list.length - 1] = `${last.replace(/[.,]$/, '')} ${item}`;
      }
      // Otherwise a stray word ("Mike." handing over, "Roger."): drop it.
      continue;
    }

    if (cue !== null) current = cue;
    if (current === null) member.unsorted.push(item);
    else member[current].push(item);
  }
  return member;
}

function wordCount(items: readonly string[]): number {
  return items.join(' ').split(/\s+/).filter((w) => w !== '').length;
}

/** Sorts a transcript into per-person standup notes. */
export function sortTranscript(
  segments: readonly TranscriptSegment[],
  userName: string,
): StandupNotes {
  const name = userName.trim();
  const said = new Map<string, string[]>();
  for (const segment of segments) {
    const label = cleanName(segment.speaker);
    const speaker = label === SELF_LABEL && name !== '' ? name : label;
    const text = segment.text.trim();
    if (text === '') continue;
    const parts = said.get(speaker) ?? [];
    parts.push(text);
    said.set(speaker, parts);
  }

  const members: MemberUpdate[] = [];
  for (const [speaker, parts] of said) {
    // Separate segments are separate thoughts: keep them apart.
    const member = sortPieces(speaker, parts.flatMap(splitIntoPieces));
    const sorted =
      member.yesterday.length + member.today.length + member.blockers.length;
    if (sorted > 0 || wordCount(member.unsorted) >= MIN_UNSORTED_WORDS) {
      members.push(member);
    }
  }
  return { members };
}
