// Re-finishes surfaces while keeping the photo's light and shadow:
// new colour (linear) x (pixel luminance / surface mean luminance).

import { hexToRgb, toLin, toSrgb } from '../shared/color.js';
import { getTexture } from '../shared/textures.js';
import { maskBBox } from './mask.js';

/** Homography mapping unit square (0,0),(1,0),(1,1),(0,1) to quad q. Returns 3x3 row-major. */
export function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

export function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}

/** Render one surface into its cache: rgb bytes over the mask's bounding box. */
export function renderSurface(s, ctx) {
  const { W, H, lum } = ctx;
  if (!s._bbox) s._bbox = maskBBox(s.mask, W, H);
  const bb = s._bbox;
  if (!bb || !s.finish) { s._cache = null; return; }
  const bw = bb.x1 - bb.x0 + 1, bh = bb.y1 - bb.y0 + 1;
  const out = new Uint8ClampedArray(bw * bh * 3);
  const m = s.mask;

  // weighted mean luminance under the mask
  let sum = 0, wsum = 0;
  for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) {
    const p = y * W + x, a = m[p];
    if (a) { sum += lum[p] * a; wsum += a; }
  }
  const mean = Math.max(1e-4, sum / Math.max(1, wsum));
  const k = s.shade ?? 1; // light & shadow strength
  const bright = s.bright ?? 1;
  const fac = (p) => {
    let f = 1 + (lum[p] / mean - 1) * k;
    if (f < 0.02) f = 0.02; else if (f > 3) f = 3;
    return f * bright;
  };

  if (s.finish.kind === 'paint') {
    const [r, g, b] = hexToRgb(s.finish.color).map((v) => toLin[v]);
    for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) {
      const p = y * W + x;
      if (!m[p]) continue;
      const f = fac(p);
      const o = ((y - bb.y0) * bw + (x - bb.x0)) * 3;
      out[o] = toSrgb(r * f); out[o + 1] = toSrgb(g * f); out[o + 2] = toSrgb(b * f);
    }
  } else {
    const tex = getTexture(s.finish.id);
    const reps = s.finish.reps;
    const aspect = s.finish.aspect ?? 1;
    const rot = !!s.finish.rotate;
    const corners = s.corners || defaultCorners(bb);
    const Mi = invert3(squareToQuad(corners));
    const T = tex.levels[0].size;
    const repU = reps, repV = reps * aspect;
    const maxL = tex.levels.length - 1;
    for (let y = bb.y0; y <= bb.y1; y++) {
      const py = y + 0.5;
      for (let x = bb.x0; x <= bb.x1; x++) {
        const p = y * W + x;
        if (!m[p]) continue;
        const px = x + 0.5;
        const U = Mi[0] * px + Mi[1] * py + Mi[2];
        const V = Mi[3] * px + Mi[4] * py + Mi[5];
        const Q = Mi[6] * px + Mi[7] * py + Mi[8];
        let cr, cg, cb;
        if (Q <= 1e-9) { [cr, cg, cb] = tex.mean; }
        else {
          const u = U / Q, v = V / Q;
          // screen-space derivatives for mip selection
          const dudx = (Mi[0] - u * Mi[6]) / Q, dvdx = (Mi[3] - v * Mi[6]) / Q;
          const dudy = (Mi[1] - u * Mi[7]) / Q, dvdy = (Mi[4] - v * Mi[7]) / Q;
          const fx = Math.hypot(dudx * repU, dvdx * repV), fy = Math.hypot(dudy * repU, dvdy * repV);
          const fp = Math.max(fx, fy) * T;
          let lv = fp > 1 ? Math.log2(fp) : 0;
          let li = Math.min(maxL, Math.floor(lv));
          const L = tex.levels[li];
          let tu = (rot ? v * repV : u * repU), tv = (rot ? u * repU : v * repV);
          [cr, cg, cb] = bilinear(L.data, L.size, tu * L.size, tv * L.size);
        }
        const f = fac(p);
        const o = ((y - bb.y0) * bw + (x - bb.x0)) * 3;
        out[o] = toSrgb(cr * f); out[o + 1] = toSrgb(cg * f); out[o + 2] = toSrgb(cb * f);
      }
    }
  }
  s._cache = { bb, bw, rgb: out };
}

function bilinear(d, n, x, y) {
  x -= 0.5; y -= 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx = x - x0, ty = y - y0;
  const xa = ((x0 % n) + n) % n, xb = (xa + 1) % n;
  const ya = ((y0 % n) + n) % n, yb = (ya + 1) % n;
  const i00 = (ya * n + xa) * 3, i10 = (ya * n + xb) * 3, i01 = (yb * n + xa) * 3, i11 = (yb * n + xb) * 3;
  const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
  return [
    d[i00] * w00 + d[i10] * w10 + d[i01] * w01 + d[i11] * w11,
    d[i00 + 1] * w00 + d[i10 + 1] * w10 + d[i01 + 1] * w01 + d[i11 + 1] * w11,
    d[i00 + 2] * w00 + d[i10 + 2] * w10 + d[i01 + 2] * w01 + d[i11 + 2] * w11,
  ];
}

export function defaultCorners(bb) {
  return [[bb.x0, bb.y0], [bb.x1 + 1, bb.y0], [bb.x1 + 1, bb.y1 + 1], [bb.x0, bb.y1 + 1]];
}

/** Composite base photo + all finished surfaces into out (ImageData). */
export function composite(base, surfaces, out, ctx) {
  const W = ctx.W;
  const o = out.data;
  o.set(base.data);
  for (const s of surfaces) {
    if (s.hidden || !s.finish) continue;
    if (s._dirty || !s._cache) { renderSurface(s, ctx); s._dirty = false; }
    const c = s._cache;
    if (!c) continue;
    const { bb, bw, rgb } = c;
    const m = s.mask;
    for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) {
      const p = y * W + x, a = m[p];
      if (!a) continue;
      const i = p * 4, j = ((y - bb.y0) * bw + (x - bb.x0)) * 3;
      if (a === 255) { o[i] = rgb[j]; o[i + 1] = rgb[j + 1]; o[i + 2] = rgb[j + 2]; }
      else {
        const t = a / 255;
        o[i] += (rgb[j] - o[i]) * t;
        o[i + 1] += (rgb[j + 1] - o[i + 1]) * t;
        o[i + 2] += (rgb[j + 2] - o[i + 2]) * t;
      }
    }
  }
}
