// Cut the model file into pieces small enough for every static host and for GitHub's web upload (25 MB).
// usage: node split-model.mjs <model.onnx> <out dir> <name>      writes <name>.part1 ... and prints the list
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const [src, outDir, name] = process.argv.slice(2);
const PART = 20 * 1024 * 1024;
const bytes = fs.readFileSync(src);
fs.mkdirSync(outDir, { recursive: true });
for (const old of fs.readdirSync(outDir)) if (old.startsWith(name + '.part')) fs.rmSync(path.join(outDir, old));
const parts = [];
for (let i = 0, n = 1; i < bytes.length; i += PART, n++) {
  const chunk = bytes.subarray(i, Math.min(bytes.length, i + PART));
  const file = `${name}.part${n}`;
  fs.writeFileSync(path.join(outDir, file), chunk);
  parts.push({ file, bytes: chunk.length });
}
console.log(JSON.stringify({ bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), parts }, null, 1));
