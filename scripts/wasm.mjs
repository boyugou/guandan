// Builds the engine to WebAssembly: once for every browser, and once with SIMD for the thread in which the players think.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'src/engine'), { recursive: true });
for (const [name, flags] of [['rules', ''], ['brain', ' -C target-feature=+simd128']]) {
  const target = join(root, 'engine/target/wasm', name);
  const args = ['build', '--quiet', '--profile', 'wasm', '--lib', '--target', 'wasm32-unknown-unknown', '--manifest-path', join(root, 'engine/Cargo.toml'), '--target-dir', target];
  // Left alone, the linker pads the table index of every indirect call to five bytes, which older browsers refuse.
  execFileSync('cargo', args, { stdio: 'inherit', env: { ...process.env, RUSTFLAGS: `-C link-arg=--compress-relocations${flags}` } });
  const out = join(root, 'src/engine', `${name}.wasm`);
  copyFileSync(join(target, 'wasm32-unknown-unknown/wasm/guandan_engine.wasm'), out);
  console.log(`src/engine/${name}.wasm  ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
