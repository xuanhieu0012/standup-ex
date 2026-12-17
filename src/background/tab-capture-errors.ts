/** Why Chrome refused to record the tab, in plain words, with what to do. */
export function explainTabCaptureError(reason: string): string {
  if (/invoked|activeTab/i.test(reason)) {
    return (
      'Chrome needs you to call Standup AI on the Meet tab first. With the Meet tab showing, ' +
      'press Alt+Shift+S, or click the Standup AI icon in the toolbar (if that closes the side ' +
      'panel, click it again), then press Start. Reloading or reopening the Meet tab undoes this.'
    );
  }
  if (/active stream/i.test(reason)) {
    return (
      'This tab is already being recorded or shared, maybe by another extension or a recording ' +
      'that never stopped. Stop that, or reload the Meet tab, then press Start.'
    );
  }
  return `Chrome would not record this tab (${reason}). Try reloading the Meet tab, or use captions.`;
}
