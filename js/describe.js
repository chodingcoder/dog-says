// Turns a Reading (from engine.js) into the sentences shown on the result screen.
// Pure: the same reading and language always give the same words.
import ko from './data/text.ko.js';
import en from './data/text.en.js';
import { SIGNALS } from './data/knowledge.js';

export const TEXT = { ko, en };

/**
 * Pick the dog's line: most specific key first.
 * @param {typeof ko} t
 * @param {string} state
 * @param {string|null} lead
 * @param {string} context
 * @param {number} seed
 * @param {string|null} [leadSignal] when `lead` is a combo: the signal behind it, tried next
 */
export function pickLine(t, state, lead, context, seed, leadSignal = null) {
  const keys = [];
  for (const who of [lead, leadSignal]) {
    if (!who) continue;
    if (context !== 'none') keys.push(`${state}@${who}@${context}`);
    keys.push(`${state}@${who}`);
  }
  if (context !== 'none') keys.push(`${state}@${context}`);
  keys.push(state);
  for (const key of keys) {
    const list = t.lines[key];
    if (list && list.length) return { key, text: list[seed % list.length] };
  }
  return { key: 'unknown', text: t.lines.unknown[0] };
}

/**
 * @param {import('./engine.js').Reading} reading
 * @param {'ko'|'en'} lang
 */
export function describe(reading, lang) {
  const t = TEXT[lang] || TEXT.en;
  const clue = (c) => ({
    signal: c.signal,
    part: t.parts[SIGNALS[c.signal].part],
    partId: SIGNALS[c.signal].part,
    seen: [c.signal, ...(c.with || [])].map((id) => t.seen[id]),
    means: t.means[c.meaning],
    from: c.from,
    strength: c.strength,
    ...(c.toward ? { toward: t.states[c.toward] } : {}),
  });
  const line = pickLine(t, reading.state, reading.lead, reading.context, reading.seed, reading.leadSignal);
  const altLine = reading.alt ? pickLine(t, reading.alt, null, reading.context, reading.seed) : null;
  const why = reading.basis === 'signals' ? t.why[reading.confidence] : t.why[reading.basis];
  const tips = t.tips[`${reading.state}@${reading.context}`] || t.tips[reading.state] || t.tips.unknown;
  return {
    line: line.text,
    lineKey: line.key,
    state: t.states[reading.state],
    stateId: reading.state,
    confidence: t.confidence[reading.confidence],
    confidenceId: reading.confidence,
    why,
    // single signals first; what two signals mean together is listed after them
    evidence: reading.evidence.filter((c) => !c.combo).map(clue),
    together: reading.evidence.filter((c) => c.combo).map(clue),
    contrary: reading.contrary.map(clue),
    notes: reading.notes.map((key) => t.means[key]).filter(Boolean),
    alt: reading.alt ? { state: t.states[reading.alt], line: altLine.text } : null,
    tips,
    cautions: reading.cautions.map((id) => ({ id, text: t.cautions[id] })),
    ask: reading.ask.map((group) => ({ group, question: t.owner[group] })),
  };
}
