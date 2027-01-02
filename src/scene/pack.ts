// Pictures take four bytes for every point on the graphics chip, a third more for their smaller copies, and a phone has
// little room for that: it closes the page. Packed as ASTC they take a quarter. Files in that format would be several times
// larger than WebP, so they are packed here, after they have come, by the graphics chip itself.

import * as THREE from 'three';

/** Five numbers of 0 to 2 are written as one of eight bits. This is how the format reads them; the way back is looked up. */
function trits(T: number): number[] {
  const bit = (x: number, i: number) => (x >> i) & 1;
  let C: number, t3: number, t4: number;
  if (((T >> 2) & 7) === 7) [C, t3, t4] = [((T >> 5) << 2) | (T & 3), 2, 2];
  else {
    C = T & 31;
    [t3, t4] = ((T >> 5) & 3) === 3 ? [bit(T, 7), 2] : [(T >> 5) & 3, bit(T, 7)];
  }
  if ((C & 3) === 3) return [(bit(C, 3) << 1) | (bit(C, 2) & ~bit(C, 3)), bit(C, 4), 2, t3, t4];
  if (((C >> 2) & 3) === 3) return [C & 3, 2, 2, t3, t4];
  return [(bit(C, 1) << 1) | (bit(C, 0) & ~bit(C, 1)), (C >> 2) & 3, bit(C, 4), t3, t4];
}
/** What a colour value of six bits and a number of 0 to 2 stands for, of 255. */
function colour(v: number): number {
  const [m, D] = [v & 63, v >> 6];
  const A = m & 1 ? 511 : 0;
  const [b, high] = [(m >> 1) & 1, m >> 1];
  const B = (high << 4) | b;
  const T = (D * 5 + B) ^ A;
  return (A & 0x80) | (T >> 2);
}

/** Red: five small numbers as one. Green: the nearest colour value of that kind. Blue: what that stands for. */
function tables(): THREE.DataTexture {
  const data = new Uint8Array(256 * 4);
  for (let T = 255; T >= 0; T--) data[trits(T).reduceRight((n, t) => n * 3 + t, 0) * 4] = T;
  const all = Array.from({ length: 192 }, (_, v) => ({ v, is: colour(v) }));
  for (let c = 0; c < 256; c++) {
    const { v, is } = all.reduce((a, b) => (Math.abs(b.is - c) < Math.abs(a.is - c) ? b : a));
    data[c * 4 + 1] = v;
    data[c * 4 + 2] = is;
  }
  const t = new THREE.DataTexture(data, 256, 1, THREE.RGBAIntegerFormat, THREE.UnsignedByteType);
  t.internalFormat = 'RGBA8UI';
  t.needsUpdate = true;
  return t;
}

const BEGIN = /* glsl */ `
precision highp float;
precision highp int;
precision highp usampler2D;
uniform sampler2D from;
uniform ivec2 size;
uniform ivec2 corner;
uniform int level;
out highp uvec4 block;
`;

/**
 * Every four by four points become two colours and sixteen steps between them: twelve steps and eight bits a colour without
 * alpha, eight steps and a little less than eight bits with it. The line through the sixteen colours is the one along which
 * they differ most; then its ends are moved twice to where the steps fit best.
 */
const COLOURS = /* glsl */ `
uniform usampler2D tables;
uniform bool srgb;
bool alpha;
// the twelve steps in rising order as the format counts them: 0, 5, 11, 17, 23, 28, 36, 41, 47, 53, 59 and 64 parts of 64
const uint ORDER[12] = uint[12](0u, 4u, 8u, 2u, 6u, 10u, 11u, 7u, 3u, 9u, 5u, 1u);

vec4 at(ivec2 p) {
  p = min(p, size - 1);
  vec4 c = texelFetch(from, p, level);
  if (srgb) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, 1e-6), vec3(1. / 2.4)) - 0.055, step(0.0031308, c.rgb));
  return c * 255.;
}
void put(inout uvec4 b, int from_, uint v, int n) {
  int i = from_ >> 5, s = from_ & 31;
  b[i] |= v << s;
  if (s + n > 32) b[i + 1] |= v >> (32 - s);
}
uint back(uint v) {
  v = ((v >> 1) & 0x55555555u) | ((v & 0x55555555u) << 1);
  v = ((v >> 2) & 0x33333333u) | ((v & 0x33333333u) << 2);
  v = ((v >> 4) & 0x0f0f0f0fu) | ((v & 0x0f0f0f0fu) << 4);
  v = ((v >> 8) & 0x00ff00ffu) | ((v & 0x00ff00ffu) << 8);
  return (v >> 16) | (v << 16);
}
/** Numbers of \`bits\` bits and one of 0 to 2 above them, five by five. */
int five(inout uvec4 b, int p, uint v[16], int n, int bits) {
  uint low = (1u << bits) - 1u;
  for (int i = 0; i < n; i += 5) {
    uint k = 0u;
    for (int j = min(4, n - 1 - i); j >= 0; j--) k = k * 3u + (v[i + j] >> bits);
    uint T = texelFetch(tables, ivec2(int(k), 0), 0).r;
    for (int j = 0; j < 5 && i + j < n; j++) {
      put(b, p, v[i + j] & low, bits);
      p += bits;
      int w = j == 2 || j == 4 ? 1 : 2;
      put(b, p, T & ((1u << w) - 1u), w);
      T >>= w;
      p += w;
    }
  }
  return p;
}
vec4 whole(vec4 c) {
  c = clamp(round(c), 0., 255.);
  if (alpha) for (int i = 0; i < 4; i++) c[i] = float(texelFetch(tables, ivec2(int(c[i]), 0), 0).b);
  else c.a = 255.;
  return c;
}

void main() {
  ivec2 o = (ivec2(gl_FragCoord.xy) - corner) * 4;
  vec4 c[16];
  vec4 mean = vec4(0.);
  for (int i = 0; i < 16; i++) mean += c[i] = at(o + ivec2(i & 3, i >> 2));
  mean /= 16.;
  // where there is none the colours come out better
  alpha = mean.a < 254.9;
  if (!alpha) { mean.a = 255.; for (int i = 0; i < 16; i++) c[i].a = 255.; }
  mat4 m = mat4(0.);
  for (int i = 0; i < 16; i++) { vec4 d = c[i] - mean; m += outerProduct(d, d); }
  // begin with the channel that differs most
  int k = 0;
  for (int i = 1; i < 4; i++) if (m[i][i] > m[k][k]) k = i;
  vec4 axis = m[k];
  float l = length(axis);
  axis = l > 1e-3 ? axis / l : vec4(0.5);
  for (int i = 0; i < 6; i++) { vec4 v = m * axis; l = length(v); if (l > 1e-3) axis = v / l; }
  float a = 1e9, z = -1e9;
  for (int i = 0; i < 16; i++) { float t = dot(c[i] - mean, axis); a = min(a, t); z = max(z, t); }
  vec4 e = mean + axis * a, f = mean + axis * z;
  float steps = alpha ? 7. : 11.;
  float best = 1e12;
  vec4 E, F;
  float S[16];
  for (int round_ = 0; round_ < 3; round_++) {
    vec4 p = whole(e), q = whole(f), d = q - p;
    float long_ = dot(d, d), err = 0., s[16];
    float aa = 0., ab = 0., bb = 0.;
    vec4 ac = vec4(0.), bc = vec4(0.);
    for (int i = 0; i < 16; i++) {
      s[i] = long_ > 0. ? round(clamp(dot(c[i] - p, d) / long_, 0., 1.) * steps) : 0.;
      float w = s[i] / steps, v = 1. - w;
      vec4 g = c[i] - mix(p, q, w);
      err += dot(g, g);
      aa += v * v; ab += v * w; bb += w * w;
      ac += v * c[i]; bc += w * c[i];
    }
    if (err < best) { best = err; E = p; F = q; S = s; }
    float det = aa * bb - ab * ab;
    if (abs(det) < 1e-4) break;
    e = (ac * bb - bc * ab) / det;
    f = (bc * aa - ac * ab) / det;
  }
  // the order of the two says how the colours are to be read
  if (dot(F.rgb, vec3(1.)) < dot(E.rgb, vec3(1.))) {
    vec4 g = E; E = F; F = g;
    for (int i = 0; i < 16; i++) S[i] = steps - S[i];
  }
  uvec4 b = uvec4(0u), w = uvec4(0u);
  if (alpha) {
    b.x = 0x53u | (12u << 13);
    uint v[16];
    for (int i = 0; i < 4; i++) {
      v[i * 2] = texelFetch(tables, ivec2(int(E[i]), 0), 0).g;
      v[i * 2 + 1] = texelFetch(tables, ivec2(int(F[i]), 0), 0).g;
    }
    five(b, 17, v, 8, 6);
    for (int i = 0; i < 16; i++) put(w, i * 3, uint(S[i]), 3);
  } else {
    b.x = 0x251u | (8u << 13);
    for (int i = 0; i < 3; i++) { put(b, 17 + i * 16, uint(E[i]), 8); put(b, 25 + i * 16, uint(F[i]), 8); }
    uint v[16];
    for (int i = 0; i < 16; i++) v[i] = ORDER[int(S[i])];
    five(w, 0, v, 16, 2);
  }
  block = b | uvec4(back(w.w), back(w.z), back(w.y), back(w.x));
}`;

/**
 * Desktop GPUs (Windows D3D11, Linux, x86 Mac) pack 4x4 RGBA blocks into 128-bit BC7 Mode 6 instead of ASTC:
 * full 7-bit + shared P-bit RGBA endpoints and 16 steps (4-bit indices) for every channel including alpha.
 */
const COLOURS_BPTC = /* glsl */ `
uniform bool srgb;

vec4 at(ivec2 p) {
  p = min(p, size - 1);
  vec4 c = texelFetch(from, p, level);
  if (srgb) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, 1e-6), vec3(1. / 2.4)) - 0.055, step(0.0031308, c.rgb));
  return c * 255.;
}
void put(inout uvec4 b, int from_, uint v, int n) {
  int i = from_ >> 5, s = from_ & 31;
  b[i] |= v << s;
  if (s + n > 32) b[i + 1] |= v >> (32 - s);
}
vec4 snapP(vec4 c, float p) {
  return clamp(round((c - p) * .5), 0., 127.) * 2. + p;
}
vec4 whole(vec4 c, out uint pbit) {
  c = clamp(c, 0., 255.);
  vec4 a = snapP(c, 0.), b = snapP(c, 1.);
  vec4 da = c - a, db = c - b;
  if (dot(db, db) < dot(da, da)) { pbit = 1u; return b; }
  pbit = 0u;
  return a;
}

void main() {
  ivec2 o = (ivec2(gl_FragCoord.xy) - corner) * 4;
  vec4 c[16];
  vec4 mean = vec4(0.);
  for (int i = 0; i < 16; i++) mean += c[i] = at(o + ivec2(i & 3, i >> 2));
  mean /= 16.;
  if (mean.a >= 254.9) { mean.a = 255.; for (int i = 0; i < 16; i++) c[i].a = 255.; }
  mat4 m = mat4(0.);
  for (int i = 0; i < 16; i++) { vec4 d = c[i] - mean; m += outerProduct(d, d); }
  int k = 0;
  for (int i = 1; i < 4; i++) if (m[i][i] > m[k][k]) k = i;
  vec4 axis = m[k];
  float l = length(axis);
  axis = l > 1e-3 ? axis / l : vec4(0.5);
  for (int i = 0; i < 6; i++) { vec4 v = m * axis; l = length(v); if (l > 1e-3) axis = v / l; }
  float a = 1e9, z = -1e9;
  for (int i = 0; i < 16; i++) { float t = dot(c[i] - mean, axis); a = min(a, t); z = max(z, t); }
  vec4 e = mean + axis * a, f = mean + axis * z;
  float best = 1e12;
  vec4 E = vec4(0.), F = vec4(0.);
  uint P0 = 0u, P1 = 0u;
  float S[16];
  for (int round_ = 0; round_ < 3; round_++) {
    uint p0, p1;
    vec4 p = whole(e, p0), q = whole(f, p1), d = q - p;
    float long_ = dot(d, d), err = 0., s[16];
    float aa = 0., ab = 0., bb = 0.;
    vec4 ac = vec4(0.), bc = vec4(0.);
    for (int i = 0; i < 16; i++) {
      s[i] = long_ > 0. ? round(clamp(dot(c[i] - p, d) / long_, 0., 1.) * 15.) : 0.;
      float w = s[i] / 15., v = 1. - w;
      vec4 g = c[i] - mix(p, q, w);
      err += dot(g, g);
      aa += v * v; ab += v * w; bb += w * w;
      ac += v * c[i]; bc += w * c[i];
    }
    if (err < best) { best = err; E = p; F = q; P0 = p0; P1 = p1; S = s; }
    float det = aa * bb - ab * ab;
    if (abs(det) < 1e-4) break;
    e = (ac * bb - bc * ab) / det;
    f = (bc * aa - ac * ab) / det;
  }
  if (S[0] > 7.5) {
    vec4 g = E; E = F; F = g;
    uint gp = P0; P0 = P1; P1 = gp;
    for (int i = 0; i < 16; i++) S[i] = 15. - S[i];
  }
  uvec4 b = uvec4(0u);
  put(b, 0, 0x40u, 7);
  for (int ch = 0; ch < 4; ch++) {
    put(b, 7 + ch * 14, uint(E[ch]) >> 1, 7);
    put(b, 14 + ch * 14, uint(F[ch]) >> 1, 7);
  }
  put(b, 63, P0, 1);
  put(b, 64, P1, 1);
  put(b, 65, uint(S[0]), 3);
  for (int i = 1; i < 16; i++) put(b, 68 + (i - 1) * 4, uint(S[i]), 4);
  block = b;
}`;

/**
 * Which way a surface looks, as RG11 EAC: two of the three numbers, for the third follows from them. One line of colours
 * would not do for that. Each number for itself has a middle, a step and sixteen sets of eight places around it.
 */
const SLOPES = /* glsl */ `
const ivec4 LOW[16] = ivec4[16](ivec4(3, 6, 9, 15), ivec4(3, 7, 10, 13), ivec4(2, 5, 8, 13), ivec4(2, 4, 6, 13), ivec4(3, 6, 8, 12), ivec4(3, 7, 9, 11), ivec4(4, 7, 8, 11), ivec4(3, 5, 8, 11),
  ivec4(2, 6, 8, 10), ivec4(2, 5, 8, 10), ivec4(2, 4, 8, 10), ivec4(2, 5, 7, 10), ivec4(3, 4, 7, 10), ivec4(1, 2, 3, 10), ivec4(4, 6, 8, 9), ivec4(3, 5, 7, 9));
uvec2 side(float c[16]) {
  float low = 1e9, high = -1e9;
  for (int i = 0; i < 16; i++) { low = min(low, c[i]); high = max(high, c[i]); }
  float best = 1e12;
  ivec3 how = ivec3(0);
  for (int t = 0; t < 16; t++) {
    vec4 set = vec4(LOW[t]);
    // the places above the middle are one less than those below it
    float wide = 2. * set.w - 1., fits = (high - low) / wide;
    for (int k = 0; k < 2; k++) {
      float m = clamp(floor(fits) + float(k), 1., 15.), b = clamp(round((low + high) * .5 + .5 * m), 0., 255.), err = 0.;
      for (int i = 0; i < 16; i++) {
        float d = (c[i] - b) / m;
        vec4 e = abs(abs(d + .5) - (set - .5));
        float x = min(min(e.x, e.y), min(e.z, e.w)) * m;
        err += x * x;
      }
      if (err < best) { best = err; how = ivec3(int(b), int(m), t); }
    }
  }
  vec4 set = vec4(LOW[how.z]);
  uvec2 o = uvec2((uint(how.x) << 24) | (uint(how.y) << 20) | (uint(how.z) << 16), 0u);
  for (int i = 0; i < 16; i++) {
    // from the top down, and then the next column
    float d = (c[(i >> 2) + (i & 3) * 4] - float(how.x)) / float(how.y);
    vec4 e = abs(abs(d + .5) - (set - .5));
    uint n = 0u;
    for (int k = 1; k < 4; k++) if (e[k] < e[int(n)]) n = uint(k);
    if (d > -.5) n += 4u;
    int at = 45 - i * 3;
    if (at >= 32) o.x |= n << (at - 32);
    else { o.y |= n << at; if (at > 29) o.x |= n >> (32 - at); }
  }
  // the first byte is the highest
  return ((o & 0xffu) << 24) | ((o & 0xff00u) << 8) | ((o >> 8) & 0xff00u) | (o >> 24);
}
void main() {
  ivec2 o = (ivec2(gl_FragCoord.xy) - corner) * 4;
  float x[16], y[16];
  for (int i = 0; i < 16; i++) { vec4 c = texelFetch(from, min(o + ivec2(i & 3, i >> 2), size - 1), level) * 255.; x[i] = c.r; y[i] = c.g; }
  block = uvec4(side(x), side(y));
}`;

/** Two-channel BC5 (RGTC2) normal-map packing for desktop GPUs without EAC. */
const SLOPES_RGTC = /* glsl */ `
uvec2 side(float c[16]) {
  float low = 1e9, high = -1e9;
  for (int i = 0; i < 16; i++) { low = min(low, c[i]); high = max(high, c[i]); }
  float e = low, f = high;
  uint E0 = uint(clamp(round(high), 0., 255.)), E1 = uint(clamp(round(low), 0., 255.));
  for (int round_ = 0; round_ < 2; round_++) {
    float p = clamp(round(e), 0., 255.), q = clamp(round(f), 0., 255.);
    if (q - p < 1.) { E0 = uint(q); E1 = uint(p); break; }
    float aa = 0., ab = 0., bb = 0., ac = 0., bc = 0.;
    for (int i = 0; i < 16; i++) {
      float w = round(clamp((c[i] - p) / (q - p), 0., 1.) * 7.) / 7., v = 1. - w;
      aa += v * v; ab += v * w; bb += w * w;
      ac += v * c[i]; bc += w * c[i];
    }
    E0 = uint(q); E1 = uint(p);
    float det = aa * bb - ab * ab;
    if (abs(det) < 1e-4) break;
    e = clamp((ac * bb - bc * ab) / det, 0., 255.);
    f = clamp((bc * aa - ac * ab) / det, 0., 255.);
  }
  if (E0 < E1) { uint t = E0; E0 = E1; E1 = t; }
  if (E0 == E1) return uvec2(E0 | (E1 << 8), 0u);
  uvec2 o = uvec2(E0 | (E1 << 8), 0u);
  float span = float(E0 - E1);
  for (int i = 0; i < 16; i++) {
    uint s = uint(round(clamp((c[i] - float(E1)) / span, 0., 1.) * 7.));
    uint code = s == 7u ? 0u : s == 0u ? 1u : 8u - s;
    int bit = 16 + i * 3;
    if (bit < 32) {
      o.x |= code << bit;
      if (bit > 29) o.y |= code >> (32 - bit);
    } else o.y |= code << (bit - 32);
  }
  return o;
}
void main() {
  ivec2 o = (ivec2(gl_FragCoord.xy) - corner) * 4;
  float x[16], y[16];
  for (int i = 0; i < 16; i++) { vec4 c = texelFetch(from, min(o + ivec2(i & 3, i >> 2), size - 1), level) * 255.; x[i] = c.r; y[i] = c.g; }
  block = uvec4(side(x), side(y));
}`;

interface Press { scene: THREE.Scene; material: THREE.RawShaderMaterial; format: THREE.CompressedPixelFormat }
const camera = new THREE.Camera();

/** Some devices accept a packed picture but put its smaller copies in the wrong place. On the iOS simulator
 * that can even put another rank on a card. Try the same upload and sampling as a real picture, once per renderer. */
function readable(renderer: THREE.WebGLRenderer) {
  const astc = renderer.extensions.has('WEBGL_compressed_texture_astc');
  const etc = renderer.extensions.has('WEBGL_compressed_texture_etc');
  const bptc = !astc && renderer.extensions.has('EXT_texture_compression_bptc');
  const rgtc = !etc && renderer.extensions.has('EXT_texture_compression_rgtc');
  if (!astc && !etc && !bptc && !rgtc) return { colourFormat: null, slopeFormat: null, linear: false, srgb: false, slopes: false };
  const colourFormat = astc ? THREE.RGBA_ASTC_4x4_Format : bptc ? THREE.RGBA_BPTC_Format : null;
  const slopeFormat = etc ? THREE.RG11_EAC_Format : rgtc ? THREE.RED_GREEN_RGTC2_Format : null;
  // One constant block from each shader above, for (225, 138, 63). EAC and RGTC2 hold the first two channels.
  const sample = (format: THREE.CompressedPixelFormat, bytes: number[], srgb = false) => {
    const block = new Uint8Array(16);
    block.set(bytes);
    const base = new Uint8Array(64);
    for (let i = 0; i < 4; i++) base.set(block, 16 * i);
    const mips = [8, 4, 2, 1].map((width) => ({ data: width === 8 ? base : block, width, height: width }));
    const t = new THREE.CompressedTexture(mips, 8, 8, format);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const colourBytes = astc ? [0x51, 0x02, 0xc3, 0xc3, 0x15, 0x15, 0x7f, 0x7e] : [0x40, 0x38, 0xbc, 0x58, 0xfc, 0x7c, 0xfe, 0xff, 0x01];
  const slopeBytes = etc ? [0xe2, 0x1d, 0, 0, 0, 0, 0, 0, 0x8b, 0x1d] : [0xe1, 0xe1, 0, 0, 0, 0, 0, 0, 0x8a, 0x8a];
  const linear = colourFormat ? sample(colourFormat, colourBytes) : null;
  const srgb = colourFormat ? sample(colourFormat, colourBytes, true) : null;
  const slopes = slopeFormat ? sample(slopeFormat, slopeBytes) : null;
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { a: { value: linear }, b: { value: srgb }, c: { value: slopes } },
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; uniform highp sampler2D a, b, c; out vec4 result;
      float red(highp sampler2D t) { return textureLod(t, vec2(.5), 1.).r; }
      void main() { result = vec4(red(a), red(b), red(c), 1.); }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const was = renderer.getRenderTarget(), px = new Uint8Array(4);
  try {
    renderer.setRenderTarget(target);
    renderer.render(quad, camera);
    renderer.readRenderTargetPixels(target, 0, 0, 1, 1, px);
  } finally {
    for (const item of [linear, srgb, slopes, material, quad.geometry, target]) item?.dispose();
    // The next startup check samples a depth texture on unit zero.
    renderer.resetState();
    renderer.setRenderTarget(was);
  }
  // The same red is 192 after conversion from sRGB.
  return {
    colourFormat,
    slopeFormat,
    linear: !!colourFormat && Math.abs(px[0] - 225) < 4,
    srgb: !!colourFormat && Math.abs(px[1] - 192) < 4,
    slopes: !!slopeFormat && Math.abs(px[2] - 225) < 4,
  };
}

const presses = new WeakMap<THREE.WebGLRenderer, Record<'linear' | 'srgb' | 'slopes', Press | null>>();
/** The first call gets it ready. */
export function press(renderer: THREE.WebGLRenderer) {
  let all = presses.get(renderer);
  if (!all) {
    const make = (shader: string, format: THREE.CompressedPixelFormat, more: Record<string, THREE.IUniform>): Press => {
      const material = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { from: { value: null }, size: { value: new THREE.Vector2() }, corner: { value: new THREE.Vector2() }, level: { value: 0 }, srgb: { value: false }, ...more },
        vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: BEGIN + shader,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      quad.frustumCulled = false;
      const scene = new THREE.Scene();
      scene.add(quad);
      return { scene, material, format };
    };
    const reads = readable(renderer);
    const colours = (reads.linear || reads.srgb) && reads.colourFormat
      ? (reads.colourFormat === THREE.RGBA_ASTC_4x4_Format ? make(COLOURS, reads.colourFormat, { tables: { value: tables() } }) : make(COLOURS_BPTC, reads.colourFormat, {}))
      : null;
    const slopes = reads.slopes && reads.slopeFormat
      ? make(reads.slopeFormat === THREE.RG11_EAC_Format ? SLOPES : SLOPES_RGTC, reads.slopeFormat, {})
      : null;
    all = { linear: reads.linear ? colours : null, srgb: reads.srgb ? colours : null, slopes };
    presses.set(renderer, all);
    // in the background, while the pictures are on their way
    for (const p of [colours, slopes]) if (p) void renderer.compileAsync(p.scene, camera);
  }
  return all;
}

/** Gives the memory back now, where the browser can, and not when it next tidies up. */
const drop = (a: Uint8Array | Uint32Array) => void (a.buffer as ArrayBuffer & { transfer?(size: number): ArrayBuffer }).transfer?.(0);

/**
 * The same picture in a quarter of the memory and no wider than `widest`, or as it is where the device cannot do that.
 * `slopes`: it says which way a surface looks. `again`: it will be disposed of and wanted once more, so it is kept outside
 * of the graphics chip as well. What `map` held is given back at once.
 */
export async function pack(renderer: THREE.WebGLRenderer, map: THREE.Texture, { slopes = false, widest = Infinity, again = false } = {}): Promise<THREE.Texture> {
  const p = press(renderer)[slopes ? 'slopes' : map.colorSpace === THREE.SRGBColorSpace ? 'srgb' : 'linear'];
  if (!p) return map;
  const image = map.image as { width: number; height: number };
  let first = 0;
  while (image.width >> first > widest) first++;
  const [w, h] = [image.width >> first, image.height >> first];
  // the smaller copies stand beside the picture, one above the other
  const levels: { w: number; h: number; x: number; y: number; cols: number; rows: number }[] = [];
  for (let i = 0, y = 0; ; i++) {
    const [lw, lh] = [Math.max(1, w >> i), Math.max(1, h >> i)];
    const [cols, rows] = [Math.ceil(lw / 4), Math.ceil(lh / 4)];
    levels.push({ w: lw, h: lh, x: i ? Math.ceil(w / 4) : 0, y, cols, rows });
    if (i) y += rows;
    if (lw === 1 && lh === 1) break;
  }
  const wide = Math.ceil(w / 4) + (levels[1]?.cols ?? 0);
  const high = Math.max(...levels.map((l) => l.y + l.rows));
  const to = new THREE.WebGLRenderTarget(wide, high, { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
  const u = p.material.uniforms;
  u.from.value = map;
  u.srgb.value = map.colorSpace === THREE.SRGBColorSpace;
  const [was, clears] = [renderer.getRenderTarget(), renderer.autoClear];
  renderer.autoClear = false;
  levels.forEach((l, i) => {
    u.level.value = first + i;
    u.size.value.set(l.w, l.h);
    u.corner.value.set(l.x, l.y);
    to.viewport.set(l.x, l.y, l.cols, l.rows);
    renderer.setRenderTarget(to);
    renderer.render(p.scene, camera);
  });
  renderer.setRenderTarget(was);
  renderer.autoClear = clears;
  u.from.value = null;
  map.dispose();
  (map.image as Partial<ImageBitmap>).close?.();
  if (map.image instanceof HTMLCanvasElement) map.image.width = map.image.height = 0;
  const all = new Uint32Array(wide * high * 4);
  try {
    await renderer.readRenderTargetPixelsAsync(to, 0, 0, wide, high, all);
  } finally {
    to.dispose();
  }
  const mips = levels.map((l) => {
    const data = new Uint32Array(l.cols * l.rows * 4);
    for (let r = 0; r < l.rows; r++) data.set(all.subarray(((l.y + r) * wide + l.x) * 4, ((l.y + r) * wide + l.x + l.cols) * 4), r * l.cols * 4);
    return { data: new Uint8Array(data.buffer), width: l.w, height: l.h };
  });
  drop(all);
  const out = new THREE.CompressedTexture(mips, w, h, p.format, THREE.UnsignedByteType, THREE.UVMapping, map.wrapS, map.wrapT, map.magFilter, THREE.LinearMipmapLinearFilter, map.anisotropy, map.colorSpace);
  out.name = map.name;
  out.needsUpdate = true;
  if (!again) out.onUpdate = () => (mips.forEach((m) => drop(m.data)), (out.mipmaps = []));
  return out;
}
