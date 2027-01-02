import { statSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { parts } from './scripts/parts.mjs';
import { single } from './scripts/single.mjs';
import { veil, web } from './scripts/web.mjs';

export default defineConfig(({ mode }) => ({
  // Relative, so that the game runs in any folder of any server.
  base: './',
  define: { __NET_SIZE__: statSync(new URL('src/nets/brain.bin', import.meta.url)).size },
  plugins: [parts(), veil(), mode === 'single' ? single() : web()],
  // The disk image in apple/build links to /Applications, which a watcher would follow.
  server: { watch: { ignored: ['**/apple/**', '**/engine/**', '**/art/**', '**/site/**', '**/dist/**', '**/.cache/**'] } },
  // scripts/budget.mjs minds the size.
  build: {
    target: ['safari16.4', 'chrome90', 'firefox102'], chunkSizeWarningLimit: Infinity,
    // What only some eggs wear is never part of the program, however small the file.
    ...(mode !== 'single' && { assetsInlineLimit: (file: string) => (/assets\/(looks|parts)\//.test(file) ? false : undefined) }),
  },
  worker: { format: 'iife' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
}));
