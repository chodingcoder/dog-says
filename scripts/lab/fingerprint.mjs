// Fingerprint every photo exactly the way the app does: the app's own preprocessing code and the app's own
// model file (the pieces in model/, put together), run with the app's own runtime: the same WebAssembly file
// the browser runs (vendor/ort/*.wasm), loaded here by onnxruntime-web's Node build. A native runtime gives
// slightly different numbers for an 8-bit model (measured: cosine 0.993), WebAssembly gives the same ones everywhere.
// usage: node fingerprint.mjs <project folder> <image folder> <output name>
//   writes emb/<name>.f32 (N x D float32, unit length) and emb/<name>.ids.json
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import * as ort from 'onnxruntime-web';

const [project, imgDir, name] = process.argv.slice(2);
const { photoToTensor, normalise, SIZE } = await import(pathToFileURL(path.join(project, 'js/preprocess.js')).href);
const { MODEL } = await import(pathToFileURL(path.join(project, 'js/model/heads.js')).href);
const model = Buffer.concat(MODEL.parts.map((p) => fs.readFileSync(path.join(project, p.file))));
const { RUNTIME } = await import(pathToFileURL(path.join(project, 'js/model/heads.js')).href);
ort.env.wasm.wasmBinary = fs.readFileSync(path.join(project, RUNTIME.wasm));
ort.env.wasm.numThreads = Number(process.env.THREADS || 1);
ort.env.logLevel = 'error';
const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });

const files = fs.readdirSync(imgDir).filter((f) => f.endsWith('.jpg') && fs.statSync(path.join(imgDir, f)).size > 2000).sort();
const ids = [];
const rows = [];
const t0 = Date.now();
// photos fingerprinted on an earlier run are kept (delete emb/<name>.* after changing the model or the preprocessing)
const known = new Map();
if (fs.existsSync(`emb/${name}.f32`)) {
  const meta = JSON.parse(fs.readFileSync(`emb/${name}.ids.json`, 'utf8'));
  const raw = fs.readFileSync(`emb/${name}.f32`);
  const old = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  meta.ids.forEach((id, r) => known.set(id, old.slice(r * meta.dim, (r + 1) * meta.dim)));
}
for (const [n, file] of files.entries()) {
  const id = file.slice(0, -4);
  if (known.has(id)) { rows.push(known.get(id)); ids.push(id); continue; }
  try {
    const { data, info } = await sharp(path.join(imgDir, file)).rotate().toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const tensor = photoToTensor(data, info.width, info.height, SIZE);
    const out = await session.run({ [MODEL.input]: new ort.Tensor('float32', tensor, [1, 3, SIZE, SIZE]) });
    rows.push(normalise(Float32Array.from(out[MODEL.output].data)));
    ids.push(file.slice(0, -4));
  } catch (error) { console.log('skip', file, String(error.message).slice(0, 80)); }
  if (n % 500 === 0) console.log(`${n}/${files.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
const D = rows[0].length;
const buf = new Float32Array(rows.length * D);
rows.forEach((v, r) => buf.set(v, r * D));
fs.mkdirSync('emb', { recursive: true });
fs.writeFileSync(`emb/${name}.f32`, Buffer.from(buf.buffer));
fs.writeFileSync(`emb/${name}.ids.json`, JSON.stringify({ dim: D, ids }));
console.log(`done ${name}: ${rows.length} x ${D} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
