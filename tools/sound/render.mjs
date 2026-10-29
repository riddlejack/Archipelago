// Render the sound candidates (tools/sound/samples.ts) to files, through the site's own synthesis and mix
// (site/src/sound/), in an OfflineAudioContext in headless Chrome (muted: nothing plays aloud on the Mac).
//   node tools/sound/render.mjs <out-dir> [id-filter]
// Writes <id>.wav and <id>.m4a (AAC 160k) per candidate and prints each one's loudness (EBU R128 integrated LUFS)
// and true peak, and <id>.png, a spectrogram to look at. Needs ffmpeg.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../page-checks/cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const out = resolve(process.argv[2] ?? join(root, 'tools', 'sound', 'out'));
const only = process.argv[3] ? new RegExp(process.argv[3]) : null;
mkdirSync(out, { recursive: true });

const { build } = await import(join(root, 'site', 'node_modules', 'esbuild', 'lib', 'main.js'));
const bundle = await build({ entryPoints: [join(here, 'samples.ts')], bundle: true, write: false, format: 'iife', globalName: 'SOUND', target: 'es2022' });
const code = bundle.outputFiles[0].text;

const SR = 48000;
const b = await launch({ width: 400, height: 300, dpr: 1, prefix: 'sound-render-', args: ['--mute-audio'] });
try {
  const { page } = b;
  await page.send('Runtime.enable');
  const r0 = await page.ev(code + ';SOUND.list().length');
  if (r0?.__error) throw new Error(r0.__error);
  const list = await page.ev('SOUND.list()');
  for (const s of list) {
    if (only && !only.test(s.id)) continue;
    const t0 = Date.now();
    const res = await page.ev(`SOUND.render(${JSON.stringify(s.id)}, ${SR})`);
    if (res?.__error) { console.error(s.id, res.__error); continue; }
    const pcm = Buffer.from(res.pcm, 'base64');
    const wav = join(out, `${s.id}.wav`);
    writeFileSync(wav, wavFile(pcm, SR, 2));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', join(out, `${s.id}.m4a`)]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-lavfi', 'showspectrumpic=s=900x360:legend=1:scale=log:fscale=log:stop=16000', join(out, `${s.id}.png`)]);
    const meter = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    console.log(`${s.id.padEnd(28)} ${String(s.seconds).padStart(5)} s  ${loud(meter)}  (${Date.now() - t0} ms)`);
  }
} finally {
  await b.close();
}

/** Integrated loudness and true peak from ebur128's summary. */
function loud(stderr) {
  const tail = stderr.slice(stderr.lastIndexOf('Summary:'));
  const i = tail.match(/I:\s+(-?[\d.]+|-inf) LUFS/)?.[1], p = tail.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/)?.[1];
  return `${String(i).padStart(6)} LUFS  peak ${String(p).padStart(6)} dBTP`;
}

function wavFile(pcm, sr, ch) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * ch * 2, 28); h.writeUInt16LE(ch * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
