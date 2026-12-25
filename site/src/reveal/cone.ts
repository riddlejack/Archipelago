// WHERE ONE STOOD, on the plan of the streets: a cone in the middle of the window, and the map is moved about under it. For photos that don't say it themselves.
import { el } from '../dom';

const D = Math.PI / 180;

export class Cone {
  readonly root = el('div', { class: 'cone' });
  private readonly knob = el('button', { type: 'button', role: 'slider', 'aria-label': 'Which way you looked', 'aria-valuemin': '0', 'aria-valuemax': '360' });
  private readonly shape: SVGPathElement;
  yaw = 0;
  /** somebody has turned it: it isn't just as it began */
  turned = false;

  constructor(private readonly half: number, private readonly moved: () => void) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = (this.shape = document.createElementNS('http://www.w3.org/2000/svg', 'path')), c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    s.setAttribute('viewBox', '-160 -160 320 320'); s.setAttribute('aria-hidden', 'true');
    c.setAttribute('r', '7');
    s.append(p, c);
    this.root.append(s, this.knob);
    const to = (e: PointerEvent): void => { const r = this.root.getBoundingClientRect(); this.turn(Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) / D); };
    this.knob.addEventListener('pointerdown', (e) => { e.preventDefault(); this.knob.focus(); this.knob.setPointerCapture(e.pointerId); });
    this.knob.addEventListener('pointermove', (e) => { if (this.knob.hasPointerCapture(e.pointerId)) to(e); });
    this.knob.addEventListener('keydown', (e) => { const by = ({ ArrowLeft: -3, ArrowDown: -3, ArrowRight: 3, ArrowUp: 3 } as Record<string, number>)[e.key]; if (by) { e.preventDefault(); this.turn(this.yaw + by * (e.shiftKey ? 5 : 1)); } });
    this.turn(0);
    this.turned = false;
  }
  turn(yaw: number): void {
    this.yaw = ((yaw % 360) + 360) % 360;
    this.turned = true;
    const h = Math.min(this.half, 80) * D, R = 130;
    this.shape.setAttribute('d', `M0 0L${-Math.sin(h) * R} ${-Math.cos(h) * R}A${R} ${R} 0 0 1 ${Math.sin(h) * R} ${-Math.cos(h) * R}Z`);
    this.shape.parentElement!.style.transform = `rotate(${this.yaw}deg)`;
    this.knob.style.transform = `rotate(${this.yaw}deg) translateY(-130px)`;
    this.knob.setAttribute('aria-valuenow', String(Math.round(this.yaw)));
    this.moved();
  }
}
