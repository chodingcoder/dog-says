// From the model's picture fingerprint (512 numbers) to "which body-language signals are visible".
// Each signal has a small head: score = w . fingerprint + b. A signal counts as seen only above
// its own threshold, which was set on real photos so that it is rarely wrong (docs/ACCURACY.md).
// Pure: no DOM, no network.
import { SIGNALS } from './data/knowledge.js';

/** Of each group only the clearest one is kept: a dog cannot sit and run in the same photo. */
export const EXCLUSIVE = [
  ['sitting', 'standing', 'running', 'jumping', 'hind_legs', 'play_bow', 'sphinx', 'chin_down', 'side_lying', 'curled', 'belly_up', 'crouch', 'stretch'],
  ['yawn', 'bark', 'teeth'],
  ['look_at_you', 'look_away', 'look_up', 'eyes_closed'],
];

/** When the first is seen, the others are dropped: a yawning mouth shows the tongue, and that is not panting. */
export const MASKS = { yawn: ['tongue_out'] };

/** base64 of little-endian float32 -> Float32Array */
export function decode(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

/**
 * @param {Record<string, {w: string, b: number, thr: number, hi: number}>} table
 * @returns {{id: string, w: Float32Array, b: number, thr: number, hi: number}[]}
 */
export function prepare(table) {
  return Object.entries(table).map(([id, h]) => ({ id, w: decode(h.w), b: h.b, thr: h.thr, hi: h.hi }));
}

function score(head, e) {
  let z = head.b;
  const w = head.w;
  for (let i = 0; i < w.length; i++) z += w[i] * e[i];
  return z;
}

/** How clearly a signal shows: 0 at its threshold, 1 at the score where it is nearly never wrong. */
export function strength(z, thr, hi) {
  if (!(z >= thr)) return 0;
  const span = hi > thr ? (z - thr) / (hi - thr) : 1;
  return Math.max(0.05, Math.min(1, span));
}

/**
 * @param {Float32Array} embedding  unit-length fingerprint from the vision model
 * @param {ReturnType<typeof prepare>} heads   signal heads
 * @param {ReturnType<typeof prepare>} gates   "is this a dog at all" heads
 * @returns {{signals: Record<string, number>, scores: Record<string, number>, gates: Record<string, {score: number, pass: boolean}>}}
 */
export function readSignals(embedding, heads, gates = []) {
  /** @type {Record<string, number>} */
  const scores = {};
  /** @type {Record<string, number>} */
  const signals = {};
  for (const head of heads) {
    if (!SIGNALS[head.id] || SIGNALS[head.id].from !== 'photo') continue;
    const z = score(head, embedding);
    scores[head.id] = z;
    const s = strength(z, head.thr, head.hi);
    if (s > 0) signals[head.id] = s;
  }
  for (const group of EXCLUSIVE) {
    const present = group.filter((id) => signals[id] > 0);
    if (present.length < 2) continue;
    const byId = Object.fromEntries(heads.map((h) => [h.id, h]));
    // compare how far each one is above its own threshold, not the raw scores
    present.sort((a, b) => (scores[b] - byId[b].thr) / (byId[b].hi - byId[b].thr || 1) - (scores[a] - byId[a].thr) / (byId[a].hi - byId[a].thr || 1));
    for (const id of present.slice(1)) delete signals[id];
  }
  for (const [id, hidden] of Object.entries(MASKS)) if (signals[id] > 0) for (const other of hidden) delete signals[other];
  /** @type {Record<string, {score: number, pass: boolean}>} */
  const gateOut = {};
  for (const gate of gates) {
    const z = score(gate, embedding);
    gateOut[gate.id] = { score: z, pass: z >= gate.thr };
  }
  return { signals, scores, gates: gateOut };
}
