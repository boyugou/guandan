// The direct way between two browsers: WebRTC, with one channel for the game and room for voices. The guest calls. What
// the two have to tell each other before they meet goes through the sealed line that they have already (pair.ts).

import type { Signal } from '../table/parse';
import type { Bytes } from './mqtt';

/** They tell a browser under which address the internet sees it. Two operators, one of them in China. */
const STUN = ['stun:stun.cloudflare.com:3478', 'stun:stun.miwifi.com:3478'];
/** How many voices can come from the other side: five others at the largest table. A page of an older version has three. */
export const VOICES = 5;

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
