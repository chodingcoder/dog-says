// Turn the trained heads into what the app ships: js/model/heads.js (weights + thresholds) and
// docs/accuracy.json (the measured numbers behind every threshold).
// usage: node build-heads.mjs <modelKey> <project folder>
// A signal is shipped only if it can be right most of the time: see RULES below.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [key, project] = process.argv.slice(2);
const trained = JSON.parse(fs.readFileSync(`out/${key}.heads.json`, 'utf8'));
const oof = JSON.parse(fs.readFileSync(`out/${key}.oof.json`, 'utf8'));
const info = JSON.parse(fs.readFileSync('model-info.json', 'utf8'));
const config = fs.existsSync('ship.json') ? JSON.parse(fs.readFileSync('ship.json', 'utf8')) : {};

const RULES = {
  minPrecision: 0.8,   // of the photos a signal fires on (photos the head never saw), at least this share must carry the label
  minFired: 6,         // ...measured on at least this many photos
  minRecall: 0.2,      // and it must still catch at least this share of the labelled photos
  minAuc: 0.85,
  ...(config.rules || {}),
};

/** Lowest threshold at which precision stays >= target. */
function pick(scores, y, target, minFired) {
  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
  const total = y.reduce((a, v) => a + v, 0);
  let tp = 0;
  let best = null;
  for (let k = 0; k < order.length; k++) {
    if (y[order[k]]) tp++;
    const fired = k + 1;
    if (k + 1 < order.length && scores[order[k + 1]] === scores[order[k]]) continue; // do not cut inside a tie
    if (fired >= minFired && tp / fired >= target) best = { thr: scores[order[k]], fired, hits: tp, precision: tp / fired, recall: tp / total };
  }
  return best;
}
const quantile = (values, q) => { const s = [...values].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;

const heads = {};
const gates = {};
const report = { model: key, heldOut: trained.heldOut, photos: trained.photos, nonDogPhotos: trained.nonDogs, rules: RULES, shipped: {}, notShipped: {}, gates: {} };

for (const [sig, head] of Object.entries(trained.signals)) {
  const o = oof[sig];
  const over = (config.signals && config.signals[sig]) || {};
  const stats = { positives: head.positives, compared: head.compared, auc: head.auc, zeroShotAuc: head.zeroShotAuc, trained: head.trained };
  if (over.skip) { report.notShipped[sig] = { ...stats, reason: over.skip }; continue; }
  const target = over.minPrecision || RULES.minPrecision;
  let cut = pick(o.oof, o.y, target, RULES.minFired);
  if (over.top) {
    // "the N highest-scoring photos": the set that was looked at by eye
    const sorted = [...o.oof].sort((x, y) => y - x);
    over.threshold = sorted[over.top - 1];
    if (fs.existsSync(`top-${sig}.json`)) {
      const seen = new Set(JSON.parse(fs.readFileSync(`top-${sig}.json`, 'utf8')).slice(0, over.top).map((x) => x.id));
      const now = o.ids.filter((id, i) => o.oof[i] >= over.threshold);
      console.log(`  (${sig}: ${now.filter((id) => seen.has(id)).length} of the ${now.length} photos above the threshold are ones that were looked at)`);
    }
  }
  if (over.threshold != null) {
    // a threshold set after looking at the photos themselves, because the category labels miss many true cases
    const total = o.y.reduce((a, v) => a + v, 0);
    const fired = o.oof.filter((z) => z >= over.threshold).length;
    const hits = o.oof.filter((z, i) => z >= over.threshold && o.y[i]).length;
    cut = { thr: over.threshold, fired, hits, precision: hits / fired, recall: hits / total };
    const above = o.oof.filter((z, i) => o.y[i] && z >= cut.thr);
    let hi = quantile(above, 0.75);
    if (!(hi > cut.thr + 0.4)) hi = cut.thr + 0.4;
    heads[sig] = { w: head.w, b: head.b, thr: round(cut.thr), hi: round(hi) };
    report.shipped[sig] = { ...stats, threshold: round(cut.thr), sure: round(hi), fired, hits, precision: round(cut.precision), recall: round(cut.recall), reviewed: over.reviewed };
    continue;
  }
  if (!head.trained) { report.notShipped[sig] = { ...stats, reason: 'too few labelled photos to train and measure a head' }; continue; }
  if (head.auc < RULES.minAuc) { report.notShipped[sig] = { ...stats, reason: `ranks labelled photos above others only ${Math.round(head.auc * 100)}% of the time` }; continue; }
  if (!cut || cut.recall < RULES.minRecall) {
    report.notShipped[sig] = { ...stats, reason: `cannot reach ${Math.round(target * 100)}% precision while still catching ${Math.round(RULES.minRecall * 100)}% of the labelled photos`, bestRecall: cut ? round(cut.recall) : 0 };
    continue;
  }
  const above = o.oof.filter((s, i) => o.y[i] && s >= cut.thr);
  let hi = quantile(above, 0.75);
  if (!(hi > cut.thr + 0.4)) hi = cut.thr + 0.4;
  heads[sig] = { w: head.w, b: head.b, thr: round(cut.thr), hi: round(hi) };
  report.shipped[sig] = { ...stats, targetPrecision: target, threshold: round(cut.thr), sure: round(hi), fired: cut.fired, hits: cut.hits, precision: round(cut.precision), recall: round(cut.recall) };
}

// gates: let nearly every dog photo through, and report how many non-dog photos are stopped
for (const [name, gate] of Object.entries(trained.gates || {})) {
  const o = oof['gate:' + name];
  const pos = o.oof.filter((_, i) => o.y[i]);
  const neg = o.oof.filter((_, i) => !o.y[i]);
  let thr, passRate, stopRate;
  if (name === 'dog') {
    thr = quantile(pos, 0.015); // 98.5% of dog photos pass
    passRate = pos.filter((s) => s >= thr).length / pos.length;
    stopRate = neg.filter((s) => s < thr).length / neg.length;
  } else {
    const cut = pick(o.oof, o.y, 0.9, 6) || { thr: quantile(pos, 0.5) };
    thr = cut.thr;
    passRate = pos.filter((s) => s >= thr).length / pos.length;
    stopRate = neg.filter((s) => s < thr).length / neg.length;
  }
  gates[name] = { w: gate.w, b: gate.b, thr: round(thr), hi: round(thr + 1) };
  report.gates[name] = { positives: gate.positives, compared: gate.compared, auc: gate.auc, threshold: round(thr), positivesPassed: round(passRate), othersStopped: round(stopRate) };
}

// the app turns a photo away when the dog gate fails OR the cat gate fires
if (gates.dog && gates.cat) {
  const d = oof['gate:dog'], c = oof['gate:cat'];
  const neg = JSON.parse(fs.readFileSync('neg/index.json', 'utf8'));
  const groups = {};
  let dogs = 0, dogsPassed = 0;
  d.ids.forEach((id, i) => {
    const passed = d.oof[i] >= gates.dog.thr && c.oof[i] < gates.cat.thr;
    if (d.y[i]) { dogs++; if (passed) dogsPassed++; return; }
    const g = (neg[id] && neg[id].group) || 'other';
    groups[g] ??= { photos: 0, turnedAway: 0 };
    groups[g].photos++;
    if (!passed) groups[g].turnedAway++;
  });
  const others = Object.values(groups).reduce((a, g) => a + g.photos, 0), stopped = Object.values(groups).reduce((a, g) => a + g.turnedAway, 0);
  report.gates.together = { dogPhotos: dogs, dogPhotosAccepted: dogsPassed, otherPhotos: others, otherPhotosTurnedAway: stopped, byGroup: groups };
}

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(path.join(project, file))).digest('hex');
const RUNTIME = {
  name: 'onnxruntime-web', version: '1.31.1',
  script: 'vendor/ort/ort.wasm.bundle.min.mjs', scriptSha256: sha('vendor/ort/ort.wasm.bundle.min.mjs'),
  wasm: 'vendor/ort/ort-wasm-simd-threaded.wasm', wasmBytes: fs.statSync(path.join(project, 'vendor/ort/ort-wasm-simd-threaded.wasm')).size, wasmSha256: sha('vendor/ort/ort-wasm-simd-threaded.wasm'),
};
const MODEL = {
  name: 'CLIP ViT-B/32 image encoder, 8-bit (Xenova/clip-vit-base-patch32, vision_model_quantized.onnx)',
  version: info.sha256.slice(0, 12),
  dim: trained.dim, size: 224, input: 'pixel_values', output: 'image_embeds',
  bytes: info.bytes, sha256: info.sha256,
  parts: info.parts.map((p) => ({ file: 'model/' + p.file, bytes: p.bytes })),
};
const js = `// Generated by scripts/lab/build-heads.mjs — do not edit by hand.
// MODEL and RUNTIME describe the exact files in model/ and vendor/ort/ (checked by test/build.test.js).
// HEADS: one small linear head per signal, on top of the model's 512-number picture fingerprint.
//   w = base64 of 512 little-endian float32; a signal is "seen" when w.fingerprint + b >= thr,
//   and counts as fully clear at hi. Thresholds come from photos the head had not seen (docs/ACCURACY.md).
export const MODEL = ${JSON.stringify(MODEL, null, 2)};

export const RUNTIME = ${JSON.stringify(RUNTIME, null, 2)};

export const HEADS = {
${Object.entries(heads).map(([id, h]) => `  ${id}: { b: ${h.b}, thr: ${h.thr}, hi: ${h.hi}, w: '${h.w}' },`).join('\n')}
};

export const GATES = {
${Object.entries(gates).map(([id, h]) => `  ${id}: { b: ${h.b}, thr: ${h.thr}, hi: ${h.hi}, w: '${h.w}' },`).join('\n')}
};
`;
fs.mkdirSync(path.join(project, 'js/model'), { recursive: true });
fs.writeFileSync(path.join(project, 'js/model/heads.js'), js);
fs.mkdirSync(path.join(project, 'docs'), { recursive: true });
fs.writeFileSync(path.join(project, 'docs/accuracy.json'), JSON.stringify(report, null, 1) + '\n');

console.log(`shipped ${Object.keys(heads).length} signals, ${Object.keys(gates).length} gates  (heads.js ${Math.round(js.length / 1024)} KB)`);
for (const [sig, s] of Object.entries(report.shipped)) console.log(`  + ${sig.padEnd(12)} auc ${s.auc.toFixed(3)}  precision ${s.precision.toFixed(2)} (${s.hits}/${s.fired})  recall ${s.recall.toFixed(2)}  thr ${s.threshold}`);
for (const [sig, s] of Object.entries(report.notShipped)) console.log(`  - ${sig.padEnd(12)} auc ${String(s.auc).padEnd(6)} ${s.reason}`);
for (const [g, s] of Object.entries(report.gates)) if (g !== 'together') console.log(`  gate ${g}: auc ${s.auc}, positives passed ${s.positivesPassed}, others stopped ${s.othersStopped}`);
if (report.gates.together) console.log('  together:', JSON.stringify(report.gates.together));
