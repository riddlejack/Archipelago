// The rail's two instruments from the library stage: the light meter (every section) and the reading room's
// small plan (while the library is on screen). The markup is _Meter.astro and _PlanRail.astro; this drives them.
//
// The meter's needle glides to the reading of the photograph in view like a meter's needle: a damped spring
// that overshoots a little and settles, with the faintest tremble while it is held. Debug: ?meter=14.6 pins it.
import type { LayerState } from '../../../components/room/layers';
import { entryProgress } from './_library-entry';

interface Reading {
  s: string;
  ev: number | null;
  w: string;
  x: string;
}

export function mountMeter(el: HTMLElement, opts: { debug: string | null }) {
  const data = JSON.parse(el.querySelector('[data-meter-data]')!.textContent || '{}') as {
    readings: Record<string, Reading>;
    median: Record<string, number | null>;
    span: Record<string, [number, number]>;
  };
  const g = JSON.parse(el.dataset.geometry || '{}') as { PX: number; PY: number; R: number; EV0: number; EV1: number; SWEEP: number };
  const needle = el.querySelector<SVGGElement>('[data-meter-needle]')!;
  const shadow = el.querySelector<SVGGElement>('[data-meter-shadow]');
  const band = el.querySelector<SVGPathElement>('[data-meter-band]')!;
  const evEl = el.querySelector<HTMLElement>('[data-meter-ev]')!;
  const wordEl = el.querySelector<HTMLElement>('[data-meter-word]')!;
  const ang = (v: number) => -g.SWEEP + ((Math.min(g.EV1 + 0.3, Math.max(g.EV0 - 0.3, v)) - g.EV0) / (g.EV1 - g.EV0)) * 2 * g.SWEEP;
  const pt = (v: number, r: number) => {
    const a = (ang(v) * Math.PI) / 180;
    return `${(g.PX + r * Math.sin(a)).toFixed(2)} ${(g.PY - r * Math.cos(a)).toFixed(2)}`;
  };
  const pinned = opts.debug !== null && /^[\d.]+$/.test(opts.debug) ? Number(opts.debug) : null;

  let target = pinned ?? data.median.opener ?? 12;
  let v = target;
  let vel = 0;
  let shown = '';
  let section = '';
  let last = performance.now();
  let moving = true;

  const setText = (id: string | null) => {
    const r = id ? data.readings[id] : null;
    let label: string;
    let num: string;
    let tip: string;
    if (pinned !== null) {
      if (shown === 'pinned') return;
      num = `EV ${pinned.toFixed(1)}`;
      label = 'pinned';
      tip = 'Pinned by ?meter.';
    } else if (r && r.ev !== null) {
      num = `EV ${r.ev.toFixed(1)}`;
      label = r.w;
      tip = `Exposure value at ISO 100, from this photograph's own exposure: ${r.x}. One step is a doubling of light.`;
    } else if (r) {
      const m = data.median[r.s];
      num = m !== null && m !== undefined ? `EV ${m.toFixed(1)}` : 'EV —';
      label = 'no exposure recorded';
      tip = `This photograph was exported without its exposure. The needle rests on the middle of this section's readings${m != null ? `, EV ${m.toFixed(1)}` : ''}.`;
    } else return;
    const key = num + label;
    if (key === shown) return;
    shown = key;
    evEl.textContent = num.replace(' ', ' ');
    evEl.dataset.tip = tip;
    evEl.classList.toggle('meter__ev--none', !!r && r.ev === null && pinned === null);
    wordEl.textContent = label;
  };
  const setBand = (sec: string) => {
    const s = data.span[sec === 'opener' ? 'coast' : sec];
    if (!s || sec === section) return;
    section = sec;
    const [a, b] = s[0] === s[1] ? [s[0] - 0.15, s[1] + 0.15] : s;
    band.setAttribute('d', `M${pt(a, g.R - 6)} A${g.R - 6} ${g.R - 6} 0 0 1 ${pt(b, g.R - 6)}`);
  };

  const WORD: Record<string, string> = { library: 'lamplight', coast: 'afternoon sun', opener: 'full sun', mountains: 'rain, late afternoon' };
  const NAME: Record<string, string> = { library: 'the reading room', coast: 'the coast', opener: 'the coast', mountains: 'the falls' };
  const setMedian = (sec: string) => {
    const m = data.median[sec]!;
    const key = `median${sec}`;
    if (key === shown) return;
    shown = key;
    evEl.textContent = `EV\u00a0${m.toFixed(1)}`;
    evEl.dataset.tip = `The middle of ${NAME[sec] ?? 'this section'}'s readings, from each photograph's own exposure. One step is a doubling of light.`;
    evEl.classList.remove('meter__ev--none');
    wordEl.textContent = `${NAME[sec] ?? WORD[sec] ?? ''}, median`;
  };
  return {
    frame(st: LayerState) {
      const t = st.now;
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      let id = st.active?.id ?? null;
      let r = id ? data.readings[id] : null;
      // the section that holds most of the screen: over a passage (the reading room's plan, say) whose photograph
      // the caption still names from elsewhere, the meter reads that section's median instead
      const dom = [...st.sections].sort((a, b) => b.visible - a.visible)[0];
      const domId = dom && dom.visible > 0.5 ? dom.id : null;
      const sameSec = (a: string, b: string) => a === b || (a === 'opener' && b === 'coast') || (a === 'coast' && b === 'opener');
      let medianOf: string | null = null;
      if (domId && data.median[domId] != null && (!r || !sameSec(r.s, domId))) {
        medianOf = domId;
        id = null;
        r = null;
      }
      // (rail stage) In a passage (the fog, the water) no section holds the screen and the photograph the caption
      // last named has gone: the meter rests on the median of the section nearest the middle of the screen, the one
      // being entered or left, and says so, rather than show a gone photograph's reading as if current.
      if (!medianOf && !domId && pinned === null) {
        const shown = r ? Math.max(0, ...st.sections.filter((x) => sameSec(x.id, r!.s)).map((x) => x.visible)) : 0;
        if (shown < 0.2) {
          const mid = st.scrollY + st.vh / 2;
          const near = st.sections
            .filter((x) => data.median[x.id] != null)
            .map((x) => ({ id: x.id, d: Math.max(0, x.top - mid, mid - x.bottom) }))
            .sort((a, b) => a.d - b.d)[0];
          if (near) {
            medianOf = near.id;
            id = null;
            r = null;
          }
        }
      }
      const ep = entryProgress();
      if (pinned !== null) setText(null);
      else if (ep !== null && ep > 0.02 && ep < 0.98) {
        // the way into the library: the needle swings from the opener's full sun down to the reading room's lamplight
        const e0 = data.readings['australia-20260317-003']?.ev ?? data.median.opener ?? 17.6;
        const e1 = data.median.library ?? 7.9;
        const k = ep < 0.3 ? 0 : ep > 0.75 ? 1 : (ep - 0.3) / 0.45;
        target = e0 + (e1 - e0) * (k * k * (3 - 2 * k));
        setBand('library');
        const key = `entry${target.toFixed(1)}`;
        if (key !== shown) {
          shown = key;
          evEl.textContent = `EV\u00a0${target.toFixed(1)}`;
          evEl.dataset.tip = 'From the opener in full sun to the reading room by lamplight, the evening before: about ten stops.';
          evEl.classList.remove('meter__ev--none');
          wordEl.textContent = 'indoors, the evening before';
        }
      } else if (medianOf) {
        target = data.median[medianOf]!;
        setBand(medianOf);
        setMedian(medianOf);
      } else if (r) {
        target = r.ev ?? data.median[r.s] ?? target;
        setBand(r.s);
        setText(id);
      } else if (!shown) setText(Object.keys(data.readings)[0]);
      if (st.reducedMotion || pinned !== null) {
        v = target;
        vel = 0;
      } else {
        // a meter's movement: under-damped, a little overshoot, settles in under a second
        const w0 = 7.5;
        const z = 0.52;
        const sub = 4;
        for (let i = 0; i < sub; i++) {
          const h = dt / sub;
          const a = w0 * w0 * (target - v) - 2 * z * w0 * vel;
          vel += a * h;
          v += vel * h;
        }
      }
      moving = Math.abs(target - v) > 0.004 || Math.abs(vel) > 0.004;
      // the faintest tremble while held (a needle on a jewel bearing), on its own clock
      const tremble = st.reducedMotion ? 0 : Math.sin(t / 310) * 0.012 + Math.sin(t / 137 + 1.3) * 0.006;
      const tr = `rotate(${ang(v + tremble).toFixed(3)}deg)`;
      needle.style.transform = tr;
      if (shadow) shadow.style.transform = tr;
    },
    wants() {
      return moving;
    },
  };
}

interface View {
  x: number;
  y: number;
  dir: number;
  fov: number;
  where: string;
  level?: 'gallery' | 'floor';
}

export function mountPlanRail(el: HTMLElement) {
  const g = JSON.parse(el.dataset.geometry || '{}') as { W: number; S: number; CX: number; CY: number };
  const views = JSON.parse(el.dataset.views || '{}') as Record<string, View>;
  const cone = el.querySelector<SVGPathElement>('[data-plan-cone]')!;
  const dot = el.querySelector<SVGCircleElement>('[data-plan-dot]')!;
  const where = el.querySelector<HTMLElement>('[data-plan-where]')!;
  const fade = el.querySelector<SVGRadialGradientElement>('[data-plan-fade]');
  let cur: View | null = null;
  let from: View | null = null;
  let to: View | null = null;
  let k = 1;
  let last = performance.now();
  let on = false;
  let moving = false;
  let fadeTimer = 0;
  const lerpAng = (a: number, b: number, t: number) => {
    const d = ((((b - a) % 360) + 540) % 360) - 180;
    return a + d * t;
  };
  const draw = (v: View) => {
    const P = (x: number, y: number) => `${(g.CX + x * g.S).toFixed(1)} ${(g.CY - y * g.S).toFixed(1)}`;
    const L = 1.15;
    const a0 = ((v.dir - v.fov / 2) * Math.PI) / 180;
    const a1 = ((v.dir + v.fov / 2) * Math.PI) / 180;
    cone.setAttribute('d', `M${P(v.x, v.y)} L${P(v.x + L * Math.cos(a0), v.y + L * Math.sin(a0))} L${P(v.x + L * Math.cos(a1), v.y + L * Math.sin(a1))} Z`);
    dot.setAttribute('cx', (g.CX + v.x * g.S).toFixed(1));
    dot.setAttribute('cy', (g.CY - v.y * g.S).toFixed(1));
    fade?.setAttribute('cx', (g.CX + v.x * g.S).toFixed(1));
    fade?.setAttribute('cy', (g.CY - v.y * g.S).toFixed(1));
  };
  const show = (yes: boolean) => {
    if (yes === on) return;
    on = yes;
    window.clearTimeout(fadeTimer);
    if (yes) {
      el.hidden = false;
      el.dataset.fading = '';
      requestAnimationFrame(() => delete el.dataset.fading);
    } else {
      el.dataset.fading = '';
      fadeTimer = window.setTimeout(() => (el.hidden = true), 400);
    }
  };
  return {
    frame(st: LayerState) {
      const t = st.now;
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      const lib = st.sections.find((s) => s.id === 'library');
      show(!!lib && lib.visible > 0.25);
      const v = st.active ? views[st.active.id] : undefined;
      if (v && v !== to) {
        from = cur ?? v;
        to = v;
        k = cur ? 0 : 1;
        where.textContent = `${v.where}, approximate`;
        dot.dataset.level = v.level ?? 'gallery';
      }
      if (!to) {
        // before any library photograph: the first one's place (the passage above it is that room)
        const first = Object.values(views)[0];
        if (!first) return;
        to = from = first;
        k = 1;
        where.textContent = `${first.where}, approximate`;
        dot.dataset.level = first.level ?? 'gallery';
      }
      k = st.reducedMotion ? 1 : Math.min(1, k + dt / 0.7);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      cur = { x: from!.x + (to.x - from!.x) * e, y: from!.y + (to.y - from!.y) * e, dir: lerpAng(from!.dir, to.dir, e), fov: to.fov, where: to.where, level: to.level };
      draw(cur);
      moving = k < 1;
    },
    wants() {
      return moving;
    },
  };
}
