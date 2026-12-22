// The promise on the first screen — "the photo never leaves this device" — checked against the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
const OWN = ['index.html', 'sw.js', 'manifest.webmanifest', ...walk('js'), ...walk('css'), ...walk('icons').filter((f) => f.endsWith('.svg'))];
const NAMESPACES = /http:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink)/g;

test('none of the app\'s own files names another website', () => {
  for (const file of OWN) {
    const found = text(file).replace(NAMESPACES, '').match(/(https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)]*/gi) || [];
    assert.deepEqual(found, [], `${file} mentions ${found.join(', ')}`);
  }
});

test('the page forbids talking to other sites', () => {
  const csp = text('index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(csp, 'the page sets a content security policy');
  const rules = Object.fromEntries(csp[1].split(';').map((r) => r.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  assert.deepEqual(rules['default-src'], ["'self'"]);
  assert.deepEqual(rules['connect-src'], ["'self'"]);
  assert.deepEqual(rules['form-action'], ["'none'"]);
  assert.ok(!csp[1].includes('unsafe-inline') && !csp[1].includes("'unsafe-eval'") && !/https?:|\*/.test(csp[1]));
  assert.match(text('index.html'), /name="referrer" content="no-referrer"/);
});

test('only three places download anything, and all of them ask this app\'s own address', () => {
  const fetchers = OWN.filter((f) => /\.m?js$/.test(f)).filter((f) => /\bfetch\(/.test(text(f)));
  assert.deepEqual(fetchers.sort(), ['js/app.js', 'js/worker.js', 'sw.js']);
  // the page itself only ever asks for one of its own three sample photos
  const pageFetches = text('js/app.js').match(/\bfetch\([^)]*\)/g);
  assert.deepEqual(pageFetches, ['fetch(`samples/${name}.jpg`)']);
  assert.match(text('js/app.js'), /if \(!SAMPLES\.includes\(name\)\) return;/);
  const worker = text('js/worker.js');
  assert.match(worker, /new URL\('\.\.\/' \+ file, import\.meta\.url\)/, 'worker addresses are built from the app\'s own location');
  assert.match(worker, /credentials: 'omit'/);
  assert.match(text('sw.js'), /url\.origin !== self\.location\.origin\) return/);
});

test('no upload, tracking or storage of photos anywhere in the app\'s own code', () => {
  const banned = /XMLHttpRequest|WebSocket|sendBeacon|EventSource|RTCPeerConnection|FormData|indexedDB|document\.cookie|method:\s*'(POST|PUT)'/;
  for (const file of OWN.filter((f) => /\.(m?js|html)$/.test(f))) assert.doesNotMatch(text(file), banned, file);
  // the only thing kept between visits is the language choice
  const saved = [...text('js/app.js').matchAll(/setItem\('([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(saved, ['dog-says.lang']);
});

test('the page has no inline script or style', () => {
  const html = text('index.html');
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/, 'no inline <script>');
  assert.doesNotMatch(html, /<style|\sstyle="|\son[a-z]+="/, 'no inline style or event attribute');
});
