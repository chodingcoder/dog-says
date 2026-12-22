// Runs the vision model away from the page's main thread, so the screen never freezes.
// It only ever asks this app's own address for its own files (the runtime and the model pieces)
// and keeps a copy of them on the device. The photo arrives here as numbers and goes nowhere else.
import * as ort from '../vendor/ort/ort.wasm.bundle.min.mjs';
import { MODEL, RUNTIME } from './model/heads.js';
import { normalise } from './preprocess.js';

const CACHE = 'dog-says-model-' + MODEL.version;
const at = (file) => new URL('../' + file, import.meta.url).href;

/** @type {Promise<any>|null} */
let session = null;

async function openCache() {
  try { return await caches.open(CACHE); } catch { return null; /* private mode or no storage: just download */ }
}

/**
 * One file of this app, written into `into` at `offset`. Taken from the copy on the device if there is one.
 * @param {Cache|null} cache
 * @param {string} url
 * @param {Uint8Array} into
 * @param {number} offset
 * @param {number} length
 * @param {(n: number, fromDevice: boolean) => void} onBytes
 */
async function fill(cache, url, into, offset, length, onBytes) {
  if (cache) {
    const hit = await cache.match(url).catch(() => undefined);
    if (hit) {
      const bytes = new Uint8Array(await hit.arrayBuffer());
      if (bytes.length === length) { into.set(bytes, offset); onBytes(length, true); return; }
      await cache.delete(url).catch(() => {}); // a broken copy: download it again
    }
  }
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok || !response.body) throw new Error(`could not download ${url} (${response.status})`);
  const reader = response.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > length) throw new Error(`${url} is larger than expected`);
    into.set(value, offset + got);
    got += value.length;
    onBytes(value.length, false);
  }
  if (got !== length) throw new Error(`${url} is incomplete (${got} of ${length} bytes)`);
  if (cache) {
    // a full disk must not stop the reading; next time it simply downloads again
    cache.put(url, new Response(into.slice(offset, offset + length), { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => {});
  }
}

async function sha256(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function start() {
  const total = RUNTIME.wasmBytes + MODEL.bytes;
  let loaded = 0;
  let fromDevice = true;
  let last = 0;
  const onBytes = (n, cached) => {
    loaded += n;
    if (!cached) fromDevice = false;
    const now = Date.now();
    if (now - last > 80 || loaded >= total) { last = now; postMessage({ type: 'progress', loaded: Math.min(loaded, total), total, fromDevice }); }
  };
  const cache = await openCache();
  const wasm = new Uint8Array(RUNTIME.wasmBytes);
  const model = new Uint8Array(MODEL.bytes);
  const jobs = [fill(cache, at(RUNTIME.wasm), wasm, 0, RUNTIME.wasmBytes, onBytes)];
  let offset = 0;
  for (const part of MODEL.parts) {
    jobs.push(fill(cache, at(part.file), model, offset, part.bytes, onBytes));
    offset += part.bytes;
  }
  await Promise.all(jobs);
  postMessage({ type: 'starting' });
  if (crypto.subtle && (await sha256(model)) !== MODEL.sha256) {
    if (cache) await Promise.all(MODEL.parts.map((part) => cache.delete(at(part.file)).catch(() => {})));
    throw new Error('the downloaded model is damaged; please try again');
  }
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = 1; // one thread works on every host; no special server headers needed
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  const t0 = performance.now();
  const s = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  postMessage({ type: 'ready', ms: Math.round(performance.now() - t0), fromDevice });
  return s;
}

async function embed(pixels) {
  const s = await session;
  const t0 = performance.now();
  const out = await s.run({ [MODEL.input]: new ort.Tensor('float32', pixels, [1, 3, MODEL.size, MODEL.size]) });
  const vector = normalise(Float32Array.from(out[MODEL.output].data));
  return { vector, ms: Math.round(performance.now() - t0) };
}

function load() {
  if (session) return;
  session = start();
  session.catch((error) => {
    session = null; // let "try again" start over
    postMessage({ type: 'failed', message: String((error && error.message) || error) });
  });
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (msg.type === 'load') { load(); return; }
  if (msg.type === 'embed') {
    try {
      load();
      const { vector, ms } = await embed(msg.pixels);
      postMessage({ type: 'embedded', id: msg.id, vector, ms }, [vector.buffer]);
    } catch (error) {
      postMessage({ type: 'embed-failed', id: msg.id, message: String((error && error.message) || error) });
    }
  }
};
