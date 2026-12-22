// Train one small head per signal on the image fingerprints, measure each with 5-fold cross-validation,
// and write everything the app needs.
// usage: node train.mjs <modelKey>
//   reads  emb/<key>.f32 + .ids.json (dog photos), emb/neg.<key>.f32 + .ids.json (non-dog photos, optional),
//          data/index.json, neg/index.json, signals.lab.json
//   writes out/<key>.heads.json   { signals: {id: {w, b, stats}}, gates: {...} }
//          out/<key>.oof.json     per signal: ids, labels, out-of-fold scores (for thresholds and eyeball checks)
import fs from 'node:fs';
import { load, MODELS } from './models.mjs';

const key = process.argv[2];
const LAMBDA = Number(process.env.LAMBDA || 0.002);
const SCALE = Number(process.env.SCALE || 30);
const STEPS = Number(process.env.STEPS || 300);
const defs = JSON.parse(fs.readFileSync('signals.lab.json', 'utf8'));
const index = JSON.parse(fs.readFileSync('data/index.json', 'utf8'));

function readEmb(name) {
  const meta = JSON.parse(fs.readFileSync(`emb/${name}.ids.json`, 'utf8'));
  const raw = fs.readFileSync(`emb/${name}.f32`);
  return { D: meta.dim, ids: meta.ids, E: new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4) };
}
// photos that ship with the app as samples and test photos are held out: no head ever sees them
const HOLDOUT = new Set(fs.existsSync('holdout.json') ? Object.values(JSON.parse(fs.readFileSync('holdout.json', 'utf8'))) : []);
function without(emb) {
  const keep = emb.ids.map((id, i) => i).filter((i) => !HOLDOUT.has(emb.ids[i]));
  const E = new Float32Array(keep.length * emb.D);
  keep.forEach((i, r) => E.set(emb.E.subarray(i * emb.D, (i + 1) * emb.D), r * emb.D));
  return { D: emb.D, ids: keep.map((i) => emb.ids[i]), E };
}
const dogs = without(readEmb(key));
const D = dogs.D;
const hasNeg = fs.existsSync(`emb/neg.${key}.f32`);
const negs = hasNeg ? readEmb('neg.' + key) : { D, ids: [], E: new Float32Array(0) };
const negIndex = hasNeg ? JSON.parse(fs.readFileSync('neg/index.json', 'utf8')) : {};

// one table for all rows: dogs first, then non-dogs
const N = dogs.ids.length + negs.ids.length;
const E = new Float32Array(N * D);
E.set(dogs.E, 0);
E.set(negs.E, dogs.ids.length * D);
const ids = [...dogs.ids, ...negs.ids];
const isDog = ids.map((_, i) => i < dogs.ids.length);
const catsOf = ids.map((id, i) => (isDog[i] ? index[id].cats : []));

const textKey = MODELS[key].text || key;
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
async function direction(pos, neg) {
  const P = await texts(pos), Ng = await texts(neg);
  const dir = new Float32Array(D);
  for (const v of P) for (let d = 0; d < D; d++) dir[d] += v[d] / P.length;
  for (const v of Ng) for (let d = 0; d < D; d++) dir[d] -= v[d] / Ng.length;
  return dir.map((x) => x * SCALE);
}

export function auc(scores, labels) {
  const order = scores.map((_, i) => i).sort((a, b) => scores[a] - scores[b]);
  let rankSum = 0, pos = 0;
  for (let r = 0; r < order.length; r++) if (labels[order[r]]) { rankSum += r + 1; pos++; }
  const neg = labels.length - pos;
  return pos && neg ? (rankSum - (pos * (pos + 1)) / 2) / (pos * neg) : NaN;
}

/** Logistic regression z = w.x + b, started at w0 and pulled back towards it. Adam, full batch, class-balanced. */
function train(rows, y, w0) {
  const n = rows.length;
  const w = Float32Array.from(w0);
  let b = 0;
  const nPos = y.reduce((a, v) => a + v, 0);
  const wPos = n / (2 * Math.max(1, nPos)), wNeg = n / (2 * Math.max(1, n - nPos));
  const m = new Float32Array(D), v = new Float32Array(D);
  let mb = 0, vb = 0;
  const lr = 0.5, b1 = 0.9, b2 = 0.999;
  const g = new Float32Array(D);
  for (let t = 1; t <= STEPS; t++) {
    g.fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      const o = rows[i] * D;
      let z = b;
      for (let d = 0; d < D; d++) z += w[d] * E[o + d];
      const p = 1 / (1 + Math.exp(-z));
      const err = ((p - y[i]) * (y[i] ? wPos : wNeg)) / n;
      gb += err;
      for (let d = 0; d < D; d++) g[d] += err * E[o + d];
    }
    for (let d = 0; d < D; d++) {
      const gd = g[d] + LAMBDA * (w[d] - w0[d]);
      m[d] = b1 * m[d] + (1 - b1) * gd;
      v[d] = b2 * v[d] + (1 - b2) * gd * gd;
      w[d] -= (lr * (m[d] / (1 - b1 ** t))) / (Math.sqrt(v[d] / (1 - b2 ** t)) + 1e-8);
    }
    mb = b1 * mb + (1 - b1) * gb;
    vb = b2 * vb + (1 - b2) * gb * gb;
    b -= (lr * (mb / (1 - b1 ** t))) / (Math.sqrt(vb / (1 - b2 ** t)) + 1e-8);
  }
  return { w, b };
}
const score = (w, b, row) => { let z = b; const o = row * D; for (let d = 0; d < D; d++) z += w[d] * E[o + d]; return z; };

/** 5-fold out-of-fold scores, then a final head on everything. */
function fit(rows, y, w0) {
  const fold = new Array(rows.length);
  let cp = 0, cn = 0;
  rows.forEach((_, i) => { fold[i] = y[i] ? cp++ % 5 : cn++ % 5; });
  const oof = new Array(rows.length).fill(0);
  for (let f = 0; f < 5; f++) {
    const tr = rows.filter((_, i) => fold[i] !== f), ty = y.filter((_, i) => fold[i] !== f);
    const { w, b } = train(tr, ty, w0);
    rows.forEach((r, i) => { if (fold[i] === f) oof[i] = score(w, b, r); });
  }
  return { oof, ...train(rows, y, w0) };
}

const out = { model: key, heldOut: HOLDOUT.size, dim: D, lambda: LAMBDA, scale: SCALE, photos: dogs.ids.length, nonDogs: negs.ids.length, signals: {}, gates: {} };
const oofOut = {};
const pack = (w) => Buffer.from(new Float32Array(w).buffer).toString('base64');

for (const [sig, def] of Object.entries(defs)) {
  const w0 = await direction(def.pos, def.neg);
  const rows = [], y = [];
  for (let i = 0; i < N; i++) {
    if (!isDog[i]) continue; // signals are learned on dog photos only
    const pos = def.cats.some((c) => catsOf[i].includes(c));
    if (!pos && (def.ignore || []).some((c) => catsOf[i].includes(c))) continue;
    rows.push(i); y.push(pos ? 1 : 0);
  }
  const nPos = y.reduce((a, v) => a + v, 0);
  const zs = rows.map((r) => score(w0, 0, r));
  const trained = nPos >= 12;
  const fitted = trained ? fit(rows, y, w0) : { oof: zs, w: w0, b: 0 };
  const a0 = auc(zs, y), a1 = auc(fitted.oof, y);
  out.signals[sig] = { w: pack(fitted.w), b: Math.round(fitted.b * 1e4) / 1e4, trained, positives: nPos, compared: rows.length, zeroShotAuc: +a0.toFixed(4), auc: +a1.toFixed(4) };
  oofOut[sig] = { ids: rows.map((r) => ids[r]), y, oof: fitted.oof.map((x) => Math.round(x * 1e3) / 1e3) };
  console.log(`${sig.padEnd(12)} pos ${String(nPos).padStart(4)}/${String(rows.length).padStart(4)}  zero-shot ${a0.toFixed(3)}  head ${trained ? a1.toFixed(3) : '  -  '}`);
}

if (hasNeg) {
  const GATES = {
    dog: {
      pos: ['a photo of a dog', 'a photo of a puppy', "a close-up photo of a dog's face", 'a dog with a person'],
      neg: ['a photo of a cat', 'a photo of a person', 'a photo of a wild animal', 'a photo of a room', 'a photo of food', 'a landscape photo', 'a photo of an object', 'a stuffed toy animal'],
      label: (i) => (isDog[i] ? 1 : 0),
    },
    cat: {
      pos: ['a photo of a cat', 'a photo of a kitten', "a close-up photo of a cat's face"],
      neg: ['a photo of a dog', 'a photo of a person', 'a photo of a wild animal', 'a photo of a room', 'a photo of an object'],
      label: (i) => (!isDog[i] && negIndex[ids[i]] && negIndex[ids[i]].group === 'cat' ? 1 : 0),
    },
  };
  for (const [name, def] of Object.entries(GATES)) {
    const w0 = await direction(def.pos, def.neg);
    const rows = ids.map((_, i) => i);
    const y = rows.map(def.label);
    const zs = rows.map((r) => score(w0, 0, r));
    const fitted = fit(rows, y, w0);
    out.gates[name] = { w: pack(fitted.w), b: Math.round(fitted.b * 1e4) / 1e4, positives: y.reduce((a, v) => a + v, 0), compared: rows.length, zeroShotAuc: +auc(zs, y).toFixed(4), auc: +auc(fitted.oof, y).toFixed(4) };
    oofOut['gate:' + name] = { ids: rows.map((r) => ids[r]), y, oof: fitted.oof.map((x) => Math.round(x * 1e3) / 1e3) };
    console.log(`gate ${name.padEnd(7)} pos ${String(out.gates[name].positives).padStart(4)}/${rows.length}  zero-shot ${out.gates[name].zeroShotAuc}  head ${out.gates[name].auc}`);
  }
}
const aucs = Object.values(out.signals).map((s) => s.auc);
console.log(`MEAN head AUC ${(aucs.reduce((a, b) => a + b, 0) / aucs.length).toFixed(3)}  (${key}, ${dogs.ids.length} dog photos, ${negs.ids.length} others, lambda ${LAMBDA})`);
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync(`out/${key}.heads.json`, JSON.stringify(out));
fs.writeFileSync(`out/${key}.oof.json`, JSON.stringify(oofOut));
