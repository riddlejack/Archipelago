// What the trees are made of: plated Scots-pine bark, weathered dead wood, twigs, needles drawn in code,
// the scrub's bare wood, the snow on a limb's back; the headlamp that lights the hero from where Jack stood; and the wind's stir.
// TSL node materials only (WebGPU and the WebGL2 backend).
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, dFdx, dFdy, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dot, faceDirection, float, floor, fract, fwidth, int,
  length, log2, max, min, mix, mod, modelViewMatrix, modelWorldMatrixInverse, mx_noise_float, mx_noise_vec3, normalLocal, normalize, normalView,
  normalViewGeometry, normalWorld, positionLocal, positionView, screenSize, select, sin, smoothstep, sqrt, step, texture, transformNormalToView, uniform,
  uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { BakeLayer, BarkAtlas } from './bark-bake';
import type { Env } from './env';
import type { F, V3 } from './tsl-types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** three's typings leave `emissiveNode` off the Lambert node material; every lit node material reads it (NodeMaterial.setupLighting) */
type Lambert = THREE.MeshLambertNodeMaterial & { emissiveNode: THREE.Node | null };

export interface Looks {
  bark: THREE.MeshStandardNodeMaterial;
  dead: THREE.MeshStandardNodeMaterial;
  twig: THREE.MeshLambertNodeMaterial;
  /** the scrub's stems and branches (tubes). A tube thinner than a pixel is drawn a pixel wide and covers its share of it */
  birch: THREE.MeshLambertNodeMaterial;
  /** the scrub's fine twigs (ribbons, tree-geo.ts ribbonGeometry), kept a pixel wide the same way */
  fine: THREE.MeshLambertNodeMaterial;
  /** needle shoots on cards. They do not take the shadow map (their own shade is counted when they are grown) */
  needle: THREE.MeshLambertNodeMaterial;
  snow: THREE.MeshStandardNodeMaterial;
  /** the headlamp's place in the world, and its strength (0 is off) */
  uLamp: N;
  /** the way the lamp points, a unit vector in the world */
  uLampAxis: N;
  uLampPower: N;
}

/** The lamp's colour, linear: a pale warm white. The warmth of the lit trunk is the bark's own. */
const LAMP_COLOUR = new THREE.Color(1.0, 0.95, 0.86);
/** How much of the lamp the trunk and the dead limb give back, fitted at 1:1 to his cover from his tripod (the
 *  lower stems sRGB 57-64,60-66,57-74 and the dead limb 57,80,100 in his frame; they came out 127-134,124-130,
 *  114-118 and 134,134,129, a pale cream his lamp never made). The lamp's place, aim and beam are unchanged. */
const BARK_LAMP = 0.4;
const DEAD_LAMP = 0.4;

// ---- the needle atlas, drawn once ----
let atlas: THREE.DataTexture | null = null;
const AT = 1024;

/**
 * Needle shoots drawn in code. Six side views (a twig with paired needles sweeping forward, a bud at the end)
 * and one end view (needles raying from the bud). Colour and coverage are drawn apart and joined, so a needle's
 * edge filters toward needle green and not toward black.
 */
function needleAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = AT; return c.getContext('2d', { willReadFrequently: true })!; };
  const col = mk();
  const cov = mk();
  col.fillStyle = '#16210f';
  col.fillRect(0, 0, AT, AT);
  cov.fillStyle = '#000';
  cov.fillRect(0, 0, AT, AT);
  let h = 99173;
  const r = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  // most needles dark, some catching the light: the speckle a pine's foliage has from a distance
  // Scots pine: grey to blue-green needles, a few catching the light paler and greyer (frost on them), never yellow
  const green = (young: number) => {
    if (r() < 0.16 + young * 0.12) return `hsl(${(118 + r() * 34).toFixed(0)},${(8 + r() * 10).toFixed(0)}%,${(30 + r() * 14).toFixed(0)}%)`;
    return `hsl(${(112 + r() * 44).toFixed(0)},${(14 + r() * 14).toFixed(0)}%,${(8 + r() * 10).toFixed(0)}%)`;
  };
  const needle = (x0: number, y0: number, x1: number, y1: number, bend: number, w: number, c: string) => {
    const mx = (x0 + x1) / 2 - (y1 - y0) * bend, my = (y0 + y1) / 2 + (x1 - x0) * bend;
    for (const [g, ww, style] of [[cov, w + 0.5, '#fff'], [col, w + 1.2, '#0c130b'], [col, w, c]] as const) {
      g.strokeStyle = style;
      g.lineWidth = ww;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(mx, my, x1, y1);
      g.stroke();
    }
  };
  // side views: cells 256 x 512; 0..3 in the upper half of v, 4 and 5 in the lower right. A short round
  // brush: needles square to the twig at its foot, closing forward to a tuft at its end.
  for (let c = 0; c < 6; c++) {
    const ox = c < 4 ? c * 256 : 512 + (c - 4) * 256;
    const oy = c < 4 ? 512 : 0;
    for (const g of [col, cov]) { g.save(); g.beginPath(); g.rect(ox + 3, oy + 3, 250, 506); g.clip(); }
    const lean = (r() - 0.5) * 30;
    const tw = (t: number): [number, number] => [ox + 128 + lean * t * t + Math.sin(t * 3 + c) * 5, oy + 12 + t * 300];
    for (let i = 0; i < 24; i++) {
      const a = tw(i / 24), b = tw((i + 1) / 24);
      for (const [g, style, ww] of [[cov, '#fff', 7 - i * 0.16], [col, '#3a2f23', 6.5 - i * 0.16]] as const) {
        g.strokeStyle = style; g.lineWidth = ww; g.lineCap = 'round'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    const n = 170;
    for (let i = 0; i < n; i++) {
      const t = 0.02 + 0.98 * Math.pow((i + r()) / n, 0.8);
      const [x, y] = tw(t);
      const sideSign = i % 2 ? 1 : -1;
      // (Scots pine's needles are long for its shoot, 4 to 7 cm on 12 to 16, and set forward: a foxtail, not a spruce's brush)
      const ang = ((58 - 30 * Math.pow(t, 1.5)) * (0.75 + r() * 0.5) * Math.PI) / 180;
      const fore = 0.6 + 0.4 * r();
      const L = (150 + r() * 70) * (0.75 + 0.3 * Math.sin(Math.PI * Math.min(1, t + 0.2)));
      const x1 = Math.min(ox + 250, Math.max(ox + 6, x + sideSign * Math.sin(ang) * L * fore));
      const y1 = Math.min(oy + 507, Math.max(oy + 5, y + Math.cos(ang) * L));
      needle(x, y, x1, y1, sideSign * (0.03 + r() * 0.1), 1.7 + r() * 1.1, green(t * t));
    }
    const [bx, by] = tw(1);
    for (const [g, style] of [[cov, '#fff'], [col, '#5c4830']] as const) { g.fillStyle = style; g.beginPath(); g.ellipse(bx, by + 4, 4, 7, 0, 0, 7); g.fill(); }
    for (const g of [col, cov]) g.restore();
  }
  // the end view: 512 x 512 in the lower left
  for (const g of [col, cov]) { g.save(); g.beginPath(); g.rect(4, 4, 504, 504); g.clip(); }
  for (let i = 0; i < 150; i++) {
    const a = (i / 150) * Math.PI * 2 + r() * 0.3;
    const r0 = 4 + r() * 30;
    const r1 = 130 + r() * 112;
    needle(256 + Math.cos(a) * r0, 256 + Math.sin(a) * r0, 256 + Math.cos(a) * r1, 256 + Math.sin(a) * r1, (r() - 0.5) * 0.16, 1.9 + r() * 1.2, green(r() * 0.5));
  }
  for (const [g, style] of [[cov, '#fff'], [col, '#5c4830']] as const) { g.fillStyle = style; g.beginPath(); g.arc(256, 256, 8, 0, 7); g.fill(); }
  for (const g of [col, cov]) g.restore();

  const a = col.getImageData(0, 0, AT, AT).data;
  const b = cov.getImageData(0, 0, AT, AT).data;
  const data = new Uint8Array(AT * AT * 4);
  for (let i = 0; i < AT * AT; i++) {
    data[i * 4] = a[i * 4]; data[i * 4 + 1] = a[i * 4 + 1]; data[i * 4 + 2] = a[i * 4 + 2]; data[i * 4 + 3] = b[i * 4];
  }
  atlas = new THREE.DataTexture(data, AT, AT, THREE.RGBAFormat, THREE.UnsignedByteType);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.anisotropy = 8;
  atlas.needsUpdate = true;
  return atlas;
}

// ---- shared nodes ----
const hash33 = Fn(([p]: [V3]) => {
  const q = fract(p.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(dot(q, q.yxz.add(33.33)));
  return fract(q.xxy.add(q.yxx).mul(q.zyx));
});

// ---- Scots-pine bark, a field of the limb's own cylinder (metres) ----
// Plates long with the grain with ragged edges, deep fissures between them, each plate flaking in two or three
// steps and its face broken into scales. barkRaw gives the field before its edges are drawn (how far from a
// plate's edge, in the field's cells; the plate's flake noise 0..1; the scales' noise -1..1; the grit -1..1) and
// barkShade draws them. The bake (bark-bake.ts) holds the parts that are smooth across a cell's edge, the noise
// warp and the grit; the cells, and what jumps at their edges, are always worked out at the pixel.
/** where the field's cells are read: the limb's point in cells (plates long with the grain), warped by sines */
const barkSinWarp = Fn(([pm]: [N]) => {
  const p = vec3(pm.x, pm.y, pm.z.mul(0.24)).div(0.03).toVar();
  p.addAssign(vec3(sin(p.z.mul(1.7).add(p.y.mul(1.3))), sin(p.z.mul(2.3).add(p.x.mul(1.4))), sin(p.x.mul(1.1).add(p.y.mul(1.6)))).mul(0.34));
  return p;
});
/** and by a noise (the ragged edges): the costly part of the field, the part the bake holds */
const barkNoiseWarp = (ps: N) => mx_noise_vec3(ps.mul(2.6)).mul(0.22);
/** the plates from the warped point: the edge distance (cells), the flake noise (0..1), the scales' noise (-1..1) */
const barkPlatesAt = Fn(([pw]: [N]) => {
  const p = vec3(pw).toVar();
  const ip = floor(p);
  const fp = fract(p);
  const f1 = float(9).toVar();
  const f2 = float(9).toVar();
  const id = float(0).toVar();
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const g = vec3(i, j, k);
    const o = hash33(ip.add(g));
    const d = g.add(o).sub(fp);
    const dd = dot(d, d);
    If(dd.lessThan(f1), () => { f2.assign(f1); f1.assign(dd); id.assign(o.z); }).ElseIf(dd.lessThan(f2), () => { f2.assign(dd); });
  }
  const edge = sqrt(f2).sub(sqrt(f1));
  const n = mx_noise_float(p.mul(1.9).add(id.mul(31))).mul(0.5).add(0.5);
  const scale = mx_noise_float(p.mul(vec3(3.1, 3.1, 2.3)).add(id.mul(7)));
  return vec3(edge, n, scale);
});
const barkPlates = Fn(([pm]: [N]) => {
  const ps = barkSinWarp(pm);
  return barkPlatesAt(ps.add(barkNoiseWarp(ps)));
});
const barkGrit = (pm: N) => mx_noise_float(pm.mul(vec3(190, 190, 70)));
const barkRaw = (pm: N) => vec4(barkPlates(pm), barkGrit(pm));

/**
 * The bark drawn from its raw field: height 0..1, how far from a scale's edge (0 on it), how far out of the
 * fissure (0 in it, 1 on the plate), the flake step. `soft` widens the fissure to the pixel's footprint, so that
 * from a distance it is a soft line and not a row of dots.
 */
const barkShade = (raw: N, soft: N) => {
  const plate = smoothstep(0.0, soft, raw.x);
  const n = raw.y.mul(3);
  const flake = floor(n).add(smoothstep(0.7, 1, fract(n))).div(3);
  const scale = smoothstep(0.0, 0.22, abs(raw.z));
  const h = plate.mul(flake.mul(0.34).add(0.46).add(scale.mul(0.2))).add(raw.w.mul(0.06));
  return vec4(h, scale, plate, flake);
};
const barkField = Fn(([pm, soft]: [N, N]) => barkShade(barkRaw(pm), soft));

/** The bake keeps the noise warp in 0..1 over this many cells either way (it is 0.22 of a noise that stays within 1) */
const WARP_MAX = 0.25;
/** and its rate of change outward from the limb's axis over this many cells a metre either way */
const WARP_DR_MAX = 100;
/** the noise warp at a point of the limb */
const barkWarpAt = (pm: N) => barkNoiseWarp(barkSinWarp(pm));
/** the noises the bark's colour is broken by, each -1..1: broad zones, streaks with the grain, specks, lichen, frost */
const barkZone = (pm: N) => mx_noise_float(pm.mul(vec3(3.4, 3.4, 1.3)));
const barkStreak = (pm: N) => mx_noise_float(pm.mul(vec3(46, 46, 5)));
const barkSpeck = (pm: N) => mx_noise_float(pm.mul(vec3(95, 95, 44)));
const barkLichen = (pm: N) => mx_noise_float(pm.mul(vec3(21, 21, 8)).add(7));
const barkRime = (pm: N) => mx_noise_float(pm.mul(vec3(38, 38, 14)).add(3));
const unit = (v: N) => v.mul(0.5).add(0.5);
/**
 * What the bake holds of the bark (bark-bake.ts), each in 0..1. Fine (a texel 1 by 3 mm): the grit. Coarse (2 by
 * 6 mm): the noise warp, and the specks. Coarser (4 by 12 mm): how the warp changes outward from the axis (for the
 * bump's neighbours, which are read 3 mm from the pixel along a straight line, and so up to a millimetre off the
 * faceted tube, where the warp is not what the surface holds); and the zones, the streaks, the frost, the lichen.
 */
export const barkBakeLayers: BakeLayer[] = [
  { out: (pm: N) => unit(barkGrit(pm)), channels: 1, ratio: [1, 1] },
  { out: (pm: N) => vec4(barkWarpAt(pm).div(WARP_MAX * 2).add(0.5), unit(barkSpeck(pm))), channels: 4, ratio: [2, 2] },
  {
    out: (pm: N) => {
      const h = 0.0005;
      const out = vec3(normalize(vec2(pm.x, pm.y)), 0).mul(h);
      return vec4(barkWarpAt(pm.add(out)).sub(barkWarpAt(pm.sub(out))).div(2 * h).div(WARP_DR_MAX * 2).add(0.5), 1);
    },
    channels: 4,
    ratio: [4, 4],
  },
  { out: (pm: N) => vec4(unit(barkZone(pm)), unit(barkStreak(pm)), unit(barkRime(pm)), unit(barkLichen(pm))), channels: 4, ratio: [4, 4] },
];

/** Weathered barkless wood: grain running with the limb in a slow spiral, a few checks opened along it. */
const deadField = Fn(([pm, soft]: [N, N]) => {
  const grain = mx_noise_float(vec3(pm.x.mul(170), pm.y.mul(170), pm.z.mul(6))).mul(0.5).add(0.5);
  const broad = mx_noise_float(vec3(pm.x.mul(34), pm.y.mul(34), pm.z.mul(1.6)));
  const check = smoothstep(0.0, soft, abs(broad));
  const h = check.mul(0.7).add(grain.mul(0.3));
  return vec4(h, grain, check, broad);
});

export function createLooks(env: Env, o: { lamp: boolean; bake?: BarkAtlas }): Looks {
  const uLamp = uniform(new THREE.Vector3(0, 1e4, 0));
  const uLampAxis = uniform(new THREE.Vector3(0, 0, -1));
  const uLampPower = uniform(o.lamp ? 1 : 0);
  const uTime = env.uTime as N;
  const uWind = env.uWind as N;
  const uWindSpeed = env.uWindSpeed as N;
  const uSky = env.uSkyLight as N;

  /** the wind's stir at a rest position, weighted: a gust passing down the wind, a quicker shiver on it */
  const stir = (p: N, w: N) => {
    const ph = dot(p.xz, uWind).mul(0.85).sub(uTime.mul(1.9));
    const a = sin(ph).mul(0.6).add(sin(ph.mul(2.3).add(p.y.mul(1.3))).mul(0.28)).add(sin(uTime.mul(5.3).add(p.x.mul(4.1)).add(p.z.mul(3.3))).mul(0.12));
    const amp = uWindSpeed.mul(0.009).mul(w).mul(w);
    return vec3(uWind.x.mul(a), sin(ph.mul(1.31).add(1)).mul(0.4), uWind.y.mul(a)).mul(amp);
  };

  const lampView = varying(cameraViewMatrix.mul(vec4(uLamp, 1)).xyz);
  const axisView = varying(cameraViewMatrix.mul(vec4(uLampAxis, 0)).xyz);
  /** the headlamp on a surface: n and the lamp in view space. A beam with a soft edge, aimed at the fork; it
   *  falls with distance and is gone by twenty metres */
  const lampOn = (n: N, wrap: number) => {
    const L = lampView.sub(positionView);
    const d = length(L);
    const l = L.div(d);
    const ndl = clamp(dot(n, l).add(wrap).div(1 + wrap), 0, 1);
    const beam = smoothstep(0.895, 0.992, dot(l.negate(), normalize(axisView))).mul(0.82).add(0.18);
    return ndl.mul(beam).mul(float(100).div(d.mul(d).add(1))).mul(smoothstep(20, 12, d)).mul(uLampPower);
  };
  /** the sky's light from all round on a surface facing n (world), most on what faces up. It is not shadowed.
   *  Its measure is env.uSkyLight, which the island's key light runs at about three times. */
  const skyOn = (nw: N) => uSky.mul(nw.y.mul(0.5).add(0.5).mul(0.8).add(0.2)).mul(0.14);
  const lampColour = vec3(LAMP_COLOUR.r, LAMP_COLOUR.g, LAMP_COLOUR.b);
  const lit = (albedo: N, wrap: number, lampK: N | number = 1, skyK: N | number = 1, lampAlbedo: N = albedo) =>
    lampAlbedo.mul(lampColour).mul(lampOn(normalView, wrap)).mul(lampK).mul(1.15).add(albedo.mul(skyOn(normalWorld)).mul(skyK));

  const aBark = attribute('aBark', 'vec3') as N;
  const aAxis = attribute('aAxis', 'vec3') as N;
  const aSway = attribute('aSway', 'float') as N;
  const tubeStir = () => positionLocal.add(stir(positionLocal, aSway));

  /** a normal bumped by a height field of the limb's cylinder: differences along the limb and round it. `h0` is the
   *  field's height at the pixel when the caller has it already (the field is the costly part of the bark: each
   *  evaluation a 27-cell Worley and three noises, so the pixel's own is not worked out twice) */
  const bumped = (field: (p: N) => N, depth: N, eps: number, h0In?: N) => {
    const T = normalize(modelViewMatrix.mul(vec4(aAxis, 0)).xyz);
    const Nv = normalViewGeometry;
    const B = cross(T, Nv);
    const round = normalize(vec3(aBark.y.negate(), aBark.x, 0));
    const h0 = h0In ?? field(aBark).x;
    const hs = field(aBark.add(vec3(0, 0, eps))).x;
    const hc = field(aBark.add(round.mul(eps))).x;
    return normalize(Nv.sub(T.mul(hs.sub(h0)).add(B.mul(hc.sub(h0))).mul(depth.div(eps))));
  };
  /** the same, from the field's height at the pixel and at its two neighbours (along the limb, round it) */
  const bumpedFrom = (h0: N, hs: N, hc: N, depth: N, eps: number) => {
    const T = normalize(modelViewMatrix.mul(vec4(aAxis, 0)).xyz);
    const Nv = normalViewGeometry;
    const B = cross(T, Nv);
    return normalize(Nv.sub(T.mul(hs.sub(h0)).add(B.mul(hc.sub(h0))).mul(depth.div(eps))));
  };
  /** how many of the field's cells one pixel covers: detail is let go where it would only alias */
  const blur = (cell: number) => smoothstep(0.35, 1.3, length(fwidth(aBark)).div(cell));

  // --- bark ---
  // By the lamp from ten metres the trunk is pale grey, peppered, with a little ochre where the outer bark has
  // flaked and yellow-green lichen; the plates, their scales and the fissures come up as the camera closes.
  const bark = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
  {
    const rad = length(aBark.xy);
    const foot = length(fwidth(aBark));
    const soft = foot.div(0.03).mul(0.8).add(0.3);
    const field = (p: N) => barkField(p, soft);
    const A = o.bake;
    // the field, its neighbours for the bump, and the colour's noises: worked out here, or read from the bake
    let f: N;
    let neighbours: ((eps: number) => [N, N]) | null = null;
    let zone: N, streak: N, speck: N, lichen: N, rime: N;
    if (A) {
      const aTex = attribute('aTex', 'vec4') as N;
      const at0 = aTex.xy;
      // the level by the footprint's narrower side (the live field was not filtered at all: this keeps as near it as the texels allow)
      const read = (k: number, at: N) => {
        const L = A.layers[k];
        const dx = dFdx(at0).mul(vec2(L.size[0], L.size[1]));
        const dy = dFdy(at0).mul(vec2(L.size[0], L.size[1]));
        return texture(L.texture, at).level(clamp(log2(max(min(length(dx), length(dy)), 1e-6)), 0, L.lodMax));
      };
      const warpOf = (c: N) => c.xyz.sub(0.5).mul(WARP_MAX * 2);
      /** the raw field at the point pm of the limb, with its noise warp and its grit as read: the sine warp, the
       *  cells, the flake and the scales are worked out here, so the cells' edges stay sharp and exact */
      const raw = (pm: N, warp: N, grit: N) => vec4(barkPlatesAt(barkSinWarp(pm).add(warp)), grit.mul(2).sub(1));
      const c1 = read(1, at0).toVar();
      const c3 = read(3, at0).toVar();
      f = barkShade(raw(aBark, warpOf(c1), read(0, at0).x), soft).toVar();
      // the tube's own facet, in the limb's cylinder
      const facet = normalize(cross(dFdx(aBark) as N, dFdy(aBark) as N)).toVar();
      /** the bump's neighbour at the point pm of the limb, whose place in the atlas is the pixel's moved by `off`: pm
       *  stands off the facet (along the way out from the axis through it), and the warp is carried out to it */
      const nb = (off: N, pm: N) => {
        const at = at0.add(off);
        const out = length(pm.xy).sub(dot(facet, aBark).sub(facet.z.mul(pm.z)).div(dot(facet.xy, normalize(pm.xy))));
        const warp = warpOf(read(1, at)).add(read(2, at).xyz.sub(0.5).mul(WARP_DR_MAX * 2).mul(out));
        return barkShade(raw(pm, warp, read(0, at).x), soft).x;
      };
      neighbours = (eps: number) => {
        const round = normalize(vec3(aBark.y.negate(), aBark.x, 0));
        // 3 mm along the limb (at the same twist of the grain), and 3 mm round it
        return [
          nb(vec2(aTex.w.mul(-eps), A.vPerMetre * eps), aBark.add(vec3(0, 0, eps))),
          nb(vec2(aTex.z.mul(eps).div(max(rad, 0.002)), 0), aBark.add(round.mul(eps))),
        ];
      };
      zone = c3.x;
      streak = c3.y;
      speck = c1.w.mul(2).sub(1);
      rime = c3.z.mul(2).sub(1);
      lichen = c3.w.mul(2).sub(1);
    } else {
      f = field(aBark);
      zone = unit(barkZone(aBark));
      streak = unit(barkStreak(aBark));
      speck = barkSpeck(aBark);
      lichen = barkLichen(aBark);
      rime = barkRime(aBark);
    }
    const far = blur(0.03);
    const thin = smoothstep(0.1, 0.035, rad);
    const pepper = mx_noise_float(aBark.mul(vec3(330, 330, 150))).mul(smoothstep(0.004, 0.0012, foot));
    const tone = streak.mul(0.6).add(f.w.mul(0.4));
    const grey = mix(vec3(0.24, 0.24, 0.234), vec3(0.56, 0.555, 0.535), tone);
    const ochre = mix(vec3(0.28, 0.21, 0.13), vec3(0.5, 0.41, 0.26), tone);
    // ochre where the outer bark has flaked: in the lower steps of a plate, more in some broad zones; never much
    const warm = clamp(f.w.oneMinus().mul(smoothstep(0.35, 0.75, zone).mul(0.7).add(0.25)), 0, 0.75);
    // yellow-green lichen in patches
    const lich = smoothstep(0.18, 0.5, lichen).mul(smoothstep(-0.2, 0.5, speck)).mul(0.5);
    const top = mix(mix(grey, ochre, warm), vec3(0.36, 0.42, 0.2), lich)
      .mul(f.y.mul(0.34).add(0.66))
      .mul(smoothstep(-0.7, -0.3, speck).mul(0.3).add(0.7))
      .mul(smoothstep(0.4, 0.8, speck).mul(0.35).add(1))
      .mul(pepper.mul(0.25).add(1));
    const floor = smoothstep(0.0012, 0.006, foot).mul(0.34).add(0.14);
    const near = top.mul(mix(floor, float(1), f.z.pow(0.7)));
    const mean = mix(vec3(0.3, 0.298, 0.288), vec3(0.33, 0.28, 0.19), smoothstep(0.35, 0.75, zone).mul(0.4)).mul(streak.mul(0.5).add(0.72));
    // hoar frost on the bark: on what faces up and in the fissures' lips, in patches, grey-white
    const rimed = smoothstep(0.1, 0.75, normalLocal.y).mul(smoothstep(-0.25, 0.45, rime)).mul(0.6)
      .add(smoothstep(0.35, 0.05, f.z).mul(0.18).mul(far.oneMinus()));
    const albedo = mix(mix(near, mean, far), vec3(0.66, 0.69, 0.72), clamp(rimed, 0, 0.7));
    bark.colorNode = albedo;
    const depth = float(0.016).mul(far.oneMinus()).mul(thin.mul(0.6).oneMinus());
    if (neighbours) {
      const [hs, hc] = neighbours(0.003);
      bark.normalNode = bumpedFrom(f.x, hs, hc, depth, 0.003);
    } else bark.normalNode = bumped(field, depth, 0.003, f.x);
    bark.roughnessNode = mix(float(0.97), float(0.86), f.z);
    bark.emissiveNode = lit(albedo, 0.1, BARK_LAMP);
    bark.positionNode = tubeStir();
  }

  // --- dead wood ---
  const dead = new THREE.MeshStandardNodeMaterial({ roughness: 0.78, metalness: 0 });
  {
    const foot = length(fwidth(aBark));
    const soft = foot.mul(26).mul(1.6).add(0.03);
    const field = (p: N) => deadField(p, soft);
    const f = field(aBark);
    const far = blur(0.012);
    const silver = mix(vec3(0.15, 0.155, 0.158), vec3(0.42, 0.425, 0.42), f.y);
    const stain = mx_noise_float(aBark.mul(vec3(7, 7, 2.2))).mul(0.5).add(0.5);
    const near = mix(silver.mul(0.3), silver, f.z).mul(mix(float(0.5), float(1.1), stain));
    const rimed = smoothstep(0.15, 0.8, normalLocal.y).mul(smoothstep(-0.2, 0.5, mx_noise_float(aBark.mul(vec3(44, 44, 16)).add(9)))).mul(0.55);
    const albedo = mix(mix(near, vec3(0.27, 0.275, 0.275).mul(mix(float(0.55), float(1.1), stain)), far), vec3(0.66, 0.69, 0.72), rimed);
    dead.colorNode = albedo;
    dead.normalNode = bumped(field, float(0.006).mul(far.oneMinus()), 0.0015, f.x);
    dead.emissiveNode = lit(albedo, 0.12, DEAD_LAMP);
    dead.positionNode = tubeStir();
  }

  // --- twigs ---
  const twigOf = (a: THREE.Color, b: THREE.Color) => {
    const m = new THREE.MeshLambertNodeMaterial() as Lambert;
    const n = mx_noise_float(aBark.mul(vec3(40, 40, 9))).mul(0.5).add(0.5);
    const albedo = mix(vec3(a.r, a.g, a.b), vec3(b.r, b.g, b.b), n);
    m.colorNode = albedo;
    // (the lamp is the hero's: its twigs high in the crown stand behind the needles below them)
    m.emissiveNode = lit(albedo, 0.25, smoothstep(6.2, 3.0, positionLocal.y).mul(0.85).add(0.15));
    m.positionNode = tubeStir();
    return m;
  };
  const twig = twigOf(new THREE.Color(0.08, 0.078, 0.073), new THREE.Color(0.22, 0.215, 0.205));

  // --- the scrub's bare wood: stems, branches, fine twigs ---
  // Most of it is thinner than a pixel from the orbit. Drawn at its own breadth it would break into dots that
  // sparkle as the camera turns. So a stem (a tube) is never drawn narrower than most of a pixel; and
  // everything finer is a ribbon across the view, drawn as a line is drawn by hand: its own breadth and half
  // a pixel of soft edge each side, and where it is thinner than a pixel, a pixel wide and as faint as its
  // share of that pixel. A twig goes fainter with distance until it is gone. Blended, not cut out: no pattern,
  // and nothing that depends on where the pixels fall.
  /** a pixel's breadth in metres at a point of the mesh */
  const pixelAt = (p: N) => modelViewMatrix.mul(vec4(p, 1)).z.negate().max(0.05).mul(2).div((cameraProjectionMatrix as N).element(int(1)).y.mul(screenSize.y));
  const BIRCH_DARK = vec3(0.035, 0.03, 0.03);
  const BIRCH_PALE = vec3(0.13, 0.115, 0.105);
  const birch = new THREE.MeshLambertNodeMaterial();
  {
    const albedo = mix(BIRCH_DARK, BIRCH_PALE, mx_noise_float(aBark.mul(vec3(40, 40, 9))).mul(0.5).add(0.5));
    const rest = tubeStir();
    const rad = length(aBark.xy);
    // (a three-sided tube shows about 1.6 of its radius)
    const wide = max(rad, pixelAt(rest).mul(0.45));
    birch.positionNode = rest.add(normalLocal.mul(wide.sub(rad)).mul(step(1e-5, rad)));
    // the shadow map is drawn by the light's own camera: there the tube is itself
    birch.castShadowPositionNode = rest;
    birch.colorNode = albedo;
    (birch as N).emissiveNode = lit(albedo, 0.25, 0);
  }
  const fine = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  {
    const aRib = attribute('aRib', 'vec2') as N;
    const rest = positionLocal.add(stir(positionLocal, aSway));
    // the ribbon lies across the view: its two edges part along the twig's axis crossed with the way to the eye
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const across = normalize(cross(aAxis, eye.sub(rest)));
    const px = pixelAt(rest);
    // half its breadth in pixels, never under half a pixel; and its share of that
    const halfPx = max(aRib.y.div(px), 0.5);
    const share = clamp(aRib.y.div(px).mul(2), 0, 1).pow(0.72);
    fine.positionNode = rest.add(across.mul(aRib.x).mul(halfPx.add(0.5)).mul(px));
    const vAcross = varying<'float'>(aRib.x.mul(halfPx.add(0.5)));
    const vHalf = varying(halfPx);
    const vShare = varying(share);
    fine.opacityNode = clamp(vHalf.add(0.5).sub(abs(vAcross)), 0, 1).mul(vShare);
    const albedo = mix(BIRCH_DARK, BIRCH_PALE, mx_noise_float(positionLocal.mul(2.3)).mul(0.3).add(0.4));
    fine.colorNode = albedo;
    // lit as a twig is from all round: a normal that is half up and half toward the eye
    fine.normalNode = normalize(transformNormalToView(vec3(0, 1, 0)).add(vec3(0, 0, 0.7)));
    (fine as N).emissiveNode = lit(albedo, 0.25, 0);
  }

  // --- needles: instanced cards cut out of an atlas ---
  const cards = (map: THREE.DataTexture) => {
    // (matt: the cards are most of what the trees cost to draw, and a needle's sheen is not seen at night)
    const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }) as Lambert;
    const aBase = attribute('aBase', 'vec4') as N;
    const aPuff = attribute('aPuff', 'vec4') as N;
    const aSeed = attribute('aSeed', 'vec4') as N;
    const aDir = attribute('aDir', 'vec3') as N;
    const aCard = attribute('aCard', 'float') as N;
    const end = aCard.greaterThan(5.5);
    const cell = mod(aCard.add(floor(aSeed.x.mul(6))), 6);
    const u = mix(float(0.03), float(0.97), select(aSeed.w.greaterThan(0.5), uv().x.oneMinus(), uv().x));
    const v = mix(float(0.012), float(0.988), uv().y);
    const sideUv = vec2(select(cell.lessThan(3.5), cell.mul(0.25), cell.sub(2).mul(0.25)).add(u.mul(0.25)), select(cell.lessThan(3.5), float(0.5), float(0)).add(v.mul(0.5)));
    const endUv = vec2(u.mul(0.5), v.mul(0.5));
    const at = select(end, endUv, sideUv);
    // one mip sharper than the footprint asks: the needles' speckle is what reads as pine
    const tex = texture(map, at).bias(-1 as unknown as F);
    // far away a card is a few pixels: keep its body from thinning to nothing
    const lod = max(log2(length(fwidth(at)).mul(AT)), 0);
    const alpha = clamp(tex.a.mul(lod.mul(0.34).add(1)), 0, 1);
    m.alphaTest = 0.3;
    m.alphaToCoverage = true;
    m.maskShadowNode = tex.a.greaterThan(0.25);
    m.shadowSide = THREE.DoubleSide;
    const rel = positionLocal.sub(aBase.xyz);
    const shiver = vec3(sin(uTime.mul(5.9).add(aSeed.x.mul(40))), 0, sin(uTime.mul(4.7).add(aSeed.w.mul(31)))).mul(length(rel)).mul(uWindSpeed.mul(0.004)).mul(aBase.w);
    m.positionNode = positionLocal.add(stir(aBase.xyz, aBase.w)).add(shiver);
    // dark in at the twig and the shoot's foot, lighter at the needles' ends
    const depth = select(end, length(uv().sub(0.5)).mul(2), uv().y.mul(0.6).add(abs(uv().x.sub(0.5)).mul(0.8)));
    const raw = tex.rgb.mul(aSeed.x.mul(0.5).add(0.75)).mul(mix(float(0.5), float(1.25), clamp(depth, 0, 1))).mul(mix(float(0.6), float(1.15), aPuff.w)).mul(1.8);
    // hoar frost: grey-white crystals furring the needles toward their ends, most on the tufts that face up and lie open
    const upTo = transformNormalToView(vec3(0, 1, 0));
    const facesUp = smoothstep(-0.2, 0.7, dot(normalize(transformNormalToView(normalize(aPuff.xyz.add(aDir.mul(0.35))))), normalize(upTo)));
    const frost = facesUp.mul(aPuff.w.mul(0.6).add(0.4)).mul(smoothstep(0.45, 1.0, clamp(depth, 0, 1))).mul(aSeed.w.mul(0.6).add(0.4)).mul(0.42);
    const albedo = mix(raw, vec3(0.5, 0.54, 0.57), frost);
    // by the lamp the needles are rimed: a frosted grey-green, most at their ends
    const rime = mix(albedo, vec3(0.17, 0.215, 0.185).mul(tex.g.mul(5).add(0.3)), clamp(depth, 0, 1).mul(0.4).add(0.2));
    // seen from under, a tuft is in its own shade: the key and the sky are on its upper side
    const puffView = transformNormalToView(normalize(aPuff.xyz.add(aDir.mul(0.35))));
    const above = smoothstep(-0.45, 0.35, dot(normalize(puffView), normalize(positionView.negate())));
    // snow lying in a shoot that stands up: a ragged white clump on its end card, seen from above only
    const c = uv().sub(0.5).mul(2);
    const ragged = length(c).add(sin(c.x.mul(9).add(aSeed.x.mul(50))).mul(sin(c.y.mul(8).add(aSeed.w.mul(40)))).mul(0.22));
    const snowy = select(end, smoothstep(0.62, 0.38, ragged).mul(aSeed.z as F).mul(smoothstep(0.25, 0.6, above)), float(0));
    const shown = mix(albedo.mul(above.mul(0.72).add(0.28)).mul(aPuff.w.mul(0.6).add(0.4)), vec3(0.84, 0.88, 0.92), snowy);
    m.colorNode = vec4(shown, max(alpha, snowy));
    m.normalNode = normalize(puffView.add(normalViewGeometry.mul(faceDirection).mul(0.45)));
    // the lamp reaches a tuft by how open its way to the lamp is, hardly by which way it faces; the sky lights
    // the tufts that lie open to it, on their upper sides
    m.emissiveNode = lit(mix(albedo, vec3(0.84, 0.88, 0.92), snowy), 1.4, aSeed.y.mul(aSeed.y).mul(aSeed.y).mul(1.15).add(0.02), aPuff.w.mul(aPuff.w).mul(3.2).add(0.15).mul(above), mix(rime, vec3(0.5), snowy));
    return m;
  };
  const needle = cards(needleAtlas());

  // --- snow on the limbs ---
  const snow = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  {
    const albedo = vec3(0.86, 0.9, 0.93);
    snow.colorNode = albedo;
    // (snow lying up in the crown is behind the needles from the lamp)
    snow.emissiveNode = lit(albedo, 0.35, smoothstep(4.2, 2.6, positionLocal.y).mul(0.8).add(0.2));
    snow.positionNode = tubeStir();
  }

  return { bark, dead, twig, birch, fine, needle, snow, uLamp, uLampAxis, uLampPower };
}
