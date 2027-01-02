// Talking at the table. Every guest has one direct connection, to the page that deals, and that page passes the voices
// on: each guest gets those of the others on lines of their own, so that everybody can be muted by everybody. Without a
// direct connection there is no voice: the brokers carry the game, and nothing so heavy.

import { computed, effect, signal, untracked } from '@preact/signals';
import { blocked as blocks, tabMutes } from '../mutes';
import { parseVoice } from '../table/parse';
import type { Direct } from './direct';
import type { Door } from './link';
import type { WebRoom, WebWay } from './web';

/** What one's own microphone is doing. Waiting: it may be used, but there is no direct connection yet to speak over. */
export type Mic = 'off' | 'asking' | 'waiting' | 'on';
/** Why nobody hears one: not allowed, no microphone, the direct connection has broken, is still being made, or has not
 * come about, or the app, which hears and passes on but has no microphone of its own yet. Taken: a call, or another
 * program, has the microphone; gone: it was open and is closed now; still: it is open, and not a sound comes in.
 * And why one hears nobody: the browser wants a touch first, or the connection on which somebody spoke is broken. */
export type Trouble = 'refused' | 'missing' | 'far' | 'soon' | 'never' | 'app' | 'taken' | 'gone' | 'still' | 'touch' | 'cut';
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
/** ms after it was opened in which not the faintest noise has come from a microphone: then it is switched off somewhere.
 * Only from the beginning: some give nothing at all between two words. */
const STILL = 6000;
/** ms until somebody is told that a voice has broken off: most of the time it is back by then. */
const CUT = 2500;
const shunned = tabMutes('guandan.muted');
const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>) => {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
};

export class Voice {
  readonly mic = signal<Mic>('off');
  /** What went wrong, for as long as it takes to read it. */
  readonly trouble = signal<Trouble | null>(null);
  /** The microphone is open, but for now nothing leads from it to the others. */
  readonly lost = signal(false);
  /** Somebody else has the microphone for now, or nothing comes out of it. */
  readonly held = signal(false);
  /** Seats whose microphones are open, but for one's own. */
  readonly open = signal<ReadonlySet<number>>(new Set());
  /** Who is speaking right now; -1 is oneself. */
  readonly speaking = signal<ReadonlySet<number>>(new Set());
  /** A shared microphone can carry any of the voices at that location. */
  readonly blockedSeats = computed(() => {
    const seats = [0, 1, 2, 3, 4, 5];
    const ids = blocks.value;
    const blocked = new Set(seats.filter((i) => ids.has(this.name(i))));
    if (this.sits && blocked.size) {
      const places = new Set([...blocked].map((i) => this.sits!(i).place).filter((x) => x !== undefined && x >= 0));
      for (const i of seats) if (places.has(this.sits(i).place)) blocked.add(i);
    }
    return blocked;
  });
  /** Seats change. If a voice arrives before the seats, wait for the badge before playing it. */
  readonly muted = computed<ReadonlySet<number>>(() => new Set([0, 1, 2, 3, 4, 5].filter((s) => {
    const id = this.name(s);
    return !id || this.blockedSeats.value.has(s) || shunned.value.has(id);
  })));
  private readonly ears = new Map<number, Ear>();

  private readonly side: Side;
  private stream: MediaStream | null = null;
  private meter: { ctx: AudioContext; node: AnalyserNode } | null = null;
  private asked = 0;
  /** When waiting comes to an end. */
  private until = 0;
  private own = 0;
  /** Since when one waits for a first noise; Infinity once there was one. */
  private stir = 0;
  /** Since when voices are blocked, or broken off; 0 while all is well. */
  private blocked = 0;
  private cut = 0;
  private watch: ReturnType<typeof setInterval> | undefined;
  private wave: Float32Array<ArrayBuffer> | null = null;
  private closed = false;
  private readonly stop: () => void;

  constructor(private readonly name: (seat: number) => string, make: (v: Voice) => Side, private readonly sits?: Sits) {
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
    addEventListener('keyup', this.wake);
    document.addEventListener('visibilitychange', this.back);
    navigator.mediaDevices?.addEventListener?.('devicechange', this.plugged);
  }
  /** A page that has just been loaded may not make a sound before it was touched. */
  private readonly wake = () => {
    for (const e of this.ears.values()) if (e.sound.paused) this.play(e.sound);
  };
  private play(sound: HTMLAudioElement) {
    sound.play().then(() => (this.blocked = 0), (e: Error) => e.name === 'NotAllowedError' && ((this.blocked ||= performance.now()), this.arm()));
  }
  private arm() {
    if (!this.closed && this.watch === undefined) this.watch = setInterval(() => this.listen(), 120);
  }
  private disarmIfIdle() {
    if (this.mic.peek() === 'off' && !this.ears.size && !this.blocked && (!this.cut || this.cut === Infinity) && !this.speaking.peek().size && this.watch !== undefined) {
      clearInterval(this.watch);
      this.watch = undefined;
    }
  }
  /** The page is seen again. Meanwhile the system may have stopped the voices, and taken the microphone. */
  private readonly back = () => {
    if (document.visibilityState !== 'visible') return;
    this.wake();
    void this.meter?.ctx.resume().catch(() => {});
    this.stir = performance.now();
    if (this.track()?.readyState === 'ended') void this.again();
  };
  /** Headphones came or went. A browser goes on with another microphone by itself, or the one that was used is gone. */
  private readonly plugged = async () => {
    const track = this.track();
    if (!track) return;
    const id = track.getSettings().deviceId;
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const there = !id || all.some((d) => d.kind === 'audioinput' && d.deviceId === id);
    if (track === this.track() && (track.readyState === 'ended' || !there)) void this.again();
  };
  private track() {
    return this.stream?.getAudioTracks()[0];
  }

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
    const stream = await this.ask(no);
    if (!stream) return;
    this.take(stream);
    if (this.side.ready()) return this.speak();
    // A browser opens a microphone only for a tap, so it is open from now on. Nothing leads anywhere from it, and it is mute.
    stream.getAudioTracks()[0].enabled = false;
    this.until = performance.now() + WAIT;
    this.mic.value = 'waiting';
    this.fail('soon');
  }
  private async ask(no: number): Promise<MediaStream | null> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (no === this.asked) return stream;
      // meanwhile one may have left, or thought better of it
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      if (no === this.asked) this.fail((e as Error).name === 'NotAllowedError' || (e as Error).name === 'SecurityError' ? 'refused' : 'missing');
    }
    return null;
  }
  private take(stream: MediaStream) {
    this.stream = stream;
    const [track] = stream.getAudioTracks();
    const mine = () => this.stream === stream;
    // a call on a phone: the microphone is there, and silent until the call is over
    track.onmute = () => mine() && ((this.held.value = true), this.fail('taken'));
    track.onunmute = () => {
      if (!mine()) return;
      this.held.value = false;
      this.stir = performance.now();
      if (this.trouble.peek() === 'taken') this.trouble.value = null;
    };
    track.onended = () => mine() && void this.again();
    this.held.value = false;
    this.stir = performance.now();
    void this.meter?.ctx.close().catch(() => {});
    this.meter = null;
    try {
      const ctx = new AudioContext();
      const node = new AnalyserNode(ctx, { fftSize: 1024 });
      new MediaStreamAudioSourceNode(ctx, { mediaStream: stream }).connect(node);
      this.meter = { ctx, node };
    } catch { /* then one does not see oneself speak */ }
    this.arm();
  }
  /**
   * The microphone that was open is gone, and its owner has not closed it: with the headphones, or to another program.
   * Once, and only while the page is seen, the one that is there now is opened. Nobody finds it open behind their back.
   */
  private async again() {
    const old = this.stream;
    if (!old || this.renewing || document.visibilityState !== 'visible') return;
    this.renewing = true;
    const no = this.asked;
    const stream = await this.ask(no);
    this.renewing = false;
    if (!stream) {
      if (no === this.asked) this.hush(), this.fail('gone');
      return;
    }
    this.take(stream);
    old.getTracks().forEach((t) => t.stop());
    const [track] = stream.getAudioTracks();
    if (this.mic.peek() === 'on') this.side.mine(track);
    else track.enabled = false;
  }
  private renewing = false;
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
    this.lost.value = this.held.value = false;
    if (!was) return;
    this.side.mine(null);
    was.getTracks().forEach((t) => t.stop());
  }
  mute(seat: number) {
    const id = this.name(seat);
    if (!id || this.blockedSeats.value.has(seat)) return;
    const now = new Set(shunned.value);
    if (!now.delete(id)) now.add(id);
    shunned.value = now;
  }
  /** What can be heard: a line for each seat with an open microphone. */
  hear(lines: Map<number, RTCRtpReceiver>) {
    for (const [seat, e] of this.ears) {
      if (lines.get(seat) === e.receiver) continue;
      // the same voice on a new connection is no news
      if (!lines.has(seat) && !this.side.ready()) this.cut ||= performance.now();
      e.sound.pause();
      e.sound.srcObject = null;
      this.ears.delete(seat);
    }
    for (const [seat, receiver] of lines) {
      if (this.ears.has(seat)) continue;
      const sound = new Audio();
      sound.srcObject = new MediaStream([receiver.track]);
      sound.muted = this.muted.value.has(seat);
      this.play(sound);
      this.ears.set(seat, { track: receiver.track, receiver, sound, loud: 0 });
    }
    const nextOpen = new Set(lines.keys());
    if (!sameSet(nextOpen, this.open.value)) this.open.value = nextOpen;
    if (this.ears.size || (this.cut && this.cut !== Infinity)) this.arm();
    else this.disarmIfIdle();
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
    if (this.side.ready()) this.cut = 0;
    else if (this.cut && now - this.cut > CUT && !lost) {
      this.cut = Infinity;
      this.fail('cut');
    }
    // for as long as it is so: nothing is heard until the screen is touched
    const blocked = !!this.blocked && now - this.blocked > 400 && [...this.ears.values()].some((e) => e.sound.paused);
    if (blocked && !this.trouble.peek()) this.trouble.value = 'touch';
    else if (!blocked && this.trouble.peek() === 'touch') this.trouble.value = null;
    for (const [seat, e] of this.ears) {
      const level = e.receiver.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
      if (level > LOUD) e.loud = now;
      if (now - e.loud < PAUSE && !this.muted.value.has(seat)) loud.add(seat);
    }
    if (this.meter) {
      const n = this.meter.node.fftSize;
      const wave = this.wave?.length === n ? this.wave : (this.wave = new Float32Array(n));
      this.meter.node.getFloatTimeDomainData(wave);
      let anyNoise = false;
      let sumSq = 0;
      for (let i = 0; i < n; i++) {
        const x = wave[i];
        if (x > 1e-5 || x < -1e-5) anyNoise = true;
        sumSq += x * x;
      }
      if (anyNoise) {
        if (!this.track()?.muted) this.held.value = false;
        this.stir = Infinity;
      } else if (this.stir !== Infinity && (this.meter.ctx.state !== 'running' || this.mic.value !== 'on')) this.stir = now;
      else if (now - this.stir > STILL && !this.held.peek()) {
        this.held.value = true;
        this.fail('still');
      }
      if (Math.sqrt(sumSq / n) > LOUD) this.own = now;
      if (now - this.own < PAUSE) loud.add(-1);
    }
    if (!sameSet(loud, this.speaking.value)) this.speaking.value = loud;
    this.disarmIfIdle();
  }
  close() {
    this.closed = true;
    this.hush();
    this.hear(new Map());
    clearInterval(this.watch);
    this.watch = undefined;
    this.stop();
    removeEventListener('pointerup', this.wake);
    removeEventListener('keyup', this.wake);
    document.removeEventListener('visibilitychange', this.back);
    navigator.mediaDevices?.removeEventListener?.('devicechange', this.plugged);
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
    [0, 1, 2, 3, 4, 5].forEach(sits);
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
}, sits);

/** In somebody else's room: one line to the table, on which all voices come. */
export const asGuest = (way: WebWay, name: (seat: number) => string, take: () => void, sits?: Sits) => new Voice(name, (v) => {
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
}, sits);
