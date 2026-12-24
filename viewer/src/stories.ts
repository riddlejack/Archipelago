// Stories: something true that happened at a spot here, told to whoever comes by on foot or on wheels. People write them (touches.py
// `story`); a place without any has none. Those not yet found show as gold dots on the phone.
import type { WorldDoc } from './load';

export interface Story { title: string; text: string; x: number; y: number; z: number }
const NEAR = 15, AGAIN = 40;

export class Stories {
  readonly all: Story[];
  readonly found = new Set<Story>();
  private told: Story | null = null;
  private wait = 0;
  onTell: (s: Story, found: number, of: number, fresh: boolean) => void = () => {};

  constructor(doc: WorldDoc) { this.all = doc.stories ?? []; }

  update(dt: number, x: number, z: number, height: number): void {
    if (!this.all.length || (this.wait -= dt) > 0) return;
    this.wait = 0.25;
    const far = (s: Story): number => Math.hypot(s.x - x, s.z - z);
    if (this.told && far(this.told) > AGAIN) this.told = null; // it is told again to whoever comes back
    if (height > 12) return;
    const s = this.all.filter((q) => far(q) < NEAR).sort((a, b) => far(a) - far(b))[0];
    if (!s || s === this.told) return;
    this.told = s;
    const fresh = !this.found.has(s);
    this.found.add(s);
    this.onTell(s, this.found.size, this.all.length, fresh);
  }
}
