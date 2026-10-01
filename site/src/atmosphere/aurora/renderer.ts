// The aurora drawn in code: a WebGL fragment shader that ray-casts each pixel of a panorama (bearing
// across, elevation up, one angular scale both ways) into a few luminous curtains standing on an
// arc of the sky, the way the real thing stands on a line of field-aligned precipitation.
//
// The geometry is the physical one, simplified: each curtain is a vertical sheet whose foot runs
// along a line of constant distance D from the viewpoint, perpendicular to magnetic north (the arc
// lies along magnetic east-west). Along bearing b the sheet is s = D / cos(b - magnetic north) km
// away; a line of sight at elevation e meets it at height h = s tan(e) + s^2 / 2R. The light is a
// function of that height: a sharp lower border near 105 km, green (557.7 nm) fading upward over a
// few tens of km, red (630 nm) high up near 200 to 300 km, and in a strong substorm a pink-magenta
// lower fringe below the green as the precipitation reaches deeper. The vertical rays are noise along
// the arc, drifting and rippling. Perspective then does the rest: the arc rises from the horizon,
// near curtains stand tall, far ones compress into the bright band low in the sky.
//
// Everything the shader varies comes in as uniforms from the activity signal (activity.ts); the page
// decides which minute is playing. The canvas is rendered at half resolution (the light is soft)
// and composited over the page's ground as premultiplied light.

export interface AuroraParams {
  /** CSS px of the viewport the canvas covers */
  vw: number;
  vh: number;
  /** y (CSS px) of elevation zero */
  horizonY: number;
  /** CSS px per degree, both axes */
  ppd: number;
  /** bearing at CSS x = 0, degrees */
  bearing0: number;
  /** bearing of magnetic north, degrees */
  magNorth: number;
  /** signed distance of the main arc, km (positive: towards magnetic north) */
  arcKm: number;
  intensity: number;
  restless: number;
  activity: number;
  /** overall gain: 1 in an open sky band, lower behind the content */
  gain: number;
  /** seconds, for the breathing; scroll does not move it */
  time: number;
  /** sun altitude (degrees) and azimuth, for the twilight glow */
  sunAlt: number;
  sunAz: number;
  /** the rail's width (CSS px): the light is dimmed behind it */
  railW: number;
  /** hover: centre (CSS px), radius, strength 0..1, and the pointer's x for the lean */
  hover: [number, number, number, number];
  leanX: number;
  /** how far an open band deepens the ground above the horizon, 0..1 */
  dark: number;
  /** degrees over which the light fades out at the horizon when no land is drawn */
  soft: number;
  /** palette, linear-ish sRGB 0..1 */
  green: [number, number, number];
  teal: [number, number, number];
  pink: [number, number, number];
  red: [number, number, number];
}

const VERT = `
attribute vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;      // canvas px
uniform float uScale;   // canvas px per CSS px
uniform float uHorizon; // CSS px
uniform float uPpd;
uniform float uB0;
uniform float uMagN;
uniform float uArc;
uniform float uInt;
uniform float uRest;
uniform float uAct;
uniform float uGain;
uniform float uT;
uniform float uSunAlt;
uniform float uSunAz;
uniform float uRail;
uniform vec4 uHover;
uniform float uLeanX;
uniform vec3 uGreen;
uniform vec3 uTeal;
uniform vec3 uPink;
uniform vec3 uRed;
uniform float uDark;
uniform float uSoft;

const float R = 6371.0;
const float PI = 3.14159265;

float hash(float n){ return fract(sin(n) * 43758.5453123); }
float noise1(float x){
  float i = floor(x); float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hash(i), hash(i + 1.0), u);
}
float noise2(vec2 x){
  vec2 i = floor(x); vec2 f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0;
  return mix(mix(hash(n), hash(n + 1.0), u.x), mix(hash(n + 57.0), hash(n + 58.0), u.x), u.y);
}

// One curtain: returns emitted light along this line of sight.
vec3 curtain(float b, float e, float x, float dist, float seed, float weight){
  if (weight < 0.003) return vec3(0.0);
  float db = radians(b - uMagN);
  float c = cos(db);
  float s0 = dist / c;
  if (s0 <= 2.0) return vec3(0.0);
  float u = dist * tan(db);                       // km along the arc
  float t = uT;
  // folds: the foot line wanders, in long swings and short curls, and slowly in time
  float fold = (noise1(u * 0.0032 + seed * 7.1 + t * 0.008) - 0.5) * (40.0 + 110.0 * uAct)
             + (noise1(u * 0.0095 + seed * 1.7 - t * 0.012) - 0.5) * (18.0 + 40.0 * uAct)
             + (noise1(u * 0.032 + seed * 3.3 - t * 0.025) - 0.5) * (6.0 + 45.0 * uRest);
  // seen edge-on (towards the arc's ends) a fold would swing the curtain wildly; damp it there
  float s = (dist + fold * min(1.0, abs(c) * 2.2)) / c;
  if (s <= 2.0) return vec3(0.0);
  float te = tan(radians(clamp(e, -5.0, 89.0)));
  float h = s * te + s * s / (2.0 * R);
  // the lower border, lower in a substorm
  float hl = 108.0 - 12.0 * uAct + (noise1(u * 0.012 + seed + t * 0.02) - 0.5) * 12.0 + (noise1(u * 0.05 + seed * 2.0 + t * 0.05) - 0.5) * 4.0;
  // hover lean: rays tilt towards the pointer, more the higher they reach
  float lean = uLeanX * clamp((h - hl) / 150.0, 0.0, 1.5);
  float uu = u + lean;
  // rays: fine and coarse, drifting along the arc; sharper and faster when the field is restless
  float drift = t * (0.5 + 5.0 * uRest);
  float r1 = noise2(vec2(uu * 0.6 + drift, seed * 11.0 + t * 0.06));
  float r2 = noise2(vec2(uu * 0.12 - drift * 0.3, seed * 5.0 + t * 0.03));
  float r3 = noise1(uu * 0.03 + seed * 2.0 + t * 0.01);
  float sharp = 1.2 + 4.0 * uRest + 2.0 * uAct;
  float rays = 0.1 + 1.1 * pow(r1, sharp) + 0.6 * pow(r2, 1.4 + 2.0 * uRest);
  // patches: the curtain is bright in places and nearly gone in others
  float patch = smoothstep(0.15 + 0.12 * step(1.5, seed), 0.85, noise1(u * 0.0075 + seed * 4.3 + t * 0.005));
  float pw = (0.15 + 0.85 * patch) * (0.55 + 0.8 * r3);
  // each ray reaches its own height
  float top = hl + 35.0 + (60.0 + 160.0 * uAct) * (0.25 + 0.75 * r2 * (0.4 + 0.6 * r3));
  float above = h - hl;
  float edge = 1.6 + 2.8 * (1.0 - uRest);
  float onset = smoothstep(-edge, edge * 0.4, above);
  // a faint glow just under the lower border, so the sky beneath a curtain is still sky
  float under = exp(min(above, 0.0) / 9.0) * (1.0 - onset) * 0.18;
  // the bright ribbon just above the lower border, and the rays' long faint tails above it
  float body = exp(-max(above, 0.0) / (9.0 + 14.0 * (1.0 - uAct))) * (1.0 + 0.7 * exp(-max(above, 0.0) / 3.0));
  float tail = exp(-max(above, 0.0) / (40.0 + 50.0 * uAct)) * smoothstep(top, top - 50.0, h);
  float g = (onset * (body * (0.6 + 0.55 * rays) + tail * 0.55 * rays) + under) * pw;
  // red-violet tops, high and diffuse, only when the field is well disturbed
  float redAmt = smoothstep(0.62, 0.95, uAct) * 0.4;
  float rd = exp(-pow((h - 220.0 - 40.0 * r3) / (55.0 + 25.0 * uAct), 2.0)) * redAmt * (0.3 + 0.7 * r2) * pw;
  // pink-magenta lower border in a strong substorm: just under the green edge
  float pinkAmt = smoothstep(0.6, 0.92, uAct) * (0.45 + 0.55 * uRest);
  float pk = exp(-pow((h - (hl - 2.5)) / 2.6, 2.0)) * pinkAmt * 0.6;
  // brighter where the line of sight runs along the sheet (towards the arc's ends)
  float along = 0.6 + 0.6 * abs(sin(db));
  // curtains beyond about a thousand kilometres are under the horizon in fact; fade them out
  float far = smoothstep(1500.0, 650.0, s) * smoothstep(0.06, 0.22, abs(c));
  vec3 col = mix(uGreen, uTeal, clamp(0.15 + (above / 140.0), 0.0, 0.75));
  vec3 light = col * g + uRed * rd + uPink * pk * (0.3 + rays) * pw;
  return light * along * weight * far;
}

void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;  // CSS px, y down
  float x = frag.x;
  float b = uB0 + x / uPpd;
  float e = (uHorizon - frag.y) / uPpd;
  if (e < -2.0) { gl_FragColor = vec4(0.0); return; }
  float ee = max(e, 0.05);

  vec3 light = vec3(0.0);
  float a = uAct;
  // the main arc and, as the field is disturbed, more curtains poleward and equatorward of it
  light += curtain(b, ee, x, uArc, 1.0, 1.0);
  light += curtain(b, ee, x, uArc + 90.0 + 60.0 * a, 2.0, smoothstep(0.3, 0.8, a) * 0.5);
  light += curtain(b, ee, x, uArc - 70.0 - 50.0 * a, 3.0, smoothstep(0.42, 0.7, a) * 0.65);
  light += curtain(b, ee, x, uArc + 200.0, 4.0, smoothstep(0.65, 0.9, a) * 0.5);

  // diffuse aurora: a soft glow on the poleward side of the main arc (below it, looking north;
  // above it when the arc has gone south), brightest near the arc, from the same record
  {
    float db = radians(b - uMagN);
    float c = cos(db);
    float sA = uArc / c;
    if (sA > 2.0) {
      float eb = degrees(atan((105.0 - sA * sA / (2.0 * R)) / sA));
      float below = eb - ee;
      float fill = smoothstep(-1.5, 2.0, below) * exp(-max(below, 0.0) / (10.0 + 18.0 * uInt));
      float n = 0.6 + 0.4 * noise1((uArc * tan(db)) * 0.01 + uT * 0.01);
      light += mix(uGreen, uTeal, 0.45) * fill * n * (0.03 + 0.11 * uInt) * smoothstep(0.06, 0.25, abs(c)) * smoothstep(3.0, 10.0, -uSunAlt);
    }
  }

  // atmospheric extinction (Kasten and Young air mass), stronger for blue
  float am = 1.0 / (sin(radians(ee)) + 0.50572 * pow(ee + 6.07995, -1.6364));
  vec3 ext = exp(-vec3(0.10, 0.07, 0.16) * (am - 1.0) * 0.6);
  light *= ext;

  // brightness from the record, with a floor so the quiet arc is still there; none while the sun is
  // less than about three degrees down, full once it is ten degrees down (the sky is too bright before)
  float bright = (0.32 + 1.25 * pow(uInt, 0.85)) * uGain * smoothstep(3.0, 10.0, -uSunAlt);
  light *= bright * 0.95;

  // twilight: the sky's own glow while the sun is less than 18 degrees down, strongest low and
  // towards the sun's azimuth; it fades with the sun's depression
  float dep = -uSunAlt;
  float tw = smoothstep(18.0, 4.0, dep);
  float toward = 0.5 + 0.5 * cos(radians(b - uSunAz));
  vec3 twc = mix(vec3(0.05, 0.11, 0.24), vec3(0.22, 0.20, 0.28), toward * smoothstep(9.0, 2.0, dep));
  light += twc * tw * exp(-ee / (10.0 + 14.0 * tw)) * 0.9 * uGain;
  // the night sky's own brightness, rising towards the horizon with the air mass (the curtains'
  // light scattered, airglow): it keeps the land a shade darker than the sky above it
  light += vec3(0.020, 0.040, 0.042) * (1.0 - exp(-0.35 * am)) * (0.6 + 0.8 * uInt) * uGain;
  // airglow, a very faint green band about ten degrees up on a dark night
  light += vec3(0.010, 0.022, 0.012) * exp(-pow((ee - 10.0) / 8.0, 2.0)) * smoothstep(12.0, 18.0, dep) * uGain;

  // hover: the curtain behind the photograph brightens gently around it
  if (uHover.w > 0.001) {
    float d = length(frag - uHover.xy) / max(uHover.z, 1.0);
    light *= 1.0 + 0.55 * uHover.w * exp(-d * d * 1.4);
  }
  // behind the rail, faint
  light *= mix(0.22, 1.0, smoothstep(uRail - 60.0, uRail + 80.0, x));
  // below the horizon the land takes over (the silhouette layer draws it); with no land drawn (the
  // band has scrolled away) the light fades out softly instead of stopping at a line
  light *= smoothstep(-2.0 - uSoft, uSoft * 0.6, e);

  // soft-clip so bright curtains saturate like light, not like paint
  light = 1.0 - exp(-light * 1.6);
  // an open band deepens the page's ground to a night sky above the horizon (the band is a window
  // onto the dark; the gutters keep the page's tint)
  float dark = uDark * smoothstep(-1.0, 1.5, e);
  vec3 darkCol = vec3(0.006, 0.016, 0.02) * dark;
  // premultiplied light over that: coverage follows the light, so a faint curtain is nearly additive
  // and a bright one carries its own colour
  gl_FragColor = vec4(light + darkCol * (1.0 - max(light.r, max(light.g, light.b))), max(dark, max(light.r, max(light.g, light.b))));
}
`;

export class AuroraRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  scale = 0.5;

  static create(canvas: HTMLCanvasElement): AuroraRenderer | null {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    if (!gl) return null;
    try {
      return new AuroraRenderer(canvas, gl);
    } catch (e) {
      console.warn('aurora: WebGL program failed', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const ap = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(ap);
    gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uScale', 'uHorizon', 'uPpd', 'uB0', 'uMagN', 'uArc', 'uInt', 'uRest', 'uAct', 'uGain', 'uT', 'uSunAlt', 'uSunAz', 'uRail', 'uHover', 'uLeanX', 'uGreen', 'uTeal', 'uPink', 'uRed', 'uDark', 'uSoft'])
      this.loc[n] = gl.getUniformLocation(p, n);
  }

  resize(vw: number, vh: number): void {
    const w = Math.max(1, Math.round(vw * this.scale));
    const h = Math.max(1, Math.round(vh * this.scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  draw(q: AuroraParams): void {
    const gl = this.gl;
    this.resize(q.vw, q.vh);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const L = this.loc;
    gl.uniform2f(L.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(L.uScale, this.canvas.width / q.vw);
    gl.uniform1f(L.uHorizon, q.horizonY);
    gl.uniform1f(L.uPpd, q.ppd);
    gl.uniform1f(L.uB0, q.bearing0);
    gl.uniform1f(L.uMagN, q.magNorth);
    gl.uniform1f(L.uArc, q.arcKm);
    gl.uniform1f(L.uInt, q.intensity);
    gl.uniform1f(L.uRest, q.restless);
    gl.uniform1f(L.uAct, q.activity);
    gl.uniform1f(L.uGain, q.gain);
    gl.uniform1f(L.uT, q.time);
    gl.uniform1f(L.uSunAlt, q.sunAlt);
    gl.uniform1f(L.uSunAz, q.sunAz);
    gl.uniform1f(L.uRail, q.railW);
    gl.uniform4f(L.uHover, q.hover[0], q.hover[1], q.hover[2], q.hover[3]);
    gl.uniform1f(L.uLeanX, q.leanX);
    gl.uniform3f(L.uGreen, ...q.green);
    gl.uniform3f(L.uTeal, ...q.teal);
    gl.uniform3f(L.uPink, ...q.pink);
    gl.uniform3f(L.uRed, ...q.red);
    gl.uniform1f(L.uDark, q.dark);
    gl.uniform1f(L.uSoft, q.soft);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  clear(): void {
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
}
