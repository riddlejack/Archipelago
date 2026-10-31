// NOT USED since the second pass on Meteora (4 October 2026): see the note at the top of _high-places-shadow.ts.
//
// Shaders for Meteora's ground (_high-places-shadow.ts): cloud shadow crossing a pale field.
//
// The cloud field is one function of a place on the ground (CSS px, with the wind's drift taken off): how far that
// place is inside the nearest cloud's outline (in units of `uScale`, the spacing of the clouds; negative outside).
// It is worked out in the shader, with no texture (a texture's eight bits and its texels would show as steps and
// facets in an edge this soft). A cloud here is what a fair-weather cumulus is from above: a handful of round
// puffs of different sizes grown together, wider than it is deep. Each cell of the ground has one, somewhere in it,
// of its own size and turn (more small ones than big; the cover's level takes the smallest away); its puffs are laid out from its middle on a
// spiral, the largest first; and the field is the smooth union of their discs, so the outline is a run of arcs
// with soft notches where two puffs meet. A slow fold of the ground under the whole field leans every outline a
// little and turns with the clock, so a shadow changes as it goes, and a fine unevenness keeps the arcs from
// being drawn with a compass.
// The shadow is that field cut at a level set from the record's cloud cover (the module finds the level by drawing
// the field once into a small target and reading it back: FIELD_FRAG), with a soft edge of one width all the way
// round (the field is a distance, so the width is in px), a lighter rim outside it (a cloud's thin edge), and a
// core a little deeper than the rim.
//
// What is drawn is only the shade: the canvas is clear where the ground is in sun, and where it is in shadow it
// lays the shaded ground's colour over the page's own (the module gives it that colour per height, in a one-row
// texture). So the ground itself is the page's CSS, and nothing of the canvas can show as an edge.
// Metal-safe: every smoothstep has its edges in order.

export const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const CLOUD = `
uniform float uScale, uTime;
vec2 hash2(vec2 p){
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}
// smooth gradient noise, about -0.7 .. 0.7
float gn(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2(i) * 2.0 - 1.0, f);
  float b = dot(hash2(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));
  float c = dot(hash2(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));
  float d = dot(hash2(i + vec2(1.0, 1.0)) * 2.0 - 1.0, f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// the larger of two, with the corner between them rounded over k
float smax(float a, float b, float k){
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}
float cloud(vec2 x){
  vec2 p = x / uScale;
  // the fold: slow, and turning with the clock
  p += vec2(gn(p * 0.8 + vec2(3.1, uTime * 0.004)), gn(p * 0.8 + vec2(11.7, 5.2 - uTime * 0.004))) * 0.15;
  vec2 cell = floor(p);
  float best = -1.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 h = hash2(c);
      vec2 g = hash2(c + vec2(17.3, 41.7));
      // its size (more small ones than big), its place in the cell, its turn
      float s = 0.1 + 0.38 * g.x * sqrt(g.x);
      vec2 o = c + 0.22 + 0.56 * h;
      float th = g.y * 6.2832;
      vec2 dir = vec2(cos(th), sin(th));
      for (int k = 0; k < 7; k++) {
        float fk = float(k);
        float hk = fract(sin(fk * 12.9898 + h.x * 78.233) * 43758.5453);
        // out from the middle on a spiral, wider than deep, no two at the same reach; each puff about smaller
        // than the last
        vec2 q = o + dir * vec2(1.3, 0.78) * (s * 0.66 * sqrt(fk / 6.0) * (0.75 + 0.5 * hk));
        float r = s * (0.6 - 0.045 * fk) * (0.82 + 0.36 * fract(hk * 7.13));
        best = smax(best, r - length(p - q), 0.04);
        dir = vec2(dir.x * -0.7374 - dir.y * 0.6755, dir.x * 0.6755 + dir.y * -0.7374); // the golden angle on
      }
    }
  }
  return best + gn(p * 4.6 + vec2(9.1, 4.6)) * 0.03 + gn(p * 10.3 + vec2(2.2, 7.9)) * 0.012;
}`;

/** The field alone, over uSpan units each way, for finding the level that gives a cover: f + 0.5 in every channel. */
export const FIELD_FRAG = `precision highp float;
uniform vec2 uSize;
uniform float uSpan;
${CLOUD}
void main(){
  float f = cloud(gl_FragCoord.xy / uSize * uSpan * uScale);
  gl_FragColor = vec4(vec3(clamp(f + 0.5, 0.0, 1.0)), 1.0);
}`;

export const FRAG = `precision highp float;
uniform vec2 uRes;
uniform float uDpr;    // canvas px per css px, down the page
uniform float uDprX;   // and across it
uniform float uTop;    // the canvas's top row, css px below the ground's top
uniform vec2 uDrift;   // how far the clouds have gone, css px
uniform vec2 uLevel;   // the level the field is cut at; half the soft edge, css px
uniform vec3 uEnv;     // the shadows come in from uEnv.x below the ground's top over uEnv.y px; uEnv.z: their strength
uniform vec2 uEnd;     // and go over uEnd.y px above uEnd.x (the ground's foot)
uniform vec2 uStops;   // the ground texture: px between stops, and how many
uniform sampler2D uGround; // the ground in shadow, per height
${CLOUD}
void main(){
  vec2 css = vec2(gl_FragCoord.x / uDprX, (uRes.y - gl_FragCoord.y) / uDpr);
  float y = uTop + css.y;
  float env = smoothstep(uEnv.x, uEnv.x + uEnv.y, y) * (1.0 - smoothstep(uEnd.x - uEnd.y, uEnd.x, y)) * uEnv.z;
  if (env <= 0.0) { gl_FragColor = vec4(0.0); return; }
  // how far this place is inside the shadow's outline, css px
  float d = (cloud(vec2(css.x, y) - uDrift) - uLevel.x) * uScale;
  float edge = smoothstep(-uLevel.y, uLevel.y, d);
  // round it, the lighter shade of the cloud's thin rim; under the thick of the cloud, the core, a little deeper
  float rim = smoothstep(-uLevel.y * 3.4, uLevel.y, d);
  float core = smoothstep(uLevel.y, uLevel.y * 6.0, d);
  float k = (rim * 0.13 + edge * (0.69 + 0.18 * core)) * env;
  if (k <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec3 shade = texture2D(uGround, vec2((y / uStops.x + 0.5) / uStops.y, 0.5)).rgb;
  float hash = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  k = clamp(k + (hash - 0.5) / 255.0, 0.0, 1.0);
  gl_FragColor = vec4(shade * k, k);
}`;
