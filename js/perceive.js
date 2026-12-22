// The page's side of "look at the photo": decode it, shrink it, hand the pixels to the worker,
// and turn the answer into signals. The photo stays in this tab's memory the whole time.
import { SIZE, cropBox, shrinkSteps, photoToTensor } from './preprocess.js';
import { prepare, readSignals } from './signals.js';
import { MODEL, RUNTIME, HEADS, GATES } from './model/heads.js';

export const DOWNLOAD_BYTES = MODEL.bytes + RUNTIME.wasmBytes;

function makeCanvas(side) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(side, side);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  return canvas;
}

/** Decode a picked file with the camera's rotation applied. */
async function decodeImage(blob) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { /* fall through */ }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

/** The browser only takes a big photo down to this many pixels a side; our own code does the rest. */
const MID = SIZE * 4;

/**
 * The centre square of the photo as RGBA bytes, at most MID pixels a side.
 * Photos up to MID pixels are not resampled at all, so the model sees exactly what the lab saw.
 * @param {Blob} blob
 * @returns {Promise<{data: Uint8ClampedArray, side: number}>}
 */
export async function toPixels(blob) {
  const image = await decodeImage(blob);
  const w = image.width || image.naturalWidth;
  const h = image.height || image.naturalHeight;
  if (!w || !h) throw new Error('empty image');
  const { sx, sy, s } = cropBox(w, h);
  const target = Math.min(s, MID);
  let source = image;
  let x = sx, y = sy, side = s;
  let last = null;
  for (const next of shrinkSteps(s, target)) {
    const canvas = makeCanvas(next);
    const ctx = canvas.getContext('2d', { willReadFrequently: next === target });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, x, y, side, side, 0, 0, next, next);
    source = canvas;
    last = ctx;
    x = 0; y = 0; side = next;
  }
  if (typeof image.close === 'function') image.close();
  return { data: last.getImageData(0, 0, target, target).data, side: target };
}

/**
 * @param {{onState?: (state: {phase: string, loaded: number, total: number, fromDevice?: boolean, message?: string}) => void}} [options]
 */
export function createReader({ onState = () => {} } = {}) {
  const heads = prepare(HEADS);
  const gates = prepare(GATES);
  /** @type {Worker|null} */
  let worker = null;
  let seq = 0;
  /** @type {Map<number, {resolve: Function, reject: Function}>} */
  const waiting = new Map();
  let state = { phase: 'idle', loaded: 0, total: DOWNLOAD_BYTES };
  const set = (patch) => { state = { ...state, ...patch }; onState(state); };

  function failAll(message) {
    for (const { reject } of waiting.values()) reject(new Error(message));
    waiting.clear();
  }

  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === 'progress') set({ phase: 'loading', loaded: msg.loaded, total: msg.total, fromDevice: msg.fromDevice });
      else if (msg.type === 'starting') set({ phase: 'starting' });
      else if (msg.type === 'ready') set({ phase: 'ready', loaded: state.total, startMs: msg.ms, fromDevice: msg.fromDevice });
      else if (msg.type === 'failed') { set({ phase: 'failed', message: msg.message }); failAll(msg.message); }
      else if (msg.type === 'embedded') { const w = waiting.get(msg.id); waiting.delete(msg.id); if (w) w.resolve(msg); }
      else if (msg.type === 'embed-failed') { const w = waiting.get(msg.id); waiting.delete(msg.id); if (w) w.reject(new Error(msg.message)); }
    };
    worker.onerror = (event) => {
      const message = (event && event.message) || 'worker failed to start';
      set({ phase: 'failed', message });
      failAll(message);
      worker = null;
    };
    return worker;
  }

  return {
    get state() { return state; },
    /** Start getting the model ready (download once, then from the device). Safe to call again. */
    load() {
      if (state.phase === 'ready' || state.phase === 'loading' || state.phase === 'starting') return;
      set({ phase: 'loading', loaded: 0, message: undefined });
      try { ensureWorker().postMessage({ type: 'load' }); } catch (error) { set({ phase: 'failed', message: String(error && error.message) }); }
    },
    /**
     * @param {Blob} blob a photo
     * @returns {Promise<{signals: Record<string, number>, scores: Record<string, number>, gates: Record<string, {score: number, pass: boolean}>, ms: number, vector: Float32Array}>}
     */
    async look(blob) {
      const pixels = await toPixels(blob);
      const tensor = photoToTensor(pixels.data, pixels.side, pixels.side, SIZE);
      this.load();
      const id = ++seq;
      const answer = await new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        try { ensureWorker().postMessage({ type: 'embed', id, pixels: tensor }, [tensor.buffer]); } catch (error) { waiting.delete(id); reject(error); }
      });
      return { ...readSignals(answer.vector, heads, gates), ms: answer.ms, vector: answer.vector };
    },
  };
}
