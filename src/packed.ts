// The first program of the single file. It holds everything else as text, which scripts/single.mjs makes: packed with
// gzip, then fifteen bits in each character from U+3400 on, of which none means anything in HTML.
declare global {
  /** A file out of the page. */
  var unpack: (name: string, onProgress?: (share: number) => void) => Promise<ArrayBuffer>;
}

/** Apart from the function that waits, because engines do not make that one fast. */
function decode(text: string, from: number, to: number, out: Uint8Array) {
  let at = (from / 8) * 15;
  let hold = 0;
  let bits = 0;
  for (let i = from; i < to; i++) {
    hold |= (text.charCodeAt(i) - 0x3400) << bits;
    for (bits += 15; bits >= 8; bits -= 8, hold >>>= 8) if (at < out.length) out[at++] = hold;
  }
}

/** Does a megabyte at a time, so that the page stays alive. */
globalThis.unpack = async (name, onProgress) => {
  const { textContent, dataset } = document.querySelector<HTMLElement>(`[data-file="${name}"]`)!;
  const text = textContent!;
  const packed = new Uint8Array(+dataset.size!);
  if (text.length * 15 < packed.length * 8) throw new Error(`${name}: cut short`);
  // eight characters are fifteen bytes, so each part begins with a byte of its own
  const step = 0x80000;
  for (let i = 0; i < text.length; i += step) {
    if (i) await new Promise((go) => setTimeout(go));
    decode(text, i, Math.min(i + step, text.length), packed);
    onProgress?.(Math.min(1, (i + step) / text.length));
  }
  return new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
};

// The address of a file is "packed:" and its name, and whoever fetches it gets it out of the page.
const outside = window.fetch;
window.fetch = async (what, options) => {
  const url = what instanceof Request ? what.url : String(what);
  if (!url.startsWith('packed:')) return outside(what, options);
  const bytes = await unpack(url.slice(7));
  return new Response(bytes, { headers: { 'Content-Length': String(bytes.byteLength) } });
};

void unpack('program').then((bytes) => {
  document.querySelector('[data-file="program"]')?.remove();
  const program = document.createElement('script');
  program.type = 'module';
  program.textContent = new TextDecoder().decode(bytes);
  document.body.append(program);
});
export {};
