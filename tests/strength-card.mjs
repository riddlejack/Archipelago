// What does the page think of this computer's graphics card (viewer/src/less.ts)?   node --experimental-strip-types --no-warnings tests/strength-card.mjs [--browser webkit]
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { execSync } from 'node:child_process';

const kind = process.argv.includes('webkit') ? 'webkit' : 'chromium', real = process.platform !== 'linux';
const need = createRequire(`${execSync('npm root -g').toString().trim()}/`);
let pw; try { pw = need('playwright'); } catch { pw = need('playwright-core'); }
const code = stripTypeScriptTypes(await readFile(new URL('../viewer/src/less.ts', import.meta.url), 'utf8'));
const server = createServer((q, r) => { r.setHeader('content-type', q.url === '/less' ? 'text/javascript' : 'text/html'); r.end(q.url === '/less' ? code : '<title>card</title>'); }).listen(0);
const soft = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'];
const browser = await pw[kind].launch({ executablePath: process.env.CHROME || undefined, ...(kind === 'chromium' ? { ...(real ? { channel: 'chrome', headless: false } : {}), args: real ? [] : soft } : {}) });
const page = await browser.newPage();
await page.goto(`http://localhost:${server.address().port}/`);
const got = await page.evaluate(async () => {
  const { strength, weak } = await import('/less'), runs = [], info = (await navigator.gpu?.requestAdapter())?.info ?? {};
  for (let k = 0; k < 5; k++) { const t = performance.now(), s = await strength(); runs.push(`${Math.round(s)} in ${Math.round(performance.now() - t)} ms`); }
  return { card: `${info.vendor} ${info.architecture}`, memory: navigator.deviceMemory, runs, weak: await weak() };
});
console.log(kind, JSON.stringify(got));
await browser.close(); server.close();
process.exit(got.runs.every((r) => !r.startsWith('NaN')) || !got.card.trim() ? 0 : 1);
