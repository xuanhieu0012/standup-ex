/**
 * Offscreen document: PLACEHOLDER, not used in Phase 1.
 *
 * MV3 service workers have no DOM and cannot hold a MediaStream, so in Phase 2
 * the service worker will create this document with
 * `chrome.offscreen.createDocument({ reasons: ['USER_MEDIA'], ... })` to turn
 * a tab-capture stream into audio chunks. Nothing creates this page yet, and
 * the manifest does not request the "offscreen" permission.
 */
export {};
