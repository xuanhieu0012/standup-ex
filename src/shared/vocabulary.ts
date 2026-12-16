/**
 * Names and terms the user expects in their standups, and what we do with
 * them: prompt Whisper with them, fix spoken ticket numbers, and list them in
 * the rewrite prompt.
 */

/** Splits a settings field (one per line, or comma-separated) into items. */
export function parseList(text: string): string[] {
  const items = text
    .split(/[\n,]/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter((item) => item !== '');
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface Vocabulary {
  userName: string;
  teamMembers: readonly string[];
  vocabulary: readonly string[];
  ticketPrefixes: readonly string[];
}

/** Longest prompt we give Whisper (it reads at most ~224 tokens of context). */
const MAX_PROMPT_CHARS = 600;

/**
 * Text Whisper is "primed" with before each piece of audio, written the way
 * we want things spelled. Empty when there is nothing to teach it.
 */
export function buildWhisperPrompt(vocab: Vocabulary): string {
  const names = [...new Set([vocab.userName.trim(), ...vocab.teamMembers].filter((n) => n !== ''))];
  const prefixes = vocab.ticketPrefixes.map((p) => p.trim().toUpperCase()).filter((p) => p !== '');
  const terms = [
    ...new Map(
      [...prefixes.map((p) => `${p}-1234`), ...vocab.vocabulary]
        .map((t) => t.trim())
        .filter((t) => t !== '')
        .map((t) => [t.toLowerCase(), t] as const),
    ).values(),
  ];
  if (names.length === 0 && terms.length === 0) return '';
  const parts = ['Daily standup.'];
  if (names.length > 0) parts.push(`Team: ${names.join(', ')}.`);
  if (terms.length > 0) parts.push(`Terms: ${terms.join(', ')}.`);
  let prompt = parts.join(' ');
  if (prompt.length > MAX_PROMPT_CHARS) {
    prompt = prompt.slice(0, MAX_PROMPT_CHARS).replace(/[, ]+[^, ]*$/, '.');
  }
  return prompt;
}

const DIGIT_WORDS: Record<string, string> = {
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};

const DIGIT_TOKEN = `(?:\\d+|${Object.keys(DIGIT_WORDS).join('|')})`;
const NUMBER = `(${DIGIT_TOKEN}(?:[\\s,\\-]+${DIGIT_TOKEN})*)`;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Ways speech-to-text writes a spoken prefix such as "INT" (case ignored). */
function spokenPrefix(letters: readonly string[]): string {
  const sep = '[\\s.\\-]*';
  const variants = [letters.join(sep)];
  // The letter N is often heard as "and" / "&" ("I and T").
  letters.forEach((letter, i) => {
    if (letter === 'N' && i > 0 && i < letters.length - 1) {
      variants.push(`${letters.slice(0, i).join(sep)}\\s*(?:and|&)\\s*${letters.slice(i + 1).join(sep)}`);
    }
  });
  return variants.map((v) => `(?:${v})`).join('|');
}

/**
 * Reads the digits of a spoken number: one numeral of 3+ digits on its own,
 * else numerals or digit words of one kind until there are 4 digits.
 * Returns the digits and how many tokens were used.
 */
function readDigits(tokens: readonly string[]): { digits: string; used: number } {
  const first = tokens[0] ?? '';
  if (/^\d{3,}$/.test(first)) return { digits: first.slice(0, 6), used: 1 };
  const numeral = /^\d+$/.test(first);
  let digits = '';
  let used = 0;
  for (const token of tokens) {
    const isNumeral = /^\d+$/.test(token);
    if (isNumeral !== numeral) break;
    const value = isNumeral ? token : DIGIT_WORDS[token.toLowerCase()];
    if (value === undefined || digits.length + value.length > 6) break;
    digits += value;
    used += 1;
    if (digits.length >= 4) break;
  }
  return { digits, used };
}

function rewrite(text: string, pattern: RegExp, prefix: string): string {
  return text.replace(pattern, (match: string, number: string) => {
    const tokens = number.split(/[\s,-]+/).filter((t) => t !== '');
    const { digits, used } = readDigits(tokens);
    if (digits.length < 3) return match;
    const rest = tokens.slice(used).join(' ');
    return `${prefix}-${digits}${rest === '' ? '' : ` ${rest}`}`;
  });
}

/**
 * Rewrites spoken ticket numbers as PREFIX-1234: "I and T 64 80",
 * "I N T three four five six", "INT6375", and (written in capitals) "IT 63,
 * 75". Needs at least 3 digits right after the prefix, so ordinary words are
 * left alone.
 */
export function normalizeTickets(text: string, prefixes: readonly string[]): string {
  let result = text;
  for (const raw of prefixes) {
    const prefix = raw.trim().toUpperCase();
    const letters = (prefix.match(/[A-Z0-9]/g) ?? []).map(escapeRegExp);
    if (letters.length < 2) continue;
    const gap = '(?:[\\s#:\\-\\u2013]+|(?=\\d))';
    result = rewrite(result, new RegExp(`\\b(?:${spokenPrefix(letters)})${gap}${NUMBER}\\b`, 'gi'), prefix);
    // A swallowed middle letter ("IT 63, 75" for INT-6375): capitals and numerals only.
    for (let i = 1; i < letters.length - 1; i += 1) {
      const short = [...letters.slice(0, i), ...letters.slice(i + 1)].join('');
      result = rewrite(result, new RegExp(`\\b${short}${gap}(\\d+(?:[\\s,\\-]+\\d+)*)\\b`, 'g'), prefix);
    }
  }
  return result;
}

/** Lines added to the rewrite prompt so the assistant spells things right. */
export function vocabularyForPrompt(vocab: Vocabulary): string[] {
  const lines: string[] = [];
  const names = [...new Set([vocab.userName.trim(), ...vocab.teamMembers].filter((n) => n !== ''))];
  if (names.length > 0) {
    lines.push(
      `- the people in this team are ${names.join(', ')}: spell their names this way;`,
    );
  }
  if (vocab.vocabulary.length > 0) {
    lines.push(`- these terms come up and are often misheard: ${vocab.vocabulary.join(', ')};`);
  }
  const prefixes = vocab.ticketPrefixes.map((p) => p.trim().toUpperCase()).filter((p) => p !== '');
  if (prefixes.length > 0) {
    lines.push(
      `- ticket numbers look like ${prefixes.map((p) => `${p}-1234`).join(' or ')} (speech-to-text writes them as e.g. "I and T 64 80");`,
    );
  }
  return lines;
}
