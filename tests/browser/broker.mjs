// Brokers for tests: as much of MQTT 3.1.1 over WebSocket as the game uses, in this process. They keep all that goes
// through them, and can be switched off one by one.
import { createHash } from 'node:crypto';
import { rolldown } from 'rolldown';
import { WebSocketServer } from 'ws';

/**
 * The rules of the relay that is used in earnest, from its own source: what it refuses is refused here too, and the line
 * is cut as it does it. OLD has to be a version that uses this relay already.
 */
const rules = await (async () => {
  const made = await rolldown({ input: new URL('../../services/rooms/wire.ts', import.meta.url).pathname });
  const { output } = await made.generate({ format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`);
})();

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

/**
 * The network of one person, as their lines to the brokers feel it. They are TCP: nothing gets lost, but what was lost
 * on the way comes later, after longer and longer waits, and everything behind it waits too.
 */
export class Weather {
  /** There and back, in ms; how much of 100 packets gets lost; no network at all. */
  constructor(delay = 0, loss = 0) {
    Object.assign(this, { delay, loss, out: false });
  }
  /** Until `size` bytes have arrived over there. */
  async carry(size = 1) {
    for (let n = Math.ceil(size / 1300); n; n--) {
      for (let wait = this.delay + 200; this.out || Math.random() * 100 < this.loss; wait = Math.min(8000, wait * 2)) await pause(wait);
    }
    await pause(this.delay / 2);
  }
}
/** Pages put their name behind the address. */
const nameIn = (req) => decodeURIComponent(req.url.slice(2));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** One after the other, in order, at the speed of the weather. */
const stream = (weather, gone, put) => {
  if (!weather) return put;
  let last = Promise.resolve();
  return (x) => {
    const here = weather.carry(x.length);
    last = Promise.all([last, here]).then(() => gone() || put(x));
  };
};

export class Broker {
  on = true;
  /** It takes every connection, and then says nothing: 'mute' from the first word on, 'deaf' only to what is published. */
  silent = '';
  /** Whose lines are cut: of pages that have put their name behind the address. */
  away = new Set();
  /** Everything that was published: [topic, body]. */
  log = [];
  clients = new Set();
  /** What the rules of the relay do not allow. */
  refused = [];
  async start() {
    this.server = new WebSocketServer({
      port: 0,
      host: '127.0.0.1',
      // TCP, TLS and the upgrade: three times there and back
      verifyClient: async ({ req }, ok) => {
        const w = this.weather(req);
        for (let i = 0; w && i < 6 && !req.socket.destroyed; i++) await w.carry();
        ok(true);
      },
    });
    this.server.on('connection', (s, req) => this.enter(s, req));
    await new Promise((ok) => this.server.once('listening', ok));
    this.url = `ws://127.0.0.1:${this.server.address().port}/`;
    return this;
  }
  /** By the name of whoever has one: how their network is. */
  weathers = {};
  weather(req) {
    return this.weathers[nameIn(req)];
  }
  enter(s, req) {
    const who = nameIn(req);
    if (!this.on || this.away.has(who)) return s.terminate();
    const weather = this.weather(req);
    // `lost`: the network that it was made on is not there any more, and nobody is told
    const c = { s, who, weather, topics: new Set(), will: null, lost: false, state: null };
    c.send = stream(weather, () => c.lost || s.readyState !== 1, (x) => s.send(x));
    this.clients.add(c);
    s.on('error', () => {});
    s.on('close', () => {
      this.clients.delete(c);
      if (c.will) this.publish(...c.will);
    });
    s.on('message', stream(weather, () => c.lost, (data) => {
      if (this.silent === 'mute') return;
      try {
        // the room stands in the address of the last will, where the real one is told it with the upgrade
        c.state ??= rules.connection(/([0-9a-f]{32})\//.exec(data.toString('latin1'))?.[1]);
        rules.receive(c.state, new Uint8Array(data).buffer, Date.now(), () => {}, () => {});
      } catch (e) {
        this.refused.push(`${data[0].toString(16)} ${data.toString('latin1').match(/[0-9a-f]{32}\/\w+/)?.[0].slice(33)}, ${data.length} bytes: ${e.message}`);
        console.log(`  BAD the relay refuses ${this.refused.at(-1)}`);
        process.exitCode = 1;
        return s.close(1008);
      }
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
          c.send(Buffer.from([0x20, 2, 0, 0]));
        } else if (kind === 8) {
          let n = 0;
          for (let at = 2; at < b.length; at += 3 + b.readUInt16BE(at), n++) c.topics.add(text(at));
          c.send(wrap(0x90, Buffer.from([b[0], b[1], ...Array(n).fill(0)])));
        } else if (kind === 10) c.topics.delete(text(2));
        else if (kind === 3) this.publish(text(0), b.subarray(2 + b.readUInt16BE(0)));
        else if (kind === 12) c.send(Buffer.from([0xd0, 0]));
        else if (kind === 14) c.will = null;
      }
    }));
  }
  publish(topic, body) {
    if (this.silent) return;
    this.log.push([topic, Buffer.from(body)]);
    const t = Buffer.from(topic);
    const out = wrap(0x30, Buffer.concat([Buffer.from([t.length >> 8, t.length & 255]), t, body]));
    for (const c of this.clients) if (c.topics.has(topic) && c.s.readyState === 1) c.send(out);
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
    // whoever still waits at the door is not waited for
    this.server.close();
  }
}

/** A relay of Nostr, as much of one as the game uses. */
export class Relay {
  log = [];
  async start() {
    this.server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    const asks = new Map();
    this.server.on('connection', (s) => {
      s.on('close', () => asks.delete(s));
      s.on('message', (data) => {
        const [what, x, filter] = JSON.parse(data);
        if (what === 'REQ') {
          asks.set(s, filter);
          s.send(JSON.stringify(['EOSE', x]));
        } else if (what === 'EVENT') {
          const id = createHash('sha256').update(JSON.stringify([0, x.pubkey, x.created_at, x.kind, x.tags, x.content])).digest('hex');
          s.send(JSON.stringify(['OK', x.id, id === x.id && x.sig.length === 128, '']));
          this.log.push([x.tags[0][1], Buffer.from(x.content, 'base64')]);
          for (const [c, f] of asks) if (f.kinds.includes(x.kind) && f['#t'].includes(x.tags[0][1])) c.send(JSON.stringify(['EVENT', 'r', x]));
        }
      });
    });
    await new Promise((ok) => this.server.once('listening', ok));
    this.url = `ws://127.0.0.1:${this.server.address().port}/`;
    return this;
  }
  async close() {
    for (const c of this.server.clients) c.terminate();
    await new Promise((ok) => this.server.close(ok));
  }
}

/** For a page before it loads: the room addresses lead to these. `direct` false: WebRTC comes to nothing. Use ROOM_PORT to test a local instance of the shipping worker. */
export const detour = ({ urls, direct = true, consent = true }) => `(${(urls, direct, consent, port) => {
  // The long network scenarios include the same explicit action on each new room.
  // Privacy tests choose for themselves and inspect the network on each side of it.
  if (consent) new MutationObserver(() => document.querySelector(consent === 'relay' ? '.relay-online' : '.accept-online')?.click()).observe(document, { childList: true, subtree: true });
  const Real = window.WebSocket;
  const sent = (window.relayed = { frames: 0, legacy: 0, cut: [], sockets: [] });
  window.WebSocket = class extends Real {
    constructor(url, kinds) {
      // The old paths are redirected too when exercising an older build alongside the current one.
      const current = /^\/room\/([01])$/.exec(new URL(url, location.href).pathname);
      const i = current ? Number(current[1]) : ['emqx.io:8084', 'cn.emqx', 'mosquitto', 'hivemq', 'nos.lol', 'nostr.mom'].findLastIndex((n) => String(url).includes(n));
      if (!current && i >= 0) sent.legacy++;
      if (!urls && current) {
        if (sent.cut.includes(i)) throw new Error('no route');
        super(port ? 'ws://127.0.0.1:' + port + '/room/' + i : url, kinds);
        sent.sockets[i] = this;
        return;
      }
      if (i >= 0 && !urls?.[i]) throw new Error('no such broker');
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
      // Keep ICE on loopback except when explicitly testing the deployed service.
      super({ ...o, ...((urls || port) && { iceServers: [] }), ...(!direct && { iceTransportPolicy: 'relay' }) });
      window.calls.push(this);
      window.calling?.();
    }
    // Two pages of Playwright's WebKit do not find each other by the .local names that it gives out, as two Safaris do.
    addIceCandidate(c) {
      const here = /apple/i.test(navigator.vendor) && c?.candidate;
      return super.addIceCandidate(here ? { ...c, candidate: c.candidate.replace(/\S+\.local/, '127.0.0.1') } : c);
    }
  };
}})(${JSON.stringify(urls)}, ${direct}, ${JSON.stringify(consent)}, ${Number(process.env.ROOM_PORT) || 0})`;
