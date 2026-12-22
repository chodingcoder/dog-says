// For each signal: compare zero-shot (text prompts only) with a small trained head (logistic regression on
// image embeddings, started from the text direction), using 5-fold out-of-fold scores.
// usage: node probe.mjs <modelKey> [--save]        --save writes heads/<modelKey>.json (trained on all data)
import fs from 'node:fs';
import { load } from './models.mjs';

const key = process.argv[2];
const SAVE = process.argv.includes('--save');
const defs = JSON.parse(fs.readFileSync('signals.lab.json', 'utf8'));
const index = JSON.parse(fs.readFileSync('data/index.json', 'utf8'));
const { dim: D, ids } = JSON.parse(fs.readFileSync(`emb/${key}.ids.json`, 'utf8'));
const raw = fs.readFileSync(`emb/${key}.f32`);
const E = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
const N = ids.length;

const textKey = (await import('./models.mjs')).MODELS[key].text || key;
const cacheFile = `emb/text.${textKey}.json`;
const textCache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
let net = null;
async function texts(list) {
  const missing = list.filter((t) => !textCache[t]);
  if (missing.length) {
    net ??= await load(textKey);
    const vecs = await net.texts(missing);
    missing.forEach((t, i) => { textCache[t] = vecs[i].map((x) => Math.round(x * 1e5) / 1e5); });
    fs.writeFileSync(cacheFile, JSON.stringify(textCache));
  }
  return list.map((t) => textCache[t]);
}

function auc(scores, labels) {
  const idx = scores.map((_, i) => i).sort((a, b) => scores[a] - scores[b]);
  let rankSum = 0, pos = 0;
  for (let r = 0; r < idx.length; r++) if (labels[idx[r]]) { rankSum += r + 1; pos++; }
  const neg = labels.length - pos;
  return pos && neg ? (rankSum - (pos * (pos + 1)) / 2) / (pos * neg) : NaN;
}
/** recall reachable while keeping precision >= p (labels are weak, so this is a lower bound) */
function recallAtPrecision(scores, labels, p) {
  const idx = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
  const total = labels.filter(Boolean).length;
  let tp = 0, best = 0, thr = Infinity;
  for (let k = 0; k < idx.length; k++) {
    if (labels[idx[k]]) tp++;
    if (k >= 4 && tp / (k + 1) >= p && tp / total > best) { best = tp / total; thr = scores[idx[k]]; }
  }
  return { recall: best, thr };
}

/** Logistic regression: z = w.x + b. Starts at w0 and is pulled back to it (lambda). Adam, full batch. */
function train(rows, y, w0, lambda, steps = 300) {
  const n = rows.length;
  const w = Float32Array.from(w0);
  let b = 0;
  const nPos = y.reduce((a, v) => a + v, 0);
  const wPos = n / (2 * Math.max(1, nPos)), wNeg = n / (2 * Math.max(1, n - nPos));
  const m = new Float32Array(D), v = new Float32Array(D);
  let mb = 0, vb = 0;
  const lr = 0.5, b1 = 0.9, b2 = 0.999;
  // start b at the value that balances the classes for w0
  for (let t = 1; t <= steps; t++) {
    const g = new Float32Array(D);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      const o = rows[i] * D;
      let z = b;
      for (let d = 0; d < D; d++) z += w[d] * E[o + d];
      const p = 1 / (1 + Math.exp(-z));
      const err = (p - y[i]) * (y[i] ? wPos : wNeg) / n;
      gb += err;
      for (let d = 0; d < D; d++) g[d] += err * E[o + d];
    }
    for (let d = 0; d < D; d++) {
      const gd = g[d] + lambda * (w[d] - w0[d]);
      m[d] = b1 * m[d] + (1 - b1) * gd;
      v[d] = b2 * v[d] + (1 - b2) * gd * gd;
      w[d] -= lr * (m[d] / (1 - b1 ** t)) / (Math.sqrt(v[d] / (1 - b2 ** t)) + 1e-8);
    }
    mb = b1 * mb + (1 - b1) * gb;
    vb = b2 * vb + (1 - b2) * gb * gb;
    b -= lr * (mb / (1 - b1 ** t)) / (Math.sqrt(vb / (1 - b2 ** t)) + 1e-8);
  }
  return { w, b };
}
const score = (w, b, row) => { let z = b; const o = row * D; for (let d = 0; d < D; d++) z += w[d] * E[o + d]; return z; };

const catsOf = ids.map((id) => index[id].cats);
const report = {};
const heads = {};
const LAMBDA = Number(process.env.LAMBDA || 0.002);
const SCALE = Number(process.env.SCALE || 30);
for (const [sig, def] of Object.entries(defs)) {
  const P = await texts(def.pos), Ng = await texts(def.neg);
  const dir = new Float32Array(D);
  for (const vv of P) for (let d = 0; d < D; d++) dir[d] += vv[d] / P.length;
  for (const vv of Ng) for (let d = 0; d < D; d++) dir[d] -= vv[d] / Ng.length;
  const w0 = dir.map((x) => x * SCALE);

  const rows = [], y = [];
  for (let i = 0; i < N; i++) {
    const pos = def.cats.some((c) => catsOf[i].includes(c));
    if (!pos && (def.ignore || []).some((c) => catsOf[i].includes(c))) continue;
    rows.push(i); y.push(pos ? 1 : 0);
  }
  const nPos = y.reduce((a, v) => a + v, 0);
  const zs = rows.map((r) => score(w0, 0, r));
  // 5-fold out-of-fold
  const fold = rows.map((_, i) => 0);
  let cp = 0, cn = 0;
  rows.forEach((_, i) => { fold[i] = y[i] ? cp++ % 5 : cn++ % 5; });
  const oof = new Array(rows.length).fill(0);
  if (nPos >= 10) {
    for (let f = 0; f < 5; f++) {
      const tr = rows.filter((_, i) => fold[i] !== f), ty = y.filter((_, i) => fold[i] !== f);
      const { w, b } = train(tr, ty, w0, LAMBDA);
      rows.forEach((r, i) => { if (fold[i] === f) oof[i] = score(w, b, r); });
    }
  }
  const a0 = auc(zs, y), a1 = nPos >= 10 ? auc(oof, y) : NaN;
  const r0 = recallAtPrecision(zs, y, 0.8), r1 = nPos >= 10 ? recallAtPrecision(oof, y, 0.8) : { recall: NaN };
  report[sig] = { pos: nPos, n: rows.length, zsAuc: a0, headAuc: a1, zsR80: r0.recall, headR80: r1.recall };
  console.log(`${sig.padEnd(12)} pos ${String(nPos).padStart(4)}/${String(rows.length).padStart(4)}  zero-shot AUC ${a0.toFixed(3)} R@P80 ${r0.recall.toFixed(2)}   head AUC ${a1.toFixed(3)} R@P80 ${r1.recall.toFixed(2)}`);
  if (SAVE) {
    const { w, b } = nPos >= 10 ? train(rows, y, w0, LAMBDA) : { w: w0, b: 0 };
    heads[sig] = { w: Array.from(w, (x) => Math.round(x * 1e4) / 1e4), b: Math.round(b * 1e4) / 1e4, trained: nPos >= 10, pos: nPos };
    fs.mkdirSync('oof', { recursive: true });
    fs.writeFileSync(`oof/${key}.${sig}.json`, JSON.stringify({ ids: rows.map((r) => ids[r]), y, oof: nPos >= 10 ? oof : zs, zs }));
  }
}
const mean = (k) => { const v = Object.values(report).map((r) => r[k]).filter((x) => !Number.isNaN(x)); return v.reduce((a, b) => a + b, 0) / v.length; };
console.log(`MEAN  zero-shot AUC ${mean('zsAuc').toFixed(3)} R@P80 ${mean('zsR80').toFixed(2)}   head AUC ${mean('headAuc').toFixed(3)} R@P80 ${mean('headR80').toFixed(2)}   (${key}, lambda ${LAMBDA}, scale ${SCALE})`);
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync(`reports/${key}.json`, JSON.stringify(report, null, 1));
if (SAVE) { fs.mkdirSync('heads', { recursive: true }); fs.writeFileSync(`heads/${key}.json`, JSON.stringify({ model: key, dim: D, heads })); }
