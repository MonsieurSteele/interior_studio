// Procedural, seamlessly tiling material textures (512x512) with mip levels.

import { hexToRgb, toLin } from './color.js';

const S = 512;

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise with integer periods px, py over the 512 tile. */
function noise(px, py, seed) {
  const r = rng(seed);
  const g = new Float32Array(px * py).map(() => r());
  return (x, y) => {
    const fx = (x / S) * px, fy = (y / S) * py;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    let tx = fx - x0, ty = fy - y0;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const xa = ((x0 % px) + px) % px, xb = (xa + 1) % px;
    const ya = ((y0 % py) + py) % py, yb = (ya + 1) % py;
    const a = g[ya * px + xa], b = g[ya * px + xb], c = g[yb * px + xa], d = g[yb * px + xb];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

function fbm(px, py, seed, oct = 4) {
  const ns = [];
  for (let o = 0; o < oct; o++) ns.push(noise(px << o, py << o, seed + o * 101));
  return (x, y) => {
    let v = 0, amp = 0.5, tot = 0;
    for (const n of ns) { v += n(x, y) * amp; tot += amp; amp *= 0.5; }
    return v / tot;
  };
}

const mix = (a, b, t) => a + (b - a) * t;

function make(fn) {
  const d = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * S + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  return d;
}

// ---- generators -------------------------------------------------------

function planks(colors, { rows = 8, seed = 1, gap = '#3b2a1c', grainK = 0.32 } = {}) {
  const r = rng(seed);
  const rowH = S / rows;
  const cols = colors.map(hexToRgb);
  const gapC = hexToRgb(gap);
  // each row: sorted seam positions (wrap around), and per-plank colour
  const rowData = [];
  for (let i = 0; i < rows; i++) {
    const n = 1 + Math.floor(r() * 2); // 1-2 seams per row
    const off = r() * S;
    const seams = [];
    for (let k = 0; k < n; k++) seams.push((off + (k * S) / n + r() * 40) % S);
    seams.sort((a, b) => a - b);
    const tints = seams.map(() => ({ c: cols[Math.floor(r() * cols.length)], k: 0.9 + r() * 0.2, s: r() * 1000 }));
    rowData.push({ seams, tints });
  }
  const grain = fbm(4, 48, seed + 7, 4);
  const knot = fbm(8, 8, seed + 3, 3);
  return make((x, y) => {
    const row = Math.floor(y / rowH);
    const yy = y - row * rowH;
    const { seams, tints } = rowData[row];
    let idx = seams.length - 1;
    for (let k = 0; k < seams.length; k++) if (x >= seams[k]) idx = k;
    const nearSeam = seams.some((s) => Math.abs(x - s) < 1.2 || Math.abs(x - s - S) < 1.2 || Math.abs(x - s + S) < 1.2);
    if (yy < 1.5 || nearSeam) return gapC;
    const t = tints[idx];
    const gv = grain(x, (y + t.s) % S);
    const streak = 0.5 + 0.5 * Math.sin(gv * 30);
    const kv = knot(x, y);
    const k = t.k * (1 - grainK / 2 + grainK * streak) * (0.92 + kv * 0.16) * (yy < 3 ? 0.9 : 1);
    return [t.c[0] * k, t.c[1] * k, t.c[2] * k];
  });
}

function slats(color, gap, count = 16) {
  const c = hexToRgb(color), g = hexToRgb(gap);
  const w = S / count;
  const grain = fbm(48, 2, 11, 4);
  return make((x, y) => {
    const xx = x % w;
    if (xx < w * 0.22) return g.map((v) => v * (0.85 + (xx / (w * 0.22)) * 0.15));
    const gv = 0.5 + 0.5 * Math.sin(grain(x, y) * 26);
    const edge = xx > w * 0.9 ? 0.88 : 1;
    const k = (0.86 + gv * 0.22) * edge;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
}

function tiles({ tw, th, color, grout, stagger = false, vary = 0.06, gw = 3, seed = 4, colors }) {
  const c = hexToRgb(color), gr = hexToRgb(grout);
  const r = rng(seed);
  const nx = S / tw, ny = S / th;
  const tint = Array.from({ length: nx * ny }, () => 1 - vary / 2 + r() * vary);
  const pick = Array.from({ length: nx * ny }, () => (colors ? hexToRgb(colors[Math.floor(r() * colors.length)]) : c));
  const fine = fbm(16, 16, seed + 9, 3);
  return make((x, y) => {
    const row = Math.floor(y / th);
    const xs = stagger && row % 2 ? (x + tw / 2) % S : x;
    const col = Math.floor(xs / tw);
    const lx = xs - col * tw, ly = y - row * th;
    if (lx < gw || ly < gw) return gr;
    const i = row * nx + col;
    const k = tint[i] * (0.96 + fine(x, y) * 0.08);
    // soft bevel
    const b = lx < gw + 2 || ly < gw + 2 ? 0.93 : lx > tw - 2 || ly > th - 2 ? 1.04 : 1;
    const cc = pick[i];
    return [cc[0] * k * b, cc[1] * k * b, cc[2] * k * b];
  });
}

function marble(base, vein, seed = 5) {
  const b = hexToRgb(base), v = hexToRgb(vein);
  const turb = fbm(4, 4, seed, 5);
  const cloud = fbm(3, 3, seed + 2, 3);
  return make((x, y) => {
    const t = Math.abs(Math.sin(((x + y) / S) * Math.PI * 2 * 2 + turb(x, y) * 9));
    const vn = Math.pow(1 - t, 10);
    const cl = 0.94 + cloud(x, y) * 0.08;
    return [mix(b[0] * cl, v[0], vn), mix(b[1] * cl, v[1], vn), mix(b[2] * cl, v[2], vn)];
  });
}

function speckle(base, chips, seed = 6) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  const r = rng(seed);
  for (let i = 0; i < 420; i++) {
    const x = r() * S, y = r() * S, rad = 2 + r() * 9, rot = r() * 6;
    ctx.fillStyle = chips[Math.floor(r() * chips.length)];
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      ctx.save();
      ctx.translate(x + ox, y + oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(-rad, 0);
      ctx.lineTo(0, -rad * 0.7);
      ctx.lineTo(rad * 0.8, rad * 0.2);
      ctx.lineTo(-rad * 0.2, rad * 0.8);
      ctx.fill();
      ctx.restore();
    }
  }
  const d = ctx.getImageData(0, 0, S, S).data;
  const n = fbm(8, 8, seed, 3);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, k = 0.96 + n(x, y) * 0.08;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
  }
  return d;
}

function grain(base, amount, period, seed) {
  const b = hexToRgb(base);
  const n1 = fbm(period, period, seed, 4);
  const n2 = fbm(4, 4, seed + 1, 3);
  const r = rng(seed + 2);
  return make((x, y) => {
    const k = 1 - amount / 2 + amount * (n1(x, y) * 0.6 + n2(x, y) * 0.4) + (r() - 0.5) * amount * 0.5;
    return [b[0] * k, b[1] * k, b[2] * k];
  });
}

function stripes(a, b, n = 8) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const w = S / n;
  const f = fbm(32, 32, 3, 2);
  return make((x, y) => {
    const t = x % w < w * 0.55 ? A : B;
    const k = 0.98 + f(x, y) * 0.04;
    return [t[0] * k, t[1] * k, t[2] * k];
  });
}

function trellis(bg, line) {
  const B = hexToRgb(bg), L = hexToRgb(line);
  const p = S / 4;
  return make((x, y) => {
    const u = ((x + y) % p) / p, v = ((x - y + S) % p) / p;
    const d = Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5));
    const t = Math.max(0, 1 - d * 40);
    return [mix(B[0], L[0], t), mix(B[1], L[1], t), mix(B[2], L[2], t)];
  });
}

function parquet(colors, seed = 8) {
  const cols = colors.map(hexToRgb);
  const r = rng(seed);
  const C = 128, n = 4, pw = C / n; // 4 strips per square, squares alternate direction
  const tints = Array.from({ length: 256 }, () => ({ c: cols[Math.floor(r() * cols.length)], k: 0.88 + r() * 0.22, s: r() * 400 }));
  const gr = fbm(32, 32, seed + 1, 3);
  return make((x, y) => {
    const cx = Math.floor(x / C), cy = Math.floor(y / C);
    const lx = x - cx * C, ly = y - cy * C;
    const horiz = (cx + cy) % 2 === 0;
    const across = horiz ? ly : lx;
    const along = horiz ? lx : ly;
    const strip = Math.floor(across / pw);
    if (across - strip * pw < 1.5 || along < 1.5) return [74, 55, 38];
    const t = tints[(cy * 4 + cx) * n + strip];
    const g = gr(horiz ? (x * 0.2 + t.s) % S : x, horiz ? y : (y * 0.2 + t.s) % S);
    const k = t.k * (0.86 + (0.5 + 0.5 * Math.sin(g * 30)) * 0.22);
    return [t.c[0] * k, t.c[1] * k, t.c[2] * k];
  });
}

// ---- catalogue --------------------------------------------------------

export const MATERIALS = [
  { id: 'oak', name: 'Light oak', group: 'Floors', reps: 3, m: 1.45, rough: 0.55, gen: () => planks(['#c9a072', '#bd9061', '#d4ac7c', '#b68655'], { seed: 2, gap: '#6b4f35' }) },
  { id: 'walnut', name: 'Walnut', group: 'Floors', reps: 3, m: 1.45, rough: 0.5, gen: () => planks(['#6c4a32', '#5d3f2a', '#7b5539', '#53371f'], { seed: 3, gap: '#2c1d13' }) },
  { id: 'greywash', name: 'Grey wash', group: 'Floors', reps: 3, m: 1.45, rough: 0.6, gen: () => planks(['#b3aaa0', '#a39a90', '#bdb4a9', '#988e84'], { seed: 9, gap: '#6c645c', grainK: 0.22 }) },
  { id: 'parquet', name: 'Parquet', group: 'Floors', reps: 4, m: 1.1, rough: 0.5, gen: () => parquet(['#c59a6a', '#b48858', '#d0a777']) },
  { id: 'marble', name: 'White marble', group: 'Floors', reps: 2, m: 1.2, rough: 0.22, gen: () => marble('#efece7', '#8e8a86') },
  { id: 'terrazzo', name: 'Terrazzo', group: 'Floors', reps: 3, m: 1.0, rough: 0.35, gen: () => speckle('#e7e0d6', ['#c66a4a', '#8a9a7b', '#3d3d3d', '#d9b46a', '#b8b0a6']) },
  { id: 'checker', name: 'Checkerboard', group: 'Floors', reps: 3, m: 2.4, rough: 0.3, gen: () => checker() },
  { id: 'terracotta', name: 'Terracotta tile', group: 'Floors', reps: 4, m: 1.0, rough: 0.7, gen: () => tiles({ tw: 128, th: 128, color: '#b8643f', grout: '#d9cbb8', vary: 0.22, gw: 4, colors: ['#b8643f', '#a85a37', '#c27149', '#ad5f3c'] }) },
  { id: 'concrete', name: 'Polished concrete', group: 'Floors', reps: 2, m: 2.5, rough: 0.45, gen: () => grain('#a9a6a1', 0.18, 6, 12) },
  { id: 'carpet', name: 'Wool carpet', group: 'Floors', reps: 6, m: 0.6, rough: 0.98, gen: () => grain('#cfc5b5', 0.16, 64, 13) },
  { id: 'subway', name: 'Subway tile', group: 'Walls', reps: 3, m: 0.6, rough: 0.25, gen: () => tiles({ tw: 128, th: 64, color: '#f2f0ec', grout: '#cfcac3', stagger: true, vary: 0.05, gw: 3 }) },
  { id: 'zellige', name: 'Green zellige', group: 'Walls', reps: 5, m: 0.45, rough: 0.2, gen: () => tiles({ tw: 128, th: 128, color: '#4f7a68', grout: '#e3ddd2', vary: 0.3, gw: 3, colors: ['#4f7a68', '#5d8a76', '#436b5a', '#6a9582'] }) },
  { id: 'brick', name: 'Red brick', group: 'Walls', reps: 3, m: 0.9, rough: 0.9, gen: () => tiles({ tw: 128, th: S / 12, color: '#9c4a34', grout: '#cdbfae', stagger: true, vary: 0.25, gw: 5, colors: ['#9c4a34', '#8a3f2c', '#a95a40', '#7d3a29'] }) },
  { id: 'slats', name: 'Oak slats', group: 'Walls', reps: 2, m: 0.95, rough: 0.6, gen: () => slats('#c29a6b', '#2a221c') },
  { id: 'stripes', name: 'Sage stripes', group: 'Walls', reps: 3, m: 0.95, rough: 0.9, gen: () => stripes('#a6b59a', '#efeadf') },
  { id: 'trellis', name: 'Trellis paper', group: 'Walls', reps: 3, m: 1.0, rough: 0.9, gen: () => trellis('#e9e2d5', '#b9a27e') },
  { id: 'limewash', name: 'Limewash', group: 'Walls', reps: 1, m: 2.5, rough: 0.95, gen: () => grain('#d9cfc1', 0.22, 3, 14) },
];

function checker() {
  const a = hexToRgb('#efebe4'), b = hexToRgb('#2f2d2b');
  const f = fbm(4, 4, 21, 4);
  return make((x, y) => {
    const tx = Math.floor(x / 64), ty = Math.floor(y / 64);
    const lx = x % 64, ly = y % 64;
    if (lx < 1 || ly < 1) return [150, 146, 140];
    const c = (tx + ty) % 2 ? b : a;
    const k = 0.95 + f(x, y) * 0.1;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
}

const cache = new Map();

/** Returns { srgb (RGBA bytes), levels: [{size, data: Float32Array linear rgb}] } */
export function getTexture(id) {
  if (cache.has(id)) return cache.get(id);
  const def = MATERIALS.find((m) => m.id === id);
  const srgb = def.gen();
  const base = new Float32Array(S * S * 3);
  for (let p = 0; p < S * S; p++) {
    base[p * 3] = toLin[srgb[p * 4]];
    base[p * 3 + 1] = toLin[srgb[p * 4 + 1]];
    base[p * 3 + 2] = toLin[srgb[p * 4 + 2]];
  }
  const levels = [{ size: S, data: base }];
  let size = S, prev = base;
  while (size > 8) {
    const n = size / 2;
    const d = new Float32Array(n * n * 3);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      for (let c = 0; c < 3; c++) {
        const i = (y * 2 * size + x * 2) * 3 + c;
        d[(y * n + x) * 3 + c] = (prev[i] + prev[i + 3] + prev[i + size * 3] + prev[i + size * 3 + 3]) / 4;
      }
    }
    levels.push({ size: n, data: d });
    size = n; prev = d;
  }
  const mean = levels[levels.length - 1].data;
  const tex = { srgb, levels, mean: [mean[0], mean[1], mean[2]] };
  cache.set(id, tex);
  return tex;
}

export function textureThumb(id, px = 96) {
  const t = getTexture(id);
  const src = document.createElement('canvas');
  src.width = src.height = S;
  src.getContext('2d').putImageData(new ImageData(t.srgb, S, S), 0, 0);
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  cv.getContext('2d').drawImage(src, 0, 0, S, S, 0, 0, px, px);
  return cv;
}
