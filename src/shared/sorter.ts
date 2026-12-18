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

import { isVoiceLabel } from './attribution';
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
    /\b(i'?m going to|i am going to|i'?ll|i will|i'?m planning|i plan to|next i|i'?m (?:working|picking up|starting))\b/i,
  ],
];

/** "No blockers", "nothing blocking me", "not blocked": not a blocker item. */
const NO_BLOCKERS =
  /\b(?:no|not|nothing|none|zero|any)\b[\w\s']{0,20}\b(?:block(?:ed|er|ers|ing)?|stuck)\b/i;

const FILLER = /\b(?:um+|uh+|erm|hmm+)\b[,.]?\s*/gi;
const LEADING_JOINERS = /^(?:(?:and|so|then|also|but|okay|ok|well|yeah|right)\b[,\s]*)+/i;

/**
 * Words that carry no update on their own: a piece made only of these is
 * chatter ("Thank you.", "Good morning.", "The next one.", "Hahaha.").
 */
const CHATTER_WORDS = new Set(
  (
    'a an the i i\'m im me my we you your it it\'s its that that\'s thats this is was be ' +
    'and so then also but or okay ok yeah yes yep no nope well right sure cool great nice ' +
    'oh ah um uh hmm huh ha haha hahaha lol hi hey hello morning good bye thanks thank ' +
    'please sorry help next one all go ahead let see know don\'t dont think guess just ' +
    'go on over to of for in up done'
  ).split(' '),
);

/** Same phrase over and over (a speech-to-text glitch), e.g. "P -P -P -P". */
function isRepetitive(words: readonly string[]): boolean {
  return words.length >= 8 && new Set(words).size / words.length < 0.25;
}

/** A piece with nothing worth noting, or a name called out in a roll call. */
function isChatter(piece: string, names: ReadonlySet<string>): boolean {
  const words = piece
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}']+/gu, ''))
    .filter((w) => w !== '');
  if (words.length === 0) return true;
  if (/\d/.test(piece)) return false;
  if (isRepetitive(words)) return true;
  if (words.every((w) => CHATTER_WORDS.has(w))) return true;
  // One word on its own ("Robert?", "Wait.") is not an update.
  if (words.length === 1) return true;
  // "Mike." / "Robert?" when someone hands over to the next person.
  return words.length <= 2 && words.every((w) => names.has(w) || CHATTER_WORDS.has(w));
}

/** Where lines go whose speaker the recording couldn't settle. */
export const UNSURE_SPEAKER = 'Not sure who said this';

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

function sortPieces(name: string, pieces: readonly string[], names: ReadonlySet<string>): MemberUpdate {
  const member: MemberUpdate = { name, yesterday: [], today: [], blockers: [], unsorted: [] };
  let current: Section | null = null;
  for (const piece of pieces) {
    const cue = sectionOf(piece);
    if (cue === 'blockers' && NO_BLOCKERS.test(piece)) {
      // "No blockers": nothing to record, and it ends any blocker run.
      current = null;
      continue;
    }
    if (cue !== null) current = cue;
    if (isChatter(piece, names)) continue;
    const item = cleanItem(piece);
    if (item === '') continue;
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
  /** Other people's names (participants, team), to spot a roll call. */
  otherNames: readonly string[] = [],
): StandupNotes {
  const name = userName.trim();
  const names = new Set<string>();
  for (const full of [...segments.map((s) => s.speaker), ...otherNames, name]) {
    for (const part of [full, ...full.split(/\s+/)]) names.add(part.toLowerCase());
  }

  const said = new Map<string, string[]>();
  for (const segment of segments) {
    // A line flagged as maybe someone else's (and not checked since) goes
    // in its own group, so it isn't filed under the wrong person.
    // Lines grouped by voice keep their "Voice 1" group until named.
    const speaker =
      segment.uncertain === true && !isVoiceLabel(segment.speaker)
        ? UNSURE_SPEAKER
        : segment.speaker === SELF_LABEL && name !== ''
          ? name
          : segment.speaker;
    const text = segment.text.trim();
    if (text === '') continue;
    const parts = said.get(speaker) ?? [];
    parts.push(text);
    said.set(speaker, parts);
  }

  const members: MemberUpdate[] = [];
  let unsure: MemberUpdate | null = null;
  for (const [speaker, parts] of said) {
    // Separate segments are separate thoughts: keep them apart.
    const member = sortPieces(speaker, parts.flatMap(splitIntoPieces), names);
    const sorted =
      member.yesterday.length + member.today.length + member.blockers.length;
    if (sorted > 0 || wordCount(member.unsorted) >= MIN_UNSORTED_WORDS) {
      if (speaker === UNSURE_SPEAKER) unsure = member;
      else members.push(member);
    }
  }
  return { members: unsure ? [...members, unsure] : members };
}
