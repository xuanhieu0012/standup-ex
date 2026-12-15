// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RecordingPanel } from './RecordingPanel';

afterEach(cleanup);

describe('RecordingPanel', () => {
  it('disables every recording control', () => {
    render(<RecordingPanel />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('says plainly that recording is not implemented', () => {
    render(<RecordingPanel />);
    expect(screen.getByText('Not implemented yet')).toBeTruthy();
    expect(screen.getByText(/Nothing is being recorded/)).toBeTruthy();
  });
});
