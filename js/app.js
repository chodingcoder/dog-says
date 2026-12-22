// The screens: photo -> situation -> reading. Everything shown comes from `state` through render().
import { CONTEXTS, OWNER_GROUPS, TENSE } from './data/knowledge.js';
import { read } from './engine.js';
import { describe, TEXT } from './describe.js';
import { UI, startLang } from './i18n.js';
import { createReader, DOWNLOAD_BYTES } from './perceive.js';

const VERSION = '0.1.0';
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const SVG = 'http://www.w3.org/2000/svg';

function safeStorage() {
  try { return window.localStorage; } catch { return null; }
}
const storage = safeStorage();

const state = {
  lang: startLang(location.search, storage && storage.getItem('dog-says.lang'), navigator.language || ''),
  screen: 'home',            // home | context | result | nodog | error
  photoUrl: '',
  photoKey: '',              // stable per photo, so the same photo gets the same wording
  /** @type {null | {signals: Record<string, number>, gates: Record<string, {score: number, pass: boolean}>}} */
  seen: null,
  looking: false,
  /** @type {string|null} */ context: null,
  /** @type {Record<string, string>} */ owner: {},
  readAnyway: false,
  errorKey: '',
  model: { phase: 'idle', loaded: 0, total: DOWNLOAD_BYTES },
};

const reader = createReader({ onState: (model) => { state.model = model; renderModel(); } });

/* ---------- small DOM helpers ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `icons/sprite.svg#${name}`);
  svg.appendChild(use);
  return svg;
}
const ui = (key) => UI[state.lang][key] || UI.en[key] || key;
const mb = (bytes) => `${Math.round(bytes / 1048576)} ${ui('mb')}`;

/* ---------- rendering ---------- */

function renderStatic() {
  document.documentElement.lang = state.lang;
  document.title = ui('docTitle');
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = ui(/** @type {HTMLElement} */ (node).dataset.t);
  for (const btn of document.querySelectorAll('.lang-btn')) btn.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (btn).dataset.lang === state.lang));
  $('home-link').setAttribute('aria-label', ui('name'));
  $('version').textContent = 'v' + VERSION;
  for (const id of ['photo', 'result-photo', 'nodog-photo']) /** @type {HTMLImageElement} */ ($(id)).alt = ui('photoAlt');
}

function renderModel() {
  const m = state.model;
  const box = $('model-status');
  const text = { idle: 'modelIdle', loading: 'modelLoading', starting: 'modelStarting', ready: 'modelReady', failed: 'modelFailed' }[m.phase] || 'modelIdle';
  // a copy already on the device loads in a blink: do not call that a download
  $('model-text').textContent = ui(m.phase === 'loading' && m.fromDevice ? 'modelStarting' : text);
  $('model-size').textContent = m.phase === 'loading' && !m.fromDevice ? `${mb(m.loaded)} / ${mb(m.total)}` : m.phase === 'idle' ? mb(m.total) : '';
  $('model-bar').style.setProperty('--p', `${Math.round((m.loaded / (m.total || 1)) * 100)}%`);
  box.dataset.state = m.phase;
  renderBadge();
}

function renderBadge() {
  const done = !!state.seen;
  $('reading-badge').dataset.done = String(done);
  const m = state.model;
  let text = ui(done ? 'readingDone' : 'reading');
  if (!done && m.phase === 'loading' && !m.fromDevice) text = `${ui('modelLoading')} ${mb(m.loaded)} / ${mb(m.total)}`;
  $('reading-text').textContent = text;
}

function renderContext() {
  const t = TEXT[state.lang];
  const wrap = $('context-chips');
  wrap.textContent = '';
  for (const id of CONTEXTS) {
    if (id === 'none') continue;
    const chip = el('button', 'chip');
    chip.type = 'button';
    chip.dataset.context = id;
    chip.setAttribute('aria-pressed', String(state.context === id));
    chip.append(icon('ctx-' + id), el('span', '', t.contexts[id]));
    wrap.appendChild(chip);
  }
  renderBadge();
}

function clueItem(clue, quiet) {
  const li = el('li', 'clue');
  const badge = el('span', 'clue-icon');
  badge.appendChild(icon('part-' + clue.partId));
  const body = el('div');
  const head = el('div', 'clue-head');
  head.appendChild(el('span', 'clue-seen', clue.seen.join(' + ')));
  const tag = el('span', 'clue-tag', clue.from === 'owner' ? ui('fromOwner') : `${clue.part} · ${ui('fromPhoto')}`);
  tag.dataset.from = clue.from;
  head.appendChild(tag);
  body.appendChild(head);
  body.appendChild(el('p', 'clue-means', quiet && clue.toward ? `${clue.means} (→ ${clue.toward})` : clue.means));
  li.append(badge, body);
  return li;
}

function renderResult() {
  if (!state.seen) return;
  const t = TEXT[state.lang];
  const reading = read({ signals: state.seen.signals, owner: Object.values(state.owner), context: state.context || 'none' });
  reading.seed = hashKey(state.photoKey);
  const d = describe(reading, state.lang);

  $('result-line').textContent = d.line;
  const mood = $('result-state');
  mood.textContent = d.state;
  mood.dataset.tone = TENSE.includes(d.stateId) ? 'tense' : d.stateId === 'unknown' ? '' : 'calm';
  const conf = $('result-conf');
  conf.textContent = d.confidence;
  conf.dataset.level = d.confidenceId;
  conf.hidden = d.stateId === 'unknown';
  $('result-why').textContent = d.why;
  $('change-context').textContent = `${ui('situation')}: ${t.contexts[reading.context]} · ${ui('changeContext')}`;

  const cautions = $('result-cautions');
  cautions.textContent = '';
  for (const c of d.cautions) {
    const box = el('p', 'caution');
    box.setAttribute('role', 'note');
    box.append(icon('alert'), el('span', '', c.text));
    cautions.appendChild(box);
  }

  const evidence = $('result-evidence');
  evidence.textContent = '';
  for (const clue of d.evidence) evidence.appendChild(clueItem(clue, false));
  if (!d.evidence.length && !d.together.length) evidence.appendChild(el('li', 'hint', ui('evidenceNone')));

  const together = $('result-together');
  together.textContent = '';
  for (const clue of d.together) together.appendChild(el('li', '', clue.means));
  $('result-together-wrap').hidden = !d.together.length;

  const contrary = $('result-contrary');
  contrary.textContent = '';
  for (const clue of d.contrary) contrary.appendChild(clueItem(clue, true));
  $('result-contrary-wrap').hidden = !d.contrary.length;

  const notes = $('result-notes');
  notes.textContent = '';
  for (const note of d.notes) notes.appendChild(el('li', '', note));

  $('card-alt').hidden = !d.alt;
  if (d.alt) { $('alt-state').textContent = d.alt.state; $('alt-line').textContent = d.alt.line; }

  const tips = $('result-tips');
  tips.textContent = '';
  for (const tip of d.tips) tips.appendChild(el('li', '', tip));

  // the owner questions: all four stay visible so an answer can be changed; the most useful come first
  const order = [...reading.ask, ...Object.keys(OWNER_GROUPS).filter((g) => !reading.ask.includes(g))];
  const groups = $('ask-groups');
  groups.textContent = '';
  for (const group of order) {
    const box = el('div', 'ask-group');
    const q = el('p', 'ask-q');
    q.id = 'ask-' + group;
    q.append(icon('part-' + (group === 'tension' ? 'body' : group)), el('span', '', t.owner[group]));
    const opts = el('div', 'ask-opts');
    opts.setAttribute('role', 'group');
    opts.setAttribute('aria-labelledby', q.id);
    for (const option of OWNER_GROUPS[group]) {
      const btn = el('button', 'opt', t.owner[option]);
      btn.type = 'button';
      btn.dataset.group = group;
      btn.dataset.option = option;
      btn.setAttribute('aria-pressed', String(state.owner[group] === option));
      opts.appendChild(btn);
    }
    box.append(q, opts);
    groups.appendChild(box);
  }
}

function renderNoDog() {
  const cat = !!(state.seen && state.seen.gates.cat && state.seen.gates.cat.pass);
  $('nodog-title').textContent = ui(cat ? 'catTitle' : 'nodogTitle');
  $('nodog-hint').textContent = ui(cat ? 'catHint' : 'nodogHint');
}

function render() {
  renderStatic();
  renderModel();
  for (const name of ['home', 'context', 'result', 'nodog', 'error']) $('screen-' + name).hidden = state.screen !== name;
  for (const id of ['photo', 'result-photo', 'nodog-photo']) {
    const img = /** @type {HTMLImageElement} */ ($(id));
    if (state.photoUrl && img.src !== state.photoUrl) img.src = state.photoUrl;
  }
  if (state.screen === 'context') renderContext();
  if (state.screen === 'result') renderResult();
  if (state.screen === 'nodog') renderNoDog();
  if (state.screen === 'error') $('error-text').textContent = ui(state.errorKey || 'errorLoad');
}

function show(screen, focusId) {
  state.screen = screen;
  render();
  window.scrollTo(0, 0);
  if (focusId) $(focusId).focus({ preventScroll: true });
}

/* ---------- flow ---------- */

function hashKey(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function fail(errorKey) {
  state.looking = false;
  state.errorKey = errorKey;
  show('error', 'error-title');
}

/** Is there a dog to read? Not when the "dog" check fails, and not when the "cat" check fires. */
function hasDog() {
  const gates = state.seen && state.seen.gates;
  if (!gates || !gates.dog || state.readAnyway) return true;
  return gates.dog.pass && !(gates.cat && gates.cat.pass);
}

function advance() {
  if (state.screen !== 'context' || state.context === null || !state.seen) return;
  if (!hasDog()) return show('nodog', 'nodog-title');
  show('result', 'result-line');
}

async function onPhoto(file) {
  if (!file) return;
  if (state.photoUrl) URL.revokeObjectURL(state.photoUrl);
  state.photoUrl = URL.createObjectURL(file);
  state.photoKey = `${file.name}:${file.size}:${file.lastModified}`;
  state.seen = null;
  state.context = null;
  state.owner = {};
  state.readAnyway = false;
  state.looking = true;
  show('context', 'context-title');
  const url = state.photoUrl;
  try {
    const seen = await reader.look(file);
    if (state.photoUrl !== url) return; // a newer photo was picked meanwhile
    state.seen = seen;
    state.looking = false;
    if (!hasDog()) return show('nodog', 'nodog-title'); // no need to ask about the situation
    renderBadge();
    advance();
  } catch (error) {
    if (state.photoUrl !== url) return;
    console.warn('[dog-says] could not read the photo:', error);
    if (state.model.phase !== 'failed') fail('errorPhoto');
    else fail(typeof WebAssembly === 'object' && typeof Worker === 'function' ? 'errorLoad' : 'errorOld');
  }
}

/** The three photos on the first screen, for trying the app without a dog nearby. They are part of the app. */
const SAMPLES = ['yawn', 'ball', 'belly-up'];

async function onSample(name) {
  if (!SAMPLES.includes(name)) return;
  try {
    const response = await fetch(`samples/${name}.jpg`);
    if (!response.ok) throw new Error(`${response.status}`);
    // not awaited: the situation screen is up at once and the reading goes on behind it
    onPhoto(new File([await response.blob()], `${name}.jpg`, { type: 'image/jpeg', lastModified: 1 }));
  } catch (error) {
    console.warn('[dog-says] could not open the sample photo:', error);
    fail('errorPhoto');
  }
}

function chooseContext(id) {
  state.context = id;
  renderContext();
  advance();
}

function goHome() {
  state.screen = 'home';
  render();
  window.scrollTo(0, 0);
}

/* ---------- events ---------- */

for (const id of ['file-camera', 'file-pick']) {
  $(id).addEventListener('change', (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    const file = input.files && input.files[0];
    input.value = ''; // picking the same photo again must fire again
    onPhoto(file);
  });
}
$('samples').addEventListener('click', (event) => {
  const btn = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (event.target).closest('.sample'));
  if (btn) onSample(btn.dataset.sample);
});
$('context-chips').addEventListener('click', (event) => {
  const chip = /** @type {HTMLElement} */ (event.target).closest('.chip');
  if (chip) chooseContext(/** @type {HTMLElement} */ (chip).dataset.context);
});
$('context-skip').addEventListener('click', () => chooseContext('none'));
$('change-context').addEventListener('click', () => { state.context = null; show('context', 'context-title'); });
$('ask-groups').addEventListener('click', (event) => {
  const btn = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (event.target).closest('.opt'));
  if (!btn) return;
  const { group, option } = btn.dataset;
  if (state.owner[group] === option) delete state.owner[group]; else state.owner[group] = option;
  renderResult();
  const again = document.querySelector(`.opt[data-option="${option}"]`);
  if (again) /** @type {HTMLElement} */ (again).focus({ preventScroll: true });
});
$('back-home').addEventListener('click', goHome);
$('home-link').addEventListener('click', goHome);
$('nodog-anyway').addEventListener('click', () => {
  state.readAnyway = true;
  if (state.context === null) show('context', 'context-title'); else show('result', 'result-line');
});
$('error-retry').addEventListener('click', () => { reader.load(); goHome(); });
for (const btn of document.querySelectorAll('.lang-btn')) {
  btn.addEventListener('click', () => {
    state.lang = /** @type {HTMLElement} */ (btn).dataset.lang === 'en' ? 'en' : 'ko';
    if (storage) { try { storage.setItem('dog-says.lang', state.lang); } catch { /* private mode */ } }
    render();
  });
}

/* ---------- start ---------- */

render();

// For checking the app by hand or by script: open the page with ?debug and look at window.dogSays.
const params = new URLSearchParams(location.search);
if (params.has('debug')) /** @type {any} */ (window).dogSays = { state, reader };
// ?sample=yawn&context=vet opens straight at a reading (used for the pictures in the README).
if (params.has('sample')) {
  onSample(params.get('sample')).then(() => {
    const wanted = params.get('context');
    if (state.screen === 'context' && wanted && CONTEXTS.includes(wanted)) chooseContext(wanted);
  });
}

// Get the reader ready while the person is still looking at the first screen —
// unless the browser says they are saving data; then wait until a photo is picked.
const connection = /** @type {any} */ (navigator).connection;
if (!(connection && connection.saveData)) reader.load();

// Keep a copy of the app for opening without internet (https or this computer only).
const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
if ('serviceWorker' in navigator && (location.protocol === 'https:' || local) && !params.has('nosw')) {
  navigator.serviceWorker.register('sw.js').catch((error) => console.warn('[dog-says] offline copy not set up:', error));
}
