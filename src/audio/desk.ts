import { room } from './studio';

/** The highest sample that can ever leave: -1.4 dBFS. */
const TOP = 0.85;
/** How much louder than full scale the sum may get before the curve simply ends. */
const ROOM = 4;

/** How much of a voice comes back from the walls. */
const WALLS = 0.16;

// Straight up to 0.6, then bending towards TOP: nothing can get past it.
const LIMIT_CURVE = (() => {
  const c = new Float32Array(4097);
  for (let i = 0; i < 4097; i++) {
    const x = ((i - 2048) / 2048) * ROOM, a = Math.abs(x);
    c[i] = a < 0.6 ? x : Math.sign(x) * (0.6 + (TOP - 0.6) * Math.tanh((a - 0.6) / (TOP - 0.6)));
  }
  return c;
})();

/** Where everything that is heard comes together. */
export class Desk {
  readonly effects: GainNode;
  readonly music: GainNode;
  readonly voice: GainNode;
  readonly ambience: GainNode;

  constructor(readonly ctx: BaseAudioContext) {
    const limit = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.003, release: 0.16 });
    // The specification has the compressor make up for 0.6 of what it takes away at full scale; here that is unwanted.
    const undo = new GainNode(ctx, { gain: 10 ** ((-0.6 * 3 * (1 - 1 / 20)) / 20) / ROOM });
    this.effects = new GainNode(ctx);
    this.music = new GainNode(ctx, { gain: 0 });
    this.voice = new GainNode(ctx);
    this.ambience = new GainNode(ctx, { gain: 0 });
    for (const bus of [this.effects, this.music, this.voice, this.ambience]) bus.connect(limit);
    // Recorded close to the mouth, the voices get the room in which everything else sounds.
    this.voice.connect(new ConvolverNode(ctx, { buffer: room(ctx.sampleRate), disableNormalization: true })).connect(new GainNode(ctx, { gain: WALLS })).connect(limit);
    // A new compressor starts shut and opens only while something, if only silence, runs through it.
    const primer = new ConstantSourceNode(ctx, { offset: 0 });
    primer.connect(limit);
    primer.start();
    primer.stop(ctx.currentTime + 1);
    limit.connect(undo).connect(new WaveShaperNode(ctx, { curve: LIMIT_CURVE })).connect(ctx.destination);
  }

  start(buffer: AudioBuffer, at: number, o: { pan?: number; gain?: number; rate?: number; bus?: AudioNode; /** seconds into the buffer */ from?: number; length?: number } = {}) {
    const src = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: o.rate ?? 1 });
    const gain = new GainNode(this.ctx, { gain: o.gain ?? 1 });
    const pan = new StereoPannerNode(this.ctx, { pan: Math.max(-1, Math.min(1, o.pan ?? 0)) * 0.7 });
    src.connect(gain).connect(pan).connect(o.bus ?? this.effects);
    src.start(at, o.from, o.length);
    src.onended = () => pan.disconnect();
    return { src, gain };
  }
}
