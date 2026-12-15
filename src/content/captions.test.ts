// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CaptionTracker,
  findCaptionsRegion,
  mergeCaptionText,
  readCaptionBlocks,
} from './captions';

function html(markup: string): Document {
  document.body.innerHTML = markup;
  return document;
}

/** Meet-like markup with known class names. */
function meetCaptions(turns: [string, string][]): string {
  return `
    <div role="region" aria-label="Captions">
      <div class="wrapper">
        ${turns
          .map(
            ([name, text]) => `
          <div class="block">
            <img alt="" />
            <div class="KcIKyf"><span class="NWpY1d">${name}</span></div>
            <div class="bh44bd">${text}</div>
          </div>`,
          )
          .join('')}
      </div>
    </div>`;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('findCaptionsRegion', () => {
  it('finds the labelled captions region', () => {
    const doc = html(`<div role="region" aria-label="Chat"></div>${meetCaptions([])}`);
    expect(findCaptionsRegion(doc)?.getAttribute('aria-label')).toBe('Captions');
  });

  it('ignores a generic region with no captions in it', () => {
    const doc = html('<div role="region" tabindex="0"><p>Participants</p></div>');
    expect(findCaptionsRegion(doc)).toBeNull();
  });

  it('accepts a generic region that holds caption speakers', () => {
    const doc = html(
      '<div role="region" tabindex="0"><div><span class="NWpY1d">Ana</span><div class="bh44bd">hi</div></div></div>',
    );
    expect(findCaptionsRegion(doc)).not.toBeNull();
  });

  it('returns null when captions are off', () => {
    expect(findCaptionsRegion(html('<main>Meet</main>'))).toBeNull();
  });
});

describe('readCaptionBlocks', () => {
  it('reads speaker and text from known classes', () => {
    const doc = html(
      meetCaptions([
        ['Ana Lima', 'Yesterday I finished the  login page.'],
        ['Ben', 'Today I am on billing'],
      ]),
    );
    const region = findCaptionsRegion(doc);
    expect(region).not.toBeNull();
    if (!region) return;
    expect(readCaptionBlocks(region).map(({ speaker, text }) => ({ speaker, text }))).toEqual([
      { speaker: 'Ana Lima', text: 'Yesterday I finished the login page.' },
      { speaker: 'Ben', text: 'Today I am on billing' },
    ]);
  });

  it('falls back to structure when class names are unknown', () => {
    const doc = html(`
      <div role="region" aria-label="Captions"><div>
        <div class="x1"><img alt=""/><div><span class="y">Ana</span></div><div class="z"><span>Fixed the build</span> <span>and the tests</span></div></div>
        <div class="x1"><div><span class="y">Ben</span></div><div class="z"><span>Reviewing PRs</span></div></div>
      </div></div>`);
    const region = findCaptionsRegion(doc);
    if (!region) throw new Error('no region');
    expect(readCaptionBlocks(region).map(({ speaker, text }) => ({ speaker, text }))).toEqual([
      { speaker: 'Ana', text: 'Fixed the build and the tests' },
      { speaker: 'Ben', text: 'Reviewing PRs' },
    ]);
  });
});

describe('mergeCaptionText', () => {
  it.each([
    ['', 'hello', 'hello'],
    ['hello', 'hello there', 'hello there'],
    ['I worked on the logn page', 'I worked on the login page today', 'I worked on the login page today'],
    ['hello there', '', 'hello there'],
    ['hello there friend', 'there friend', 'hello there friend'],
  ])('%j + %j -> %j', (previous, next, expected) => {
    expect(mergeCaptionText(previous, next)).toBe(expected);
  });

  it('appends when Meet drops the start of a long turn', () => {
    const previous = 'Yesterday I finished the migration script and started on the review';
    const next = 'started on the review of the API changes for billing';
    expect(mergeCaptionText(previous, next)).toBe(
      'Yesterday I finished the migration script and started on the review of the API changes for billing',
    );
  });

  it('appends unrelated new text', () => {
    expect(mergeCaptionText('First sentence here.', 'Totally different words')).toBe(
      'First sentence here. Totally different words',
    );
  });
});

describe('CaptionTracker', () => {
  it('creates a segment per block and reports only changes', () => {
    const doc = html(meetCaptions([['Ana', 'Yesterday I']]));
    const region = findCaptionsRegion(doc);
    if (!region) throw new Error('no region');
    const tracker = new CaptionTracker('s1');

    const first = tracker.scan(readCaptionBlocks(region), 1000);
    expect(first).toEqual([{ id: 's1-0', speaker: 'Ana', text: 'Yesterday I', startedAt: 1000 }]);

    // Same text again: nothing changed.
    expect(tracker.scan(readCaptionBlocks(region), 1500)).toEqual([]);

    // Meet grows the same block in place.
    const text = region.querySelector('.bh44bd');
    if (text) text.textContent = 'Yesterday I fixed the deploy';
    expect(tracker.scan(readCaptionBlocks(region), 2000)).toEqual([
      { id: 's1-0', speaker: 'Ana', text: 'Yesterday I fixed the deploy', startedAt: 1000 },
    ]);

    // A new speaker block appears.
    region.firstElementChild?.insertAdjacentHTML(
      'beforeend',
      '<div class="block"><span class="NWpY1d">Ben</span><div class="bh44bd">Me next</div></div>',
    );
    expect(tracker.scan(readCaptionBlocks(region), 3000)).toEqual([
      { id: 's1-1', speaker: 'Ben', text: 'Me next', startedAt: 3000 },
    ]);
  });

  it('skips blocks with no text yet', () => {
    const doc = html(meetCaptions([['Ana', '']]));
    const region = findCaptionsRegion(doc);
    if (!region) throw new Error('no region');
    expect(new CaptionTracker('s').scan(readCaptionBlocks(region), 0)).toEqual([]);
  });
});
