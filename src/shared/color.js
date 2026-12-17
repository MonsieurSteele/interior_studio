// Colour helpers: sRGB <-> linear lookup tables, hex parsing, Lab.

export const toLin = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  toLin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

const N = 4096;
const lut = new Uint8ClampedArray(N + 1);
for (let i = 0; i <= N; i++) {
  const c = i / N;
  lut[i] = Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
}

/** linear [0..1] -> sRGB byte */
export function toSrgb(v) {
  if (v <= 0) return 0;
  if (v >= 1) return 255;
  return lut[(v * N) | 0];
}

export function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/** Lighten (k>0) or darken (k<0) a hex colour, returns css rgb() */
export function shade(hex, k) {
  const [r, g, b] = hexToRgb(hex);
  const t = k < 0 ? 0 : 255;
  const a = Math.abs(k);
  return `rgb(${Math.round(r + (t - r) * a)},${Math.round(g + (t - g) * a)},${Math.round(b + (t - b) * a)})`;
}

export function rgbToLab(r, g, b) {
  const R = toLin[r], G = toLin[g], B = toLin[b];
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Relative luminance of a hex colour (0..1) – used to pick readable text. */
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * toLin[r] + 0.7152 * toLin[g] + 0.0722 * toLin[b];
}
