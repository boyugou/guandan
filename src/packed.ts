// The single file holds the engine and the network as text, thirteen bits in two characters: scripts/single.mjs.

/** Does a megabyte at a time, so that the page stays alive. */
export async function unpack(name: string, onProgress?: (share: number) => void): Promise<ArrayBuffer> {
  const { textContent, dataset } = document.querySelector<HTMLElement>(`[data-file="${name}"]`)!;
  const text = textContent!;
  const out = new Uint8Array(+dataset.size!);
  const digit = (i: number) => {
    const c = text.charCodeAt(i);
    return c - 33 - +(c > 38) - +(c > 60) - +(c > 62);
  };
  for (let i = 0, at = 0, hold = 0, bits = 0; at < out.length; ) {
    for (const stop = Math.min(i + 0x100000, text.length); i < stop; i += 2) {
      hold |= (digit(i) * 91 + digit(i + 1)) << bits;
      for (bits += 13; bits >= 8; bits -= 8, hold >>>= 8) if (at < out.length) out[at++] = hold;
    }
    onProgress?.(at / out.length);
    if (at < out.length) {
      if (i >= text.length) throw new Error(`${name}: cut short`);
      await new Promise((go) => setTimeout(go));
    }
  }
  return out.buffer;
}
