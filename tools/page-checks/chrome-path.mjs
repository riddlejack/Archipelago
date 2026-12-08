// Which Chrome the agents' headless checks run (November 6, 2026).
//
// A headless Chrome started from /Applications/Google Chrome.app registers with macOS as "Google Chrome" (bundle id
// com.google.Chrome). While one runs, a click on the Chrome icon goes to that hidden instance, and Jack gets no window
// or a headless one (November 6). So the checks run Google's Chrome for Testing: the same browser and version line,
// built for automation, under its own bundle id (com.google.chrome.for.testing), so it never takes a click meant for
// his browser. (A renamed copy of his Chrome doesn't start: Chrome finds its framework by its bundle id.)
//
// Install or refresh it with ~/.local/bin/chrome-agents-refresh (the build nearest his Chrome's version).
// AGENT_CHROME=<path> overrides; AGENT_CHROME=stock runs /Applications' Chrome as before. Without the install, the
// checks run /Applications' Chrome, as before.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const STOCK_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const AGENTS_APP = join(homedir(), '.local/share/chrome-agents/chrome-mac-arm64/Google Chrome for Testing.app');
const AGENTS_CHROME = join(AGENTS_APP, 'Contents/MacOS/Google Chrome for Testing');

const version = (app) => {
  try { return /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)</.exec(readFileSync(join(app, 'Contents/Info.plist'), 'utf8'))?.[1]; } catch { return undefined; }
};

function pick() {
  const env = process.env.AGENT_CHROME;
  if (env === 'stock') return STOCK_CHROME;
  if (env) return env;
  if (!existsSync(AGENTS_CHROME)) return STOCK_CHROME;
  const mine = version(AGENTS_APP)?.split('.').slice(0, 3).join('.'), his = version('/Applications/Google Chrome.app')?.split('.').slice(0, 3).join('.');
  if (mine && his && mine !== his) console.error(`chrome-path: the agents' Chrome is ${mine}, his is ${his}; run chrome-agents-refresh to match`);
  return AGENTS_CHROME;
}

export const CHROME = pick();
