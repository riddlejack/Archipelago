// The cape's shading off the main thread (relief-shade.ts): heights in, the two sheets out (transferred).
import { type ShadeOptions, shadeFields } from './relief-shade-core';

self.onmessage = (e: MessageEvent<{ y: Float32Array; nx: number; nz: number; cell: number; sun: [number, number, number]; opt?: ShadeOptions }>) => {
  const { y, nx, nz, cell, sun, opt } = e.data;
  const { sheet, face } = shadeFields(y, nx, nz, cell, sun, opt);
  (self as unknown as Worker).postMessage({ sheet, face }, [sheet.buffer, face.buffer]);
};
