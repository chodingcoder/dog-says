// Turns "what was seen" plus "what is going on" into "what the dog is most likely saying".
// Pure: no DOM, no network, no randomness. The same input always gives the same reading.
import { CONTEXTS, STATES, SIGNALS, RULES, COMBOS, PRIORS, CONFIDENCE, TENSE, OWNER_GROUPS } from './data/knowledge.js';

/**
 * @typedef {object} Clue
 * @property {string} signal   signal id, or the first signal of a combo
 * @property {string[]} [with] the other signals of a combo
 * @property {string} [combo]  name of the combo (the part after "combo." in its meaning)
 * @property {string} meaning  key of the sentence that explains it
 * @property {number} points   how much it adds to the state it is listed under
 * @property {number} strength 0..1, how clearly it was seen
 * @property {'photo'|'owner'} from
 * @property {string} [toward] for a clue that points away from the answer: the state it points to
 *
 * @typedef {object} Reading
 * @property {string} state         one of STATES, or 'unknown'
 * @property {string|null} alt      a second state that is nearly as likely
 * @property {'high'|'medium'|'low'} confidence
 * @property {'signals'|'context'|'none'} basis  what the answer rests on
 * @property {string} context
 * @property {Record<string, number>} scores
 * @property {Clue[]} evidence      clues that support the answer, strongest first
 * @property {Clue[]} contrary      clues that were seen but point somewhere else
 * @property {string[]} notes       meanings worth mentioning that do not move the answer
 * @property {string[]} cautions    ids of safety notes to show
 * @property {string[]} seen        every signal that was counted
 * @property {string[]} ask         owner questions not answered yet, most useful first
 * @property {string|null} lead     the signal or combo that weighs most (used to pick the wording)
 * @property {string|null} leadSignal the signal behind it
 * @property {number} seed          stable number for picking a wording
 */

const matches = (spec, ctx) => spec === '*' || spec.includes(ctx);

/** Stable small hash, so a photo gets the same wording every time. */
export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * @param {{signals?: Record<string, number>, owner?: string[], context?: string}} input
 *   signals: what the photo showed, id -> strength 0..1 (only signals that passed their threshold)
 *   owner: what the owner tapped
 * @returns {Reading}
 */
export function read(input = {}) {
  const context = CONTEXTS.includes(input.context || '') ? /** @type {string} */ (input.context) : 'none';
  /** @type {Map<string, {strength: number, from: 'photo'|'owner'}>} */
  const seen = new Map();
  for (const [id, value] of Object.entries(input.signals || {})) {
    if (!SIGNALS[id] || !(value > 0)) continue;
    seen.set(id, { strength: Math.min(1, Number(value)), from: 'photo' });
  }
  const taken = new Set();
  for (const id of input.owner || []) {
    const def = SIGNALS[id];
    if (!def || def.from !== 'owner' || taken.has(def.group)) continue; // one answer per question
    taken.add(def.group);
    seen.set(id, { strength: 1, from: 'owner' });
  }

  /** @type {Record<string, number>} */
  const scores = Object.fromEntries(STATES.map((s) => [s, 0]));
  /** @type {Record<string, number>} points from clues only (no situation hint) */
  const mass = Object.fromEntries(STATES.map((s) => [s, 0]));
  for (const [state, pts] of Object.entries(PRIORS[context] || {})) scores[state] += pts;

  /** @type {{signal: string, with?: string[], meaning: string, strength: number, from: 'photo'|'owner', to: Record<string, number>}[]} */
  const fired = [];
  for (const [id, info] of seen) {
    const rule = RULES.find((r) => r[0] === id && matches(r[1], context));
    if (!rule) continue;
    // a clearly seen signal counts in full; a borderline one still counts for a little over half
    const weight = 0.55 + 0.45 * info.strength;
    fired.push({ signal: id, meaning: rule[3], strength: info.strength, from: info.from, to: scale(rule[2], weight) });
  }
  for (const [ids, spec, to, meaning] of COMBOS) {
    if (!matches(spec, context) || !ids.every((id) => seen.has(id))) continue;
    const strength = Math.min(...ids.map((id) => seen.get(id).strength));
    const from = ids.every((id) => seen.get(id).from === 'owner') ? 'owner' : 'photo';
    fired.push({ signal: ids[0], with: ids.slice(1), meaning, strength, from, to: scale(to, 0.55 + 0.45 * strength) });
  }
  for (const clue of fired) {
    for (const [state, pts] of Object.entries(clue.to)) {
      scores[state] += pts;
      if (pts > 0) mass[state] += pts;
    }
  }

  const order = [...STATES].sort((a, b) => scores[b] - scores[a] || STATES.indexOf(a) - STATES.indexOf(b));
  let state = order[0];
  const second = order[1];
  const margin = scores[state] - scores[second];
  const evidenceMass = mass[state];

  /** @type {Reading['basis']} */
  let basis = 'signals';
  if (evidenceMass < CONFIDENCE.floor) {
    basis = context !== 'none' && scores[state] > 0 ? 'context' : 'none';
    if (basis === 'none') state = 'unknown';
  }

  /** @type {Reading['confidence']} */
  let confidence = 'low';
  if (basis === 'signals') {
    if (evidenceMass >= CONFIDENCE.high.evidence && margin >= CONFIDENCE.high.margin) confidence = 'high';
    else if (evidenceMass >= CONFIDENCE.medium.evidence && margin >= CONFIDENCE.medium.margin) confidence = 'medium';
  }
  // a single photo-only clue is never "high": one frame can catch a dog mid-blink or mid-bark
  const photoOnly = [...seen.values()].every((v) => v.from === 'photo');
  if (confidence === 'high' && photoOnly && context === 'none') confidence = 'medium';

  const alt = basis === 'signals' && margin < CONFIDENCE.altMargin && mass[second] >= 0.6 ? second : null;

  const toClue = (c, target) => ({
    signal: c.signal, ...(c.with ? { with: c.with, combo: c.meaning.replace(/^combo\./, '') } : {}), meaning: c.meaning,
    points: round(c.to[target] || 0), strength: round(c.strength), from: c.from,
  });
  const evidence = state === 'unknown' ? [] : fired
    .filter((c) => (c.to[state] || 0) > 0.05)
    .map((c) => toClue(c, state))
    .sort((a, b) => b.points - a.points);
  const contrary = fired
    .filter((c) => !((c.to[state] || 0) > 0.05) && Object.values(c.to).some((p) => p > 0.3))
    .map((c) => {
      const toward = Object.entries(c.to).sort((a, b) => b[1] - a[1])[0][0];
      return { ...toClue(c, toward), toward };
    })
    .sort((a, b) => b.points - a.points);
  const notes = fired.filter((c) => !Object.values(c.to).some((p) => Math.abs(p) > 0.05)).map((c) => c.meaning);

  const has = (id) => seen.has(id);
  const meaningFired = (key) => fired.some((c) => c.meaning === key);
  const cautions = [];
  if (state === 'warn' || alt === 'warn' || (has('teeth') && !meaningFired('combo.playface')) || has('sound_growl')) cautions.push('warn');
  if (meaningFired('combo.guard')) cautions.push('guard');
  if (state === 'fear' || alt === 'fear') cautions.push('fear');
  if (has('body_shaking')) cautions.push('shaking');
  if (state === 'hot' || alt === 'hot') cautions.push('heat');
  if (meaningFired('combo.hug')) cautions.push('hug');
  if ((state === 'uneasy' || state === 'appease') && ['none', 'rest'].includes(context)) cautions.push('often');

  const answered = new Set([...seen.keys()].map((id) => SIGNALS[id].group).filter(Boolean));
  const askOrder = TENSE.includes(state) || confidence === 'low'
    ? ['tail', 'tension', 'sound', 'ears'] : ['tail', 'ears', 'tension', 'sound'];
  const ask = askOrder.filter((g) => OWNER_GROUPS[g] && !answered.has(g));

  const seenIds = [...seen.keys()].sort();
  return {
    state, alt, confidence, basis, context,
    scores: Object.fromEntries(STATES.map((s) => [s, round(scores[s])])),
    evidence, contrary, notes, cautions,
    seen: seenIds, ask,
    lead: evidence.length ? evidence[0].combo || evidence[0].signal : null,
    leadSignal: evidence.length ? evidence[0].signal : null,
    seed: hash(seenIds.join(',') + '|' + context + '|' + state),
  };
}

function scale(to, weight) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [state, pts] of Object.entries(to)) out[state] = pts * weight;
  return out;
}

const round = (n) => Math.round(n * 100) / 100;
