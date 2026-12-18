import { describe, expect, it } from 'vitest';
import { sortTranscript, splitIntoPieces, UNSURE_SPEAKER } from './sorter';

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

  it('leaves out chatter, roll calls and speech-to-text glitches', () => {
    const notes = sortTranscript(
      [
        seg('Mark Todd', 'Good morning. Today I review the pricing work. Thank you. Mike. Robert?'),
        seg('Mike Medford', `Yesterday I merged the chart PRs. ${'P -P '.repeat(12)}Hahaha. The next one.`),
        seg('Mike Medford', 'Today I look at ticket 6484.'),
      ],
      '',
    );
    expect(notes.members).toEqual([
      { name: 'Mark Todd', yesterday: [], today: ['Today I review the pricing work.'], blockers: [], unsorted: [] },
      {
        name: 'Mike Medford',
        yesterday: ['Yesterday I merged the chart PRs.'],
        today: ['Today I look at ticket 6484.'],
        blockers: [],
        unsorted: [],
      },
    ]);
  });

  it('keeps lines that may be someone else\'s apart, at the end', () => {
    const notes = sortTranscript(
      [
        { ...seg('Mike', 'Yesterday I did the compose file.'), uncertain: true },
        seg('Ana', 'Yesterday I fixed search.'),
      ],
      '',
    );
    expect(notes.members.map((m) => [m.name, m.yesterday])).toEqual([
      ['Ana', ['Yesterday I fixed search.']],
      [UNSURE_SPEAKER, ['Yesterday I did the compose file.']],
    ]);
  });

  it('keeps lines grouped by voice under that voice until they are named', () => {
    const notes = sortTranscript(
      [
        { ...seg('Voice 1', 'Yesterday I did the compose file.'), uncertain: true, voiceGroup: 'Voice 1' },
        { ...seg('Voice 2', 'Today I will fix search.'), uncertain: true, voiceGroup: 'Voice 2' },
      ],
      '',
    );
    expect(notes.members.map((m) => [m.name, m.yesterday, m.today])).toEqual([
      ['Voice 1', ['Yesterday I did the compose file.'], []],
      ['Voice 2', [], ['Today I will fix search.']],
    ]);
  });
});
