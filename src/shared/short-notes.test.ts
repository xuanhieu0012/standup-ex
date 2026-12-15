import { describe, expect, it } from 'vitest';
import { formatTickets, notesToShortText, shortenItem } from './short-notes';

describe('formatTickets', () => {
  it('turns spoken ticket numbers into PREFIX-1234', () => {
    expect(formatTickets('Working primarily on I &T -3456', 'INT')).toBe('Working primarily on INT-3456');
    expect(formatTickets('work on IT 63, 75, which was', 'INT')).toBe('work on INT-6375, which was');
    expect(formatTickets('I work on 6474 fixing', 'int')).toBe('I work on INT-6474 fixing');
    expect(formatTickets('updates for 6307', 'INT')).toBe('updates for INT-6307');
  });

  it('leaves small numbers and text without a prefix alone', () => {
    expect(formatTickets('version 12 and version 13', 'INT')).toBe('version 12 and version 13');
    expect(formatTickets('I work on 6474', '')).toBe('I work on 6474');
    expect(formatTickets('already INT-6474', 'INT')).toBe('already INT-6474');
  });
});

describe('shortenItem', () => {
  it('cuts lead-ins and filler down to the point', () => {
    expect(shortenItem('Yesterday I was working primarily on I &T -3456', 'INT')).toBe('INT-3456');
    expect(shortenItem("Today I'm gonna go back to fix the grain track.")).toBe('Fix the grain track');
    expect(shortenItem('I did a bunch of sort of DevOps planning work.')).toBe('DevOps planning work');
    expect(shortenItem("I'm continuing on the pre-sort stuff")).toBe('Continue the pre-sort stuff');
  });
});

describe('notesToShortText', () => {
  it('writes first names, one line per section, sorted by name', () => {
    const text = notesToShortText(
      {
        members: [
          { name: 'Robert Woodall', yesterday: ['Upgrading high charts to the latest.'], today: [], blockers: [], unsorted: ['We will see'] },
          { name: 'Hieu Nguyen', yesterday: ['Yesterday PR roundup.', 'I work on 6474.'], today: ['Today I will fix the Gantt chart.'], blockers: ['Stuck on reporting download.'], unsorted: [] },
        ],
      },
      'INT',
    );
    expect(text).toBe(
      [
        'Hieu',
        ' Yesterday: PR roundup, INT-6474',
        ' Today: Fix the Gantt chart',
        ' Blockers: Stuck on reporting download',
        'Robert',
        ' Yesterday: Upgrading high charts to the latest',
        ' Today: -',
      ].join('\n'),
    );
  });
});

describe('heard in a real standup', () => {
  it('reads tickets said in parts, but not versions', () => {
    expect(formatTickets('adjustments on 64.10, which', 'INT')).toBe('adjustments on INT-6410, which');
    expect(formatTickets('the updates for 6.3.07.', 'INT')).toBe('the updates for INT-6307.');
    expect(formatTickets('upgrade to version 11.2.0', 'INT')).toBe('upgrade to version 11.2.0');
    expect(formatTickets('node 22.1', 'INT')).toBe('node 22.1');
  });

  it('splits "and then" into two points and drops bare lead-ins', () => {
    const text = notesToShortText(
      {
        members: [
          {
            name: 'Ryan Cole',
            yesterday: ['Yesterday I worked on,', 'devops planning'],
            today: [
              "Today I have a planning meeting and then I've got to discuss or I guess continuing on planning various upgrades.",
            ],
            blockers: [],
            unsorted: [],
          },
        ],
      },
      'INT',
    );
    expect(text).toBe(
      'Ryan\n Yesterday: Devops planning\n Today: Planning meeting, continue planning various upgrades',
    );
  });
});
