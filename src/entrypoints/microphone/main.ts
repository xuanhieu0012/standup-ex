/**
 * Asks Chrome for microphone access on the extension's own origin. The side
 * panel and offscreen document can't show the permission prompt themselves;
 * once allowed here, the offscreen recorder can use the mic.
 */
const status = document.getElementById('status');
const button = document.getElementById('allow');

function show(text: string, kind: 'ok' | 'error'): void {
  if (!status) return;
  status.textContent = text;
  status.className = kind;
}

async function allow(): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
    show('Microphone allowed. You can close this tab and go back to the side panel.', 'ok');
  } catch (error: unknown) {
    const denied = error instanceof DOMException && error.name === 'NotAllowedError';
    show(
      denied
        ? 'Chrome blocked the microphone. Click the icon at the right of the address bar to allow it, then try again.'
        : `Could not open the microphone: ${error instanceof Error ? error.message : String(error)}`,
      'error',
    );
  }
}

button?.addEventListener('click', () => void allow());
