/**
 * Recording controls. Audio capture is not implemented yet (Phase 2), so every
 * control is disabled and labelled as such. Nothing here records anything.
 */
export function RecordingPanel() {
  return (
    <section className="card" aria-labelledby="recording-heading">
      <header className="card__header">
        <h2 id="recording-heading">Recording</h2>
        <span className="badge">Not implemented yet</span>
      </header>

      <p id="recording-note" className="muted">
        Audio capture is planned for Phase 2. Nothing is being recorded.
      </p>

      <div className="controls">
        <button type="button" disabled aria-describedby="recording-note">
          Start recording
        </button>
        <button type="button" disabled aria-describedby="recording-note">
          Stop
        </button>
      </div>
    </section>
  );
}
