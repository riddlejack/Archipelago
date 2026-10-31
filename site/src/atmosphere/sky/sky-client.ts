// Browser side of the computed sky (T7): draws one [data-sky] element's canvas from
// its plan, the HYG stars and the Gaia Milky Way grid. All geometry is in sky.ts.
import {
  airmass,
  apply,
  decodeStars,
  driftMatrix,
  frameCamera,
  horizonMatrix,
  projectDome,
  projectFrame,
  sampleGrid,
  starColour,
  transpose,
  unprojectFrame,
  vecToRadec,
  type SkyPlan,
  type Star,
  type Vec3,
} from './sky';

const EXTINCTION_MAG = 0.2; // V-band magnitudes per air mass at a good site
const MW_CELL_CSS = 6; // Milky Way layer resolution, CSS px per cell
const MW_REFRESH_MS = 500;
const MAX_DPR = 2;

const starCache = new Map<string, Promise<Star[]>>();
const gridCache = new Map<string, Promise<Uint8Array>>();

function loadStars(url: string): Promise<Star[]> {
  let p = starCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`stars: HTTP ${r.status}`);
        return r.json();
      })
      .then(decodeStars);
    starCache.set(url, p);
  }
  return p;
}

function loadGrid(url: string, w: number, h: number): Promise<Uint8Array> {
  let p = gridCache.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) return reject(new Error('no 2d context'));
        ctx.drawImage(img, 0, 0);
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const out = new Uint8Array(w * h);
        for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4];
        resolve(out);
      };
      img.onerror = () => reject(new Error('milky way grid failed to load'));
      img.src = url;
    });
    gridCache.set(url, p);
  }
  return p;
}

interface Geometry {
  cw: number; // canvas device px
  ch: number;
  dpr: number;
  // frame mode: photo box inside the canvas, device px
  pw: number;
  ph: number;
  ox: number;
  oy: number;
  // dome mode
  cx: number;
  cy: number;
  r: number;
}

export function startSky(root: HTMLElement): void {
  const plan = JSON.parse(root.dataset.plan ?? 'null') as SkyPlan | null;
  const canvas = root.querySelector<HTMLCanvasElement>('canvas');
  if (!plan || !canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const extent = Math.max(1, Number(root.dataset.extent ?? 1));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const speed = () => (reduce.matches ? 0 : Math.max(0, Number(root.dataset.drift ?? 0)));
  const [gw, gh, gstep] = (root.dataset.mwSize ?? '720,360,0.5').split(',').map(Number);
  const gain = Math.max(0.1, Number(root.dataset.gain ?? 1) || 1);
  const mwGain = Math.max(0, Number(root.dataset.mwGain ?? 1) || 1);
  const [tr, tg, tb] = (root.dataset.tint ?? '214,222,240').split(',').map((n) => Math.min(255, Math.max(0, Number(n) || 0)));
  const cam = plan.mode === 'frame' && plan.wcs ? frameCamera(plan.wcs) : null;
  const mw = document.createElement('canvas');
  const mwCtx = mw.getContext('2d');

  Promise.all([loadStars(root.dataset.stars!), loadGrid(root.dataset.milkyway!, gw, gh)])
    .then(([stars, grid]) => {
      let geo: Geometry | null = null;
      let mwJd = NaN;
      let mwAt = 0;
      let visible = true;
      let raf = 0;
      const t0 = performance.now();

      const measure = (): Geometry => {
        const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
        const rect = root.getBoundingClientRect();
        const cw = Math.max(1, Math.round(rect.width * dpr));
        const ch = Math.max(1, Math.round(rect.height * dpr));
        const pw = cw / extent;
        const ph = ch / extent;
        return { cw, ch, dpr, pw, ph, ox: (cw - pw) / 2, oy: (ch - ph) / 2, cx: cw / 2, cy: ch / 2, r: Math.min(cw, ch) / 2 };
      };

      // a J2000 star vector at jd -> canvas device px
      const toCanvas = (g: Geometry, R: ReturnType<typeof driftMatrix> | null, s: Vec3, H: ReturnType<typeof horizonMatrix>) => {
        if (cam && R) {
          const p = projectFrame(cam, apply(R, s));
          if (!p) return null;
          return [g.ox + ((p[0] - 0.5) / plan.width) * g.pw, g.oy + ((p[1] - 0.5) / plan.height) * g.ph] as const;
        }
        const p = projectDome(apply(H, s));
        return p ? ([g.cx + p[0] * g.r, g.cy + p[1] * g.r] as const) : null;
      };

      const drawMilkyWay = (g: Geometry, jd: number, R: ReturnType<typeof driftMatrix> | null, H: ReturnType<typeof horizonMatrix>) => {
        if (!mwCtx) return;
        const cell = MW_CELL_CSS * g.dpr;
        const cols = Math.ceil(g.cw / cell);
        const rows = Math.ceil(g.ch / cell);
        mw.width = cols;
        mw.height = rows;
        const img = mwCtx.createImageData(cols, rows);
        const Rt = R ? transpose(R) : null;
        const Ht = transpose(H);
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const X = (i + 0.5) * cell;
            const Y = (j + 0.5) * cell;
            let s: Vec3 | null = null;
            if (cam && Rt) {
              const x = ((X - g.ox) / g.pw) * plan.width + 0.5;
              const y = ((Y - g.oy) / g.ph) * plan.height + 0.5;
              s = apply(Rt, unprojectFrame(cam, x, y));
            } else {
              const dx = (X - g.cx) / g.r;
              const dy = (Y - g.cy) / g.r;
              const rr = Math.hypot(dx, dy);
              if (rr <= 1) {
                const alt = (1 - rr) * (Math.PI / 2);
                const az = Math.atan2(-dx, -dy);
                s = apply(Ht, [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)]);
              }
            }
            if (!s) continue;
            const up = H[6] * s[0] + H[7] * s[1] + H[8] * s[2];
            if (up <= 0) continue;
            const [ra, dec] = vecToRadec(s);
            const v = sampleGrid(grid, gw, gh, gstep, ra, dec) / 255;
            const fade = Math.min(1, up * 6); // thins toward the horizon
            const a = Math.min(0.9, Math.pow(v, 1.6) * 0.34 * fade * mwGain);
            const k = (j * cols + i) * 4;
            img.data[k] = tr;
            img.data[k + 1] = tg;
            img.data[k + 2] = tb;
            img.data[k + 3] = Math.round(a * 255);
          }
        }
        mwCtx.putImageData(img, 0, 0);
        mwJd = jd;
      };

      const draw = (jd: number, now: number) => {
        if (!geo) return;
        const g = geo;
        if (canvas.width !== g.cw || canvas.height !== g.ch) {
          canvas.width = g.cw;
          canvas.height = g.ch;
          mwJd = NaN;
        }
        const H = horizonMatrix(jd, plan.lat, plan.lon);
        const R = cam ? driftMatrix(plan, jd) : null;
        if (Number.isNaN(mwJd) || now - mwAt > MW_REFRESH_MS) {
          drawMilkyWay(g, jd, R, H);
          mwAt = now;
        }
        ctx.clearRect(0, 0, g.cw, g.ch);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(mw, 0, 0, g.cw, g.ch);
        const unit = g.dpr;
        for (const st of stars) {
          const up = H[6] * st.v[0] + H[7] * st.v[1] + H[8] * st.v[2];
          if (up <= 0) continue;
          const p = toCanvas(g, R, st.v, H);
          if (!p || p[0] < -4 || p[1] < -4 || p[0] > g.cw + 4 || p[1] > g.ch + 4) continue;
          const alt = (Math.asin(Math.min(1, up)) * 180) / Math.PI;
          const m = st.mag + EXTINCTION_MAG * (airmass(alt) - 1);
          if (m > 7.2) continue;
          const radius = Math.max(0.45, (7.4 - m) * 0.32) * unit * (0.75 + 0.25 * gain);
          const alpha = Math.min(1, Math.max(0.12, 0.2 + (6.8 - m) * 0.16) * gain);
          const [r, gg, b] = starColour(st.bv);
          ctx.fillStyle = `rgba(${r},${gg},${b},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p[0], p[1], radius, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const tick = (now: number) => {
        raf = 0;
        const s = speed();
        const jd = plan.jd0 + (((now - t0) / 86400000) * s);
        draw(jd, now);
        if (s > 0 && visible && !document.hidden) raf = requestAnimationFrame(tick);
      };
      const kick = () => {
        if (!raf) raf = requestAnimationFrame(tick);
      };

      geo = measure();
      // A page opened hidden (a background tab) gets no animation frames: draw the capture instant now.
      if (document.hidden) tick(performance.now());
      else kick();
      new ResizeObserver(() => {
        geo = measure();
        mwJd = NaN;
        kick();
      }).observe(root);
      new IntersectionObserver((entries) => {
        visible = entries.some((e) => e.isIntersecting);
        if (visible) kick();
      }).observe(root);
      document.addEventListener('visibilitychange', kick);
      reduce.addEventListener('change', kick);
      root.dataset.skyReady = 'true';
    })
    .catch((e: unknown) => {
      // No stand-in sky: leave the canvas empty and say why in the console.
      console.error('sky:', e);
      root.dataset.skyReady = 'failed';
    });
}
