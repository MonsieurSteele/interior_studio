// Region selection: smart select (edge-aware flood fill), polygon fill, brush.
// Masks are Uint8Array(W*H), 0 = outside, 255 = inside, soft values on edges.

import { rgbToLab, toLin } from '../shared/color.js';

/** Pre-compute per-pixel features from the original photo. */
export function computeFeatures(img) {
  const { width: W, height: H, data } = img;
  const n = W * H;
  // 3x3 box blur to suppress sensor noise before segmentation
  const blur = new Float32Array(n * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          const i = (yy * W + xx) * 4;
          r += data[i]; g += data[i + 1]; b += data[i + 2]; c++;
        }
      }
      const o = (y * W + x) * 3;
      blur[o] = r / c; blur[o + 1] = g / c; blur[o + 2] = b / c;
    }
  }
  const lab = new Float32Array(n * 3);
  const lum = new Float32Array(n); // linear luminance from the unblurred photo
  for (let p = 0; p < n; p++) {
    const [L, a, b] = rgbToLab(blur[p * 3] | 0, blur[p * 3 + 1] | 0, blur[p * 3 + 2] | 0);
    lab[p * 3] = L; lab[p * 3 + 1] = a; lab[p * 3 + 2] = b;
    const i = p * 4;
    lum[p] = 0.2126 * toLin[data[i]] + 0.7152 * toLin[data[i + 1]] + 0.0722 * toLin[data[i + 2]];
  }
  // Sobel gradient magnitude on L
  const grad = new Float32Array(n);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      const L = (q) => lab[q * 3];
      const gx = L(p - W + 1) + 2 * L(p + 1) + L(p + W + 1) - L(p - W - 1) - 2 * L(p - 1) - L(p + W - 1);
      const gy = L(p + W - 1) + 2 * L(p + W) + L(p + W + 1) - L(p - W - 1) - 2 * L(p - W) - L(p - W + 1);
      grad[p] = Math.hypot(gx, gy) / 4;
    }
  }
  return { W, H, lab, lum, grad };
}

/** Edge-aware flood fill from (sx, sy). tol ~ 5..60 (Lab units). */
export function smartSelect(feat, sx, sy, tol, o = {}) {
  const { W, H, lab, grad } = feat;
  sx = Math.max(0, Math.min(W - 1, Math.round(sx)));
  sy = Math.max(0, Math.min(H - 1, Math.round(sy)));
  // seed colour = mean of a 5x5 window
  let sL = 0, sa = 0, sb = 0, c = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = sx + dx, y = sy + dy;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const q = (y * W + x) * 3;
    sL += lab[q]; sa += lab[q + 1]; sb += lab[q + 2]; c++;
  }
  sL /= c; sa /= c; sb /= c;

  const n = W * H;
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  const tol2 = tol * tol;
  const step = (o.s0 ?? 1.5) + tol * (o.s1 ?? 0.22); // max colour jump between neighbours
  const step2 = step * step;
  const edge = (o.e0 ?? 3) + tol * (o.e1 ?? 0.35); // gradient that counts as a hard edge
  let head = 0, tail = 0;
  const start = sy * W + sx;
  queue[tail++] = start;
  seen[start] = 1;
  while (head < tail) {
    const p = queue[head++];
    const x = p % W, y = (p / W) | 0;
    const pL = lab[p * 3], pa = lab[p * 3 + 1], pb = lab[p * 3 + 2];
    for (let k = 0; k < 4; k++) {
      let q;
      if (k === 0) { if (x === 0) continue; q = p - 1; }
      else if (k === 1) { if (x === W - 1) continue; q = p + 1; }
      else if (k === 2) { if (y === 0) continue; q = p - W; }
      else { if (y === H - 1) continue; q = p + W; }
      if (seen[q]) continue;
      const qL = lab[q * 3], qa = lab[q * 3 + 1], qb = lab[q * 3 + 2];
      // distance to seed (lightness weighted down: walls have shading)
      const dL = (qL - sL) * (o.lw ?? 0.45), da = qa - sa, db = qb - sb;
      if (dL * dL + da * da + db * db > tol2) continue;
      const eL = qL - pL, ea = qa - pa, eb = qb - pb;
      if (eL * eL + ea * ea + eb * eb > step2) continue;
      if (grad[q] > edge) continue;
      seen[q] = 1;
      queue[tail++] = q;
    }
  }
  // close small gaps, then fill tiny holes
  let m = dilate(seen, W, H, 2);
  m = erode(m, W, H, 2);
  return feather(m, W, H);
}

function dilate(src, W, H, r) {
  const tmp = new Uint8Array(W * H);
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    let cnt = 0;
    const row = y * W;
    for (let x = -r; x < W; x++) {
      const a = x + r;
      if (a < W && src[row + a]) cnt++;
      const b = x - r - 1;
      if (b >= 0 && src[row + b]) cnt--;
      if (x >= 0) tmp[row + x] = cnt > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < W; x++) {
    let cnt = 0;
    for (let y = -r; y < H; y++) {
      const a = y + r;
      if (a < H && tmp[a * W + x]) cnt++;
      const b = y - r - 1;
      if (b >= 0 && tmp[b * W + x]) cnt--;
      if (y >= 0) out[y * W + x] = cnt > 0 ? 1 : 0;
    }
  }
  return out;
}

function erode(src, W, H, r) {
  const inv = new Uint8Array(W * H);
  for (let i = 0; i < inv.length; i++) inv[i] = src[i] ? 0 : 1;
  const d = dilate(inv, W, H, r);
  for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1;
  return d;
}

/** binary (0/1) -> soft 0..255 with a 1px blurred edge */
function feather(bin, W, H) {
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          s += bin[yy * W + xx]; c++;
        }
      }
      out[y * W + x] = Math.round((s / c) * 255);
    }
  }
  return out;
}

/** Rasterise polygons (array of [[x,y],...]) into a soft mask. */
export function polygonMask(W, H, polys, holes = []) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff';
  for (const poly of polys) {
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'destination-out';
  for (const poly of holes) {
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  const d = ctx.getImageData(0, 0, W, H).data;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3];
  return m;
}

/** Merge src into dst. mode 'add' or 'sub'. */
export function combine(dst, src, mode) {
  if (mode === 'sub') {
    for (let i = 0; i < dst.length; i++) {
      const v = 255 - src[i];
      if (v < dst[i]) dst[i] = v;
    }
  } else {
    for (let i = 0; i < dst.length; i++) if (src[i] > dst[i]) dst[i] = src[i];
  }
}

/** Soft round brush stamp. */
export function stamp(mask, W, H, cx, cy, r, erase) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
  const soft = Math.max(1.5, r * 0.25);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > r) continue;
      const a = Math.round(255 * Math.min(1, (r - d) / soft));
      const p = y * W + x;
      if (erase) { const v = 255 - a; if (v < mask[p]) mask[p] = v; }
      else if (a > mask[p]) mask[p] = a;
    }
  }
}

/** Bounding box of non-zero mask pixels, or null. */
export function maskBBox(mask, W, H) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      if (mask[row + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}
