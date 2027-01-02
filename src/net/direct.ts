// The direct way between two browsers: WebRTC, with one channel for the game and room for voices. The guest calls. What
// the two have to tell each other before they meet goes through the sealed line that they have already (pair.ts).

import type { Signal } from '../table/parse';
import type { Bytes } from './mqtt';

/** They tell a browser under which address the internet sees it. Two operators, one of them in China. */
const STUN = ['stun:stun.cloudflare.com:3478', 'stun:stun.miwifi.com:3478'];
/** How many voices can come from the other side: five others at the largest table. A page of an older version has three. */
export const VOICES = 5;

/** How two devices are connected: in one network without the internet in between, directly, or through a broker. */
export type Route = 'near' | 'direct' | 'relay';
/** What getStats tells of one end of a connection, as much as browsers agree on. A browser may hide the address. */
export interface End { type?: string; address?: string }

const own4 = (a: string) => /^(10|127|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\./.test(a);
/** The first half of an IPv6 address, which is the network. */
const half = (a: string) => {
  const [head, tail] = a.toLowerCase().split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail ? tail.split(':').filter(Boolean) : [];
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map((x) => parseInt(x, 16)).join(':');
};
/**
 * Both ends are addresses of the devices themselves, and of one network: a `.local` name is only answered there, private
 * addresses lead nowhere else, and two of IPv6 share their first half. Whatever is not certain counts as directly.
 */
export function routeOf(here: End, there: End): Route {
  if (here.type === 'relay' || there.type === 'relay') return 'relay';
  if (here.type !== 'host' || there.type !== 'host') return 'direct';
  const [a, b] = [here.address ?? '', there.address ?? ''];
  if (a.endsWith('.local') || b.endsWith('.local')) return 'near';
  if (own4(a) && own4(b)) return 'near';
  return a.includes(':') && b.includes(':') && half(a) === half(b) ? 'near' : 'direct';
}

export const canMeet = () => typeof RTCPeerConnection === 'function';

export class Direct {
  onframe: (frame: Bytes) => void = () => {};
  /** It is open, or it was and is no more. */
  onchange: () => void = () => {};
  open = false;
  over = false;
  /** Since when the browser hears nothing from over there; 0 while it does. */
  broken = 0;
  /** Lines for voices. At the guest the first one goes both ways and the others only come; at the table they only go. */
  voices: RTCRtpTransceiver[] = [];
  private readonly pc: RTCPeerConnection;
  private readonly channel: RTCDataChannel;
  /** Where the other side said that it can be reached: what getStats hides of it. */
  private readonly theirs: string[] = [];
  /** One after the other, in the order in which they came. */
  private work: Promise<unknown> = Promise.resolve();

  constructor(
    readonly no: number,
    private readonly tell: (s: Signal) => void,
    private readonly calls: boolean,
  ) {
    this.pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }], bundlePolicy: 'max-bundle' });
    // pair.ts puts things in order: here one lost packet would hold up everything behind it for seconds
    this.channel = this.pc.createDataChannel('', { negotiated: true, id: 0, ordered: false });
    this.channel.binaryType = 'arraybuffer';
    this.channel.onopen = () => {
      this.open = true;
      this.onchange();
    };
    this.channel.onmessage = (e) => e.data instanceof ArrayBuffer && this.onframe(new Uint8Array(e.data));
    this.channel.onclose = () => this.close();
    this.pc.onicecandidate = ({ candidate: c }) => c?.candidate && tell({ no, ice: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex } });
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      if (s === 'failed') return this.close();
      if (s !== 'disconnected') this.broken = 0;
      else this.broken ||= Date.now();
    };
    if (calls) {
      for (let i = 0; i < VOICES; i++) this.voices.push(this.pc.addTransceiver('audio', { direction: i ? 'recvonly' : 'sendrecv' }));
      this.do(async () => {
        await this.pc.setLocalDescription();
        this.describe();
      });
    }
  }

  private describe() {
    const { type, sdp } = this.pc.localDescription!;
    this.tell({ no: this.no, sdp: { type: type as 'offer' | 'answer', sdp } });
  }
  private do(what: () => Promise<unknown>) {
    this.work = this.work.then(() => this.over || what()).catch((e) => {
      console.warn(e);
      this.close();
    });
  }
  hear(s: Signal) {
    if ('ice' in s) {
      this.theirs.push(s.ice.candidate);
      // a way that leads nowhere is no reason to give up the others
      return this.do(() => this.pc.addIceCandidate(s.ice).catch(() => {}));
    }
    if (s.sdp.type !== (this.calls ? 'answer' : 'offer')) return;
    this.do(async () => {
      await this.pc.setRemoteDescription(s.sdp);
      if (this.calls) return;
      this.voices = this.pc.getTransceivers().slice(0, VOICES);
      this.voices.forEach((v, i) => (v.direction = i ? 'sendonly' : 'sendrecv'));
      await this.pc.setLocalDescription();
      this.describe();
    });
  }
  /** The way it goes right now, as the browser tells; null where it does not. */
  async route(): Promise<Route | null> {
    if (!this.open) return null;
    const all = new Map<string, Record<string, unknown>>();
    (await this.pc.getStats().catch(() => null))?.forEach((x) => all.set(x.id, x));
    const list = [...all.values()];
    const id = list.find((x) => x.type === 'transport' && x.selectedCandidatePairId)?.selectedCandidatePairId as string | undefined;
    const pair = (id && all.get(id)) || list.find((x) => x.type === 'candidate-pair' && (x.selected || (x.nominated && x.state === 'succeeded')));
    const [a, b] = pair ? [all.get(pair.localCandidateId as string), all.get(pair.remoteCandidateId as string)] : [];
    if (!a || !b) return null;
    // candidate:… 1 udp 2113937151 name.local 51234 typ host
    const said = this.theirs.map((c) => c.split(' ')).find((c) => c[5] === `${b.port}` && c[7] === b.candidateType)?.[4];
    const end = (x: Record<string, unknown>, other = '') => ({ type: x.candidateType as string, address: (x.address as string) || (x.ip as string) || other });
    return routeOf(end(a), end(b, said));
  }
  send(frame: Bytes): boolean {
    // the browser may know already that the other page is gone, a moment before it says so
    if (!this.open || this.channel.readyState !== 'open' || /failed|closed/.test(this.pc.connectionState)) return false;
    try {
      this.channel.send(frame);
      return true;
    } catch {
      return false;
    }
  }
  close() {
    if (this.over) return;
    this.over = true;
    this.open = false;
    // Safari keeps a connection for as long as somebody listens to it, also one that is closed
    const { pc, channel } = this;
    pc.onicecandidate = pc.onconnectionstatechange = channel.onopen = channel.onmessage = channel.onclose = null;
    pc.close();
    this.onchange();
  }
}
