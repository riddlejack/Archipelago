// How upright the drawn ground is, off the main thread (drawn-up.ts): a window's heights in, the sheet out (transferred).
import { uprightField } from './drawn-up-core';

self.onmessage = (e: MessageEvent<{ y: Float32Array; nx: number; nz: number; dx: number; dz: number }>) => {
  const { y, nx, nz, dx, dz } = e.data;
  const up = uprightField(y, nx, nz, dx, dz);
  (self as unknown as Worker).postMessage({ up }, [up.buffer]);
};
