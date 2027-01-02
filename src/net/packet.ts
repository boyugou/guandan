export type Bytes = Uint8Array<ArrayBuffer>;
const LARGEST = 2 ** 17;

export function packet(head: number, start: number[], rest: Uint8Array = new Uint8Array()): Bytes {
  const size: number[] = [];
  let n = start.length + rest.length;
  do {
    size.push((n & 127) | (n > 127 ? 128 : 0));
    n >>= 7;
  } while (n);
  const out = new Uint8Array(1 + size.length + start.length + rest.length);
  out.set([head, ...size, ...start]);
  out.set(rest, 1 + size.length + start.length);
  return out;
}

/** Cuts what comes, in pieces of any size, into packets. Throws if it cannot be MQTT. */
export class Cutter {
  private left: Bytes = new Uint8Array();
  *feed(more: Uint8Array): Generator<[head: number, body: Bytes]> {
    const all = new Uint8Array(this.left.length + more.length);
    all.set(this.left);
    all.set(more, this.left.length);
    let at = 0;
    for (;;) {
      let [size, unit, i] = [0, 1, at + 1];
      for (; ; i++, unit *= 128) {
        if (i >= all.length) return void (this.left = all.slice(at));
        size += (all[i] & 127) * unit;
        if (all[i] < 128) break;
        if (unit > 128 ** 2) throw new Error('not MQTT');
      }
      if (size > LARGEST) throw new Error('too long');
      if (i + 1 + size > all.length) return void (this.left = all.slice(at));
      yield [all[at], all.slice(i + 1, i + 1 + size)];
      at = i + 1 + size;
    }
  }
}
