import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'node_modules', 'onnxruntime-web', 'dist');
const dstDir = path.join(rootDir, 'public', 'ort');

if (!fs.existsSync(srcDir)) {
  console.warn('[copy-ort] onnxruntime-web/dist not found, skipping copy.');
  process.exit(0);
}

// Bersihkan folder tujuan agar hanya menyertakan aset WASM CPU ringan (<15 MB, aman untuk Cloudflare Pages 25 MiB limit)
fs.rmSync(dstDir, { recursive: true, force: true });
fs.mkdirSync(dstDir, { recursive: true });

const requiredFiles = [
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs',
];

let copied = 0;
for (const file of requiredFiles) {
  const fullSrc = path.join(srcDir, file);
  if (fs.existsSync(fullSrc)) {
    fs.copyFileSync(fullSrc, path.join(dstDir, file));
    copied += 1;
  }
}

console.log(`[copy-ort] Copied ${copied} minimal CPU WASM asset(s) to public/ort/`);
