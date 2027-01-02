import { statSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { parts } from './scripts/parts.mjs';
import { reportTo } from './scripts/report.mjs';
import { single } from './scripts/single.mjs';
import { veil, web } from './scripts/web.mjs';

export default defineConfig(({ mode }) => ({
  // Relative, so that the game runs in any folder of any server.
  base: './',
  define: { __NET_SIZE__: statSync(new URL('src/nets/brain.bin', import.meta.url)).size, __REPORT_TO__: JSON.stringify(reportTo()) },
  plugins: [parts(), veil(), mode === 'single' ? single() : web()],
  // The disk image in apple/build links to /Applications, which a watcher would follow.
  server: { watch: { ignored: ['**/apple/**', '**/engine/**', '**/art/**', '**/site/**', '**/dist/**', '**/.cache/**'] } },
  // scripts/budget.mjs minds the size.
  build: { target: ['safari16.4', 'chrome90', 'firefox102'], chunkSizeWarningLimit: Infinity },
  worker: { format: 'iife' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
}));
