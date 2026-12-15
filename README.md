# Standup AI

Chrome extension (Manifest V3, WXT, React, TypeScript) that turns a Google
Meet standup into **Yesterday / Today / Blockers notes for each team member**.

![Side panel with captured transcript and generated notes](docs/sidepanel.png)

*(Screenshot from the end-to-end test: a simulated Meet call and a stubbed
Claude reply.)*

## How it works

1. Open your standup in Google Meet and **turn on captions** (CC button, or
   press <kbd>c</kbd>).
2. Click the Standup AI toolbar icon. The side panel opens and detects the call.
3. **Start capture.** Standup AI reads Meet's live captions, including who
   said what, and builds a transcript in the side panel.
4. **Stop capture** when the standup ends. Fix the transcript if needed
   (**Edit**), or skip capturing and **paste a transcript** instead.
5. **Generate notes.** The transcript goes to the Claude API (your own key) and
   comes back as notes per person. **Copy Markdown** to paste into Slack, a doc
   or a ticket.

### Why captions instead of recording audio

The Claude API does not accept audio, so a recording would need a separate
speech-to-text service, plus speaker identification to tell people apart.
Meet's captions already provide both: the text, and the speaker's name. So
the extension records no audio and needs no tab-capture permission.

### Privacy

- Nothing runs on Meet until you press **Start capture**. The captions reader
  is injected into that one tab only then, and stops when you stop, leave the
  meeting or close the tab.
- The transcript, notes and settings are kept in `chrome.storage.local` on
  this device only.
- Data leaves the browser only when you click **Generate notes**, and only
  to the Claude API (`api.anthropic.com`), sent with your API key.
- Tell your team you're taking notes.

## Setup

1. Get a Claude API key at console.anthropic.com.
2. `npm install && npm run build`
3. Open `chrome://extensions`, turn on **Developer mode**, click **Load
   unpacked** and choose `.output/chrome-mv3`.
4. Pin Standup AI and click its icon. Under **Settings**, paste the API key
   and your name. Meet labels your own captions "You", and your name replaces
   it in the notes.

## Architecture

```
src/
├─ entrypoints/
│  ├─ background.ts            Service worker: Meet-tab detection, capture session, message routing
│  ├─ captions.content.ts      Captions reader (injected at runtime, not in the manifest)
│  └─ sidepanel/               Side panel page (React root + CSS)
├─ background/
│  ├─ active-meet-tab.ts       Tab -> { no-meet | meet-home | meet-call }
│  ├─ capture.ts               CaptureController: start/stop, caption updates, tab close/reload
│  ├─ request-handler.ts       Typed request dispatcher (one handler per request type)
│  └─ sender.ts                Who may send what: extension pages vs. the Meet tab
├─ content/
│  ├─ captions.ts              Meet caption DOM parsing + CaptionTracker (merges in-place rewrites)
│  └─ captions-runner.ts       MutationObserver loop, batching, retry
├─ sidepanel/                  UI: CapturePanel, TranscriptPanel, NotesPanel, SettingsPanel;
│                              generateNotes.ts (Claude API call)
└─ shared/
   ├─ messages.ts              Message protocol: RequestMap, EventMap, content commands, zod validation
   ├─ session.ts, storage.ts   Stored session/settings schemas and typed storage access
   ├─ transcript.ts, notes.ts  Transcript and notes models, formatting
   └─ meet.ts                  Google Meet URL parsing
```

**Data flow.** The side panel sends `capture/start` to the service worker. The
worker injects the captions reader into the Meet tab and tells it to start.
The reader sends batches of changed caption segments (`captions/update`, at
most once a second). The worker merges them into the session in
`chrome.storage.local`, and the side panel follows storage changes. All
service-worker operations on the session run one at a time, so updates and
stop never overwrite each other. The session lives in storage, so it survives
the service worker being suspended.

**Messaging.** Every message type is declared once in `src/shared/messages.ts`
with its payload type, zod schema and allowed sender. A missing handler is a
compile error. Incoming messages are validated before use. Caption updates
are accepted only from the Meet tab being captured, for the current session.

**Notes.** `generateNotes.ts` calls `claude-opus-5-5` through the Anthropic
TypeScript SDK with structured output (`betaZodOutputFormat`). The reply is
validated against the same zod schema the UI renders, so it can't come back
malformed. If the model declines, the API's server-side fallback retries on
another model. The call runs in the side panel; the key is the user's own and
goes only to `api.anthropic.com`.

### Permissions

| Permission | Why |
| --- | --- |
| `sidePanel` | The UI |
| `storage` | Transcript, notes and settings on this device |
| `scripting` | Inject the captions reader when a capture starts |
| `https://meet.google.com/*` | Detect a Meet call in the active tab; inject the reader |

No `tabs`, `tabCapture`, microphone or other-site access.

## Development

```sh
npm run dev        # dev build with hot reload, opens a Chrome instance
npm run build      # production build -> .output/chrome-mv3
npm run check      # typecheck (strict) + ESLint (strictTypeChecked) + Vitest
```

## Known limits

- **Meet's caption markup is undocumented and changes.** Every Meet-specific
  selector lives in `CAPTION_SELECTORS` (`src/content/captions.ts`), with a
  structural fallback. If a capture shows "Captions are off" while captions
  are on, update those selectors.
- Meet labels your own captions "You" in English; set **Your name** in Settings.
  In other Meet languages the label differs; the notes then use it as is.
- Caption accuracy is Meet's. Use **Edit** to fix names or terms before
  generating notes.
- One standup is kept at a time; starting a new capture replaces it. Copy the
  notes out first.
