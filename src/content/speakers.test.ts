// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { readActiveSpeakers, readParticipants } from './speakers';

function page(tiles: string): Document {
  document.body.innerHTML = tiles;
  return document;
}

const tile = (name: string, inner = '') =>
  `<div data-participant-id="${name}"><span class="zWGUib">${name}${name}</span>${inner}</div>`;

describe('readActiveSpeakers', () => {
  it('reads the tile that shows the speaking highlight', () => {
    const doc = page(tile('Ana') + tile('Ben', '<div class="kssMZb"></div>') + tile('Cy'));
    expect(readActiveSpeakers(doc)).toEqual(['Ben']);
    expect(readParticipants(doc)).toEqual(['Ana', 'Ben', 'Cy']);
  });

  it('ignores a "speaking" element that every tile has', () => {
    // .oZRSLe sits in every tile all the time; .kssMZb is the real highlight.
    const always = '<div class="oZRSLe"></div>';
    const doc = page(
      tile('Ana', always) + tile('Ben', always + '<div class="kssMZb"></div>') + tile('Cy', always) + tile('Dee', always),
    );
    expect(readActiveSpeakers(doc)).toEqual(['Ben']);
  });

  it('reports nobody when the only match is on every tile', () => {
    const always = '<div class="oZRSLe"></div>';
    const doc = page(tile('Ana', always) + tile('Ben', always) + tile('Cy', always));
    expect(readActiveSpeakers(doc)).toEqual([]);
  });

  it('still reads two people talking at once in a bigger call', () => {
    const on = '<div class="kssMZb"></div>';
    const doc = page(tile('Ana', on) + tile('Ben', on) + tile('Cy') + tile('Dee') + tile('Eve'));
    expect(readActiveSpeakers(doc)).toEqual(['Ana', 'Ben']);
  });
});
