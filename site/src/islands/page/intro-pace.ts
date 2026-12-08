// THE FILM'S PACE (November 5, 2026, evening; Jack: "I am concerned that even if my Mac is under moderate load, it
// causes stuttering because ... this is a very, very powerful computer compared to what most people likely have as
// laptops ... We need to figure out a way to ... reduce the graphics card load"). intro.ts plays the intro film from a
// ladder of renditions (intro-films.ts filmLadder: the film for this window, then each lighter one); this module
// holds what decides the rung and what steps down it:
//
//   THE RUNG TO START ON. The rung this visit last settled on (sessionStorage, so the next island after a film that
//   dropped frames starts lighter; and one rung up again after a film that played to its end with none heavy: November
//   6, until then it only went down, so one loaded moment kept every later film of the tab's visit, reloads too, on a
//   lighter rung, at his window the 1440 drawn 1.67x or the 1080 2.22x on an idle Mac), then past any rung the browser
//   says it cannot decode smoothly or only in software
//   (navigator.mediaCapabilities.decodingInfo: `smooth` is Chrome's own record of this codec, size and rate dropping
//   frames on this machine before; `powerEfficient` is a hardware decoder), while a lighter rung it can is there. A
//   browser with no hardware decoder for any rung starts on the lightest.
//   THE WATCH. Every frame the compositor presents from the film (requestVideoFrameCallback), its dropped frames
//   (getVideoPlaybackQuality) over each WINDOW_S of film time; a window with DROPS or more is heavy.
//   THE STEP. On a heavy window the next rung is asked for beside the film playing, put at a frame LEAD_S ahead of it
//   once it can play, and shown in its place the moment the playing film reaches that frame (same master, same rate:
//   the picture goes on at the same pose, a little softer). Not with less than STEP_LEFT_S of film left (it would
//   come too late to help); at most two steps a film.
import type { Film } from './intro-films';

/** A window of film time judged for dropped frames, s, and the dropped frames that make it heavy (4 of 30 at 60). */
export const WINDOW_S = 0.5;
export const DROPS = 4;
/** No step with less film left than this, s. */
export const STEP_LEFT_S = 1.2;
/** The lighter film is put this far ahead of the playing one, s (a seek in a 4 s film with one key frame decodes from
 *  its start: at 1440 high, 60 frames in about 0.1 s on this Mac). */
export const LEAD_S = 0.5;
/** Film frames before the step's frame at which the lighter film is set playing (negative: after it). */
const PLAY_LEAD = -1;
const KEY = 'intro-rung';

export interface Caps {
  smooth: boolean;
  powerEfficient: boolean;
}

/** What the browser says of decoding `f` here (null where it cannot say, or does not within 400 ms). */
export async function capsOf(f: Film, s: number): Promise<Caps | null> {
  const mc = (navigator as Navigator & { mediaCapabilities?: { decodingInfo(c: object): Promise<Caps & { supported: boolean }> } }).mediaCapabilities;
  if (!mc) return null;
  try {
    const r = await Promise.race([
      mc.decodingInfo({ type: 'file', video: { contentType: f.mime, width: f.w, height: f.h, bitrate: Math.round((f.bytes * 8) / Math.max(1, s)), framerate: f.fps } }),
      new Promise<null>((res) => setTimeout(() => res(null), 400)),
    ]);
    return r ? { smooth: !!r.smooth && !!r.supported, powerEfficient: !!r.powerEfficient } : null;
  } catch {
    return null;
  }
}

/** The rung this visit last settled on (0 when none, or under ?introrung=<n>, that). */
export function savedRung(q: URLSearchParams): number {
  if (q.has('introrung')) return Math.max(0, Number(q.get('introrung')) || 0);
  try {
    return Math.max(0, Number(sessionStorage.getItem(KEY)) || 0);
  } catch {
    return 0;
  }
}
export function saveRung(r: number): void {
  try {
    sessionStorage.setItem(KEY, String(r));
  } catch {
    // no storage: each film starts at the top
  }
}

/** THE RUNG TO START ON (above): from `from`, past rungs the browser calls not smooth or not in hardware while a lighter
 *  one it does not is there; with no hardware rung at all, the lightest. */
export function startRung(caps: readonly (Caps | null)[], from: number): number {
  const n = caps.length;
  if (!n) return 0;
  const ok = (k: Caps | null): boolean => !k || (k.smooth && k.powerEfficient);
  if (caps.every((k) => k && !k.powerEfficient)) return n - 1;
  let r = Math.min(from, n - 1);
  while (r < n - 1 && !ok(caps[r]) && caps.slice(r + 1).some(ok)) r++;
  return r;
}

/** THE WATCH: calls `heavy(dropped)` on each heavy window of `v`'s film time (`drops` or more dropped: ?introdrops=, lab;
 *  0 judges every window heavy, to exercise the step); returns its stop. */
export function watchDrops(v: HTMLVideoElement, heavy: (dropped: number) => void, drops = DROPS): () => void {
  type RVFC = (cb: (now: number, m: { mediaTime: number }) => void) => number;
  const rvfc = (v as unknown as { requestVideoFrameCallback?: RVFC }).requestVideoFrameCallback?.bind(v);
  if (!rvfc || !('getVideoPlaybackQuality' in v)) return () => undefined;
  let on = true;
  let from = -1;
  let base = v.getVideoPlaybackQuality().droppedVideoFrames;
  const cb = (_: number, m: { mediaTime: number }): void => {
    if (!on) return;
    if (from < 0) from = m.mediaTime;
    if (m.mediaTime - from >= WINDOW_S) {
      const d = v.getVideoPlaybackQuality().droppedVideoFrames;
      if (d - base >= drops) heavy(d - base);
      base = d;
      from = m.mediaTime;
    }
    rvfc(cb);
  };
  rvfc(cb);
  return () => {
    on = false;
  };
}

const once = (el: HTMLElement, ev: string, ms: number): Promise<boolean> =>
  new Promise((res) => {
    const t = setTimeout(() => res(false), ms);
    el.addEventListener(ev, () => (clearTimeout(t), res(true)), { once: true });
  });

/**
 * THE STEP: `next` (a new video, its src set, in the layer under `old`'s opacity) put LEAD_S ahead of `old` and shown in
 * its place when `old` gets there. Resolves true once `next` is the film on screen (the caller removes `old`), false if
 * it could not be in time (the caller removes `next`; `old` plays on).
 */
export async function stepTo(old: HTMLVideoElement, next: HTMLVideoElement, fps: number): Promise<boolean> {
  if (next.readyState < 1 && !(await once(next, 'loadedmetadata', 1500))) return false;
  for (let tries = 0; tries < 2; tries++) {
    const at = old.currentTime + LEAD_S * (tries + 1);
    if (!Number.isFinite(old.duration) || at > old.duration - 0.3) return false;
    next.currentTime = at;
    if (!(await once(next, 'seeked', 1500))) return false;
    if (old.currentTime > at - 1 / fps) continue; // the seek came too late: once more, further ahead
    // `old` PLAY_LEAD frames short of `at` (negative: past it): then `next` plays from `at`. Measured at his window with
    // ?introdrops=0, the picture stepped ahead by PLAY_LEAD plus 2 frames (1.5: 3 to 4; 3.5: 5 to 6), so -1 for one
    // (a playing film stalled on the way: `next` is shown at the deadline anyway, a little ahead of it)
    const deadline = performance.now() + (at - old.currentTime) * 1000 + 800;
    await new Promise<void>((res) => {
      const tick = (): void => {
        if (old.ended || old.paused || old.currentTime >= at - PLAY_LEAD / fps || performance.now() > deadline) res();
        else requestAnimationFrame(tick);
      };
      tick();
    });
    if (old.ended) return false;
    try {
      await next.play();
    } catch {
      return false;
    }
    next.style.opacity = '1';
    old.pause();
    return true;
  }
  return false;
}
