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

export const REWRITE_INSTRUCTIONS = `Rewrite these daily standup notes as clean, concise Markdown: one section per person with Yesterday, Today and Blockers bullet points.

The notes were sorted automatically, by keywords, from Google Meet's captions or from speech-to-text. So:
- fix caption and speech-to-text mistakes and remove filler words;
- move any item that is in the wrong section, and place the "Unsorted" items where they belong (or drop them if they are just chatter);
- keep ticket numbers, names and technical terms;
- don't add anything that isn't in the notes or the transcript.`;

const TRANSCRIPT_NOTE = 'The full transcript is included below the notes for reference.';

/**
 * Builds the text the user pastes into ChatGPT, Claude or another assistant
 * to rewrite the notes. Nothing is sent anywhere by the extension.
 */
export function buildRewritePrompt(
  notes: StandupNotes,
  title: string,
  transcript: string,
  /** Extra bullet lines, e.g. the team's names and terms (vocabularyForPrompt). */
  hints: readonly string[] = [],
): string {
  return [
    REWRITE_INSTRUCTIONS,
    ...hints,
    '',
    TRANSCRIPT_NOTE,
    '',
    '--- NOTES ---',
    notesToMarkdown(notes, title),
    '',
    '--- TRANSCRIPT ---',
    transcript,
  ].join('\n');
}
