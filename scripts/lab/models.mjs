// Compute image embeddings for every photo in data/img with one model.
// usage: node models.mjs <key>     (keys are defined in MODELS below)
// Output: emb/<key>.f32 (N x D float32, L2-normalised) and emb/<key>.ids.json
import fs from 'node:fs';
import path from 'node:path';
import {
  AutoProcessor, AutoTokenizer, RawImage, CLIPVisionModelWithProjection, CLIPTextModelWithProjection,
  CLIPModel, SiglipVisionModel, SiglipTextModel, AutoModel, env,
} from '@huggingface/transformers';

env.cacheDir = path.resolve('hf-cache');

export const MODELS = {
  'clip-b32': { id: 'Xenova/clip-vit-base-patch32', kind: 'clip', dtype: 'fp32' },
  'clip-b32-q8': { id: 'Xenova/clip-vit-base-patch32', kind: 'clip', dtype: 'q8', text: 'clip-b32' },
  'clip-b32-q4f16': { id: 'Xenova/clip-vit-base-patch32', kind: 'clip', dtype: 'q4f16', text: 'clip-b32' },
  'clip-b16': { id: 'Xenova/clip-vit-base-patch16', kind: 'clip', dtype: 'fp32' },
  'tiny-40m': { id: 'onnx-community/TinyCLIP-ViT-40M-32-Text-19M-LAION400M-ONNX', kind: 'joint', dtype: 'fp32' },
  'tiny-40m-q8': { id: 'onnx-community/TinyCLIP-ViT-40M-32-Text-19M-LAION400M-ONNX', kind: 'joint', dtype: 'q8' },
  'tiny-8m': { id: 'BitesBytesLab/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX', kind: 'joint', dtype: 'fp32' },
  'tiny-61m': { id: 'BitesBytesLab/TinyCLIP-ViT-61M-32-Text-29M-LAION400M-ONNX', kind: 'joint', dtype: 'fp32' },
  'siglip-b16': { id: 'Xenova/siglip-base-patch16-224', kind: 'siglip', dtype: 'fp32' },
  // the app's own model and preprocessing (fingerprints made by fingerprint.mjs); texts come from the full-precision text tower
  ship: { id: 'Xenova/clip-vit-base-patch32', kind: 'clip', dtype: 'q8', text: 'clip-b32' },
};

const norm = (v) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return v.map((x) => x / s); };

export async function load(key) {
  const m = MODELS[key];
  if (!m) throw new Error('unknown model ' + key);
  const processor = await AutoProcessor.from_pretrained(m.id);
  const tokenizer = await AutoTokenizer.from_pretrained(m.id);
  if (m.kind === 'clip') {
    const vision = await CLIPVisionModelWithProjection.from_pretrained(m.id, { dtype: m.dtype });
    let textModel = null;
    return {
      m,
      async images(imgs) {
        const inputs = await processor(imgs);
        const out = await vision(inputs);
        return out.image_embeds.tolist().map(norm);
      },
      async texts(list) {
        textModel ??= await CLIPTextModelWithProjection.from_pretrained(m.id, { dtype: 'fp32' });
        const t = tokenizer(list, { padding: 'max_length', truncation: true });
        const out = await textModel(t);
        return out.text_embeds.tolist().map(norm);
      },
    };
  }
  if (m.kind === 'siglip') {
    const vision = await SiglipVisionModel.from_pretrained(m.id, { dtype: m.dtype });
    let textModel = null;
    return {
      m,
      async images(imgs) {
        const inputs = await processor(imgs);
        const out = await vision(inputs);
        return out.pooler_output.tolist().map(norm);
      },
      async texts(list) {
        textModel ??= await SiglipTextModel.from_pretrained(m.id, { dtype: 'fp32' });
        const t = tokenizer(list, { padding: 'max_length', truncation: true });
        const out = await textModel(t);
        return out.pooler_output.tolist().map(norm);
      },
    };
  }
  // joint model: one graph gives both embeddings
  const model = await CLIPModel.from_pretrained(m.id, { dtype: m.dtype });
  const blank = new RawImage(new Uint8ClampedArray(224 * 224 * 3).fill(127), 224, 224, 3);
  return {
    m,
    async images(imgs) {
      const out = [];
      const t = tokenizer(imgs.map(() => 'a dog'), { padding: 'max_length', truncation: true, max_length: 77 });
      const inputs = await processor(imgs);
      const r = await model({ ...t, ...inputs });
      for (const v of r.image_embeds.tolist()) out.push(norm(v));
      return out;
    },
    async texts(list) {
      const out = [];
      for (let i = 0; i < list.length; i += 8) {
        const chunk = list.slice(i, i + 8);
        const t = tokenizer(chunk, { padding: 'max_length', truncation: true, max_length: 77 });
        const inputs = await processor(chunk.map(() => blank));
        const r = await model({ ...t, ...inputs });
        for (const v of r.text_embeds.tolist()) out.push(norm(v));
      }
      return out;
    },
  };
}

if (process.argv[1] && process.argv[1].endsWith('models.mjs')) {
  const key = process.argv[2];
  const limit = Number(process.argv[3] || 0);
  const net = await load(key);
  fs.mkdirSync('emb', { recursive: true });
  let ids = fs.readdirSync('data/img').filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)).sort();
  if (limit) ids = ids.slice(0, limit);
  if (process.env.IDS) { const keep = new Set(JSON.parse(fs.readFileSync(process.env.IDS, 'utf8'))); ids = ids.filter((id) => keep.has(id)); }
  const rows = [];
  const okIds = [];
  const t0 = Date.now();
  const B = 16;
  for (let i = 0; i < ids.length; i += B) {
    const chunk = ids.slice(i, i + B);
    const imgs = [];
    const good = [];
    for (const id of chunk) {
      try { imgs.push((await RawImage.read(path.join('data/img', id + '.jpg'))).rgb()); good.push(id); } catch { /* unreadable */ }
    }
    if (!imgs.length) continue;
    const vecs = await net.images(imgs);
    vecs.forEach((v, k) => { rows.push(v); okIds.push(good[k]); });
    if ((i / B) % 20 === 0) console.log(`${okIds.length}/${ids.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const D = rows[0].length;
  const buf = new Float32Array(rows.length * D);
  rows.forEach((v, r) => buf.set(v, r * D));
  fs.writeFileSync(`emb/${key}.f32`, Buffer.from(buf.buffer));
  fs.writeFileSync(`emb/${key}.ids.json`, JSON.stringify({ dim: D, ids: okIds }));
  console.log(`done ${key}: ${rows.length} x ${D} in ${((Date.now() - t0) / 1000).toFixed(0)}s  (${((Date.now() - t0) / rows.length).toFixed(0)} ms/img)`);
}
