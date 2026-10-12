// Trial 3 of round six (?rock=photo; round seven: ?rockphoto=on over the kit, cliff.ts): his cover projected onto wall A's stretch (s 34 to 186) from his solved camera,
// an hour's look at whether his own photograph can be the cliff for the view Enter arrives at.
//
// The camera is the cut's last frame (arrival.ts PHOTO, AXIS_TARGET, PHOTO_ROLL; camera.ts aim + rotateZ; engine.ts
// cutFrame; renderer.ts the lens): a world point's ray tangents (x, y) about the principal ray land in his frame at
// centre + k (x, -y)(1 + k1 r^2). His pixels are taken back through the island's tone curve (renderer.ts
// beforeToneMapping, through a 33^3 table) so the face draws his sRGB values at this exposure, and they replace the
// face's lit and hazed colour (outputNode): the light in his photograph is not lit a second time.
//
// Where the photograph does not hold, today's rock shows through, blended softly by the product of
//   - the stretch: wall A, s 34 to 186, faded over its last 20 m at each end;
//   - the frame: inside the crop of his photograph that holds the stretch, faded over 16 px;
//   - seen from his eye: the first surface along his ray (a depth map rasterised at mount in his pixels from the
//     face's field, every wall, and the ground near the lookout) is this one, within a metre and a half percent;
//   - not his sky: where his pixel is sky (bright and blue, or cloud), the model's bank stands above his skyline;
//   - facing his eye: the cosine between the face's normal and the line to his eye, from c0 to c1 (?photocos=c0,c1,
//     default 0 to 0.05: only what turns its back on him);
//   - holding detail: his pixels per pixel of the window, from m0 to m1 (?photomag=m0,m1, default 0.2 to 0.4; 0,0 off),
//     so where one of his pixels would be smeared over more than 3 to 5 of the window's, close or along the face,
//     today's rock shows instead. At his vantage it is about 0.8.
// Lab: ?photos=a,b moves the stretch (default 34,186); ?photodebug=1 draws the tests (red seen and facing, green
// holding detail, blue stretch and frame) instead of the rock.
//
// Its cost: the face's own shader still runs under it (the output is mixed at the end), plus one RGBA16F texture of
// the crop (colour and his depth) sampled once; the crop is decoded, inverted and rasterised at mount.
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, RGBAFormat, Vector3, type NodeMaterial } from 'three/webgpu';
import { If, Fn, attribute, cameraPosition, dFdx, dFdy, dot, float, min, mix, normalize, output, positionWorld, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { beforeToneMapping } from '../../renderer';
import type { IslandContext } from '../../types';
import { AXIS_TARGET, PHOTO, PHOTO_ROLL } from '../arrival';
import { FIELD, field, pointAt, type Wall } from './face';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const VANTAGE: [number, number, number] = [399.05, 49.87, -161.76];
const STRETCH: [number, number] = [34, 186];
const FADE_S = 20;
/** (round seven) How far from his vantage the layer has faded out (metres; the descent's last metres). */
const FADE_EYE = 40;
const PAD = 32;

/** His camera as the cut's last frame has it: world to camera, and a world point to his pixels. */
function photoCamera(): { view: Matrix4; project: (x: number, y: number, z: number) => [number, number, number] } {
  const cam = new PerspectiveCamera();
  cam.position.fromArray(VANTAGE);
  cam.lookAt(new Vector3().fromArray(AXIS_TARGET));
  cam.rotateZ((PHOTO_ROLL * Math.PI) / 180);
  cam.updateMatrixWorld(true);
  const view = cam.matrixWorldInverse.clone();
  const e = view.elements;
  const { k, k1, centre } = PHOTO;
  return {
    view,
    /** [px, py, forward depth]; depth <= 0 behind him */
    project: (x, y, z) => {
      const zc = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
      const tx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / zc;
      const ty = (e[1] * x + e[5] * y + e[9] * z + e[13]) / zc;
      const f = 1 + k1 * (tx * tx + ty * ty);
      return [centre[0] + k * tx * f, centre[1] - k * ty * f, zc];
    },
  };
}

/** sRGB 0..255 to the scene-linear value that the island's tone curve shows as it: a 33^3 table, trilinear. */
function inverseTone(exposure: number): (r: number, g: number, b: number, out: Float32Array, o: number) => void {
  const n = 33;
  const lut = new Float32Array(n * n * n * 3);
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        const v = beforeToneMapping([(r * 255) / (n - 1), (g * 255) / (n - 1), (b * 255) / (n - 1)], exposure);
        lut.set(v, ((b * n + g) * n + r) * 3);
      }
  return (r, g, b, out, o) => {
    const fr = (r / 255) * (n - 1);
    const fg = (g / 255) * (n - 1);
    const fb = (b / 255) * (n - 1);
    const r0 = Math.min(n - 2, Math.floor(fr));
    const g0 = Math.min(n - 2, Math.floor(fg));
    const b0 = Math.min(n - 2, Math.floor(fb));
    const dr = fr - r0;
    const dg = fg - g0;
    const db = fb - b0;
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let q = 0; q < 8; q++) {
        const ir = q & 1;
        const ig = (q >> 1) & 1;
        const ib = (q >> 2) & 1;
        const wgt = (ir ? dr : 1 - dr) * (ig ? dg : 1 - dg) * (ib ? db : 1 - db);
        acc += wgt * lut[(((b0 + ib) * n + (g0 + ig)) * n + (r0 + ir)) * 3 + c];
      }
      out[o + c] = Math.max(0, acc);
    }
  };
}

/** The forward depth of the first surface along each of his pixels in the crop (Infinity where nothing is drawn). */
function depthMap(ctx: IslandContext, walls: Wall[], project: (x: number, y: number, z: number) => [number, number, number], x0: number, y0: number, w: number, h: number): Float32Array {
  const depth = new Float32Array(w * h).fill(Infinity);
  const tri = (a: number[], b: number[], c: number[]): void => {
    if (a[2] < 1 || b[2] < 1 || c[2] < 1) return;
    const ax = a[0] - x0, ay = a[1] - y0, bx = b[0] - x0, by = b[1] - y0, cx = c[0] - x0, cy = c[1] - y0;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    if (minX > maxX || minY > maxY) return;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) return;
    const ia = 1 / a[2], ib = 1 / b[2], ic = 1 / c[2];
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const z = 1 / (w0 * ia + w1 * ib + w2 * ic);
        const i = y * w + x;
        if (z < depth[i]) depth[i] = z;
      }
    }
  };
  // every wall's face as the field has it, a metre by a metre
  for (const wall of walls) {
    let prev: number[][] | null = null;
    for (let s = 0; s < wall.n; s += 1) {
      const lo = field(wall, s, FIELD.y_lo);
      const hi = field(wall, s, FIELD.y_hi);
      const col: number[][] = [];
      const rows = 48;
      for (let r = 0; r <= rows; r++) col.push(project(...pointAt(wall, s, lo + ((hi - lo) * r) / rows).p));
      if (prev) for (let r = 0; r < rows; r++) {
        tri(prev[r], col[r], col[r + 1]);
        tri(prev[r], col[r + 1], prev[r + 1]);
      }
      prev = col;
    }
  }
  // the lookout's own ground, out to 100 m and above 30 m (the clifftop, not the drop or the beach: a 2 m triangle
  // across the drop would cut in front of the face)
  const step2 = 2;
  const half = 100;
  let prev: number[][] | null = null;
  for (let gx = -half; gx <= half; gx += step2) {
    const col: number[][] = [];
    for (let gz = -half; gz <= half; gz += step2) {
      const x = VANTAGE[0] + gx;
      const z = VANTAGE[2] + gz;
      const y = ctx.heightAt(x, z);
      col.push(y > 30 && Math.hypot(gx, gz) <= half ? project(x, y, z) : [0, 0, -1]);
    }
    if (prev) for (let j = 0; j + 1 < col.length; j++) {
      tri(prev[j], col[j], col[j + 1]);
      tri(prev[j], col[j + 1], prev[j + 1]);
    }
    prev = col;
  }
  return depth;
}

/** Load, invert and rasterise, then mix his photograph into the face's material. Leaves the material as it is if the
 *  photograph cannot be had. */
/** Each target: a material whose output takes his pixels; `station` when its geometry carries the face's `cliff`
 *  attribute (s in x, the painted face), so the stretch's 20 m fades apply; the kit's rock has none and is held by the
 *  frame, seen and facing tests alone. */
export interface PhotoTarget { material: NodeMaterial; station: boolean }

export async function photoRock(ctx: IslandContext, targets: PhotoTarget[], walls: Wall[]): Promise<void> {
  const t0 = performance.now();
  const wall = walls[0];
  const { view, project } = photoCamera();
  const qs = ctx.query.get('photos')?.split(',').map(Number);
  const [sa, sb] = qs && qs.length === 2 && qs.every(Number.isFinite) ? qs : STRETCH;
  // the crop of his frame that holds the stretch
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let s = sa; s <= sb; s += 2) {
    const lo = field(wall, s, FIELD.y_lo);
    const hi = field(wall, s, FIELD.y_hi);
    for (let r = 0; r <= 24; r++) {
      const [px, py, zc] = project(...pointAt(wall, s, lo + ((hi - lo) * r) / 24).p);
      if (zc <= 1) continue;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
  }
  const [PW, PH] = PHOTO.size;
  x0 = Math.max(0, Math.floor(x0 - PAD)); y0 = Math.max(0, Math.floor(y0 - PAD));
  x1 = Math.min(PW, Math.ceil(x1 + PAD)); y1 = Math.min(PH, Math.ceil(y1 + PAD));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (!(cw > 8 && ch > 8)) return;

  const base = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '');
  let pixels: Uint8ClampedArray;
  try {
    const blob = await fetch(`${base}/photos/${PHOTO.id}/${PW}.webp`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))));
    const bmp = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(cw, ch);
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    // the rendition may not be exactly 3200 wide: draw it at his frame's size
    g.drawImage(bmp, -x0, -y0, PW, PH);
    bmp.close();
    pixels = g.getImageData(0, 0, cw, ch).data;
  } catch (e) {
    console.warn('australia rock=photo: no photograph', e);
    return;
  }
  const depth = depthMap(ctx, walls, project, x0, y0, cw, ch);
  const inv = inverseTone(ctx.exposure);
  const lin = new Float32Array(3);
  const data = new Uint16Array(cw * ch * 4);
  for (let i = 0; i < cw * ch; i++) {
    inv(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2], lin, 0);
    data[i * 4] = DataUtils.toHalfFloat(lin[0]);
    data[i * 4 + 1] = DataUtils.toHalfFloat(lin[1]);
    data[i * 4 + 2] = DataUtils.toHalfFloat(lin[2]);
    // his sky (bright and blue, or cloud-white) where the model's bank stands above his skyline: an occluder at 0 m,
    // so today's bank shows there
    const r = pixels[i * 4] / 255, gg = pixels[i * 4 + 1] / 255, b = pixels[i * 4 + 2] / 255;
    const sky = (b - r > 0.02 && r + gg + b > 1.6) || (r + gg + b > 2.4 && b >= r - 0.02);
    data[i * 4 + 3] = DataUtils.toHalfFloat(sky ? 0 : Math.min(60000, depth[i]));
  }
  const tex = new DataTexture(data, cw, ch, RGBAFormat, HalfFloatType);
  tex.name = 'australia rock photo';
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  ctx.onDispose(() => tex.dispose());

  const q = ctx.query.get('photocos')?.split(',').map(Number);
  const [c0, c1] = q && q.length === 2 && q.every(Number.isFinite) ? q : [0, 0.05];
  const qm = ctx.query.get('photomag')?.split(',').map(Number);
  const [m0, m1] = qm && qm.length === 2 && qm.every(Number.isFinite) ? qm : [0.2, 0.4];
  const uView = uniform(view);
  const uEye = uniform(new Vector3().fromArray(VANTAGE));
  const d: N = uView.mul(vec4(positionWorld, 1));
  const zc: N = d.z.negate();
  const t: N = d.xy.div(zc.max(0.01));
  const f: N = dot(t, t).mul(PHOTO.k1).add(1);
  const px: N = t.x.mul(f).mul(PHOTO.k).add(PHOTO.centre[0] - x0);
  const py: N = float(PHOTO.centre[1] - y0).sub(t.y.mul(f).mul(PHOTO.k));
  const sample: N = texture(tex, vec2(px.div(cw), py.div(ch)));
  const photo: N = sample.rgb;
  // the tests, each 0..1
  const inFrame: N = smoothstep(0, 16, min(min(px, float(cw).sub(px)), min(py, float(ch).sub(py)))).mul(step(1, zc));
  const tol: N = zc.mul(0.005).add(1.5);
  const seen: N = float(1).sub(smoothstep(tol, tol.mul(2), zc.sub(sample.a)));
  const facing: N = smoothstep(c0, c1, dot(normalize(attribute('normal', 'vec3')), normalize(uEye.sub(positionWorld))));
  // his pixels per pixel of the window (the root of the Jacobian's area): under m0 one of his pixels is smeared over
  // more than 1/m0 of the window's, which is where the photograph no longer holds detail (close, or along the face)
  const pp: N = vec2(px, py);
  const jx: N = dFdx(pp);
  const jy: N = dFdy(pp);
  const dens: N = jx.x.mul(jy.y).sub(jx.y.mul(jy.x)).abs().sqrt();
  const holds: N = m1 > 0 ? smoothstep(m0, m1, dens) : float(1);
  // (round seven) for the arrival only: full at his vantage, gone FADE metres from it (?photofade=<m>, 0 always on), so
  // it comes in over the descent's last metres and the cut to his photograph meets his own rock
  const fadeM = Number(ctx.query.get('photofade') ?? FADE_EYE);
  const near: N = fadeM > 0 ? float(1).sub(smoothstep(fadeM * 0.25, fadeM, cameraPosition.distance(uEye))) : float(1);
  for (const { material, station } of targets) {
    let inStretch: N = float(1);
    if (station) {
      const s: N = attribute('cliff', 'vec4').x;
      inStretch = step(s, 9999).mul(smoothstep(sa, sa + FADE_S, s)).mul(float(1).sub(smoothstep(sb - FADE_S, sb, s)));
    }
    const m = material as unknown as { outputNode: N; needsUpdate: boolean };
    // (round seven) the layer's work (his texture's sample, the depth test) only while the eye is within FADE of his
    // vantage: a branch on the camera's uniform, the same for every pixel of the draw, so the descent and free flight
    // pay nothing for it until its last metres (the review build's descent ran at 33 ms a frame with it everywhere,
    // 16.8 without); the derivatives are taken before the branch (types.ts, the black-pixel hazard)
    m.outputNode =
      ctx.query.get('photodebug') === '1'
        ? vec4(vec3(seen.mul(facing), holds, inStretch.mul(inFrame)).mul(0.8).add(0.02), output.a)
        : fadeM > 0
          ? Fn(() => {
              const c: N = output.rgb.toVar();
              const h: N = holds.toVar();
              If(cameraPosition.distance(uEye).lessThan(fadeM), () => {
                c.assign(mix(c, photo, inStretch.mul(inFrame).mul(seen).mul(facing).mul(h).mul(near)));
              });
              return vec4(c, output.a);
            })()
          : vec4(mix(output.rgb, photo, inStretch.mul(inFrame).mul(seen).mul(facing).mul(holds)), output.a);
    m.needsUpdate = true;
  }
  console.info(`australia rock=photo: crop ${x0},${y0} ${cw}x${ch}, made in ${(performance.now() - t0).toFixed(0)} ms`);
}
