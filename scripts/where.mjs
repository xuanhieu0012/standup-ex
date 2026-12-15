// Prints the folder to load in chrome://extensions after a build.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve('dist', 'chrome-mv3');
if (existsSync(resolve(dir, 'manifest.json'))) {
  console.log(`\nExtension built. In chrome://extensions, click "Load unpacked" and choose:\n\n  ${dir}\n`);
} else {
  console.error(`\nNo build found at ${dir}. Run "npm run build" and check it for errors.\n`);
  process.exitCode = 1;
}
