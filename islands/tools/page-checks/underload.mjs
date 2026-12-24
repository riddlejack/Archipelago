// underload.mjs (November 5, 2026; Jack: "even if my Mac is under moderate load, it causes stuttering ... this is a very,
// very powerful computer compared to what most people likely have"). Every island's intro film timed on an idle Mac
// and on a loaded one, in turns, so the two are taken under the same weather (other threads render video on this Mac
// too), with the machine's own load logged beside every run.
//
//   node tools/page-checks/underload.mjs <outDir> [--base http://127.0.0.1:4895] [--islands a,b,...] [--reps 2]
//        [--loads none,load,heavy] [--cpu 11 | --cpu-to 65] [--gpu-island high-places] [--gpus 1] [--watch 2500]
//        [--query '&...'] [--variants 'a=&introfilm=x.mp4;b=&introunder=0'] [--label before]
//
// THE LOAD ('load'): hog.mjs with busy threads (--cpu, or --cpu-to <share>: as many as bring the whole machine's busy
// share to it, measured just before, since other threads' renders already take some) and one headless Chrome drawing
// another island at max detail every frame at his window (2000 x 1200 at 2, tier 0 pinned by detail=max), as
// Lightroom's and Luminar's GPU work did on November 5. 'heavy': the same with two such Chromes. 'cpu' and 'gpu' are
// each alone. 'none' is the baseline. The hog is started once per stretch of runs under a load and stopped after, so
// each rep runs every island (and every variant: the same page with more in its address) under each load.
//
// Each run is intro.mjs <island> --watch <ms> (the film played, then the island watched that long after the
// hand-over). From its intro.json: the film taken; Chrome's dropped frames at the film's end
// (getVideoPlaybackQuality); film frames never presented (requestVideoFrameCallback); the longest interval between
// presented frames (the longest stall); 'waiting' stalls; the worst animation frame in the watch after the hand-over
// (the hand-over freeze); the time to the keys. Beside it, sampled every 500 ms while it ran: the 1-minute load
// average, the machine's CPU busy share (all cores, os.cpus() deltas) and the GPU's "Device Utilization %" (ioreg,
// IOAccelerator's PerformanceStatistics: no sudo), each run's mean and max.
// Writes <outDir>/runs.jsonl (one line a run) and prints a table at the end (and to <outDir>/table.md).
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const out = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!out) { console.error('underload.mjs <outDir> [--base ...]'); process.exit(2); }
const base = opt('base', 'http://127.0.0.1:4895').replace(/\/$/, '');
const islands = opt('islands', 'sand-to-sea,abisko,high-places,australia,holy-cities,wyoming').split(',');
const reps = Number(opt('reps', 2));
const loads = opt('loads', 'none,load').split(',');
const CPU = Number(opt('cpu', 11));
const CPU_TO = Number(opt('cpu-to', 0));
const gpuIsland = opt('gpu-island', 'high-places');
const GPUS = Number(opt('gpus', 1));
const watch = opt('watch', '2500');
const query = opt('query', '');
// --variants 'a=&introfilm=x.mp4;b=&introunder=0;main=@http://127.0.0.1:4895': each island run once per variant (its
// query after --query; '@<base>' another build's server, a query after a space) per load, in turns
const variants = (opt('variants', '') || '=').split(';').map((v) => {
  const i = v.indexOf('='), rest = v.slice(i + 1);
  const m = /^@(\S+)\s*(.*)$/.exec(rest);
  return { name: v.slice(0, i), q: m ? m[2] : rest, base: m ? m[1].replace(/\/$/, '') : base };
});
const label = opt('label', '');
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The GPU's busy share now, %, from IOAccelerator's PerformanceStatistics (null where it is not there). */
const gpuBusy = () => {
  try {
    const s = execFileSync('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const m = s.match(/"Device Utilization %"=(\d+)/);
    return m ? Number(m[1]) : null;
  } catch { return null; }
};
const cpuTimes = () => cpus().reduce((a, c) => { const t = c.times; a.busy += t.user + t.nice + t.sys + t.irq; a.all += t.user + t.nice + t.sys + t.irq + t.idle; return a; }, { busy: 0, all: 0 });
/** Samples the machine every 500 ms until stopped: { load, cpu, gpu } each { mean, max }. */
function sampler() {
  const s = { load: [], cpu: [], gpu: [] };
  let prev = cpuTimes(), on = true;
  const loop = (async () => {
    while (on) {
      await sleep(500);
      const now = cpuTimes();
      s.cpu.push(Math.round((100 * (now.busy - prev.busy)) / Math.max(1, now.all - prev.all)));
      prev = now;
      s.load.push(Math.round(loadavg()[0] * 100) / 100);
      const g = gpuBusy();
      if (g !== null) s.gpu.push(g);
    }
  })();
  const stat = (a) => (a.length ? { mean: Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10, max: Math.max(...a) } : null);
  return { stop: async () => { on = false; await loop; return { load: stat(s.load), cpu: stat(s.cpu), gpu: stat(s.gpu) }; } };
}

/** The load for a stretch of runs: hog.mjs, its threads and its drawing Chrome, up before it returns. */
async function startLoad(kind) {
  if (kind === 'none') return null;
  const args = [join(HERE, 'hog.mjs')];
  // the threads: --cpu, or under --cpu-to <share> as many as bring the whole machine's busy share to it (the other
  // threads' renders already take some), measured over 3 s before the hog starts
  let threads = CPU;
  if (CPU_TO) {
    const a = cpuTimes();
    await sleep(3000);
    const b = cpuTimes();
    const now = (b.busy - a.busy) / Math.max(1, b.all - a.all);
    threads = Math.max(0, Math.round((CPU_TO / 100 - now) * cpus().length));
    console.log(`machine ${Math.round(now * 100)}% busy before the hog: ${threads} threads to bring it to ${CPU_TO}%`);
  }
  if ((kind === 'load' || kind === 'cpu' || kind === 'heavy') && threads > 0) args.push('--cpu', String(threads));
  if (kind === 'load' || kind === 'gpu' || kind === 'heavy') args.push('--gpu', `${base}/lab/islands/?island=${gpuIsland}&detail=max`, '--gpus', String(kind === 'heavy' ? 2 : GPUS));
  const p = spawn('node', args, { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ISLAND_QUIET_SELF: '1' } });
  const up = await new Promise((res) => {
    let buf = '';
    p.stdout.on('data', (d) => { buf += d; const m = buf.match(/\{"hog":"up".*\}/); if (m) res(JSON.parse(m[0])); });
    p.once('exit', () => res(null));
  });
  await sleep(3000);
  return { p, up, stop: () => new Promise((r) => { p.once('exit', r); p.kill('SIGTERM'); setTimeout(() => { try { p.kill('SIGKILL'); } catch {} r(); }, 8000); }) };
}

const rows = [];
const by = (a) => [...new Set(a)];
const runOne = async (id, kind, rep, hogUp, va) => {
  const dir = join(out, `${kind}-${rep}-${id}${va.name ? `-${va.name}` : ''}`);
  const qq = query + va.q;
  const s = sampler();
  const t0 = Date.now();
  // (spawned, not spawnSync: the sampler samples while it runs)
  const r = await new Promise((res) => {
    const c = spawn('node', [join(HERE, 'intro.mjs'), id, dir, '--base', va.base, '--watch', watch, ...(qq ? ['--query', qq] : [])], { env: { ...process.env, ISLAND_QUIET_SELF: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '';
    c.stdout.on('data', (d) => (o += d));
    c.stderr.on('data', (d) => (o += d));
    const kill = setTimeout(() => c.kill('SIGTERM'), 180000);
    c.once('exit', (status) => { clearTimeout(kill); res({ status, stdout: o, stderr: '' }); });
  });
  const sys = await s.stop();
  let j = null;
  try { j = JSON.parse(readFileSync(join(dir, 'intro.json'), 'utf8')); } catch {}
  const p = j?.plays?.[0] ?? null;
  const after = j?.after?.d ?? [];
  const row = {
    label, kind: va.name ? `${kind} ${va.name}` : kind, rep, id, at: new Date(t0).toISOString(), secs: Math.round((Date.now() - t0) / 100) / 10,
    film: j?.state?.film?.file ?? null, played: !!p?.film, failed: j?.state?.failed ?? null, slow: j?.state?.slow ?? null, stepped: j?.state?.stepped ?? null,
    // (every rung's count where the page keeps one, intro-pace.ts; else the film's own at its end)
    dropped: p?.allTotal ? p.allDropped : (p?.dropped ?? null), total: p?.allTotal ? p.allTotal : (p?.total ?? null), steps: p?.steps ?? null, rung: p?.rung ?? null, skipped: p?.skipped ?? null, worstSkip: p?.worstSkip ?? null, worstGap: p?.worstGap ?? null,
    longGaps: p?.longGaps ?? null, stalls: p?.stallsAt?.length ?? null, handOverWorst: after.length ? Math.round(Math.max(...after)) : null,
    handOverOver50: after.filter((x) => x > 50).length, keysMs: j?.state?.handedMs ?? null, decoder: (j?.decoders ?? []).filter((d) => /DecoderName/.test(d)).join(' '),
    sys, hog: hogUp, problems: (j?.problems ?? []).slice(0, 2), exit: r.status,
  };
  if (!j) row.err = (r.stderr || r.stdout || '').slice(-300);
  appendFileSync(join(out, 'runs.jsonl'), JSON.stringify(row) + '\n');
  rows.push(row);
  console.log(`${row.kind} #${rep} ${id}: ${row.film ?? 'no film'} dropped ${row.dropped}/${row.total}, never presented ${row.skipped}, longest ${row.worstGap} ms, stalls ${row.stalls}, hand-over worst ${row.handOverWorst} ms, keys ${row.keysMs} ms | load ${sys.load?.mean} cpu ${sys.cpu?.mean}% gpu ${sys.gpu?.mean}% (max ${sys.gpu?.max})`);
};

for (let rep = 1; rep <= reps; rep++) {
  for (const kind of loads) {
    const hog = await startLoad(kind);
    try { for (const id of islands) for (const va of variants) await runOne(id, kind, rep, hog?.up ?? null, va); } finally { if (hog) await hog.stop(); }
    await sleep(2000);
  }
}

// the table: per island and load, each rep's numbers side by side
const lines = [`| island | load | film | dropped | never shown | longest ms | stalls | hand-over worst ms | keys s | load avg | CPU % | GPU % |`, '|---|---|---|---|---|---|---|---|---|---|---|---|'];
for (const id of islands) for (const kind of by(rows.map((r) => r.kind))) {
  const rs = rows.filter((r) => r.id === id && r.kind === kind);
  if (!rs.length) continue;
  const j = (f) => rs.map(f).join(' / ');
  lines.push(`| ${id} | ${kind} | ${by(rs.map((r) => (r.film ?? '-').replace(/^intro-|\.mp4$/g, ''))).join(', ')} | ${j((r) => (r.played ? `${r.dropped}` : 'not played'))} | ${j((r) => r.skipped ?? '-')} | ${j((r) => r.worstGap ?? '-')} | ${j((r) => r.stalls ?? '-')} | ${j((r) => r.handOverWorst ?? '-')} | ${j((r) => (r.keysMs === null ? '-' : (r.keysMs / 1000).toFixed(1)))} | ${j((r) => r.sys.load?.mean ?? '-')} | ${j((r) => r.sys.cpu?.mean ?? '-')} | ${j((r) => r.sys.gpu?.mean ?? '-')} |`);
}
const table = lines.join('\n');
writeFileSync(join(out, 'table.md'), `${label ? `${label}\n\n` : ''}${table}\n`);
console.log(table);
