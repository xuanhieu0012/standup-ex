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
5. **Copy short notes** gives the format teams post (first names, one
   "Yesterday: …" and "Today: …" line each, ticket numbers like INT-6474 if
   you set a **Ticket prefix** in Settings). Or use the notes as they are
   (**Copy Markdown**), or polish the wording in an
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

### Audio mode (optional)

Captions mode is the default. If you'd rather not depend on captions, pick
**Audio recording** before you start:

1. Click the Standup AI toolbar icon **while the Meet tab is showing**, even if
   the panel is already open (Chrome
   only lets an extension record a tab after you invoke it there).
2. Choose **Audio recording**, and keep **Record my microphone too** on. The
   first time, **Allow microphone** opens a page where Chrome asks once.
3. **Start recording.** Chrome shows its "tab is being shared" indicator; you
   still hear the meeting. Standup AI also watches Meet's speaker highlight
   (and captions, if on) to note *who* spoke *when*.
4. **Stop recording**, then **Transcribe on this device**. Whisper runs in the
   side panel (WebGPU, or WebAssembly on the CPU). The model downloads once
   from Hugging Face (tiny ≈ 40 MB, base ≈ 80 MB, small ≈ 250 MB) and is
   cached; the audio never leaves your computer.
5. Each word gets the name Meet highlighted at that moment; your microphone
   is always you. Lines where the timeline was unclear are highlighted with
   a name picker: choose the right person or press **Looks right**.

The recording (meeting and mic as separate tracks) can be played back and
downloaded. Only the latest one is kept, in IndexedDB on this device.

### Privacy

- Nothing runs on Meet until you press **Start capture** (or **Start
  recording**). Audio mode is off unless you choose it for that standup. The captions reader
  is injected into that one tab only then, and stops when you stop, leave the
  meeting or close the tab.
- The transcript and settings are kept in `chrome.storage.local`, and audio
  in IndexedDB, on this device only. The extension sends nothing anywhere;
  the only download is the Whisper model, the first time you transcribe.
- "Open in ChatGPT / Claude" puts the prompt in a new tab's address and on
  your clipboard. It reaches that service only because you open it there.
  Long prompts don't fit in an address and are only copied: paste them into
  the chat that opens.
- Tell your team you're taking notes, and that you're recording if you use audio mode.

## Setup

1. `npm install && npm run build`
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load
   unpacked** and choose the `dist/chrome-mv3` folder (the build prints its
   full path).
3. Pin Standup AI and click its icon. Under **Settings**, enter your name.
   Meet labels your own captions "You", and your name replaces it in the notes.

## Architecture

```
src/
├─ entrypoints/
│  ├─ background.ts            Service worker: Meet-tab detection, capture session, message routing
│  ├─ captions.content.ts      Captions + speaker-highlight reader (injected at runtime)
│  ├─ offscreen/               Offscreen document that records the tab and mic (audio mode)
│  ├─ microphone/              Page that asks Chrome for microphone access once
│  └─ sidepanel/               Side panel page (React root + CSS)
├─ background/
│  ├─ active-meet-tab.ts       Tab -> { no-meet | meet-home | meet-call }
│  ├─ capture.ts               CaptureController: start/stop, caption updates, tab close/reload
│  ├─ offscreen.ts             tabCapture stream id + offscreen recorder start/stop
│  ├─ request-handler.ts       Typed request dispatcher (one handler per request type)
│  └─ sender.ts                Who may send what: extension pages vs. the Meet tab
├─ content/
│  ├─ captions.ts              Meet caption DOM parsing + CaptionTracker (merges in-place rewrites)
│  ├─ captions-runner.ts       MutationObserver loop, speaker sampling, batching, retry
│  └─ speakers.ts              Participant names + who Meet highlights as speaking
├─ offscreen/recorder.ts       MediaRecorder per track (tab, mic) -> IndexedDB chunks
├─ transcribe/                 Whisper worker (Transformers.js), decoding, words -> named turns
├─ sidepanel/                  UI: CapturePanel, AudioPanel, TranscriptPanel, NotesPanel, SettingsPanel;
│                              chat.ts (open ChatGPT / Claude with the prompt)
└─ shared/
   ├─ messages.ts              Message protocol: RequestMap, EventMap, content commands, zod validation
   ├─ session.ts, storage.ts   Stored session/settings schemas and typed storage access
   ├─ sorter.ts                Keyword sorting into Yesterday / Today / Blockers
   ├─ timeline.ts              Speaker intervals (who was marked speaking, when)
   ├─ attribution.ts           Whisper words + timeline -> turns with names and confidence
   ├─ handoffs.ts              Names called out between updates ("Mike." … "Ryan.") -> turns
   ├─ audio-store.ts           IndexedDB storage for recorded audio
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

**Audio mode.** On `capture/start` with `mode: 'audio'` the worker gets a
stream id for the tab (`chrome.tabCapture.getMediaStreamId`), opens the
offscreen document and tells it to record. The offscreen document records the
tab and the mic as two tracks in one-second chunks to IndexedDB and plays the
tab audio back. Meanwhile the content script sends speaker intervals
(`activity`) from Meet's highlight and caption labels. After Stop, the side
panel decodes each track to 16 kHz, runs Whisper in a Web Worker with word
timestamps, and `buildTranscript` names each word: first from captions
labels, then from hand-offs (`findHandoffs`: the host saying the next person's
name, matched loosely to the participant list since Whisper misspells names),
then from the highlight timeline (shifted for its lag). It groups words into turns, marks unclear turns
uncertain, and labels mic words as you (dropping mic words that are just the
meeting's echo).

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
| `tabCapture` | Audio mode: record the Meet tab's audio |
| `offscreen` | Audio mode: hold the recording in an offscreen document |

No `tabs` or other-site access. The microphone is asked for only if you
choose to record it. The extension pages allow `'wasm-unsafe-eval'` so
Whisper can run as WebAssembly; scripts still load only from the extension.

## Development

```sh
npm run dev        # dev build with hot reload, opens a Chrome instance
npm run build      # production build -> dist/chrome-mv3 (prints the full path)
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
- **Names in audio mode.** The most reliable sources are captions labels
  and the host calling the next person by name ("Mike." … "Ryan."): each
  update goes to whoever was called, until the next name. The first speaker,
  whom nobody called, is pre-filled when exactly one participant was never
  called, and flagged for you to confirm. Without either, names come from
  which video tile Meet animates as speaking (`src/content/speakers.ts`);
  if that looks wrong (one person "speaking" most of the meeting, or
  disagreeing with the names called), it is ignored and lines are left for
  you to name. Questions from others during someone's update are given to
  that person.
- Transcribing on the CPU can take several minutes for a long standup with
  the larger models; WebGPU is faster, and **Fast (tiny)** is quickest. Whisper models here are English-only.
- One standup is kept at a time; starting a new capture replaces it. Copy the
  notes out first.
