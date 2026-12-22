// From model numbers to signals: thresholds, strength, and "only one posture at a time".
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, prepare, strength, readSignals, EXCLUSIVE } from '../js/signals.js';
import { SIGNALS } from '../js/data/knowledge.js';
import { toTensor, cropBox, shrinkSteps, normalise, SIZE, MEAN, STD } from '../js/preprocess.js';

const b64 = (values) => Buffer.from(new Float32Array(values).buffer).toString('base64');
const head = (w, b, thr, hi) => ({ w: b64(w), b, thr, hi });

test('weights survive the trip through base64', () => {
  assert.deepEqual([...decode(b64([1.5, -2, 0.25]))], [1.5, -2, 0.25]);
});

test('strength is 0 below the threshold and reaches 1 at the "sure" score', () => {
  assert.equal(strength(0.9, 1, 3), 0);
  assert.ok(strength(1, 1, 3) > 0);
  assert.equal(strength(2, 1, 3), 0.5);
  assert.equal(strength(9, 1, 3), 1);
  assert.equal(strength(NaN, 1, 3), 0);
});

test('a signal is seen only above its own threshold', () => {
  const heads = prepare({ yawn: head([1, 0], 0, 0.5, 1), toy: head([0, 1], 0, 0.5, 1) });
  const out = readSignals(new Float32Array([0.8, 0.1]), heads);
  assert.deepEqual(Object.keys(out.signals), ['yawn']);
  assert.ok(Math.abs(out.scores.toy - 0.1) < 1e-6);
});

test('of several postures only the clearest is kept', () => {
  const heads = prepare({ sitting: head([1, 0], 0, 0.2, 1), standing: head([0, 1], 0, 0.2, 1), toy: head([1, 1], 0, 0.2, 1) });
  const out = readSignals(new Float32Array([0.9, 0.5]), heads);
  assert.deepEqual(Object.keys(out.signals).sort(), ['sitting', 'toy']);
});

test('heads for unknown or owner-only signals are ignored', () => {
  const heads = prepare({ tail_tucked: head([1], 0, 0, 1), made_up: head([1], 0, 0, 1), yawn: head([1], 0, 0, 1) });
  assert.deepEqual(Object.keys(readSignals(new Float32Array([1]), heads).signals), ['yawn']);
});

test('gates report pass or fail', () => {
  const gates = prepare({ dog: head([1, 0], 0, 0.3, 1) });
  assert.equal(readSignals(new Float32Array([0.5, 0]), [], gates).gates.dog.pass, true);
  assert.equal(readSignals(new Float32Array([0.1, 0]), [], gates).gates.dog.pass, false);
});

test('exclusive groups name only photo signals', () => {
  for (const group of EXCLUSIVE) for (const id of group) assert.equal(SIGNALS[id]?.from, 'photo', id);
});

test('the centre square of a photo', () => {
  assert.deepEqual(cropBox(4000, 3000), { sx: 500, sy: 0, s: 3000 });
  assert.deepEqual(cropBox(300, 500), { sx: 0, sy: 100, s: 300 });
  assert.deepEqual(cropBox(224, 224), { sx: 0, sy: 0, s: 224 });
});

test('big photos shrink in halves and always land on the model size', () => {
  assert.deepEqual(shrinkSteps(3000), [1500, 750, 375, 224]);
  assert.deepEqual(shrinkSteps(448), [224]);
  assert.deepEqual(shrinkSteps(224), [224]);
  assert.deepEqual(shrinkSteps(100), [224]);
  for (const side of [225, 300, 447, 449, 900, 4032]) assert.equal(shrinkSteps(side).at(-1), SIZE);
});

test('pixels become normalised numbers, colour by colour', () => {
  const rgba = new Uint8ClampedArray(2 * 2 * 4);
  rgba.set([255, 0, 127, 255], 0);
  const t = toTensor(rgba, 2);
  assert.equal(t.length, 12);
  assert.ok(Math.abs(t[0] - (1 - MEAN[0]) / STD[0]) < 1e-6);
  assert.ok(Math.abs(t[4] - (0 - MEAN[1]) / STD[1]) < 1e-6);
  assert.ok(Math.abs(t[8] - (127 / 255 - MEAN[2]) / STD[2]) < 1e-6);
  assert.throws(() => toTensor(new Uint8ClampedArray(5), 2));
});

test('normalise makes length 1', () => {
  const v = normalise(new Float32Array([3, 4]));
  assert.ok(Math.abs(v[0] - 0.6) < 1e-6 && Math.abs(v[1] - 0.8) < 1e-6);
});

test('shrinking averages the area each new pixel covers', async () => {
  const { squareTo, photoToTensor } = await import('../js/preprocess.js');
  // 4 x 4 picture, red channel = 0..15 row by row -> 2 x 2: each new pixel is the mean of a 2 x 2 block
  const rgba = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) rgba.set([i * 10, 100, 200, 255], i * 4);
  const out = squareTo(rgba, 4, 4, 2);
  assert.deepEqual([...out.slice(0, 4)], [25, 45, 105, 125]);
  assert.deepEqual([...out.slice(4, 8)], [100, 100, 100, 100]);
  assert.deepEqual([...out.slice(8, 12)], [200, 200, 200, 200]);
  // 3 -> 2 uses fractional coverage: [0, 1.5) and [1.5, 3)
  const line = new Uint8ClampedArray(3 * 3 * 4);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) line.set([x * 90, 0, 0, 255], (y * 3 + x) * 4);
  const two = squareTo(line, 3, 3, 2);
  assert.ok(Math.abs(two[0] - 30) < 1e-4 && Math.abs(two[1] - 150) < 1e-4, [...two.slice(0, 2)].join());
  // same size: untouched
  assert.deepEqual([...squareTo(rgba, 4, 4, 4).slice(0, 16)], Array.from({ length: 16 }, (_, i) => i * 10));
  // a wide picture: only the centre square is used
  const wide = new Uint8ClampedArray(6 * 2 * 4);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 6; x++) wide.set([x < 2 || x > 3 ? 255 : 40, 0, 0, 255], (y * 6 + x) * 4);
  assert.deepEqual([...squareTo(wide, 6, 2, 2).slice(0, 4)], [40, 40, 40, 40]);
  // tiny pictures are enlarged smoothly and stay in range
  const up = squareTo(rgba, 4, 4, 8);
  assert.equal(up.length, 3 * 64);
  assert.ok(Math.min(...up.slice(0, 64)) >= 0 && Math.max(...up.slice(0, 64)) <= 150);
  assert.throws(() => squareTo(new Uint8ClampedArray(7), 2, 2, 2));
  // the tensor is the same picture, normalised
  const t = photoToTensor(rgba, 4, 4, 2);
  assert.ok(Math.abs(t[0] - (25 / 255 - MEAN[0]) / STD[0]) < 1e-5);
  assert.ok(Math.abs(t[4] - (100 / 255 - MEAN[1]) / STD[1]) < 1e-5);
});

test('a yawn hides the tongue it shows', async () => {
  const { MASKS } = await import('../js/signals.js');
  for (const [id, hidden] of Object.entries(MASKS)) for (const other of [id, ...hidden]) assert.equal(SIGNALS[other]?.from, 'photo', other);
  const b64 = (arr) => Buffer.from(new Float32Array(arr).buffer).toString('base64');
  const heads = prepare({ yawn: { w: b64([1, 0]), b: 0, thr: 0.5, hi: 1 }, tongue_out: { w: b64([0, 1]), b: 0, thr: 0.5, hi: 1 } });
  assert.deepEqual(Object.keys(readSignals(new Float32Array([0.9, 0.9]), heads).signals), ['yawn']);
  assert.deepEqual(Object.keys(readSignals(new Float32Array([0.1, 0.9]), heads).signals), ['tongue_out']);
});
