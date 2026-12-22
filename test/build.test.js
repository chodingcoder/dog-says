// The shipped files must agree with each other: versions, the offline file list, ids, icons, words.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { UI, startLang } from '../js/i18n.js';
import { CONTEXTS, SIGNALS, OWNER_GROUPS } from '../js/data/knowledge.js';
import { MODEL, RUNTIME, HEADS, GATES } from '../js/model/heads.js';
import { decode } from '../js/signals.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(ROOT, file));
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex');

const html = text('index.html');
const app = text('js/app.js');
const sw = text('sw.js');
const pkg = JSON.parse(text('package.json'));

test('one version everywhere', () => {
  assert.match(sw, new RegExp(`VERSION = '${pkg.version}'`));
  assert.match(app, new RegExp(`const VERSION = '${pkg.version}'`));
  assert.match(text('CHANGELOG.md'), new RegExp(`## \\[?${pkg.version.replace(/\./g, '\\.')}`));
});

test('the offline list names every file the app needs, and nothing that is missing', () => {
  const listed = [...sw.matchAll(/^\s+'([^']+)',?$/gm)].map((m) => m[1]).filter((f) => f !== './');
  for (const file of listed) assert.ok(exists(file), `sw.js lists ${file}, which does not exist`);
  const needed = ['index.html', 'manifest.webmanifest', ...walk('css'), ...walk('js'), ...walk('icons'), ...walk('samples'), ...walk('vendor').filter((f) => /\.m?js$/.test(f))];
  for (const file of needed) assert.ok(listed.includes(file), `${file} is not in the offline list of sw.js`);
  assert.ok(!listed.some((f) => /\.(onnx|wasm)$/.test(f)), 'the big files are saved by the worker, not listed here');
});

test('every id the script asks for exists in the page, once', () => {
  const asked = new Set([...app.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]));
  for (const name of ['home', 'context', 'result', 'nodog', 'error']) asked.add('screen-' + name);
  assert.ok(asked.size > 30);
  for (const id of asked) assert.equal(html.split(`id="${id}"`).length - 1, 1, `id="${id}"`);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'no id is used twice');
});

test('every label key exists in both languages', () => {
  assert.deepEqual(Object.keys(UI.en).sort(), Object.keys(UI.ko).sort());
  for (const key of new Set([...html.matchAll(/data-t="([^"]+)"/g)].map((m) => m[1]))) assert.ok(UI.ko[key] && UI.en[key], `data-t="${key}"`);
  for (const key of new Set([...app.matchAll(/\bui\('([A-Za-z0-9]+)'/g)].map((m) => m[1]))) assert.ok(UI.ko[key] && UI.en[key], `ui('${key}')`);
  for (const value of [...Object.values(UI.ko), ...Object.values(UI.en)]) assert.ok(typeof value === 'string' && value.trim());
});

test('the words in the page before the script runs are the Korean labels', () => {
  for (const m of html.matchAll(/data-t="([^"]+)">([^<]*)</g)) assert.equal(m[2], UI.ko[m[1]], `data-t="${m[1]}"`);
});

test('the fixed warning is on the result screen in both languages', () => {
  assert.match(html, /id="wrong-note"[^>]*data-t="wrong"/);
  assert.match(UI.ko.wrong, /틀릴 수 있어요/);
  assert.match(UI.en.wrong, /can be wrong/i);
});

test('language choice: address first, then the saved one, then the browser', () => {
  assert.equal(startLang('?lang=en', 'ko', 'ko-KR'), 'en');
  assert.equal(startLang('', 'ko', 'en-US'), 'ko');
  assert.equal(startLang('', null, 'ko-KR'), 'ko');
  assert.equal(startLang('', null, 'fr-FR'), 'en');
  assert.equal(startLang('?lang=xx', 'zz', ''), 'en');
});

test('every icon the page or script draws is in the sprite', () => {
  const sprite = text('icons/sprite.svg');
  const has = (id) => sprite.includes(`<symbol id="${id}"`);
  for (const m of html.matchAll(/sprite\.svg#([a-z-]+)/g)) assert.ok(has(m[1]), m[1]);
  for (const ctx of CONTEXTS) assert.ok(has('ctx-' + ctx), 'ctx-' + ctx);
  for (const part of new Set(Object.values(SIGNALS).map((s) => s.part))) assert.ok(has('part-' + part), 'part-' + part);
  for (const group of Object.keys(OWNER_GROUPS)) assert.ok(has('part-' + (group === 'tension' ? 'body' : group)));
  assert.ok(has('alert'));
});

test('manifest and icons are in place', () => {
  const manifest = JSON.parse(text('manifest.webmanifest'));
  for (const icon of manifest.icons) assert.ok(exists(icon.src), icon.src);
  assert.match(html, /rel="manifest" href="manifest\.webmanifest"/);
});

test('the vision model and its runtime are the exact files the heads were made for', () => {
  // the model is shipped in pieces: 25 MB is the most GitHub's web upload and some static hosts accept per file
  const hash = crypto.createHash('sha256');
  let total = 0;
  for (const part of MODEL.parts) {
    assert.ok(exists(part.file), `${part.file} is missing`);
    const bytes = fs.readFileSync(path.join(ROOT, part.file));
    assert.equal(bytes.length, part.bytes, part.file);
    assert.ok(bytes.length <= 25 * 1024 * 1024, `${part.file} is over 25 MB`);
    hash.update(bytes);
    total += bytes.length;
  }
  assert.equal(total, MODEL.bytes);
  assert.equal(hash.digest('hex'), MODEL.sha256, 'the pieces put together are the model the heads were made for');
  assert.deepEqual(walk('model').sort(), MODEL.parts.map((p) => p.file).sort(), 'model/ holds exactly the listed pieces');
  assert.equal(MODEL.version, MODEL.sha256.slice(0, 12), 'a new model gets a new saved copy on the device');
  assert.equal(fs.statSync(path.join(ROOT, RUNTIME.wasm)).size, RUNTIME.wasmBytes);
  assert.equal(sha256(RUNTIME.wasm), RUNTIME.wasmSha256);
  assert.equal(sha256(RUNTIME.script), RUNTIME.scriptSha256);
  assert.match(text('js/worker.js'), new RegExp(RUNTIME.script.replace(/[.]/g, '\\.')));
});

test('every head is for a photo signal, has the right length and sane thresholds', () => {
  assert.ok(Object.keys(HEADS).length >= 10);
  for (const [id, head] of Object.entries(HEADS)) {
    assert.equal(SIGNALS[id]?.from, 'photo', id);
    assert.equal(decode(head.w).length, MODEL.dim, `${id}: weight length`);
    assert.ok(Number.isFinite(head.b) && Number.isFinite(head.thr) && head.hi > head.thr, `${id}: thresholds`);
  }
  assert.ok(GATES.dog, 'there is a "is this a dog" gate');
  for (const [id, gate] of Object.entries(GATES)) assert.equal(decode(gate.w).length, MODEL.dim, id);
});
