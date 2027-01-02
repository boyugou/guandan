// The whole game as one HTML file that runs by double click: dist/掼蛋.html.
//
// A page opened from a disk may not fetch files or load modules from files, so everything travels inside the page: the
// program with the small pictures, and each large file, as text that src/packed.ts reads. The page is written in UTF-16,
// where a character of two bytes can hold fifteen bits. The mark at its beginning says so, whatever a server says.
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { transformWithOxc } from 'vite';

const LARGE = /\.(wasm|bin|glb|hdr|m4a)$/;
/** Places that came later. With all of them it would be too large to be sent to a friend: src/ui/place.tsx does not offer them here. Nor the smaller pictures for phones. */
const LEFT_OUT = /^(train|stove|market|desk|summit)(-env)?\.|-phone\./;
const at = (path) => new URL('../' + path, import.meta.url);
/** The name of a file without the mark of its content. Two files of one name are told apart by their folder. */
const nameOf = (file) => file.replace(/^.*\//, '').replace(/-[\w-]{8}(?=\.\w+$)/, '');

/** Fifteen bits in each character. */
export function toText(bytes) {
  const out = new Uint16Array(Math.ceil((bytes.length * 8) / 15));
  let [hold, bits, i] = [0, 0, 0];
  for (const b of bytes) {
    hold |= b << bits;
    bits += 8;
    if (bits < 15) continue;
    out[i++] = 0x3400 + (hold & 32767);
    hold >>>= 15;
    bits -= 15;
  }
  if (bits > 0) out[i] = 0x3400 + hold;
  return Buffer.from(out.buffer).toString('utf16le');
}

/** @returns {import('vite').Plugin} */
export const single = () => ({
  name: 'single',
  apply: 'build',
  enforce: 'post',
  config: () => ({
    build: {
      emptyOutDir: false,
      copyPublicDir: false,
      modulePreload: false,
      cssCodeSplit: false,
      reportCompressedSize: false,
      assetsInlineLimit: (file) => !LARGE.test(file),
      rolldownOptions: { output: { codeSplitting: false } },
    },
    experimental: { renderBuiltUrl: (file, { hostType }) => (hostType === 'js' ? { runtime: JSON.stringify('packed:' + nameOf(file)) } : undefined) },
  }),
  // Last of all: until then Vite has not finished what it writes around `import()`.
  generateBundle: {
    order: 'post',
    async handler(_, bundle) {
      let [page, script, style] = ['', '', ''];
      const data = new Map();
      for (const [id, x] of Object.entries(bundle)) {
        if (id.endsWith('.html')) page = String(x.source);
        else if (x.type === 'chunk') script += x.code;
        else if (id.endsWith('.css')) style += x.source;
        else if (!LARGE.test(id)) throw new Error(`${id} would be missing in the single file`);
        else if (LEFT_OUT.test(nameOf(id))) { /* not in this edition */ }
        else if (data.has(nameOf(id))) throw new Error(`two files with the name ${nameOf(id)}`);
        else data.set(nameOf(id), Buffer.from(x.source));
        delete bundle[id];
      }
      const packed = [['program', Buffer.from(script)], ...data].map(([name, bytes]) => {
        const small = gzipSync(bytes, { level: 9 });
        return `<script type="text/plain" data-file="${name}" data-size="${small.length}">${toText(small)}</script>\n`;
      });
      const { code } = await transformWithOxc(readFileSync(at('src/packed.ts'), 'utf8'), 'packed.ts', { target: 'es2020' });
      const icon = at('public/favicon.svg');
      const link = existsSync(icon) ? `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(readFileSync(icon, 'utf8').trim())}" />\n    ` : '';
      page = page
        .replace(/\s*<(script type="module"|link )[^>]*>(<\/script>)?/g, '')
        .replace('<style>', () => `${link}<style>`)
        .replace('</head>', () => `  <style>${style}</style>\n  </head>`)
        .replace('</body>', () => `${packed.join('')}<script type="module">${code}</script>\n</body>`);
      this.emitFile({ type: 'asset', fileName: '掼蛋.html', source: Buffer.from('\ufeff' + page, 'utf16le') });
    },
  },
});
