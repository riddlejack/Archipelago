// Render the sound candidates (tools/sound/samples.ts) to files, through the site's own synthesis and mix
// (site/src/sound/), in an OfflineAudioContext in headless Chrome (muted: nothing plays aloud on the Mac).
//   node tools/sound/render.mjs <out-dir> [id-filter] [recordings-dir]
// A candidate that plays recordings (round three) names its files; they are read from the recordings directory (the
// third argument, or $SOUND_SOURCES), decoded by ffmpeg at 48 kHz and handed to the page; its data files (the Wyoming
// field) are read from site/public/_sound.
// Writes <id>.wav and <id>.m4a (AAC 160k) per candidate and prints each one's loudness (EBU R128 integrated LUFS)
// and true peak, and <id>.png, a spectrogram to look at. Needs ffmpeg.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../page-checks/cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const out = resolve(process.argv[2] ?? join(root, 'tools', 'sound', 'out'));
const only = process.argv[3] ? new RegExp(process.argv[3]) : null;
const sources = process.argv[4] ?? process.env.SOUND_SOURCES ?? null;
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
  const given = new Set();
  for (const s of list) {
    if (only && !only.test(s.id)) continue;
    const t0 = Date.now();
    for (const f of s.files ?? []) {
      if (given.has(f)) continue;
      if (!sources) throw new Error(`${s.id} plays ${f}: pass the recordings directory`);
      const src = join(resolve(sources), f);
      const ch = Math.min(2, Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', src], { encoding: 'utf8' }).trim()) || 1);
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', src, '-f', 's16le', '-ac', String(ch), '-ar', String(SR), '-'], { maxBuffer: 1 << 30 });
      const r = await page.ev(`SOUND.give(${JSON.stringify(f)}, ${JSON.stringify(raw.toString('base64'))}, ${ch}, ${SR})`);
      if (r?.__error) throw new Error(r.__error);
      given.add(f);
    }
    for (const f of s.data ?? []) {
      if (given.has(f)) continue;
      const r = await page.ev(`SOUND.giveData(${JSON.stringify(f)}, ${JSON.stringify(readFileSync(join(root, 'site', 'public', '_sound', f)).toString('base64'))})`);
      if (r?.__error) throw new Error(r.__error);
      given.add(f);
    }
    const res = await page.ev(`SOUND.render(${JSON.stringify(s.id)}, ${SR})`);
    if (res?.__error) { console.error(s.id, res.__error); continue; }
    const pcm = Buffer.from(res.pcm, 'base64');
    const wav = join(out, `${s.id}.wav`);
    writeFileSync(wav, wavFile(pcm, SR, 2));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', join(out, `${s.id}.m4a`)]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-lavfi', 'showspectrumpic=s=900x360:legend=1:scale=log:fscale=log:stop=16000', join(out, `${s.id}.png`)]);
    const meter = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'verbose', '-i', wav, '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr;
    console.log(`${s.id.padEnd(28)} ${String(s.seconds).padStart(5)} s  ${loud(meter)}  ${shortTerm(meter)}  (${Date.now() - t0} ms)`);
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

/** The short-term loudness (3 s windows, EBU R128 S) after the first 4 s of fade-in and before the render's closing
 *  fade: its median and its loudest; and the loudest momentary (400 ms, M), what a touch reads as. */
function shortTerm(stderr) {
  const S = [], M = [];
  const end = Number(stderr.match(/Duration: (\d+):(\d+):([\d.]+)/)?.slice(1).reduce((a, x) => a * 60 + Number(x), 0) ?? 1e9);
  for (const m of stderr.matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+|-inf)\s+S:\s*(-?[\d.]+|-inf)/g)) {
    const t = Number(m[1]);
    if (t < 4 || t > end - 0.7) continue;
    M.push(Number(m[2])); S.push(Number(m[3]));
  }
  if (!S.length) return '';
  const f = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-inf').padStart(6);
  const sorted = [...S].sort((a, b) => a - b);
  return `S med ${f(sorted[Math.floor(sorted.length / 2)])}  S max ${f(sorted.at(-1))}  M max ${f(Math.max(...M))}`;
}

function wavFile(pcm, sr, ch) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * ch * 2, 28); h.writeUInt16LE(ch * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
