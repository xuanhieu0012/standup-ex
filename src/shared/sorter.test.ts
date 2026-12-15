import { describe, expect, it } from 'vitest';
import { sortTranscript, splitIntoPieces } from './sorter';

let n = 0;
const seg = (speaker: string, text: string) => ({ id: String(n), speaker, text, startedAt: n++ });

describe('splitIntoPieces', () => {
  it('splits sentences and run-on captions at time cues', () => {
    expect(
      splitIntoPieces('Yesterday I fixed the login bug today I will start on billing. Also reviews'),
    ).toEqual(['Yesterday I fixed the login bug', 'today I will start on billing.', 'Also reviews']);
  });

  it('keeps the subject with "blocked" when splitting a run-on', () => {
    expect(splitIntoPieces('today the billing API I am blocked on staging')).toEqual([
      'today the billing API',
      'I am blocked on staging',
    ]);
    expect(splitIntoPieces("Today search, I'm still stuck on CI")).toEqual([
      'Today search,',
      "I'm still stuck on CI",
    ]);
  });

  it('keeps a lone leading cue with what follows', () => {
    expect(splitIntoPieces('Today, billing.')).toEqual(['Today, billing.']);
  });
});

describe('sortTranscript', () => {
  it('sorts a typical update into sections', () => {
    const notes = sortTranscript(
      [
        seg('Ana', 'Um so yesterday I finished the login page. And fixed bug 42.'),
        seg('Ana', "Today I'm going to pair with Ben on billing."),
        seg('Ana', "I'm blocked on staging database access."),
      ],
      '',
    );
    expect(notes.members).toEqual([
      {
        name: 'Ana',
        yesterday: ['Yesterday I finished the login page.', 'Fixed bug 42.'],
        today: ["Today I'm going to pair with Ben on billing."],
        blockers: ["I'm blocked on staging database access."],
        unsorted: [],
      },
    ]);
  });

  it('handles captions without punctuation', () => {
    const [ben] = sortTranscript(
      [seg('Ben', 'yesterday code reviews and the deploy script today the billing API no blockers')],
      '',
    ).members;
    expect(ben).toMatchObject({
      yesterday: ['Yesterday code reviews and the deploy script'],
      today: ['Today the billing API'],
      blockers: [],
    });
  });

  it('does not record "no blockers" as a blocker', () => {
    const [cy] = sortTranscript(
      [seg('Cy', 'Yesterday I did the docs. Today more docs. No blockers.'), seg('Cy', 'Nothing blocking me.')],
      '',
    ).members;
    expect(cy?.blockers).toEqual([]);
    expect(cy?.today).toEqual(['Today more docs.']);
  });

  it('uses the user name for "You" and merges their segments', () => {
    const notes = sortTranscript(
      [seg('You', 'Yesterday I merged the PR.'), seg('Ana', 'Today tests.'), seg('You', 'Today I will deploy.')],
      'Sam',
    );
    expect(notes.members.map((m) => m.name)).toEqual(['Sam', 'Ana']);
    expect(notes.members[0]).toMatchObject({
      yesterday: ['Yesterday I merged the PR.'],
      today: ['Today I will deploy.'],
    });
  });

  it('keeps uncued updates as unsorted, and drops short chatter', () => {
    const notes = sortTranscript(
      [
        seg('Lead', 'Okay Ana, you are next.'),
        seg('Dee', 'Mostly I have been looking into the flaky integration tests on the payments service and the retry logic there'),
      ],
      '',
    );
    expect(notes.members.map((m) => m.name)).toEqual(['Dee']);
    expect(notes.members[0]?.unsorted).toHaveLength(1);
  });

  it('carries a section across sentences until a new cue', () => {
    const [ana] = sortTranscript(
      [seg('Ana', 'Yesterday I worked on search. Added filters. Wrote tests. Today I will ship it.')],
      '',
    ).members;
    expect(ana?.yesterday).toEqual(['Yesterday I worked on search.', 'Added filters.', 'Wrote tests.']);
    expect(ana?.today).toEqual(['Today I will ship it.']);
  });

  it('skips empty segments and returns nothing for an empty transcript', () => {
    expect(sortTranscript([seg('Ana', '  ')], '').members).toEqual([]);
  });
});

describe('sortTranscript: real-meeting noise', () => {
  const seg = (speaker: string, text: string, i: number) => ({ id: String(i), speaker, text, startedAt: i });

  it('drops chatter, dots and stray words, and repairs cut-off sentences', () => {
    const notes = sortTranscript(
      [
        seg('Mark ToddMark Todd', 'Yesterday I was working on performance improvements. I had a discussion with. Nicole.', 0),
        seg('Mark ToddMark Todd', "I'm continuing on the pre-sort stuff. Today. Mike. That's all. Never mind. Thank you.", 1),
        seg('You', 'Yes, I\'m ready. . . Yesterday PR roundup. Today I\'m going to fix the Gantt chart.', 2),
        seg('Mike Medford', 'Am I audible? Good, good, good. Yesterday I worked on 6375. Roger.', 3),
      ],
      'Hieu',
    );
    expect(notes.members.map((m) => m.name)).toEqual(['Mark Todd', 'Hieu', 'Mike Medford']);
    const [mark, hieu, mike] = notes.members;
    expect(mark?.yesterday).toEqual([
      'Yesterday I was working on performance improvements.',
      'I had a discussion with Nicole.',
    ]);
    expect(mark?.today).toEqual(["I'm continuing on the pre-sort stuff."]);
    expect(mark?.unsorted).toEqual([]);
    expect(hieu?.unsorted).toEqual([]);
    expect(hieu?.today).toEqual(["Today I'm going to fix the Gantt chart."]);
    expect(mike?.yesterday).toEqual(['Yesterday I worked on 6375.']);
    expect(mike?.unsorted).toEqual([]);
  });
});
