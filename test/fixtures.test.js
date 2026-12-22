// The whole chain on real photos, without running the vision model: the fingerprints of the nine photos in
// test/fixtures/ (made by the same model, runtime and code the app uses; scripts/browser-check.mjs checks that a
// real browser produces the same ones) go through the shipped heads and the reading engine.
// None of the nine photos was used to fit the heads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HEADS, GATES, MODEL } from '../js/model/heads.js';
import { prepare, readSignals } from '../js/signals.js';
import { read } from '../js/engine.js';
import { describe } from '../js/describe.js';

const prints = JSON.parse(fs.readFileSync(new URL('./fixtures/embeddings.json', import.meta.url), 'utf8'));
const heads = prepare(HEADS), gates = prepare(GATES);
const see = (name) => readSignals(Float32Array.from(prints[name]), heads, gates);

test('there is a fingerprint for every test photo, and a photo for every fingerprint', () => {
  const photos = fs.readdirSync(new URL('./fixtures/', import.meta.url)).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual(Object.keys(prints).sort(), photos);
  for (const v of Object.values(prints)) {
    assert.equal(v.length, MODEL.dim);
    assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-3, 'unit length');
  }
});

test('every test photo is accepted as a dog, and none is taken for a cat', () => {
  for (const name of Object.keys(prints)) {
    const { gates: g } = see(name);
    assert.equal(g.dog.pass, true, name);
    assert.equal(g.cat.pass, false, name);
  }
});

test('the signals read from each photo', () => {
  const seen = Object.fromEntries(Object.keys(prints).map((name) => [name, Object.keys(see(name).signals).sort()]));
  assert.deepEqual(seen.yawn, ['yawn'], 'a yawn; the tongue it shows is not read as panting');
  assert.deepEqual(seen.ball, ['toy']);
  assert.deepEqual(seen['belly-up'], ['belly_up', 'eyes_closed']);
  assert.deepEqual(seen.sleeping, ['chin_down', 'eyes_closed']);
  assert.deepEqual(seen.tongue, ['tongue_out']);
  assert.deepEqual(seen['head-tilt'], ['look_at_you'], 'the head tilt itself is not a signal the app can see yet');
  assert.deepEqual(seen['side-eye'], ['look_at_you']);
  // two photos where the app is not sure enough of anything, and says so
  assert.deepEqual(seen.curled, []);
  assert.deepEqual(seen['play-bow'], []);
});

test('the same yawn reads differently at the vet and on the sofa', () => {
  const { signals } = see('yawn');
  const vet = read({ signals, owner: [], context: 'vet' });
  const rest = read({ signals, owner: [], context: 'rest' });
  assert.equal(vet.state, 'uneasy');
  assert.notEqual(rest.state, 'uneasy');
  for (const lang of ['ko', 'en']) {
    const d = describe(vet, lang);
    assert.ok(d.line.length > 5 && d.evidence.length >= 1 && d.tips.length >= 1, lang);
  }
});

test('a photo with no clear signal gives an honest "not sure"', () => {
  const { signals } = see('curled');
  const reading = read({ signals, owner: [], context: 'none' });
  assert.equal(reading.state, 'unknown');
  const d = describe(reading, 'en');
  assert.equal(d.evidence.length, 0);
  assert.ok(reading.ask.length >= 1, 'it asks the owner instead');
  // an answer from the owner is enough to get a reading
  assert.notEqual(read({ signals, owner: ['tail_tucked'], context: 'none' }).state, 'unknown');
});
