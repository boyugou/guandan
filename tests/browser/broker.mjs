// Brokers for tests: as much of MQTT 3.1.1 over WebSocket as the game uses, in this process. They keep all that goes
// through them, and can be switched off one by one.
import { WebSocketServer } from 'ws';

const cut = (b) => {
  const out = [];
  for (let at = 0; at < b.length; ) {
    let [size, unit, i] = [0, 1, at + 1];
    for (; ; i++, unit *= 128) {
      size += (b[i] & 127) * unit;
      if (b[i] < 128) break;
    }
    out.push([b[at], b.subarray(i + 1, i + 1 + size)]);
    at = i + 1 + size;
  }
  return out;
};
const wrap = (head, body) => {
  const size = [];
  let n = body.length;
  do {
    size.push((n & 127) | (n > 127 ? 128 : 0));
    n >>= 7;
  } while (n);
  return Buffer.concat([Buffer.from([head, ...size]), body]);
};

export class Broker {
  on = true;
  /** Whose lines are cut: of pages that have put their name behind the address. */
  away = new Set();
  /** Everything that was published: [topic, body]. */
  log = [];
  clients = new Set();
  async start() {
    this.server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    this.server.on('connection', (s, q) => this.enter(s, decodeURIComponent(q.url.slice(2))));
    await new Promise((ok) => this.server.once('listening', ok));
    this.url = `ws://127.0.0.1:${this.server.address().port}/`;
    return this;
  }
  enter(s, who) {
    if (!this.on || this.away.has(who)) return s.terminate();
    const c = { s, who, topics: new Set(), will: null };
    this.clients.add(c);
    s.on('error', () => {});
    s.on('close', () => {
      this.clients.delete(c);
      if (c.will) this.publish(...c.will);
    });
    s.on('message', (data) => {
      for (const [head, b] of cut(data)) {
        const text = (at) => b.subarray(at + 2, at + 2 + b.readUInt16BE(at)).toString();
        const kind = head >> 4;
        if (kind === 1) {
          let at = 10 + 2 + b.readUInt16BE(10);
          if (b[7] & 4) {
            const topic = text(at);
            at += 2 + b.readUInt16BE(at);
            c.will = [topic, b.subarray(at + 2, at + 2 + b.readUInt16BE(at))];
          }
          s.send(Buffer.from([0x20, 2, 0, 0]));
        } else if (kind === 8) {
          let n = 0;
          for (let at = 2; at < b.length; at += 3 + b.readUInt16BE(at), n++) c.topics.add(text(at));
          s.send(wrap(0x90, Buffer.from([b[0], b[1], ...Array(n).fill(0)])));
        } else if (kind === 10) c.topics.delete(text(2));
        else if (kind === 3) this.publish(text(0), b.subarray(2 + b.readUInt16BE(0)));
        else if (kind === 12) s.send(Buffer.from([0xd0, 0]));
        else if (kind === 14) c.will = null;
      }
    });
  }
  publish(topic, body) {
    this.log.push([topic, Buffer.from(body)]);
    const t = Buffer.from(topic);
    const out = wrap(0x30, Buffer.concat([Buffer.from([t.length >> 8, t.length & 255]), t, body]));
    for (const c of this.clients) if (c.topics.has(topic) && c.s.readyState === 1) c.s.send(out);
  }
  /** The network of one of them is gone, or there again. */
  cut(who, gone) {
    if (!gone) return this.away.delete(who);
    this.away.add(who);
    for (const c of this.clients) if (c.who === who) c.s.terminate();
  }
  die() {
    this.on = false;
    for (const c of this.clients) c.s.terminate();
  }
  async close() {
    this.die();
    await new Promise((ok) => this.server.close(ok));
  }
}

/** For a page before it loads: the addresses of the public brokers lead to these. `direct` false: WebRTC comes to nothing. Without `urls` the public ones are used. */
export const detour = ({ urls, direct = true }) => `(${(urls, direct) => {
  const Real = window.WebSocket;
  const sent = (window.relayed = { frames: 0 });
  if (urls) window.WebSocket = class extends Real {
    constructor(url, kinds) {
      const i = ['emqx.io:8084', 'cn.emqx', 'hivemq', 'mosquitto'].findLastIndex((n) => String(url).includes(n));
      if (i >= 0 && !urls[i]) throw new Error('no such broker');
      super(i < 0 ? url : urls[i], i < 0 ? kinds : undefined);
    }
    send(x) {
      sent.frames++;
      super.send(x);
    }
  };
  const RTC = window.RTCPeerConnection;
  window.calls = [];
  if (!RTC) return;
  window.RTCPeerConnection = class extends RTC {
    constructor(o) {
      // nothing leaves this computer in a test
      super({ ...o, ...(urls && { iceServers: [] }), ...(!direct && { iceTransportPolicy: 'relay' }) });
      window.calls.push(this);
    }
    // Two pages of Playwright's WebKit do not find each other by the .local names that it gives out, as two Safaris do.
    addIceCandidate(c) {
      const here = /apple/i.test(navigator.vendor) && c?.candidate;
      return super.addIceCandidate(here ? { ...c, candidate: c.candidate.replace(/\S+\.local/, '127.0.0.1') } : c);
    }
  };
}})(${JSON.stringify(urls)}, ${direct})`;
