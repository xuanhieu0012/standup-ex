/** Standup notes for one person, sorted from what they said. */
export interface MemberUpdate {
  name: string;
  yesterday: string[];
  today: string[];
  blockers: string[];
  /** Things they said with no Yesterday/Today/Blocker cue. */
  unsorted: string[];
}

export interface StandupNotes {
  members: MemberUpdate[];
}

function bulletList(items: readonly string[]): string {
  return items.length === 0
    ? '- (nothing mentioned)'
    : items.map((i) => `- ${i}`).join('\n');
}

/** Formats notes as Markdown for pasting into Slack, docs or tickets. */
export function notesToMarkdown(notes: StandupNotes, title: string): string {
  const parts = [`# ${title}`];
  for (const member of notes.members) {
    parts.push(
      `## ${member.name}`,
      `**Yesterday**\n${bulletList(member.yesterday)}`,
      `**Today**\n${bulletList(member.today)}`,
    );
    if (member.blockers.length > 0) {
      parts.push(`**Blockers**\n${bulletList(member.blockers)}`);
    }
    if (member.unsorted.length > 0) {
      parts.push(`**Unsorted**\n${bulletList(member.unsorted)}`);
    }
  }
  if (notes.members.length === 0) parts.push('(No standup updates found.)');
  return parts.join('\n\n');
}

/** What the AI chat is asked to produce: the short format teams post. */
export function rewriteInstructions(ticketPrefix = ''): string {
  const prefix = ticketPrefix.trim().toUpperCase();
  const tickets =
    prefix === ''
      ? '- keep ticket numbers exactly, e.g. 6474;'
      : `- write ticket numbers as ${prefix}-1234 (speech-to-text mangles them, e.g. "I &T -3456" or "IT 63, 75" mean ${prefix}-3456 and ${prefix}-6375);`;
  return `Rewrite these daily standup notes in this exact short format, one block per person, sorted by first name:

Hieu
 Yesterday: PR roundup, ${prefix === '' ? '6474' : `${prefix}-6474`}
 Today: Fix the Gantt chart, pick up something else

Rules:
- first names only;
- each line is a few short comma-separated phrases (2-6 words each), not sentences;
${tickets}
- add a " Blockers: ..." line only if the person mentioned a real blocker;
- fix speech-to-text mistakes, and move any item that is in the wrong section; place the "Unsorted" items where they belong or drop them if they are chatter;
- keep names and technical terms; don't add anything that isn't in the notes or the transcript;
- reply with the notes only, in a code block so they are easy to copy.

The notes were sorted automatically by keywords; the full transcript is below them for reference.`;
}

/**
 * Builds the text the user pastes into ChatGPT, Claude or another assistant
 * to rewrite the notes. Nothing is sent anywhere by the extension.
 */
export function buildRewritePrompt(
  notes: StandupNotes,
  title: string,
  transcript: string,
  ticketPrefix = '',
): string {
  return [
    rewriteInstructions(ticketPrefix),
    '',
    '--- NOTES ---',
    notesToMarkdown(notes, title),
    '',
    '--- TRANSCRIPT ---',
    transcript,
  ].join('\n');
}
