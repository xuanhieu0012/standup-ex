# Standup AI

Chrome extension (Manifest V3, WXT, React, TypeScript) that turns a Google
Meet standup into **Yesterday / Today / Blockers notes for each team member**.

![Side panel with captured transcript and sorted notes](docs/sidepanel.png)

*(Screenshot from the end-to-end test, with a simulated Meet call.)*

## How it works

1. Open your standup in Google Meet and **turn on captions** (CC button, or
   press <kbd>c</kbd>).
2. Click the Standup AI toolbar icon. The side panel opens and detects the call.
3. **Start capture.** Standup AI reads Meet's live captions, including who
   said what. As people talk, **Standup notes** fill in by themselves: one
   card per person with Yesterday, Today and Blockers.
4. **Stop capture** when the standup ends. Fix the transcript if needed
   (**Edit**), or skip capturing and **paste a transcript** instead.
5. Use the notes as they are (**Copy Markdown**), or polish the wording in an
   AI chat you already use. **Open in ChatGPT** or **Open in Claude** opens a
   new chat with a rewrite prompt, the notes and the transcript already
   filled in. **Copy prompt** copies the same text for any other assistant.

No AI runs inside the extension, and it needs no API key or account.

### How the notes are sorted

Captions tell us who said what, so grouping by person is exact. Each
person's words are split into sentences, and also at cue words inside
run-on captions ("…bug 42 today I'll do billing"). Each piece goes to:

- **Blockers** for "blocked", "stuck", "waiting on", "need help". "No
  blockers" and "nothing blocking me" are dropped.
- **Yesterday** for "yesterday", "last week", "since last standup", or
  "I finished / fixed / worked on / merged…".
- **Today** for "today", "this morning", "tomorrow", or "I'll / I'm going
  to / I plan to…".

A piece without a cue continues the previous section ("Yesterday I did X.
Added Y." puts both under Yesterday). Anything said before any cue goes to
**Unsorted**. People who said only a few words ("Thanks all") get no card.
Filler such as "um" and leading "so / and / okay" is removed.

Items stay in each person's own words, caption mistakes included. That is
what the "Open in ChatGPT / Claude" step is for, if you want it.

### Why captions instead of recording audio

Meet's captions already provide both the text and the speaker's name. A
recording would need a speech-to-text service plus speaker identification.
So the extension records no audio and needs no tab-capture permission.

### Privacy

- Nothing runs on Meet until you press **Start capture**. The captions reader
  is injected into that one tab only then, and stops when you stop, leave the
  meeting or close the tab.
- The transcript and settings are kept in `chrome.storage.local` on this
  device only. The extension sends nothing anywhere.
- "Open in ChatGPT / Claude" puts the prompt in a new tab's address and on
  your clipboard. It reaches that service only because you open it there.
  Long prompts don't fit in an address and are only copied: paste them into
  the chat that opens.
- Tell your team you're taking notes.

## Setup

1. `npm install && npm run build`
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load
   unpacked** and choose `.output/chrome-mv3`.
3. Pin Standup AI and click its icon. Under **Settings**, enter your name.
   Meet labels your own captions "You", and your name replaces it in the notes.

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
│                              chat.ts (open ChatGPT / Claude with the prompt)
└─ shared/
   ├─ messages.ts              Message protocol: RequestMap, EventMap, content commands, zod validation
   ├─ session.ts, storage.ts   Stored session/settings schemas and typed storage access
   ├─ sorter.ts                Keyword sorting into Yesterday / Today / Blockers
   ├─ transcript.ts, notes.ts  Transcript and notes models, Markdown, rewrite prompt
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

**Notes.** `sortTranscript` (`src/shared/sorter.ts`) derives the notes from
the transcript every time it changes, so they update live and always match
the transcript, including after edits. Nothing about the notes is stored.

### Permissions

| Permission | Why |
| --- | --- |
| `sidePanel` | The UI |
| `storage` | Transcript and settings on this device |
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
- Sorting relies on the usual standup phrasing. An update without cue words
  ends up under Unsorted, and a sentence like "yesterday's bug is fixed
  today" goes to whichever cue it hits first. Check the cards, or use the
  ChatGPT / Claude step to tidy up.
- Caption accuracy is Meet's. Use **Edit** to fix names or terms.
- Pre-filling ChatGPT and Claude uses their `?q=` link, which those sites
  support but may change. The prompt is always copied too, so pasting
  (Ctrl+V or ⌘V) still works.
- One standup is kept at a time; starting a new capture replaces it. Copy the
  notes out first.
