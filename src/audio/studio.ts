// One sound being built from tones, noise and plucked strings. It is rendered once, away from the main
// thread, and only played back afterwards.

export type Random = () => number;
export function dice(seed: number): Random {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export interface Material {
  /** Swings until a mode has faded by 60 dB: what tells wood from metal. */
  swings: number;
  /** Seconds that even the slowest mode can last. */
  longest: number;
  modes: readonly (readonly [hz: number, gain: number])[];
}

interface Tone { to?: number; /** seconds of the glide to `to` */ glide?: number; attack?: number; hot?: boolean }
interface Air { q?: number; type?: BiquadFilterType; /** share of the time it takes to swell */ swell?: number; hot?: boolean }
interface Pluck { /** seconds by 60 dB */ ring?: number; /** 0 nail near the bridge … 1 flesh of the thumb */ soft?: number; seconds?: number }

const SILENT = 1e-4;

function buffer(data: Float32Array<ArrayBuffer>[], rate: number): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: data.length, length: data[0].length, sampleRate: rate });
  data.forEach((d, c) => b.copyToChannel(d, c));
  return b;
}

const rooms = new Map<number, AudioBuffer>();
/** A small room with curtains and wood: a few near walls, then a short wash that loses its highs first. */
export function room(rate: number): AudioBuffer {
  let b = rooms.get(rate);
  if (b) return b;
  const r = dice(7);
  b = buffer([0, 1].map(() => {
    const out = new Float32Array(Math.round(0.42 * rate));
    let dull = 0, low = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      dull += (1 - Math.exp((-2 * Math.PI * (500 + 3600 * Math.exp(-t / 0.07))) / rate)) * (r() * 2 - 1 - dull);
      low += 0.02 * (dull - low);
      out[i] = (dull - low) * 10 ** (-3 * (t / 0.42)) * Math.min(1, t / 0.02);
    }
    let energy = 0;
    for (let k = 0; k < 6; k++) {
      const at = Math.round(0.005 * 1.45 ** (k + r() * 0.6) * rate);
      for (let i = 0, n = Math.round(rate * 0.0005); i < n; i++) out[at + i] += ((k % 2 ? -1 : 1) * 0.5 * Math.sin((Math.PI * (i + 0.5)) / n)) / (1 + k * 0.5);
    }
    for (let i = 0; i < out.length; i++) {
      energy += out[i] * out[i];
    }
    const inv = 1 / Math.sqrt(energy);
    for (let i = 0; i < out.length; i++) out[i] *= inv;
    return out;
  }), rate);
  rooms.set(rate, b);
  return b;
}

const noises = new Map<number, AudioBuffer>();
export function noise(rate: number): AudioBuffer {
  let b = noises.get(rate);
  if (!b) {
    const r = dice(11);
    const out = new Float32Array(3 * rate);
    for (let i = 0; i < out.length; i++) out[i] = r() * 2 - 1;
    noises.set(rate, (b = buffer([out], rate)));
  }
  return b;
}

const HOT_CURVE = (() => {
  const c = new Float32Array(1025);
  for (let i = 0; i < 1025; i++) c[i] = Math.tanh(((i - 512) / 512) * 3);
  return c;
})();

export class Studio {
  private readonly ctx: OfflineAudioContext;
  private readonly out: GainNode;
  /** Whatever goes through here is driven like a full drumhead. The overtones let a phone tell that there is a bass. */
  private readonly hot: WaveShaperNode;
  /** Strings are worked out here and not by the browser, so they are done with room for frames between slices. */
  private strings: (() => void)[] = [];

  constructor(readonly rate: number, readonly seconds: number, readonly r: Random, echo = 0.16) {
    const ctx = (this.ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate));
    this.out = new GainNode(ctx);
    this.out.connect(ctx.destination);
    this.hot = new WaveShaperNode(ctx, { curve: HOT_CURVE });
    this.hot.connect(this.out);
    if (echo) {
      const wall = new ConvolverNode(ctx, { buffer: room(rate), disableNormalization: true });
      this.out.connect(wall).connect(new GainNode(ctx, { gain: echo })).connect(ctx.destination);
    }
  }

  rand(a: number, b: number) { return a + this.r() * (b - a); }
  /** A factor near 1. */
  about(k: number) { return Math.exp(this.rand(-k, k)); }

  tone(at: number, hz: number, t60: number, gain: number, o: Tone = {}) {
    const { ctx } = this;
    const attack = o.attack ?? 0.0015;
    const osc = new OscillatorNode(ctx, { frequency: hz });
    if (o.to) {
      osc.frequency.setValueAtTime(hz, at);
      osc.frequency.exponentialRampToValueAtTime(o.to, at + (o.glide ?? 0.05));
    }
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.setTargetAtTime(0, at + attack, t60 / 6.9);
    osc.connect(g).connect(o.hot ? this.hot : this.out);
    osc.start(at);
    osc.stop(at + attack + t60 * 1.25);
  }

  /** Something solid is struck. Where it is struck decides how much each mode gets. */
  ring(at: number, what: Material, gain: number, o: { pitch?: number; damp?: number; attack?: number } = {}) {
    for (const [hz, g] of what.modes) {
      const f = hz * (o.pitch ?? 1) * this.about(0.01);
      this.tone(at, f, (o.damp ?? 1) / (f / what.swings + 1 / what.longest), gain * g * this.about(0.3), { attack: o.attack ?? 0.001 });
    }
  }

  /** Noise in a band that moves from one pitch to another: paper, air, rubble. */
  air(at: number, seconds: number, from: number, to: number, gain: number, o: Air = {}) {
    const { ctx } = this;
    const src = new AudioBufferSourceNode(ctx, { buffer: noise(this.rate), loop: true });
    const band = new BiquadFilterNode(ctx, { type: o.type ?? 'bandpass', Q: o.q ?? 0.8, frequency: from });
    band.frequency.setValueAtTime(from, at);
    band.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const g = new GainNode(ctx, { gain: 0 });
    const top = at + Math.max(0.0008, seconds * (o.swell ?? 0.06));
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, top);
    g.gain.setTargetAtTime(0, top, (at + seconds - top) / 4);
    g.gain.setValueAtTime(gain * Math.exp(-4), at + seconds);
    g.gain.linearRampToValueAtTime(0, at + seconds * 1.15);
    src.connect(band).connect(g).connect(o.hot ? this.hot : this.out);
    src.start(at, this.rand(0, 2.5));
    src.stop(at + seconds * 1.2);
  }

  /** A plucked string, a push that runs back and forth and loses a little at every turn. */
  pluck(at: number, hz: number, gain: number, o: Pluck = {}) {
    this.strings.push(() => this.string(at, hz, gain, o));
  }
  private string(at: number, hz: number, gain: number, o: Pluck) {
    const { rate, r } = this;
    const { ring = 1.6, soft = 0.5 } = o;
    const n = Math.round(Math.min(o.seconds ?? ring * 1.1, this.seconds - at) * rate);
    if (n <= 0) return;
    const dull = 0.12 + 0.3 * soft;
    const period = rate / hz - dull / (1 - dull);
    const keep = 10 ** (-3 / (hz * ring));
    const nib = Math.round(rate * (0.0005 + 0.0011 * soft) * this.about(0.15));
    const comb = Math.round((rate / hz) * 0.17 * this.about(0.15));
    const push = (i: number) => (i < 0 || i >= nib ? 0 : Math.sin((Math.PI * (i + 0.5)) / nib) * (0.85 + 0.3 * r()));
    const line = new Float32Array(n);
    let mellow = 0;
    for (let i = 0; i < n; i++) {
      // pulled aside, the string is tighter than at rest, so it starts a little sharp
      const from = i - period * (1 - 0.004 * Math.exp(-i / (0.04 * rate)));
      const k = Math.floor(from);
      let x = 0;
      if (k > 0) {
        const f = from - k, a = line[k - 1], b = line[k], c = line[k + 1], d = line[k + 2];
        x = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
      }
      mellow += (1 - dull) * (x - mellow);
      line[i] = push(i) - push(i - comb) + keep * mellow;
    }
    const src = new AudioBufferSourceNode(this.ctx, { buffer: buffer([line], rate) });
    const g = new GainNode(this.ctx, { gain });
    g.gain.setValueAtTime(gain, at + (n / rate) * 0.8);
    g.gain.linearRampToValueAtTime(0, at + (n / rate) * 0.99);
    // the wooden box: it lifts what lies near its own pitch and keeps the nail from scratching
    const box = new BiquadFilterNode(this.ctx, { type: 'peaking', frequency: 310, Q: 0.9, gain: 5 });
    const lid = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: 5200 - 2600 * soft, Q: 0.5 });
    src.connect(box).connect(lid).connect(g).connect(this.out);
    src.start(at);
    // the finger itself
    this.air(at, 0.014, 1500, 900, gain * 0.05);
  }

  async finish(db: number): Promise<AudioBuffer> {
    let slice = performance.now();
    for (const string of this.strings) {
      string();
      if (performance.now() - slice > 4) {
        await new Promise((done) => setTimeout(done));
        slice = performance.now();
      }
    }
    return level(await this.ctx.startRendering(), db);
  }
}

/** No sample gets past this, -3 dB. */
const CEILING = 0.7;
/** How far a loud sound may be pushed against it. The peaks bend, as a real drumhead's do. */
const PUSH = 1.9;

/**
 * Sets how loud the loudest tenth of a second is, in dB, lows counting for less, as they do to the ear and on
 * small speakers. So the balance is one table of numbers. Takes away any DC and the silence at the end.
 */
function level(b: AudioBuffer, db: number): AudioBuffer {
  const { sampleRate: rate, length } = b;
  const data = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);
  const still = pole(18), dull = pole(220), ear = 1 / (0.1 * rate);
  let peak = 0;
  const power = new Float32Array(length);
  for (const d of data) {
    let drift = 0, low = 0;
    for (let i = 0; i < length; i++) {
      drift += still * (d[i] - drift);
      const x = (d[i] -= drift);
      low += dull * (x - low);
      power[i] += (x - low) ** 2 / data.length;
      if (Math.abs(x) > peak) peak = Math.abs(x);
    }
  }
  let heard = 0, loudest = 1e-12;
  for (const p of power) loudest = Math.max(loudest, (heard += ear * (p - heard)));
  const gain = Math.min(10 ** (db / 20) / Math.sqrt(loudest), (CEILING * PUSH) / (peak || 1));
  let end = length;
  while (end > 1 && data.every((d) => Math.abs(d[end - 1]) * gain < SILENT * 5)) end--;
  const close = Math.min(end, Math.round(0.02 * rate));
  const soft = gain * peak > CEILING * 0.9;
  const out = new AudioBuffer({ numberOfChannels: data.length, length: end, sampleRate: rate });
  for (let c = 0; c < data.length; c++) {
    const src = data[c];
    const dst = new Float32Array(end);
    const fadeFrom = end - close;
    if (soft) {
      for (let i = 0; i < end; i++) {
        const v = CEILING * Math.tanh((src[i] * gain) / CEILING);
        dst[i] = i >= fadeFrom ? v * ((end - 1 - i) / close) : v;
      }
    } else {
      for (let i = 0; i < end; i++) {
        const v = src[i] * gain;
        dst[i] = i >= fadeFrom ? v * ((end - 1 - i) / close) : v;
      }
    }
    out.copyToChannel(dst, c);
  }
  return out;
}
