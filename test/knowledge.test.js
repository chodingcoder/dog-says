// The knowledge tables must be complete and agree with each other, in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTEXTS, STATES, TENSE, SIGNALS, OWNER_GROUPS, RULES, COMBOS, PRIORS, CONFIDENCE } from '../js/data/knowledge.js';
import ko from '../js/data/text.ko.js';
import en from '../js/data/text.en.js';

const TABLES = { ko, en };
const comboNames = [...new Set(COMBOS.map((c) => c[3].replace(/^combo\./, '')))];
const okContexts = (spec) => spec === '*' || (Array.isArray(spec) && spec.length > 0 && spec.every((c) => CONTEXTS.includes(c)));
const okPoints = (points) => Object.entries(points).every(([state, n]) => STATES.includes(state) && Number.isFinite(n) && n !== 0);

test('every signal has a body part and a source', () => {
  for (const [id, def] of Object.entries(SIGNALS)) {
    assert.ok(['mouth', 'eyes', 'head', 'body', 'scene', 'tail', 'ears', 'sound'].includes(def.part), `${id}: part`);
    assert.ok(['photo', 'owner'].includes(def.from), `${id}: from`);
    if (def.from === 'owner') assert.ok(OWNER_GROUPS[def.group]?.includes(id), `${id}: listed in its owner group`);
  }
});

test('owner questions list only owner signals, each in one group', () => {
  const seen = new Set();
  for (const [group, options] of Object.entries(OWNER_GROUPS)) {
    for (const id of options) {
      assert.equal(SIGNALS[id]?.from, 'owner', `${id} is an owner signal`);
      assert.equal(SIGNALS[id].group, group);
      assert.ok(!seen.has(id), `${id} appears once`);
      seen.add(id);
    }
  }
});

test('every rule points at real signals, situations and states', () => {
  for (const [signal, spec, points, meaning] of RULES) {
    assert.ok(SIGNALS[signal], `rule signal ${signal}`);
    assert.ok(okContexts(spec), `rule ${signal}: situations ${JSON.stringify(spec)}`);
    assert.ok(okPoints(points), `rule ${signal}/${meaning}: points`);
    assert.equal(typeof meaning, 'string');
  }
});

test('every signal has a rule for every situation (seeing it never does nothing)', () => {
  for (const id of Object.keys(SIGNALS)) {
    for (const ctx of CONTEXTS) {
      const hit = RULES.find(([signal, spec]) => signal === id && (spec === '*' || spec.includes(ctx)));
      assert.ok(hit, `${id} in situation ${ctx} has no rule`);
    }
  }
});

test('every combo points at real signals, situations and states', () => {
  for (const [signals, spec, points, meaning] of COMBOS) {
    assert.ok(signals.length >= 2, `${meaning}: at least two signals`);
    for (const id of signals) assert.ok(SIGNALS[id], `combo signal ${id}`);
    assert.ok(okContexts(spec), `${meaning}: situations`);
    assert.ok(okPoints(points), `${meaning}: points`);
    assert.match(meaning, /^combo\.[a-z]+$/);
  }
});

test('situation leanings and confidence settings are sane', () => {
  for (const [ctx, points] of Object.entries(PRIORS)) {
    assert.ok(CONTEXTS.includes(ctx), ctx);
    assert.ok(okPoints(points), `prior ${ctx}`);
    for (const n of Object.values(points)) assert.ok(Math.abs(n) <= 1, `prior ${ctx} stays small so that it never outweighs a seen signal`);
  }
  for (const state of TENSE) assert.ok(STATES.includes(state));
  assert.ok(CONFIDENCE.high.evidence > CONFIDENCE.medium.evidence);
  assert.ok(CONFIDENCE.high.margin > CONFIDENCE.medium.margin);
});

for (const [lang, t] of Object.entries(TABLES)) {
  test(`${lang}: every state, situation, part and signal has words`, () => {
    for (const s of [...STATES, 'unknown']) {
      assert.ok(t.states[s], `states.${s}`);
      assert.ok(Array.isArray(t.lines[s]) && t.lines[s].length, `lines.${s}`);
      assert.ok(Array.isArray(t.tips[s]) && t.tips[s].length, `tips.${s}`);
    }
    for (const c of CONTEXTS) assert.ok(t.contexts[c], `contexts.${c}`);
    for (const id of Object.keys(SIGNALS)) {
      assert.ok(t.seen[id], `seen.${id}`);
      assert.ok(t.parts[SIGNALS[id].part], `parts.${SIGNALS[id].part}`);
    }
    for (const [group, options] of Object.entries(OWNER_GROUPS)) {
      assert.ok(t.owner[group], `owner.${group}`);
      for (const id of options) assert.ok(t.owner[id], `owner.${id}`);
    }
    for (const level of ['high', 'medium', 'low']) { assert.ok(t.confidence[level]); assert.ok(t.why[level]); }
    assert.ok(t.why.context && t.why.none);
  });

  test(`${lang}: every meaning used by a rule or combo is explained`, () => {
    for (const rule of [...RULES, ...COMBOS]) assert.ok(t.means[rule[3]], `means.${rule[3]}`);
  });

  test(`${lang}: no explanation is left unused`, () => {
    const used = new Set([...RULES, ...COMBOS].map((r) => r[3]));
    for (const key of Object.keys(t.means)) assert.ok(used.has(key), `means.${key} is not used by any rule`);
  });

  test(`${lang}: every line key names a real state, signal or combo, and situation`, () => {
    for (const [key, list] of Object.entries(t.lines)) {
      assert.ok(Array.isArray(list) && list.length && list.every((x) => typeof x === 'string' && x.trim()), `lines.${key}`);
      const [state, a, b, extra] = key.split('@');
      assert.equal(extra, undefined, key);
      assert.ok(state === 'unknown' || STATES.includes(state), `${key}: state`);
      if (b !== undefined) {
        assert.ok(SIGNALS[a] || comboNames.includes(a), `${key}: signal or combo`);
        assert.ok(CONTEXTS.includes(b), `${key}: situation`);
      } else if (a !== undefined) {
        assert.ok(SIGNALS[a] || comboNames.includes(a) || CONTEXTS.includes(a), `${key}: signal, combo or situation`);
      }
    }
  });

  test(`${lang}: tips and cautions are well formed`, () => {
    for (const [key, list] of Object.entries(t.tips)) {
      const [state, ctx] = key.split('@');
      assert.ok(state === 'unknown' || STATES.includes(state), `tips.${key}`);
      if (ctx) assert.ok(CONTEXTS.includes(ctx), `tips.${key}`);
      assert.ok(list.length >= 1 && list.length <= 4 && list.every((x) => x.trim()), `tips.${key}`);
    }
    for (const id of ['warn', 'guard', 'fear', 'shaking', 'heat', 'hug', 'often']) assert.ok(t.cautions[id], `cautions.${id}`);
  });
}

test('Korean and English tables have exactly the same keys', () => {
  for (const section of Object.keys(ko)) {
    assert.deepEqual(Object.keys(en[section] || {}).sort(), Object.keys(ko[section]).sort(), `section ${section}`);
  }
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ko).sort());
});

test('the Korean table is Korean and the English one is English', () => {
  const hangul = /[가-힣]/;
  for (const list of Object.values(ko.lines)) for (const line of list) assert.match(line, hangul);
  for (const list of Object.values(en.lines)) for (const line of list) assert.doesNotMatch(line, hangul);
  for (const text of Object.values(en.means)) assert.doesNotMatch(text, hangul);
});
