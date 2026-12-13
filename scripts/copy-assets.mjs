// Copies the ONNX model into public/
// so Vite serves it as a static file (gitignored there). Vite bundles the ORT wasm itself.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const copies = [
  ['backend/models/road-damage.onnx', 'public/models/road-damage.onnx'],
];
for (const [from, to] of copies) {
  mkdirSync(dirname(resolve(root, to)), { recursive: true });
  copyFileSync(resolve(root, from), resolve(root, to));
}
console.log(`copied ${copies.length} runtime assets into public/`);
