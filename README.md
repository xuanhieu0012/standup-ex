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

### Audio mode (optional)

Captions mode is the default. If you'd rather not depend on captions, pick
**Audio recording** before you start:

1. Click the Standup AI toolbar icon, or press **Alt+Shift+S**, **while the
   Meet tab is showing** (Chrome only lets an extension record a tab after you
   call it on that tab). If the side panel was already open from another tab,
   do it anyway: click the icon twice if the first click closes the panel.
   Reloading the Meet tab, or joining in a new tab, means doing it again.
2. Choose **Audio recording**, and keep **Record my microphone too** on. The
   first time, **Allow microphone** opens a page where Chrome asks once.
3. **Start recording.** Chrome shows its "tab is being shared" indicator; you
   still hear the meeting. Standup AI also watches Meet's speaker highlight
   (and captions, if on) to note *who* spoke *when*.
4. **Stop recording**, then **Transcribe on this device**. Whisper runs in the
   side panel (WebGPU, or WebAssembly on the CPU). The model downloads once
   from Hugging Face (tiny ≈ 40 MB, base ≈ 80 MB, small ≈ 250 MB) and is
   cached; the audio never leaves your computer. Only the stretches where
   someone is talking are sent to Whisper, in pieces of up to 28 seconds cut
   at pauses, so silence doesn't turn into made-up "Okay." or "Thank you."
5. Each word gets the name Meet highlighted at that moment; your microphone
   is always you. Lines where the timeline was unclear are highlighted with
   a name picker: choose the right person, pick **Someone else…** to type a
   name, or press **Looks right**.
6. Standup AI also compares the voices behind each name. When one name's
   lines are clearly two different voices (Meet kept highlighting one person
   while another spoke), the odd ones are marked "The voice differs…", and
   one pick can fix all lines in that voice.

**Settings that help audio mode:**

- **Team members**: everyone who may speak, one per line. They appear in the
  name picker even if Meet never showed them, and Whisper and the notes
  writer are told how to spell them.
- **Words to expect**: project names and jargon (for example *Gantt chart*,
  *Math.js*, *Postgres*). Whisper is primed with them before each piece.
- **Ticket prefixes**: such as `INT`. Spoken ids like "I and T 64 80" are
  rewritten as `INT-6480`.

**Cleaning up.** The notes leave out chatter ("Good morning.", "Thank you.",
a name called out to hand over), and drop stretches where speech-to-text got
stuck repeating one word. If that happens with the **Words to expect** list,
that piece is transcribed again without it. Lines flagged as maybe someone
else's are listed under **Not sure who said this** until you pick a name.

**Best names: turn on captions.** Names come from Meet's captions (CC)
when they're on, and from the speaking highlight around each tile otherwise.
Meet's page changes often, so if the highlight can't be read (it looks "on"
for everyone), lines nobody could name are grouped by how they sound:
**Voice 1**, **Voice 2**… Pick a name for one line in a voice and the rest of
that voice follows. Set **Your name** in Settings so your own tile is never
counted as someone else.

**Names wrong?** After transcribing, **Download the speaker timeline** saves
who Meet marked as speaking and when, plus each line's name, with no audio or
words. It shows where the highlight went wrong.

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
   unpacked** and choose `.output/chrome-mv3`.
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
   ├─ speech.ts                Finds speech in a track and plans the pieces Whisper gets
   ├─ voice.ts                 Voice features per turn; flags one name with two voices
   ├─ vocabulary.ts            Whisper prompt, notes hints and ticket-id clean-up from Settings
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
panel decodes each track to 16 kHz, finds the speech (`speech.ts`), runs
Whisper in a Web Worker on each piece with word timestamps and a prompt built
from Settings (`vocabulary.ts`), and `buildTranscript` names each word from
the timeline (shifted for the highlight's lag), groups words into turns, marks
unclear turns uncertain, flags turns whose voice doesn't match the rest of
that name's turns (`voice.ts`), and labels mic words as you (dropping mic
words that are just the meeting's echo). Ticket ids are tidied last.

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
- Caption accuracy is Meet's. Use **Edit** to fix names or terms. Meet keeps
  correcting a caption while someone talks; Standup AI follows those
  corrections word by word, and cleans up lines that older versions stored
  as the same sentence repeated many times.
- If Alt+Shift+S is taken by another extension, Chrome leaves the shortcut
  unset; pick one at `chrome://extensions/shortcuts`.
- Pre-filling ChatGPT and Claude uses their `?q=` link, which those sites
  support but may change. The prompt is always copied too, so pasting
  (Ctrl+V or ⌘V) still works.
- **Audio mode's speaker names come from Meet's highlight**, whose markup is
  also undocumented: its selectors are in `SPEAKER_SELECTORS`
  (`src/content/speakers.ts`) and were not checked against live Meet. If the
  highlight isn't found, names come from captions (if on), else lines are
  marked uncertain for you to fix. Two people talking at once, or someone
  speaking in a muted tile, can get the wrong name. The voice check catches
  some of these, but it only says *that* a name looks wrong, not who it is,
  and it needs about 8 seconds of each voice. Two people on one microphone
  sound like one voice to it.
- Whisper's spelling of names and jargon improves with **Team members** and
  **Words to expect**, but it can still mishear them; **Accurate (small)**
  hears more correctly than the default, at the cost of a bigger download and
  slower transcription.
- Transcribing on the CPU can take several minutes for a long standup with
  the larger models; WebGPU is faster, and **Fast (tiny)** is quickest. Whisper models here are English-only.
- One standup is kept at a time; starting a new capture replaces it. Copy the
  notes out first.
