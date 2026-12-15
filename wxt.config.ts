import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  // A visible folder (not the default hidden ".output"), so it's easy to
  // find in "Load unpacked": dist/chrome-mv3.
  outDir: 'dist',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Standup AI',
    description:
      'Turns Google Meet standups into Yesterday/Today notes per team member.',
    // Least privilege:
    // - sidePanel: host the UI in Chrome's side panel.
    // - storage: keep the transcript and settings on this device.
    // - scripting: inject the captions reader into a Meet tab only when the
    //   user starts a capture (no always-on content script).
    // - host access to meet.google.com only: read Meet tab URLs to detect a
    //   call, and allow the injection. No other site, no "tabs" permission.
    // - tabCapture + offscreen: audio mode only. Record the Meet tab (after
    //   you click the toolbar icon on it) in an offscreen document. Chrome
    //   shows its "this tab is being shared" indicator while it records.
    // No AI service is called: notes are sorted locally. "Open in ChatGPT /
    // Claude" just opens a new tab, which needs no permission.
    permissions: ['sidePanel', 'storage', 'scripting', 'tabCapture', 'offscreen'],
    host_permissions: ['https://meet.google.com/*'],
    // No popup: clicking the toolbar icon opens the side panel (see background).
    // Whisper runs as WebAssembly, which extension pages may only compile
    // with 'wasm-unsafe-eval'. Scripts still come only from the extension.
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
    action: {
      default_title: 'Open Standup AI',
    },
  },
});
