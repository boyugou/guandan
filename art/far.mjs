// Adds to each part of an egg two coarser orders of the same points, for eggs that are small on the screen and for shadows:
//   node art/far.mjs [src/assets/parts/h17.glb …]      all parts, if none is named; art/pack.sh calls it
// The triangles of all lie one after the other in one list; `far` and `cast` in the extras of a primitive say where those
// of the far egg and those of its shadow begin (src/scene/workshop.ts). No point is added, so a part grows by a few KB only. Running it again changes nothing.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

/** How far the coarse surface may be from the fine one, in cm of an egg of 5.7 cm, and how far that of the shadow. */
const OFF = 0.032, CAST = 0.06;
/** How much it counts beside that when a colour, the picture on it or the way it faces is off. */
const TINT = 0.05, DRAWN = 0.1, TURN = 0.012;
/** The rings of the stump are in the colours of its points alone. */
const RINGS = { 'b6.glb': 0.5 };
const COMPRESSED = 'EXT_meshopt_compression';
const KIND = { 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

const folder = new URL('../src/assets/parts/', import.meta.url).pathname;
const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(folder).filter((f) => f.endsWith('.glb')).map((f) => folder + f);
for (const file of files) {
  const glb = readFileSync(file);
  const text = glb.readUInt32LE(12);
  const g = JSON.parse(glb.subarray(20, 20 + text));
  const bin = glb.subarray(28 + text);
  /** The bytes of a view, unpacked. */
  const views = g.bufferViews.map((v) => {
    const c = v.extensions?.[COMPRESSED];
    if (!c) return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const out = new Uint8Array(c.count * c.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, c.count, c.byteStride, bin.subarray(c.byteOffset ?? 0, (c.byteOffset ?? 0) + c.byteLength), c.mode, c.filter);
    return out;
  });
  const numbers = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], K = KIND[a.componentType], wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const stride = v.extensions?.[COMPRESSED]?.byteStride ?? v.byteStride ?? wide * K.BYTES_PER_ELEMENT;
    const from = views[a.bufferView], out = new Float64Array(a.count * wide), by = a.normalized ? { 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1;
    const look = new DataView(from.buffer, from.byteOffset + (a.byteOffset ?? 0));
    const read = { 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
    for (let n = 0; n < a.count; n++) for (let k = 0; k < wide; k++) out[n * wide + k] = look[read](n * stride + k * K.BYTES_PER_ELEMENT, true) / by;
    return out;
  };
  const added = [];
  let fine = 0, coarse = 0, shadow = 0;
  g.meshes.forEach((mesh, m) => {
    const size = g.nodes.find((n) => n.mesh === m)?.scale ?? [1, 1, 1];
    for (const p of mesh.primitives) {
      const all = Uint32Array.from(numbers(p.indices)), full = all.subarray(0, p.extras?.far ?? all.length);
      const at = Float32Array.from(numbers(p.attributes.POSITION), (x, i) => x * size[i % 3]);
      // what else a point has, each as much as it counts: colour, place in the picture, which way it faces
      const more = [['COLOR_0', RINGS[file.split('/').pop()] ?? TINT], ['TEXCOORD_0', DRAWN], ['NORMAL', TURN]].flatMap(([k, by]) => {
        const a = p.attributes[k], all = numbers(a), wide = all.length / g.accessors[a].count;
        return Array.from({ length: Math.min(3, wide) }, (_, c) => ({ by, of: (i) => all[i * wide + c] }));
      });
      const marks = Float32Array.from({ length: (at.length / 3) * more.length }, (_, i) => more[i % more.length].of(Math.floor(i / more.length)));
      const fewer = (off, ...how) => MeshoptSimplifier.simplifyWithAttributes(full, at, 3, marks, more.length, more.map((m) => m.by), null, 0, off, ['ErrorAbsolute', 'Permissive', ...how])[0];
      const pick = (off) => { const some = fewer(off, 'Prune'); return some.length ? some : full.length < 300 ? full : fewer(off); };
      // what would vanish stays: a coarse pip is better than none
      const far = pick(OFF), cast = pick(CAST);
      fine += full.length / 3, coarse += far.length / 3, shadow += cast.length / 3;
      const both = new Uint32Array([...full, ...far, ...cast]);
      const wide = both.reduce((a, b) => Math.max(a, b), 0) > 65534 ? 4 : 2;
      const list = wide === 4 ? both : Uint16Array.from(both);
      const packed = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(list.buffer), both.length, wide, 'TRIANGLES');
      added.push({ packed, count: both.length, wide });
      g.accessors.push({ bufferView: g.bufferViews.length, componentType: wide === 4 ? 5125 : 5123, count: both.length, type: 'SCALAR' });
      g.bufferViews.push({ buffer: 1, byteOffset: 0, byteLength: both.length * wide, target: 34963, extensions: { [COMPRESSED]: { buffer: 0, byteOffset: 0, byteLength: packed.length, mode: 'TRIANGLES', count: both.length, byteStride: wide } } });
      p.indices = g.accessors.length - 1;
      p.extras = { ...p.extras, far: full.length, cast: full.length + far.length };
    }
  });
  // what nothing points to any more goes, and everything is laid out again
  const old = g.bufferViews.length - added.length;
  const usedA = [...new Set(g.meshes.flatMap((m) => m.primitives.flatMap((p) => [p.indices, ...Object.values(p.attributes)])))].sort((a, b) => a - b);
  const usedV = [...new Set(usedA.map((a) => g.accessors[a].bufferView))].sort((a, b) => a - b);
  const pieces = [];
  let end = 0, loose = 0;
  for (const i of usedV) {
    const v = g.bufferViews[i], c = v.extensions?.[COMPRESSED] ?? v;
    const bytes = i >= old ? added[i - old].packed : bin.subarray(c.byteOffset ?? 0, (c.byteOffset ?? 0) + c.byteLength);
    c.byteOffset = end;
    const gap = -bytes.length & 3;
    pieces.push(bytes, new Uint8Array(gap));
    end += bytes.length + gap;
    if (c !== v) v.byteOffset = loose, loose += (v.byteLength + 3) & ~3;
  }
  for (const m of g.meshes) for (const p of m.primitives) {
    p.indices = usedA.indexOf(p.indices);
    for (const k in p.attributes) p.attributes[k] = usedA.indexOf(p.attributes[k]);
  }
  g.accessors = usedA.map((a) => ({ ...g.accessors[a], bufferView: usedV.indexOf(g.accessors[a].bufferView) }));
  g.bufferViews = usedV.map((v) => g.bufferViews[v]);
  g.buffers[0].byteLength = end;
  if (g.buffers[1]) g.buffers[1].byteLength = loose;
  const words = Buffer.from(JSON.stringify(g)), pad = -words.length & 3, body = Buffer.concat(pieces);
  const top = Buffer.alloc(20);
  top.write('glTF'), top.writeUInt32LE(2, 4), top.writeUInt32LE(28 + words.length + pad + body.length, 8), top.writeUInt32LE(words.length + pad, 12), top.write('JSON', 16);
  const mid = Buffer.alloc(8);
  mid.writeUInt32LE(body.length), mid.write('BIN\0', 4);
  const out = Buffer.concat([top, words, Buffer.alloc(pad, 32), mid, body]);
  writeFileSync(file, out);
  console.log(`${file.split('/').pop().padEnd(10)} ${String(fine).padStart(6)} → ${String(coarse).padStart(6)} → ${String(shadow).padStart(6)}   ${(glb.length / 1024).toFixed(0)} → ${(out.length / 1024).toFixed(0)} KB`);
}
