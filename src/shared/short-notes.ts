/**
 * The short format people actually post after a standup:
 *
 *   Hieu
 *    Yesterday: PR roundup, INT-6474
 *    Today: Fix the Gantt chart, pick up something else
 *
 * First names, one line per section, each item cut down to its point.
 * Plain rules, no AI: it trims the "Yesterday I was working on…" lead-ins
 * and filler, and tidies ticket numbers. For real rewording, use the
 * ChatGPT / Claude step, which asks for this same format.
 */

import type { MemberUpdate, StandupNotes } from './notes';

const MAX_WORDS = 8;

/** Lead-ins that say nothing the section heading doesn't. Applied repeatedly. */
const LEAD_INS: readonly (readonly [RegExp, string])[] = [
  [/^(?:yesterday|today|tomorrow|this (?:morning|afternoon)|last (?:week|friday))\b[,.]?\s*/i, ''],
  [/^(?:and|so|then|also|after that|now|okay|ok|mostly|primarily)\b[,]?\s*/i, ''],
  [/^(?:i|we)'?(?:m| am|'re| are) continuing (?:on |with )?/i, 'Continue '],
  [/^continuing (?:on |with )?/i, 'Continue '],
  [/^(?:i|we)(?:'ve| have)? got to /i, ''],
  [/^\w+ or (?=\w+ing\b)/i, ''], // "discuss or continuing …": the speaker corrected themselves
  [
    /^(?:i|we)(?: was| were| am|'m|'ve been| have been)? (?:primarily |mostly |just |also |still )?(?:working(?: primarily| mostly)? on|worked on|work on|doing (?:some )?work on|did|was doing|looking at|focused on)(?:\s+|[\s,.]*$)/i,
    '',
  ],
  [/^(?:i|we)'?(?:m| am| are|'re) (?:going to|gonna) (?:go back to |try (?:and|to) )?/i, ''],
  [/^(?:i|we)(?: will|'ll) /i, ''],
  [/^(?:i|we) (?:need|have) to (?:go back to )?/i, ''],
  [/^(?:i|we) (?:also )?(?:have|had) /i, ''],
  [/^(?:i|we) (?:also )?(?=\w+ed\b)/i, ''],
  [/^(?:i|we)'?(?:m| am) /i, ''],
  [/^(?:a|an|the|some) (?=\w)/i, ''],
];

/** Where an item's main point ends: the rest is a side clause. */
const CLAUSE_END =
  /,\s*(?:which|so|because|and then|but|or|that|after that)\b|\s+(?:which|because)\b|\s+and then I\b|,\s*I\b/i;

const FILLER =
  /\b(?:um+|uh+|kind of|sort of|i guess|basically|actually|just|really|a bunch of|pretty much)\b,?\s*/gi;

/**
 * Ticket numbers as people say them and speech-to-text writes them:
 * "6474", "I &T -3456", "IT 63, 75", "INT 6410". With a prefix ("INT") they
 * become INT-6474. Bare numbers need 4+ digits, so "version 12" stays.
 */
export function formatTickets(text: string, prefix: string): string {
  const p = prefix.trim().toUpperCase();
  if (p === '') return text;
  const spokenPrefix = String.raw`(?:\b${p}\b|\b[A-Z]\s*&?\s*[A-Z]\b)\s*-?\s*`;
  const withPrefix = new RegExp(`${spokenPrefix}(\\d{1,4})(?:,?\\s+(\\d{1,3}))?\\b`, 'g');
  let out = text.replace(withPrefix, (match, a: string, b: string | undefined) => {
    const digits = a + (b ?? '');
    return digits.length >= 3 && digits.length <= 5 ? `${p}-${digits}` : match;
  });
  out = out.replace(new RegExp(`(?<![\\w-])(\\d{4,5})\\b`, 'g'), `${p}-$1`);
  // "64.10", "6.3.07": a ticket read out in parts (but not "version 11.2.0").
  out = out.replace(
    /(?<!(?:version|\bv)\s?)(?<![\w.-])(\d{1,3}(?:\.\d{1,3}){1,2})(?![\w.]*\d)(?!\.\d)/gi,
    (match, dotted: string) => {
      const digits = dotted.replace(/\./g, '');
      return digits.length >= 4 && digits.length <= 5 ? `${p}-${digits}` : match;
    },
  );
  return out;
}

export function shortenItem(item: string, ticketPrefix = ''): string {
  let text = formatTickets(item, ticketPrefix).replace(FILLER, '').replace(/\s+/g, ' ').trim();
  text = text
    .replace(/\s+-(?=\w)/g, '-') // "pre -sort" -> "pre-sort"
    .replace(/\b(\w+)(?:\s+\1\b)+/gi, '$1'); // "and and" -> "and"
  const cut = CLAUSE_END.exec(text);
  if (cut && text.slice(0, cut.index).split(' ').length >= 2) text = text.slice(0, cut.index);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [lead, replacement] of LEAD_INS) {
      const next = text.replace(lead, replacement);
      if (next !== text) {
        text = next.trim();
        changed = true;
      }
    }
  }
  text = text.replace(/[\s.,;:!?-]+$/, '');
  if (text === '') return ''; // only a lead-in: "Yesterday I worked on,"
  const words = text.split(' ');
  if (words.length > MAX_WORDS) text = `${words.slice(0, MAX_WORDS).join(' ')}…`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** "Upgrading charts" -> "upgrading charts", but not "I", "PR" or "INT-1". */
function lowerFirst(item: string): string {
  const word = item.split(' ')[0] ?? '';
  if (word === 'I' || word.startsWith("I'") || /^[A-Z0-9][A-Z0-9-]/.test(word)) return item;
  return item.charAt(0).toLowerCase() + item.slice(1);
}

function line(label: string, items: readonly string[], prefix: string): string {
  const short = items
    .flatMap((i) => i.split(/,?\s+and then\s+/i)) // two points in one sentence
    .map((i) => shortenItem(i, prefix))
    .filter((i) => i !== '')
    .map((item, i) => (i === 0 ? item : lowerFirst(item)));
  return ` ${label}: ${short.length > 0 ? short.join(', ') : '-'}`;
}

/** Notes in the short "Name / Yesterday: … / Today: …" format. */
export function notesToShortText(notes: StandupNotes, ticketPrefix = ''): string {
  const members = [...notes.members].sort((a, b) =>
    firstName(a.name).localeCompare(firstName(b.name)),
  );
  return members
    .map((m: MemberUpdate) =>
      [
        firstName(m.name),
        line('Yesterday', m.yesterday, ticketPrefix),
        line('Today', m.today, ticketPrefix),
        ...(m.blockers.length > 0 ? [line('Blockers', m.blockers, ticketPrefix)] : []),
      ].join('\n'),
    )
    .join('\n');
}
