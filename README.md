# Standup AI

Chrome extension (Manifest V3, WXT, React, TypeScript) that will turn Google
Meet standups into Yesterday/Today notes per team member.

**Status: Phase 1 (skeleton).** The side panel detects the active Google Meet
call. Recording, transcription and AI summaries are **not implemented**. The
recording controls are disabled and labelled as such.

## Architecture

```
src/
├─ entrypoints/                 WXT entrypoints (each becomes part of the build)
│  ├─ background.ts             Service worker: wiring only (listeners, side panel behaviour)
│  ├─ sidepanel/                Side panel page (React root + CSS)
│  └─ offscreen/                PLACEHOLDER offscreen document for Phase 2 audio capture
├─ background/                  Service worker logic, pure and unit-tested
│  ├─ active-meet-tab.ts        Tab -> { no-meet | meet-home | meet-call }
│  ├─ request-handler.ts        Typed request dispatcher (one handler per request type)
│  └─ sender.ts                 Accepts messages only from this extension's own pages
├─ sidepanel/                   Side panel UI and its messaging client
│  ├─ messaging.ts              sendRequest() / onExtensionEvent()
│  ├─ useActiveMeetTab.ts       Initial request + live change events
│  └─ MeetStatus, RecordingPanel, NotesPanel, App
└─ shared/
   ├─ messages.ts               Message protocol: RequestMap, EventMap, runtime guards
   └─ meet.ts                   Google Meet URL parsing
```

| Context | Role now | Role later |
| --- | --- | --- |
| Service worker | Owns Meet-tab detection, answers requests, broadcasts tab changes | Orchestrates capture, offscreen lifecycle, AI calls |
| Side panel | Shows Meet status, disabled recording UI, notes placeholder | Controls recording, shows notes |
| Offscreen document | Built but never created | Holds the tab-capture `MediaStream`, encodes audio |

### Messaging

All messages go through `browser.runtime.sendMessage` and are defined in
`src/shared/messages.ts`:

- **Requests** (side panel → service worker) are declared in `RequestMap` with
  payload and response types. The service worker's handler map is typed so a
  missing handler is a compile error. Responses are `{ ok: true, data }` or
  `{ ok: false, error }`.
- **Events** (service worker → side panel) are declared in `EventMap`. They're
  fire-and-forget; a closed side panel is not an error.
- Messages arrive as `unknown` and are validated at runtime before use.

Current messages: request `meet/get-active-tab`, event `meet/active-tab-changed`.

### Permissions

- `sidePanel`: the UI.
- Host access to `https://meet.google.com/*` only: lets the service worker
  read the URL of Meet tabs to detect a call. Other tabs' URLs stay hidden, so
  the broad `tabs` permission isn't needed.

## Commands

```sh
npm install        # also runs `wxt prepare` (generates .wxt/ types)
npm run dev        # dev build with hot reload, opens a Chrome instance
npm run build      # production build -> .output/chrome-mv3
npm run typecheck  # tsc --noEmit (strict)
npm run lint       # ESLint (typescript-eslint strictTypeChecked + react-hooks)
npm test           # Vitest
npm run check      # typecheck + lint + test
```

## Load in Chrome

1. `npm run build`
2. Open `chrome://extensions`, turn on **Developer mode**.
3. **Load unpacked** → select `.output/chrome-mv3`.
4. Pin Standup AI and click its toolbar icon: the side panel opens.
