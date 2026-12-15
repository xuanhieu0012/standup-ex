import { z } from 'zod';

export const MemberUpdateSchema = z.object({
  name: z.string().describe('Team member name as spoken or shown in captions'),
  yesterday: z
    .array(z.string())
    .describe('What they did since the last standup. Empty if not mentioned.'),
  today: z
    .array(z.string())
    .describe('What they plan to do today. Empty if not mentioned.'),
  blockers: z
    .array(z.string())
    .describe('Blockers or help needed. Empty if none mentioned.'),
});

export const StandupNotesSchema = z.object({
  members: z.array(MemberUpdateSchema),
  other_notes: z
    .array(z.string())
    .describe(
      'Decisions, announcements or follow-ups not tied to one member. Empty if none.',
    ),
});

export type MemberUpdate = z.infer<typeof MemberUpdateSchema>;
export type StandupNotes = z.infer<typeof StandupNotesSchema>;

function bulletList(items: readonly string[]): string {
  return items.length === 0 ? '- (nothing mentioned)' : items.map((i) => `- ${i}`).join('\n');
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
  }
  if (notes.other_notes.length > 0) {
    parts.push(`## Other notes\n${bulletList(notes.other_notes)}`);
  }
  return parts.join('\n\n');
}
