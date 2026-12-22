// Golden readings: what the engine must conclude from known situations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, hash } from '../js/engine.js';
import { CONTEXTS, STATES, SIGNALS, OWNER_GROUPS } from '../js/data/knowledge.js';

const photoIds = Object.keys(SIGNALS).filter((id) => SIGNALS[id].from === 'photo');
const ownerIds = Object.keys(SIGNALS).filter((id) => SIGNALS[id].from === 'owner');

test('a yawn means different things in different situations', () => {
  const vet = read({ signals: { yawn: 0.9 }, context: 'vet' });
  assert.equal(vet.state, 'uneasy');
  const rest = read({ signals: { yawn: 0.9, side_lying: 0.8 }, context: 'rest' });
  assert.equal(rest.state, 'sleepy');
  assert.equal(rest.confidence, 'high');
});

test('a play bow is an invitation to play', () => {
  const r = read({ signals: { play_bow: 0.9, tongue_out: 0.7 }, context: 'play' });
  assert.equal(r.state, 'play');
  assert.equal(r.confidence, 'high');
  assert.equal(r.lead, 'play_bow');
});

test('bared teeth are a warning, and say so', () => {
  const r = read({ signals: { teeth: 0.9 } });
  assert.equal(r.state, 'warn');
  assert.ok(r.cautions.includes('warn'));
});

test('side-eye over a toy is guarding, not play', () => {
  const r = read({ signals: { side_eye: 0.8, toy: 0.9 } });
  assert.equal(r.state, 'warn');
  assert.ok(r.cautions.includes('guard'));
  assert.equal(r.lead, 'guard');
  assert.ok(r.contrary.some((c) => c.signal === 'toy'), 'the toy is listed as pointing elsewhere');
});

test('staring while sitting in front of food is asking', () => {
  const r = read({ signals: { look_at_you: 0.9, sitting: 0.8 }, context: 'food' });
  assert.equal(r.state, 'want');
  assert.equal(r.confidence, 'high');
});

test('belly up: appeasement after a scolding, comfort on the sofa', () => {
  assert.equal(read({ signals: { belly_up: 0.9 }, context: 'scolded' }).state, 'appease');
  const easy = read({ signals: { belly_up: 0.9 }, owner: ['body_loose'], context: 'rest' });
  assert.equal(easy.state, 'content');
  assert.equal(easy.confidence, 'high');
});

test('ears back with a loose wagging tail at the door is a friendly greeting, not fear', () => {
  const r = read({ owner: ['ears_back', 'tail_loose'], context: 'greet' });
  assert.equal(r.state, 'greet');
  assert.equal(r.lead, 'softgreet');
});

test('ears back with a tucked tail is fear', () => {
  const r = read({ owner: ['ears_back', 'tail_tucked'], context: 'noise' });
  assert.equal(r.state, 'fear');
  assert.ok(r.cautions.includes('fear'));
});

test('lip licking while being held is discomfort, with the hug note', () => {
  const r = read({ signals: { held: 0.9, lip_lick: 0.8 } });
  assert.equal(r.state, 'uneasy');
  assert.ok(r.cautions.includes('hug'));
});

test('a growl with a stiff body is a warning whatever the photo showed', () => {
  const r = read({ signals: { tongue_out: 0.6, sitting: 0.8 }, owner: ['sound_growl', 'body_stiff'] });
  assert.equal(r.state, 'warn');
  assert.ok(r.cautions.includes('warn'));
});

test('shaking is flagged', () => {
  const r = read({ owner: ['body_shaking'], context: 'vet' });
  assert.ok(['fear', 'uneasy'].includes(r.state));
  assert.ok(r.cautions.includes('shaking'));
});

test('with nothing seen, the situation alone gives a low-confidence answer that says so', () => {
  const r = read({ context: 'walk' });
  assert.equal(r.basis, 'context');
  assert.equal(r.confidence, 'low');
  assert.equal(r.evidence.length, 0);
});

test('with nothing seen and no situation, the answer is "unknown"', () => {
  const r = read({});
  assert.equal(r.state, 'unknown');
  assert.equal(r.basis, 'none');
  assert.equal(read({ signals: { standing: 0.9 } }).state, 'unknown', 'just standing says nothing');
});

test('a photo alone, with no situation, is never called "high" confidence', () => {
  for (const id of photoIds) {
    const r = read({ signals: { [id]: 1 } });
    assert.notEqual(r.confidence, 'high', id);
  }
  const many = read({ signals: { play_bow: 1, tongue_out: 1, toy: 1, running: 1 } });
  assert.notEqual(many.confidence, 'high');
});

test('a faint signal counts for less than a clear one', () => {
  const faint = read({ signals: { yawn: 0.05 }, context: 'vet' });
  const clear = read({ signals: { yawn: 1 }, context: 'vet' });
  assert.ok(clear.scores.uneasy > faint.scores.uneasy);
});

test('unknown ids are ignored and only one answer per owner question counts', () => {
  const r = read({ signals: { nonsense: 1, yawn: 0 }, owner: ['tail_loose', 'tail_tucked', 'bogus'], context: 'made-up' });
  assert.equal(r.context, 'none');
  assert.deepEqual(r.seen, ['tail_loose']);
});

test('the same input always gives the same reading', () => {
  const input = { signals: { side_eye: 0.7, lip_lick: 0.4, sitting: 0.9 }, owner: ['ears_back'], context: 'stranger' };
  assert.deepEqual(read(input), read(JSON.parse(JSON.stringify(input))));
  assert.equal(hash('abc'), hash('abc'));
  assert.notEqual(hash('abc'), hash('abd'));
});

test('unanswered owner questions are offered, answered ones are not', () => {
  const r = read({ signals: { tongue_out: 0.8 }, owner: ['tail_loose'] });
  assert.ok(!r.ask.includes('tail'));
  assert.deepEqual([...r.ask].sort(), ['ears', 'sound', 'tension']);
  assert.deepEqual([...read({}).ask].sort(), Object.keys(OWNER_GROUPS).sort());
});

test('every reading is well formed, for a sweep of made-up inputs', () => {
  let seed = 12345;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 2000; i++) {
    const signals = {};
    for (const id of photoIds) if (rnd() < 0.12) signals[id] = rnd();
    const owner = ownerIds.filter(() => rnd() < 0.1);
    const context = CONTEXTS[Math.floor(rnd() * CONTEXTS.length)];
    const r = read({ signals, owner, context });
    assert.ok(r.state === 'unknown' || STATES.includes(r.state));
    assert.ok(r.alt === null || (STATES.includes(r.alt) && r.alt !== r.state));
    assert.ok(['high', 'medium', 'low'].includes(r.confidence));
    assert.ok(['signals', 'context', 'none'].includes(r.basis));
    if (r.state === 'unknown') assert.equal(r.basis, 'none');
    if (r.basis !== 'signals') assert.equal(r.confidence, 'low');
    for (const clue of [...r.evidence, ...r.contrary]) {
      assert.ok(SIGNALS[clue.signal]);
      assert.ok(clue.points > 0, 'clues are listed with positive weight');
      assert.ok(r.seen.includes(clue.signal));
    }
    for (const clue of r.contrary) assert.ok(STATES.includes(clue.toward) && clue.toward !== r.state);
    for (let k = 1; k < r.evidence.length; k++) assert.ok(r.evidence[k - 1].points >= r.evidence[k].points, 'strongest first');
    if (r.evidence.length) assert.ok(r.lead);
    for (const [state, n] of Object.entries(r.scores)) assert.ok(STATES.includes(state) && Number.isFinite(n));
  }
});
