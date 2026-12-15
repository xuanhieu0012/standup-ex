import { CapturePanel } from './CapturePanel';
import { MeetStatus } from './MeetStatus';
import { NotesPanel } from './NotesPanel';
import { SettingsPanel } from './SettingsPanel';
import { TranscriptPanel } from './TranscriptPanel';
import { useActiveMeetTab } from './useActiveMeetTab';
import { useSession, useSettings } from './useStorage';

export function App() {
  const meetTab = useActiveMeetTab();
  const session = useSession();
  const settings = useSettings();

  if (!session.loaded || !settings.loaded) {
    return <main className="app" aria-busy="true" />;
  }

  return (
    <main className="app">
      <header className="app__header">
        <h1>Standup AI</h1>
        <MeetStatus state={meetTab} />
      </header>
      <CapturePanel
        activeTab={meetTab.status === 'ready' ? meetTab.activeTab : null}
        session={session.value}
      />
      <TranscriptPanel session={session.value} />
      <NotesPanel session={session.value} settings={settings.value} />
      <SettingsPanel
        key={`${settings.value.apiKey}\u0000${settings.value.userName}`}
        settings={settings.value}
      />
    </main>
  );
}
