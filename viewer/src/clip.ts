// A clip of what the page shows, and what one hears with it. It is not taken from the page's own canvas: that one changes its size whenever the
// governor finds other pixels better (govern.ts), when the window is pulled, and for a photo. The H.264 in an MP4 has one description for the
// whole file, so all that came after such a change could not be read (Times Square on a MacBook, 2026-12-24: stripes from the fifth second on).
// So every frame is laid, as soon as it is drawn, on a canvas that stays as large as it was at the start.

const LONGEST = 2560, BITS = 18_000_000;
const PICTURE = ['avc1.640033', 'avc1.640028']; // (High profile up to 2560 by 1440 at 60 frames, and what every machine has)

/** The size of a clip: the window's own pixels, no longer than LONGEST, and even, as encoders want it. */
export function clipSize(w: number, h: number, ratio: number): [number, number] {
  const k = Math.min(ratio, LONGEST / Math.max(w, h)), even = (v: number): number => Math.max(2, 2 * Math.round((v * k) / 2));
  return [even(w), even(h)];
}

/** What of a picture `w` by `h` fills a frame `W` by `H` with nothing drawn out: left, top, width, height. */
export function filling(w: number, h: number, W: number, H: number): [number, number, number, number] {
  const k = Math.min(w / W, h / H);
  return [(w - W * k) / 2, (h - H * k) / 2, W * k, H * k];
}

/** The first kind of file this browser can write; '' if it can write none. */
export function clipType(sound: boolean): string {
  const with_ = (audio: string): string[] => PICTURE.map((v) => `video/mp4;codecs=${v}${audio}`), all = sound ? [...with_(',mp4a.40.2'), 'video/webm;codecs=vp9,opus'] : with_('');
  return typeof MediaRecorder === 'undefined' ? '' : [...all, 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

export class Clip {
  private readonly to: CanvasRenderingContext2D;
  private readonly rec: MediaRecorder;
  private readonly got: Blob[] = [];
  private readonly ended: Promise<void>;

  private readonly from: HTMLCanvasElement;
  private readonly type: string;

  constructor(from: HTMLCanvasElement, type: string, sound: MediaStreamTrack | null) {
    this.from = from;
    this.type = type;
    const c = document.createElement('canvas');
    [c.width, c.height] = clipSize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2));
    this.to = c.getContext('2d', { alpha: false })!;
    this.to.imageSmoothingQuality = 'high';
    const s = c.captureStream(60);
    if (sound) s.addTrack(sound);
    this.rec = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: BITS });
    this.rec.ondataavailable = (e) => this.got.push(e.data);
    this.ended = new Promise((r) => { this.rec.onstop = () => r(); });
  }

  get ending(): string { return this.type.includes('mp4') ? 'mp4' : 'webm'; }
  start(): void { this.rec.start(250); }
  /** Right after the page has drawn a frame, and before it gives the canvas away. */
  frame(): void {
    const { from, to } = this, { width: W, height: H } = to.canvas;
    if (from.width && from.height) to.drawImage(from, ...filling(from.width, from.height, W, H), 0, 0, W, H);
  }
  async stop(): Promise<Blob> {
    if (this.rec.state !== 'inactive') this.rec.stop();
    await this.ended;
    return new Blob(this.got, { type: this.type });
  }
}
