import { MeetStatus } from './MeetStatus';
import { NotesPanel } from './NotesPanel';
import { RecordingPanel } from './RecordingPanel';
import { useActiveMeetTab } from './useActiveMeetTab';

export function App() {
  const meetTab = useActiveMeetTab();

  return (
    <main className="app">
      <header className="app__header">
        <h1>Standup AI</h1>
        <MeetStatus state={meetTab} />
      </header>
      <RecordingPanel />
      <NotesPanel />
    </main>
  );
}
