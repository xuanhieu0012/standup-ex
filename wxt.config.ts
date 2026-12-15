import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Standup AI',
    description:
      'Turns Google Meet standups into Yesterday/Today notes per team member.',
    // Least privilege for Phase 1:
    // - sidePanel: host the UI in Chrome's side panel.
    // - host access to meet.google.com only: lets the service worker read the
    //   URL of Meet tabs (and nothing else) to detect an active call, without
    //   the broad "tabs" permission.
    // Phase 2 will add what audio capture needs (e.g. tabCapture, offscreen).
    permissions: ['sidePanel'],
    host_permissions: ['https://meet.google.com/*'],
    // No popup: clicking the toolbar icon opens the side panel (see background).
    action: {
      default_title: 'Open Standup AI',
    },
  },
});
