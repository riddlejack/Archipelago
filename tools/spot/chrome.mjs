// Where Chrome is on this computer, or undefined.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function chrome() {
  const at = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap((e) => (process.env[e] ? [join(process.env[e], 'Google/Chrome/Application/chrome.exe')] : []))];
  for (const r of [process.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', join(homedir(), '.cache/ms-playwright')]) if (r && existsSync(r)) for (const d of readdirSync(r)) at.push(join(r, d, 'chrome-linux', 'chrome'), join(r, d, 'chrome-linux64', 'chrome'));
  return at.find((p) => p && existsSync(p));
}
