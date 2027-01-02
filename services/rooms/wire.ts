// A narrower version of the wire format in src/net/mqtt.ts. Each socket belongs to exactly
// one room. No wildcard, retained message, persistent session or arbitrary subscription.
import { packet, type Bytes } from '../../src/net/packet';

function requireFrame(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid room frame');
}

const utf8 = new TextDecoder('utf-8', { fatal: true });
const bytes = new TextEncoder();
const address = /^[0-9a-f]{16}$/;
const longest = 65_536;
const publish = (topic: string, data: Bytes) => packet(0x30, [0, topic.length, ...bytes.encode(topic)], data);
const padded = (n: number) => n >= 540 && n <= longest && n % 512 === 28;

export function ticket(header: string | null) {
  return /^guandan\.v1\.([0-9a-f]{32})$/.exec(header ?? '')?.[1];
}

/** Lives only as long as this socket, including when the runtime puts a quiet room to sleep. */
export function connection(room: string) {
  return { room, host: false, listening: false, guest: '', will: null as Bytes | null, since: 0, frames: 0, bytes: 0 };
}
type Client = ReturnType<typeof connection>;

export function listens(to: Client, tag: string) {
  return to.listening && (to.host ? tag === 'h' : tag === 'a' || (!!to.guest && tag === to.guest));
}

export function disconnect(c: Client, forward: (to: string, message: Bytes) => void) {
  const will = c.will;
  c.will = null;
  c.listening = false;
  if (will) forward(c.host ? 'a' : 'h', will);
}

/** Each client send is exactly one MQTT packet. Only the server supplies the room prefix. */
export function receive(c: Client, data: ArrayBuffer, now: number, reply: (packet: Bytes) => void, forward: (to: string, message: Bytes) => void) {
  requireFrame(data instanceof ArrayBuffer && data.byteLength <= longest + 64);
  const b = new Uint8Array(data);
  if (now - c.since >= 5000) Object.assign(c, { since: now, frames: 0, bytes: 0 });
  const weight = c.host ? 8 : 1;
  requireFrame(++c.frames <= 320 * weight && (c.bytes += b.length) <= 1024 * 1024 * weight);

  let at = 1;
  let size = 0;
  for (let factor = 1; ; factor *= 128) {
    requireFrame(at < b.length && factor <= 16384);
    const x = b[at++];
    size += (x & 127) * factor;
    if (x < 128) break;
  }
  requireFrame(at + size === b.length);
  const take = (n: number) => {
    requireFrame(n >= 0 && at + n <= b.length);
    at += n;
    return b.subarray(at - n, at);
  };
  const field = () => {
    const length = take(2);
    return take(length[0] * 256 + length[1]);
  };
  const topic = () => {
    const path = utf8.decode(field());
    requireFrame(path.startsWith(c.room + '/'));
    const tag = path.slice(c.room.length + 1);
    requireFrame(tag === 'a' || tag === 'h' || address.test(tag));
    return tag;
  };
  const exact = () => requireFrame(at === b.length);
  if (b[0] === 0x10) {
    requireFrame(!c.will && utf8.decode(field()) === 'MQTT');
    const hello = take(4);
    requireFrame(hello[0] === 4 && hello[1] === 6 && hello[2] === 0 && hello[3] === 20);
    requireFrame(/^[a-z0-9]{10}$/.test(utf8.decode(field())));
    const to = topic();
    const body = field();
    exact();
    requireFrame(to === 'a' ? body.length === 540 : to === 'h' && body.length === 549 && body[0] === 1);
    c.host = to === 'a';
    c.will = publish(c.room + '/' + to, body);
    reply(packet(0x20, [0, 0]));
    return;
  }
  requireFrame(c.will);
  if (b[0] === 0x82) {
    const id = take(2);
    const grants = [];
    do {
      const tag = topic();
      requireFrame(take(1)[0] === 0 && grants.length < 2);
      if (tag === (c.host ? 'h' : 'a')) c.listening = true;
      else {
        requireFrame(c.listening && !c.host && address.test(tag));
        c.guest = tag;
      }
      grants.push(0);
    } while (at < b.length);
    reply(packet(0x90, [...id, ...grants]));
    return;
  }
  if (b[0] === 0xa2) {
    const id = take(2);
    requireFrame(!c.host && topic() === c.guest);
    exact();
    c.guest = '';
    reply(packet(0xb0, [...id]));
    return;
  }
  if (b[0] === 0xc0) {
    exact();
    reply(packet(0xd0, []));
    return;
  }
  if (b[0] === 0xe0) {
    exact();
    c.will = null;
    c.listening = false;
    return;
  }
  requireFrame(b[0] === 0x30 && c.listening);
  const to = topic();
  const body = take(b.length - at);
  if (to === 'a') {
    requireFrame(c.host && body.length === 540);
  } else {
    requireFrame(body.length <= longest && padded(body.length - 9));
    const guest = Array.from(body.subarray(1, 9), (x) => x.toString(16).padStart(2, '0')).join('');
    requireFrame(c.host ? to === guest && (body[0] === 2 || body[0] === 3)
      : to === 'h' && guest === c.guest && (body[0] === 1 || body[0] === 3));
  }
  forward(to, b);
}
