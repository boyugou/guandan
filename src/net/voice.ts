// Talking at the table. Every guest has one direct connection, to the page that deals, and that page passes the voices
// on: each guest gets those of the others on lines of their own, so that everybody can be muted by everybody. Without a
// direct connection there is no voice: the brokers carry the game, and nothing so heavy.

import { computed, effect, signal, untracked } from '@preact/signals';
import { tabMutes } from '../mutes';
import { parseVoice } from '../table/parse';
import type { Direct } from './direct';
import type { Door } from './link';
import type { WebRoom, WebWay } from './web';

/** What one's own microphone is doing. Waiting: it may be used, but there is no direct connection yet to speak over. */
export type Mic = 'off' | 'asking' | 'waiting' | 'on';
/** Why nobody hears one: not allowed, no microphone, the direct connection has broken, is still being made, or has not
 * come about, or the app, which hears and passes on but has no microphone of its own yet. */
export type Trouble = 'refused' | 'missing' | 'far' | 'soon' | 'never' | 'app';
/** Where the voices come from and go to, for the two kinds of devices. */
interface Side {
  /** One's own microphone has opened or closed. */
  mine(track: MediaStreamTrack | null): void;
  /** False while there is no direct connection. */
  ready(): boolean;
  close(): void;
  /** The device that is heard in a room is also the one that hears. */
  take?(): void;
}
/** In which room the person on a seat is, and whether theirs is the device that is heard there. */
export type Sits = (seat: number) => { place: number; loud: boolean };
interface Ear { track: MediaStreamTrack; receiver: RTCRtpReceiver; sound: HTMLAudioElement; loud: number }

const inApp = () => 'guandanApp' in window;
export const canTalk = () => typeof RTCPeerConnection === 'function' && (inApp() || !!navigator.mediaDevices?.getUserMedia);
/** From here on it is a voice and not the room. */
const LOUD = 0.02;
/** ms that somebody counts as speaking between two words. */
const PAUSE = 450;
/** ms that an open microphone waits for the direct connection: one try of pair.ts, and a little more. */
const WAIT = 30_000;
const shunned = tabMutes('guandan.muted');

export class Voice {
  readonly mic = signal<Mic>('off');
  /** What went wrong, for as long as it takes to read it. */
  readonly trouble = signal<Trouble | null>(null);
  /** The microphone is open, but for now nothing leads from it to the others. */
  readonly lost = signal(false);
  /** Seats whose microphones are open, but for one's own. */
  readonly open = signal<ReadonlySet<number>>(new Set());
  /** Who is speaking right now; -1 is oneself. */
  readonly speaking = signal<ReadonlySet<number>>(new Set());
  /** Seats change. If a voice arrives before the seats, wait for the badge before playing it. */
  readonly muted = computed<ReadonlySet<number>>(() => new Set([0, 1, 2, 3].filter((s) => {
    const id = this.name(s);
    return !id || shunned.value.has(id);
  })));
  private readonly ears = new Map<number, Ear>();

  private readonly side: Side;
  private stream: MediaStream | null = null;
  private meter: { ctx: AudioContext; node: AnalyserNode } | null = null;
  private asked = 0;
  /** When waiting comes to an end. */
  private until = 0;
  private own = 0;
  private readonly watch = setInterval(() => this.listen(), 120);
  private readonly stop: () => void;

  constructor(private readonly name: (seat: number) => string, make: (v: Voice) => Side) {
    this.side = make(this);
    const mutes = effect(() => {
      const muted = this.muted.value;
      for (const [seat, e] of this.ears) e.sound.muted = muted.has(seat);
    });
    const sorts = effect(() => {
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      // an iPhone keeps quiet, or records nothing, unless it knows what the page is about
      if (session) session.type = this.mic.value !== 'off' ? 'play-and-record' : this.open.value.size ? 'playback' : 'ambient';
    });
    this.stop = () => (mutes(), sorts());
    addEventListener('pointerup', this.wake);
  }
  /** A page that has just been loaded may not make a sound before it was touched. */
  private readonly wake = () => {
    for (const e of this.ears.values()) if (e.sound.paused) e.sound.play().catch(() => {});
  };

  /** Only ever at the wish of the person who sits there. */
  async toggle() {
    if (this.mic.value === 'asking') return;
    // whoever presses again does not want to wait any longer
    if (this.mic.value !== 'off') return this.hush();
    if (inApp()) return this.fail('app');
    this.side.take?.();
    const no = ++this.asked;
    this.trouble.value = null;
    this.mic.value = 'asking';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      if (no === this.asked) this.fail((e as Error).name === 'NotAllowedError' || (e as Error).name === 'SecurityError' ? 'refused' : 'missing');
      return;
    }
    // meanwhile one may have left, or thought better of it
    if (no !== this.asked) return stream.getTracks().forEach((t) => t.stop());
    this.stream = stream;
    const [track] = stream.getAudioTracks();
    track.onended = () => this.stream === stream && this.hush();
    try {
      const ctx = new AudioContext();
      const node = new AnalyserNode(ctx, { fftSize: 1024 });
      new MediaStreamAudioSourceNode(ctx, { mediaStream: stream }).connect(node);
      this.meter = { ctx, node };
    } catch { /* then one does not see oneself speak */ }
    if (this.side.ready()) return this.speak();
    // A browser opens a microphone only for a tap, so it is open from now on. Nothing leads anywhere from it, and it is mute.
    track.enabled = false;
    this.until = performance.now() + WAIT;
    this.mic.value = 'waiting';
    this.fail('soon');
  }
  private speak() {
    const [track] = this.stream!.getAudioTracks();
    track.enabled = true;
    this.trouble.value = null;
    this.mic.value = 'on';
    this.side.mine(track);
  }
  private later: ReturnType<typeof setTimeout> | undefined;
  private fail(why: Trouble) {
    if (!this.stream) this.mic.value = 'off';
    this.trouble.value = why;
    clearTimeout(this.later);
    this.later = setTimeout(() => (this.trouble.value = null), 4500);
  }
  hush() {
    this.asked++;
    const was = this.stream;
    this.stream = null;
    void this.meter?.ctx.close().catch(() => {});
    this.meter = null;
    this.mic.value = 'off';
    this.lost.value = false;
    if (!was) return;
    this.side.mine(null);
    was.getTracks().forEach((t) => t.stop());
  }
  mute(seat: number) {
    const id = this.name(seat);
    if (!id) return;
    const now = new Set(shunned.value);
    if (!now.delete(id)) now.add(id);
    shunned.value = now;
  }
  /** What can be heard: a line for each seat with an open microphone. */
  hear(lines: Map<number, RTCRtpReceiver>) {
    for (const [seat, e] of this.ears) {
      if (lines.get(seat) === e.receiver) continue;
      e.sound.pause();
      e.sound.srcObject = null;
      this.ears.delete(seat);
    }
    for (const [seat, receiver] of lines) {
      if (this.ears.has(seat)) continue;
      const sound = new Audio();
      sound.srcObject = new MediaStream([receiver.track]);
      sound.muted = this.muted.value.has(seat);
      sound.play().catch(() => {});
      this.ears.set(seat, { track: receiver.track, receiver, sound, loud: 0 });
    }
    if ([...lines.keys()].sort().join() !== [...this.open.value].sort().join()) this.open.value = new Set(lines.keys());
  }
  private listen() {
    const now = performance.now();
    const loud = new Set<number>();
    if (this.mic.value === 'waiting') {
      if (this.side.ready()) this.speak();
      else if (now > this.until) this.hush(), this.fail('never');
    }
    const lost = this.mic.value === 'on' && !this.side.ready();
    if (lost && !this.lost.value) this.fail('far');
    this.lost.value = lost;
    for (const [seat, e] of this.ears) {
      const level = e.receiver.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
      if (level > LOUD) e.loud = now;
      if (now - e.loud < PAUSE && !this.muted.value.has(seat)) loud.add(seat);
    }
    if (this.meter) {
      const wave = new Float32Array(this.meter.node.fftSize);
      this.meter.node.getFloatTimeDomainData(wave);
      if (Math.sqrt(wave.reduce((n, x) => n + x * x, 0) / wave.length) > LOUD) this.own = now;
      if (now - this.own < PAUSE) loud.add(-1);
    }
    if ([...loud].sort().join() !== [...this.speaking.value].sort().join()) this.speaking.value = loud;
  }
  close() {
    this.hush();
    this.hear(new Map());
    clearInterval(this.watch);
    this.stop();
    removeEventListener('pointerup', this.wake);
    this.side.close();
  }
}

const put = (d: Direct, i: number, track: MediaStreamTrack | null) => {
  const sender = d.voices[i]?.sender;
  if (sender && sender.track !== track) sender.replaceTrack(track).catch(() => {});
};

/**
 * At the table: hears each guest, and passes on to each what the others say. People in the same room hear each other
 * as it is: no voice of theirs is sent to any device there, and the voices of others only to the one that is heard.
 */
export const atTable = (web: WebRoom, door: Door, own: () => number, name: (seat: number) => string, sits: Sits, take: () => void) => new Voice(name, (v) => {
  let mine: MediaStreamTrack | null = null;
  const on = new Set<number>();
  const told = new Map<number, string>();
  const arrange = () => {
    const seats = [...door.seats()].sort(([a], [b]) => a - b);
    for (const no of on) if (!seats.some(([n]) => n === no)) on.delete(no);
    const lines = new Map<number, RTCRtpReceiver>();
    const at = new Map(seats);
    const hears = (a: number, b: number) => sits(a).loud && sits(b).loud && sits(a).place !== sits(b).place;
    const line = (no: number) => (on.has(no) && sits(at.get(no)!).loud ? web.direct(no)?.voices[0]?.receiver : undefined);
    for (const [no, seat] of seats) {
      const l = line(no);
      if (l && hears(own(), seat)) lines.set(seat, l);
    }
    for (const [no, me] of seats) {
      const d = web.direct(no);
      if (!d?.voices.length) {
        told.delete(no);
        continue;
      }
      const others = seats.filter(([n]) => n !== no).slice(0, d.voices.length - 1);
      const host = mine && hears(me, own()) ? mine : null;
      const theirs = others.map(([n, seat]) => (hears(me, seat) ? line(n)?.track : null) ?? null);
      put(d, 0, host);
      for (let i = 1; i < d.voices.length; i++) put(d, i, theirs[i - 1] ?? null);
      const text = JSON.stringify({ who: [[own(), !!host], ...others.map(([, seat], i) => [seat, !!theirs[i]])] });
      if (told.get(no) === text) continue;
      told.set(no, text);
      web.voice(no, text);
    }
    v.hear(lines);
  };
  web.onvoice = (no, text) => {
    const m = parseVoice(text);
    if (!m || !('on' in m)) return;
    if (m.on) on.add(no);
    else on.delete(no);
    arrange();
  };
  web.ondirect = (no) => {
    told.delete(no);
    arrange();
  };
  door.onseats = arrange;
  const stop = effect(() => {
    [0, 1, 2, 3].forEach(sits);
    untracked(arrange);
  });
  return {
    take,
    mine(track) {
      mine = track;
      arrange();
    },
    ready: () => [...door.seats().keys()].some((no) => web.direct(no)?.open),
    close() {
      stop();
      web.onvoice = web.ondirect = door.onseats = () => {};
    },
  };
});

/** In somebody else's room: one line to the table, on which all voices come. */
export const asGuest = (way: WebWay, name: (seat: number) => string, take: () => void) => new Voice(name, (v) => {
  let mine: MediaStreamTrack | null = null;
  let who: [number, boolean][] = [];
  const arrange = () => {
    const d = way.line?.pair?.direct;
    const lines = new Map<number, RTCRtpReceiver>();
    if (d?.open) who.forEach(([seat, on], i) => on && d.voices[i] && lines.set(seat, d.voices[i].receiver));
    v.hear(lines);
  };
  const tell = () => {
    const d = way.line?.pair?.direct;
    if (!d?.open) return;
    put(d, 0, mine);
    way.line!.pair!.send('v', JSON.stringify({ on: !!mine }));
  };
  way.onvoice = (text) => {
    const m = parseVoice(text);
    if (!m || !('who' in m)) return;
    who = m.who;
    arrange();
  };
  way.ondirect = () => {
    arrange();
    tell();
  };
  return {
    take,
    mine(track) {
      mine = track;
      tell();
    },
    ready: () => !!way.line?.pair?.direct?.open,
    close() {
      way.onvoice = way.ondirect = () => {};
    },
  };
});
