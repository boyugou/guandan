import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { parts } from './scripts/parts.mjs';
import { reportTo } from './scripts/report.mjs';
import { single } from './scripts/single.mjs';
import { veil, web } from './scripts/web.mjs';

/** What the first page needs is one file, and not one for each set of parts that share something: it packs better. */
let first: Set<string> | null = null;
function fromTheBeginning(id: string, modules: { getModuleInfo(id: string): { importedIds: readonly string[] } | null }) {
  if (!first) {
    first = new Set();
    const all = [fileURLToPath(new URL('src/main.tsx', import.meta.url))];
    for (const one of all) for (const next of (first.add(one), modules.getModuleInfo(one)?.importedIds ?? [])) if (!first.has(next) && !all.includes(next)) all.push(next);
  }
  return first.has(id) ? 'game' : null;
}

export default defineConfig(({ mode }) => ({
  // Relative, so that the game runs in any folder of any server.
  base: './',
  define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')).version), __NET_SIZE__: statSync(new URL('src/nets/brain.bin', import.meta.url)).size, __REPORT_TO__: JSON.stringify(reportTo()) },
  plugins: [parts(), veil(), mode === 'single' ? single() : web()],
  // The disk image in apple/build links to /Applications, which a watcher would follow.
  server: { watch: { ignored: ['**/apple/**', '**/engine/**', '**/art/**', '**/site/**', '**/dist/**', '**/.cache/**'] } },
  // scripts/budget.mjs minds the size.
  build: {
    target: ['safari16.4', 'chrome90', 'firefox102'],
    chunkSizeWarningLimit: Infinity,
    // the single file has an answer of its own to both: scripts/single.mjs
    ...(mode !== 'single' && {
      // the small ones are fetched with the large ones beside which they are seen, and not with the program
      assetsInlineLimit: (file: string) => (/\.webp$/.test(file) ? false : undefined),
      rolldownOptions: { output: { chunkFileNames: ({ facadeModuleId: id }) => (/\/src\/lang\/[a-z]+\.ts$/.test(id ?? '') ? 'assets/lang-[name]-[hash].js' : 'assets/[name]-[hash].js'), codeSplitting: { groups: [{ name: fromTheBeginning, debugName: 'game' }] } } },
    }),
  },
  worker: { format: 'iife' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
}));
