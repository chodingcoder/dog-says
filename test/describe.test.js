// Words: every reading must turn into complete sentences in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../js/engine.js';
import { describe, pickLine, TEXT } from '../js/describe.js';
import { CONTEXTS, STATES, SIGNALS } from '../js/data/knowledge.js';

test('the most specific wording wins', () => {
  const t = TEXT.en;
  assert.equal(pickLine(t, 'want', 'look_at_you', 'food', 0).key, 'want@look_at_you@food');
  assert.equal(pickLine(t, 'play', 'play_bow', 'none', 0).key, 'play@play_bow');
  assert.equal(pickLine(t, 'joy', null, 'walk', 0).key, 'joy@walk');
  assert.equal(pickLine(t, 'content', 'no_such_signal', 'none', 0).key, 'content');
  assert.equal(pickLine(t, 'warn', 'guard', 'none', 0, 'side_eye').key, 'warn@guard');
  assert.equal(pickLine(t, 'no_such_state', null, 'none', 0).key, 'unknown');
});

test('the same photo keeps its wording; another seed may choose another variant', () => {
  const t = TEXT.ko;
  const a = pickLine(t, 'play', null, 'none', 7).text;
  assert.equal(pickLine(t, 'play', null, 'none', 7).text, a);
  const all = new Set([0, 1, 2, 3, 4, 5].map((seed) => pickLine(t, 'play', null, 'none', seed).text));
  assert.equal(all.size, t.lines.play.length);
});

test('a described reading has every part filled in', () => {
  const r = read({ signals: { side_eye: 0.8, toy: 0.9 }, owner: ['body_stiff'] });
  for (const lang of ['ko', 'en']) {
    const d = describe(r, lang);
    assert.ok(d.line && d.state && d.confidence && d.why);
    assert.equal(d.stateId, 'warn');
    assert.ok(d.evidence.length >= 1);
    assert.ok(d.together.length >= 1, 'the combination is explained separately');
    assert.ok(d.cautions.some((c) => c.id === 'warn' && c.text));
    assert.ok(d.tips.length >= 1);
    for (const clue of [...d.evidence, ...d.together, ...d.contrary]) {
      assert.ok(clue.part && clue.means && clue.seen.every(Boolean));
    }
    for (const q of d.ask) assert.ok(q.question);
  }
});

test('situation-specific advice is used when there is one', () => {
  const r = read({ signals: { yawn: 0.9 }, context: 'vet' });
  assert.equal(r.state, 'uneasy');
  assert.deepEqual(describe(r, 'en').tips, TEXT.en.tips['uneasy@vet']);
});

test('an unknown language falls back to English', () => {
  assert.equal(describe(read({}), 'xx').line, describe(read({}), 'en').line);
});

test('nothing is ever "undefined" or empty, for a sweep of made-up inputs', () => {
  const photoIds = Object.keys(SIGNALS).filter((id) => SIGNALS[id].from === 'photo');
  const ownerIds = Object.keys(SIGNALS).filter((id) => SIGNALS[id].from === 'owner');
  let seed = 4242;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const reached = new Set();
  for (let i = 0; i < 3000; i++) {
    const signals = {};
    for (const id of photoIds) if (rnd() < 0.1) signals[id] = rnd();
    const owner = ownerIds.filter(() => rnd() < 0.12);
    const r = read({ signals, owner, context: CONTEXTS[Math.floor(rnd() * CONTEXTS.length)] });
    reached.add(r.state);
    for (const lang of ['ko', 'en']) {
      const d = describe(r, lang);
      const text = JSON.stringify(d);
      assert.ok(!/undefined|null"|\[object/.test(text.replace(/"alt":null/g, '')), `${lang}: ${text.slice(0, 300)}`);
      const strings = [d.line, d.state, d.confidence, d.why, ...d.tips, ...d.notes, ...d.cautions.map((c) => c.text),
        ...[...d.evidence, ...d.together, ...d.contrary].flatMap((c) => [c.part, c.means, ...c.seen]), ...d.ask.map((a) => a.question)];
      if (d.alt) strings.push(d.alt.state, d.alt.line);
      for (const s of strings) assert.ok(typeof s === 'string' && s.trim().length > 0, `${lang}: empty string in ${text.slice(0, 200)}`);
    }
  }
  for (const state of STATES) assert.ok(reached.has(state), `the sweep never reached "${state}" — is it reachable at all?`);
});
