// Turns a picture into the numbers the vision model expects. Pure: no DOM here, so Node can test it.
// The very same code prepared the photos the signal heads were trained on (scripts/lab/embed.mjs),
// so the app and the lab see identical pixels: cut the centre square, shrink it to SIZE x SIZE by
// averaging, then normalise each colour channel.

export const SIZE = 224;
export const MEAN = [0.48145466, 0.4578275, 0.40821073];
export const STD = [0.26862954, 0.26130258, 0.27577711];

/**
 * The centre square of a w x h picture.
 * @param {number} w
 * @param {number} h
 */
export function cropBox(w, h) {
  const s = Math.min(w, h);
  return { sx: Math.floor((w - s) / 2), sy: Math.floor((h - s) / 2), s };
}

/**
 * Sizes to pass through when shrinking `from` pixels down to `to`: halve until one more halving
 * would go below the target, then land on it. Shrinking in halves keeps fur and whiskers from
 * turning into noise on a 4000-pixel phone photo.
 * @param {number} from
 * @param {number} [to]
 * @returns {number[]}
 */
export function shrinkSteps(from, to = SIZE) {
  const steps = [];
  let side = from;
  while (side / 2 >= to) { side = Math.round(side / 2); steps.push(side); }
  if (steps[steps.length - 1] !== to) steps.push(to);
  return steps;
}

/**
 * For shrinking n pixels to m: which source pixels each new pixel covers, and how much of each.
 * (Enlarging, which only happens for tiny pictures, blends the two nearest pixels instead.)
 * @returns {{start: Int32Array, count: Int32Array, weight: Float32Array, width: number}}
 */
function spans(n, m) {
  const scale = n / m;
  const width = n >= m ? Math.ceil(scale) + 1 : 2;
  const start = new Int32Array(m), count = new Int32Array(m), weight = new Float32Array(m * width);
  for (let j = 0; j < m; j++) {
    if (n >= m) {
      const a = j * scale, b = Math.min(n, (j + 1) * scale);
      const first = Math.floor(a), last = Math.min(n - 1, Math.ceil(b) - 1);
      start[j] = first;
      count[j] = last - first + 1;
      let sum = 0;
      for (let i = first; i <= last; i++) { const w = Math.min(i + 1, b) - Math.max(i, a); weight[j * width + (i - first)] = w; sum += w; }
      for (let k = 0; k < count[j]; k++) weight[j * width + k] /= sum;
    } else {
      const centre = Math.min(n - 1, Math.max(0, (j + 0.5) * scale - 0.5));
      const first = Math.min(n - 2, Math.floor(centre)), t = centre - first;
      if (n < 2) { start[j] = 0; count[j] = 1; weight[j * width] = 1; continue; }
      start[j] = first; count[j] = 2;
      weight[j * width] = 1 - t; weight[j * width + 1] = t;
    }
  }
  return { start, count, weight, width };
}

/**
 * The centre square of an RGBA picture, shrunk to size x size by averaging the area each new pixel
 * covers, as colour values 0..255 laid out [colour][row][column].
 * @param {Uint8ClampedArray|Uint8Array} rgba  width * height * 4 bytes
 * @param {number} width
 * @param {number} height
 * @param {number} [size]
 * @returns {Float32Array}
 */
export function squareTo(rgba, width, height, size = SIZE) {
  if (rgba.length !== width * height * 4) throw new Error(`expected ${width * height * 4} bytes, got ${rgba.length}`);
  const { sx, sy, s } = cropBox(width, height);
  const sp = spans(s, size);
  // across: s columns -> size columns
  const mid = new Float32Array(s * size * 3);
  for (let y = 0; y < s; y++) {
    const row = (sy + y) * width + sx;
    for (let j = 0; j < size; j++) {
      let r = 0, g = 0, b = 0;
      const first = sp.start[j], base = j * sp.width;
      for (let k = 0; k < sp.count[j]; k++) {
        const p = (row + first + k) * 4, w = sp.weight[base + k];
        r += rgba[p] * w; g += rgba[p + 1] * w; b += rgba[p + 2] * w;
      }
      const q = (y * size + j) * 3;
      mid[q] = r; mid[q + 1] = g; mid[q + 2] = b;
    }
  }
  // down: s rows -> size rows
  const n = size * size;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < size; i++) {
    const first = sp.start[i], base = i * sp.width;
    for (let j = 0; j < size; j++) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < sp.count[i]; k++) {
        const q = ((first + k) * size + j) * 3, w = sp.weight[base + k];
        r += mid[q] * w; g += mid[q + 1] * w; b += mid[q + 2] * w;
      }
      const o = i * size + j;
      out[o] = r; out[n + o] = g; out[2 * n + o] = b;
    }
  }
  return out;
}

/**
 * A whole RGBA picture -> the model's input: centre square, SIZE x SIZE, normalised.
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 * @param {number} [size]
 */
export function photoToTensor(rgba, width, height, size = SIZE) {
  const out = squareTo(rgba, width, height, size);
  const n = size * size;
  for (let c = 0; c < 3; c++) {
    const mean = MEAN[c], std = STD[c];
    for (let i = c * n; i < (c + 1) * n; i++) out[i] = (out[i] / 255 - mean) / std;
  }
  return out;
}

/**
 * RGBA bytes of a size x size picture -> Float32Array laid out [colour][row][column].
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} [size]
 */
export function toTensor(rgba, size = SIZE) {
  const n = size * size;
  if (rgba.length !== n * 4) throw new Error(`expected ${n * 4} bytes, got ${rgba.length}`);
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    out[i] = (rgba[i * 4] / 255 - MEAN[0]) / STD[0];
    out[n + i] = (rgba[i * 4 + 1] / 255 - MEAN[1]) / STD[1];
    out[2 * n + i] = (rgba[i * 4 + 2] / 255 - MEAN[2]) / STD[2];
  }
  return out;
}

/** Scale a vector to length 1, in place. */
export function normalise(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  s = Math.sqrt(s) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= s;
  return v;
}
