// The single file holds all that is large as text, thirteen bits in two characters: scripts/single.mjs.

const DIGIT = Uint8Array.from({ length: 128 }, (_, c) => c - 33 - +(c > 38) - +(c > 60) - +(c > 62));

/** Apart from the function that waits, because engines do not make that one fast. */
function decode(text: string, from: number, to: number, out: Uint8Array) {
  let at = (from / 16) * 13;
  let hold = 0;
  let bits = 0;
  for (let i = from; i < to; i += 2) {
    hold |= (DIGIT[text.charCodeAt(i)] * 91 + DIGIT[text.charCodeAt(i + 1)]) << bits;
    for (bits += 13; bits >= 8; bits -= 8, hold >>>= 8) if (at < out.length) out[at++] = hold;
  }
}

/** Does a megabyte at a time, so that the page stays alive. */
export async function unpack(name: string, onProgress?: (share: number) => void): Promise<ArrayBuffer> {
  const { textContent, dataset } = document.querySelector<HTMLElement>(`[data-file="${name}"]`)!;
  const text = textContent!;
  const out = new Uint8Array(+dataset.size!);
  if (text.length * 13 < out.length * 16) throw new Error(`${name}: cut short`);
  // sixteen characters are thirteen bytes, so each part begins with a byte of its own
  const step = 0x100000;
  for (let i = 0; i < text.length; i += step) {
    if (i) await new Promise((go) => setTimeout(go));
    decode(text, i, Math.min(i + step, text.length), out);
    onProgress?.(Math.min(1, (i + step) / text.length));
  }
  return out.buffer;
}

// There the address of a file is "packed:" and its name, and whoever fetches it gets it out of the page.
if (import.meta.env.MODE === 'single') {
  const outside = window.fetch;
  window.fetch = async (what, options) => {
    const url = what instanceof Request ? what.url : String(what);
    if (!url.startsWith('packed:')) return outside(what, options);
    const bytes = await unpack(url.slice(7));
    return new Response(bytes, { headers: { 'Content-Length': String(bytes.byteLength) } });
  };
}
