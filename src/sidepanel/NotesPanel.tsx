/** Placeholder for the Yesterday/Today notes per team member. */
export function NotesPanel() {
  return (
    <section className="card" aria-labelledby="notes-heading">
      <header className="card__header">
        <h2 id="notes-heading">Standup notes</h2>
      </header>
      <p className="muted">
        Yesterday / Today notes for each team member will appear here once
        recording and summarisation are implemented.
      </p>
    </section>
  );
}
