// Sets every caption of CUT.json as a strip of paper, once for each letter it is typed with: node strips.mjs CUT.json DIR
import { execSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
const [, , file, dir] = process.argv, cut = JSON.parse(await readFile(file, 'utf8')), out = resolve(dir);
const pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright');
await mkdir(out, { recursive: true });
const font = (await readFile(join(import.meta.dirname, '../../../site/src/fonts/libre-franklin-latin-wght-normal.woff2'))).toString('base64');
const browser = await pw.chromium.launch(), page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.setContent(`<!doctype html><style>
@font-face { font-family: Franklin; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
html, body { margin: 0; background: #f4f4f2; }
div { position: absolute; left: 0; top: 0; white-space: pre; font-family: Franklin; color: #131313; background: #f4f4f2; box-sizing: border-box; }
.strip { height: 104px; padding: 0 34px 0 96px; font-weight: 650; font-size: 60px; line-height: 100px; letter-spacing: -0.012em; }
.small { height: 68px; padding: 0 26px 0 96px; font-weight: 450; font-size: 36px; line-height: 66px; }
.name { font-weight: 800; font-size: 186px; line-height: 200px; letter-spacing: -0.045em; padding-right: 12px; }
.say { font-weight: 450; font-size: 58px; line-height: 72px; letter-spacing: -0.012em; }
.card { width: 1920px; height: 1080px; }
.card b { position: absolute; left: 96px; top: 330px; font-weight: 800; font-size: 250px; line-height: 260px; letter-spacing: -0.045em; }
.card p { position: absolute; left: 110px; top: 640px; margin: 0; font-weight: 650; font-size: 74px; }
.card em { position: absolute; left: 110px; top: 744px; font-style: normal; font-weight: 450; font-size: 46px; }
.card small { position: absolute; left: 110px; bottom: 64px; font-weight: 450; font-size: 25px; color: #585856; }
i { display: inline-block; width: 0.09em; height: 0.92em; margin-left: 0.07em; vertical-align: -0.14em; background: #087a3c; }
</style><div id="s"></div>`);
await page.evaluate(() => Promise.all(['450', '650', '800'].map((w) => document.fonts.load(`${w} 60px Franklin`))));
const set = async (look, text, caret, name) => {
  await page.evaluate(([look, text, caret]) => { const d = document.getElementById('s'); d.className = look; d.textContent = text; if (caret) d.append(document.createElement('i')); }, [look, text, caret]);
  await writeFile(join(out, `${name}.png`), await page.locator('#s').screenshot());
};
for (const [n, s] of cut.strips.entries()) {
  const look = s.look ?? 'strip', all = [...s.text], first = [...(s.keep ?? '')].length;
  if (s.typed) for (let i = Math.max(first, 1); i < all.length; i++) await set(look, all.slice(0, i).join(''), true, `${n}-${i}`);
  await set(look, s.text, false, `${n}`);
}
await page.evaluate((c) => { const d = document.getElementById('s'); d.className = 'card'; d.innerHTML = '<b></b><p></p><em></em><small></small>'; ['b', 'p', 'em', 'small'].forEach((k, i) => { d.querySelector(k).textContent = c[i]; }); }, cut.card);
await writeFile(join(out, 'card.png'), await page.locator('#s').screenshot());
await browser.close();
