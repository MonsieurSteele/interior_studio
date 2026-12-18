// Procedural 3D furniture. Every model fills a w x h x d box (metres) whose
// origin is the centre of its footprint on the floor, front facing +z.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MODELS, modelFor, loadModel, modelReady, modelInstance } from './models.js';

export const CATEGORY_NAMES = {
  sofa: 'Sofa', chair: 'Chair', table: 'Table', bed: 'Bed', storage: 'Storage', television: 'TV',
  rug: 'Rug', plant: 'Plant', lamp: 'Lamp', refrigerator: 'Fridge', stove: 'Stove', oven: 'Oven',
  dishwasher: 'Dishwasher', washerDryer: 'Washer / dryer', sink: 'Sink', toilet: 'Toilet',
  bathtub: 'Bathtub', fireplace: 'Fireplace', stairs: 'Stairs', object: 'Object',
};

// Simple shapes you can recolour freely. Real models (models.js) are added below.
export const STYLES = {
  sofa: [['soft', 'Soft modern'], ['block', 'Low block']],
  chair: [['armchair', 'Armchair'], ['dining', 'Dining chair']],
  table: [['dining', 'Dining table'], ['coffee', 'Coffee table'], ['round', 'Round table'], ['side', 'Side table'], ['desk', 'Desk']],
  bed: [['upholstered', 'Upholstered'], ['platform', 'Wood platform']],
  storage: [['sideboard', 'Sideboard'], ['bookshelf', 'Bookshelf'], ['wardrobe', 'Wardrobe']],
  television: [['tv', 'Flat screen']],
  rug: [['rug', 'Bordered rug'], ['plain', 'Plain rug']],
  plant: [['leafy', 'Leafy plant']],
  lamp: [['floor', 'Floor lamp']],
};
for (const [key, m] of Object.entries(MODELS)) {
  const [cat, style] = key.split(':');
  STYLES[cat].push([style, m.name]);
}
export const stylesFor = (cat) => STYLES[cat] || [['block', 'Simple']];
export const isModel = (it) => !!modelFor(it);

/** What the main / accent / wood colours mean for each category (for labels). */
export function colorRoles(cat, style) {
  const m = MODELS[`${cat}:${style}`];
  if (m) return Object.fromEntries(Object.entries(m.tint || {}).map(([role, t]) => [role, t.label]));
  switch (cat) {
    case 'sofa': case 'chair':
      return style === 'dining' ? { main: 'Frame', accent: 'Seat' } : { main: 'Fabric', accent: 'Cushions', wood: 'Legs' };
    case 'bed': return style === 'platform' ? { main: 'Wood', accent: 'Bedding' } : { main: 'Fabric', accent: 'Bedding', wood: 'Legs' };
    case 'table': case 'storage': return { main: 'Finish', accent: style === 'bookshelf' ? undefined : 'Handles' };
    case 'rug': return style === 'plain' ? { main: 'Colour' } : { main: 'Field', accent: 'Border' };
    case 'plant': return { main: 'Pot' };
    case 'lamp': return { main: 'Shade', wood: 'Stand' };
    case 'television': return {};
    default: return { main: 'Colour' };
  }
}

/** The style a scanned piece starts with, guessed from its size. Real models where one fits. */
export function defaultStyle(cat, [w, h, d]) {
  if (cat === 'chair') return w < 0.6 && h > 0.7 ? 'tufted' : 'lounge';
  if (cat === 'table') {
    if (h < 0.55) return Math.max(w, d) < 0.6 ? 'oakside' : Math.abs(w - d) < 0.2 ? 'marble' : 'stone';
    if (Math.abs(w - d) < 0.15 && w < 1.3) return 'round';
    return w < 1.5 && d < 0.8 ? 'desk' : 'dining';
  }
  if (cat === 'storage') {
    if (h > 1.5) return d < 0.45 ? (w < 1.4 ? 'cubes' : 'steel') : 'wardrobe';
    return h < 1.1 && w > 1 ? 'slatted' : 'sideboard';
  }
  if (cat === 'plant') return h > 1 ? 'tall' : 'broadleaf';
  return stylesFor(cat)[0][0];
}

/** Colours a new piece starts with. For real models, a null colour means "as the model comes". */
export function defaultColors(cat, style) {
  const m = MODELS[`${cat}:${style}`];
  if (m) {
    const c = baseColors(cat, m.fallback);
    for (const role of Object.keys(m.tint || {})) c[role] = null;
    return c;
  }
  return baseColors(cat, style);
}

/** Colour for the little dot next to a piece in lists. */
export function itemSwatch(it) {
  const m = modelFor(it);
  if (m && !(m.tint?.main && it.colors.main)) return m.swatch;
  return it.colors.main;
}

function baseColors(cat, style) {
  const c = { main: '#b9b1a4', accent: '#c96f4a', wood: '#5e3e28' };
  if (cat === 'chair' && style === 'armchair') Object.assign(c, { main: '#3f5a63', accent: '#3f5a63', wood: '#9a6b43' });
  if (cat === 'chair' && style === 'dining') Object.assign(c, { main: '#5e3e28', accent: '#c49a5a' });
  if (cat === 'table' || cat === 'storage') Object.assign(c, { main: '#c49a6c', accent: '#2e2622' });
  if (cat === 'storage' && style === 'wardrobe') c.main = '#e9e4dc';
  if (cat === 'bed') Object.assign(c, { main: style === 'platform' ? '#c49a6c' : '#7d8471', accent: '#f1ede6' });
  if (cat === 'rug') Object.assign(c, { main: '#e6dfd3', accent: '#8a4b36' });
  if (cat === 'plant') c.main = '#c96f4a';
  if (cat === 'lamp') Object.assign(c, { main: '#efe9df', wood: '#33302d' });
  if (['refrigerator', 'stove', 'oven', 'dishwasher', 'washerDryer', 'sink', 'toilet', 'bathtub'].includes(cat)) c.main = '#e9eaea';
  if (cat === 'fireplace') c.main = '#d9d4cc';
  if (cat === 'stairs') c.main = '#b48a5e';
  return c;
}

// ---------------------------------------------------------------- helpers

const geoCache = new Map();
function rgeo(w, h, d, r) {
  const k = [w, h, d, r].map((v) => v.toFixed(3)).join();
  if (!geoCache.has(k)) {
    const rr = Math.max(0.001, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
    const geo = new RoundedBoxGeometry(Math.max(w, 0.004), Math.max(h, 0.004), Math.max(d, 0.004), 3, rr);
    geo.userData.cached = true;
    geoCache.set(k, geo);
  }
  return geoCache.get(k);
}

function mesh(geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
/** rounded box from its bottom-centre */
const rb = (g, w, h, d, r, mat, x, y, z) => { const m = mesh(rgeo(w, h, d, r), mat, x, y + h / 2, z); g.add(m); return m; };
const cyl = (g, r0, r1, h, mat, x, y, z, seg = 20) => { const m = mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat, x, y + h / 2, z); g.add(m); return m; };

function mats(c) {
  return {
    fabric: new THREE.MeshStandardMaterial({ color: c.main, roughness: 0.95 }),
    fabric2: new THREE.MeshStandardMaterial({ color: new THREE.Color(c.main).multiplyScalar(1.08), roughness: 0.95 }),
    accent: new THREE.MeshStandardMaterial({ color: c.accent, roughness: 0.85 }),
    finish: new THREE.MeshStandardMaterial({ color: c.main, roughness: 0.55 }),
    wood: new THREE.MeshStandardMaterial({ color: c.wood, roughness: 0.55 }),
    metal: new THREE.MeshStandardMaterial({ color: c.accent, roughness: 0.35, metalness: 0.7 }),
    dark: new THREE.MeshStandardMaterial({ color: '#202124', roughness: 0.4 }),
  };
}

function legs4(g, w, d, h, r, mat, inset = 0.06) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, r, r * 0.75, h, mat, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 10);
}

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ---------------------------------------------------------------- builders

function sofa(g, w, h, d, c, style) {
  const m = mats(c);
  if (style === 'block') {
    const baseH = h * 0.45, armW = Math.min(0.22, w * 0.12);
    rb(g, w, baseH, d, 0.05, m.fabric, 0, 0, 0);
    rb(g, w, h, d * 0.24, 0.05, m.fabric, 0, 0, -d / 2 + d * 0.12);
    for (const s of [-1, 1]) rb(g, armW, h * 0.75, d, 0.05, m.fabric, s * (w / 2 - armW / 2), 0, 0);
    const n = w > 1.7 ? 2 : 1, iw = (w - 2 * armW) / n;
    for (let i = 0; i < n; i++) rb(g, iw - 0.01, h * 0.12, d * 0.74, 0.04, m.fabric2, -w / 2 + armW + iw * (i + 0.5), baseH, d / 2 - d * 0.37);
    return;
  }
  const legH = Math.min(0.12, h * 0.15), baseH = h * 0.26, armW = Math.min(0.2, w * 0.11);
  legs4(g, w, d, legH, 0.022, m.wood, 0.08);
  rb(g, w, baseH, d, 0.05, m.fabric, 0, legH, 0);
  rb(g, w, h - legH, d * 0.24, 0.07, m.fabric, 0, legH, -d / 2 + d * 0.12);
  for (const s of [-1, 1]) rb(g, armW, h * 0.7 - legH, d, 0.08, m.fabric, s * (w / 2 - armW / 2), legH, 0);
  const n = w > 1.6 ? 3 : w > 1.1 ? 2 : 1, iw = (w - 2 * armW) / n, seatY = legH + baseH;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + armW + iw * (i + 0.5);
    rb(g, iw - 0.012, h * 0.13, d * 0.72, 0.06, m.fabric2, x, seatY, d / 2 - d * 0.37);
    const back = rb(g, iw - 0.03, (h - seatY) * 0.78, d * 0.16, 0.07, m.fabric2, x, seatY + 0.03, -d / 2 + d * 0.24 + d * 0.08);
    back.rotation.x = -0.12;
  }
  if (c.accent) {
    for (const s of [-1, 1]) {
      const p = rb(g, Math.min(0.42, iw * 0.7), 0.4, 0.13, 0.06, m.accent, s * (w / 2 - armW - 0.26), seatY + h * 0.1, -d / 2 + d * 0.38);
      p.rotation.set(-0.2, s * -0.25, s * 0.08);
    }
  }
}

function chair(g, w, h, d, c, style) {
  const m = mats(c);
  if (style === 'dining') {
    const seatY = Math.min(0.46, h * 0.53), t = 0.032;
    for (const sx of [-1, 1]) {
      rb(g, t, h, t, 0.006, m.finish, sx * (w / 2 - t / 2), 0, -d / 2 + t / 2);
      rb(g, t, seatY, t, 0.006, m.finish, sx * (w / 2 - t / 2), 0, d / 2 - t / 2);
    }
    rb(g, w, 0.03, d, 0.01, m.finish, 0, seatY - 0.03, 0);
    rb(g, w - 0.02, 0.05, d - 0.04, 0.02, m.accent, 0, seatY, 0.01);
    for (let y = seatY + 0.16; y < h - 0.02; y += 0.13) rb(g, w - 0.04, 0.05, 0.022, 0.008, m.finish, 0, y, -d / 2 + 0.016);
    return;
  }
  sofa(g, w, h, d, { ...c, accent: null }, 'soft');
}

function table(g, w, h, d, c, style) {
  const m = mats(c);
  const top = 0.035;
  if (style === 'round' || style === 'side') {
    const r = Math.min(w, d) / 2;
    cyl(g, r, r, top, m.finish, 0, h - top, 0, 40);
    cyl(g, 0.035, 0.045, h - top, m.finish, 0, 0, 0);
    cyl(g, r * 0.45, r * 0.5, 0.025, m.finish, 0, 0, 0, 32);
    return;
  }
  rb(g, w, top, d, 0.008, m.finish, 0, h - top, 0);
  if (style === 'desk') {
    for (const s of [-1, 1]) rb(g, 0.035, h - top, d - 0.04, 0.005, m.finish, s * (w / 2 - 0.03), 0, 0);
    rb(g, Math.min(0.42, w * 0.32), 0.14, d - 0.06, 0.008, m.finish, w / 2 - 0.05 - Math.min(0.42, w * 0.32) / 2, h - top - 0.14, 0);
    rb(g, 0.1, 0.012, 0.012, 0.004, m.metal, w / 2 - 0.05 - Math.min(0.42, w * 0.32) / 2, h - top - 0.08, d / 2 - 0.025);
    return;
  }
  const leg = style === 'coffee' ? 0.04 : 0.055;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(g, leg, h - top, leg, 0.006, m.finish, sx * (w / 2 - leg - 0.03), 0, sz * (d / 2 - leg - 0.03));
  if (style === 'coffee') rb(g, w - 0.12, 0.02, d - 0.12, 0.005, m.finish, 0, h * 0.22, 0);
  else rb(g, w - 0.16, 0.08, d - 0.16, 0.005, m.finish, 0, h - top - 0.08, 0);
}

function bed(g, w, h, d, c, style) {
  const m = mats(c);
  const bedding = new THREE.MeshStandardMaterial({ color: c.accent, roughness: 0.97 });
  const duvet = new THREE.MeshStandardMaterial({ color: new THREE.Color(c.accent).multiplyScalar(0.93), roughness: 0.97 });
  const platform = style === 'platform';
  const frameH = platform ? 0.25 : 0.32, legH = platform ? 0 : 0.07;
  const head = Math.max(h, platform ? 0.75 : 0.95);
  if (!platform) legs4(g, w, d, legH, 0.025, m.wood, 0.08);
  rb(g, w, frameH - legH, d, platform ? 0.01 : 0.05, platform ? m.finish : m.fabric, 0, legH, 0);
  rb(g, w + (platform ? 0 : 0.06), head, platform ? 0.05 : 0.1, platform ? 0.01 : 0.05, platform ? m.finish : m.fabric, 0, 0, -d / 2 + 0.04);
  const mt = 0.22;
  rb(g, w - 0.06, mt, d - 0.14, 0.06, bedding, 0, frameH, 0.03);
  rb(g, w - 0.02, 0.07, d * 0.66, 0.04, duvet, 0, frameH + mt - 0.02, d / 2 - d * 0.33);
  const pw = w > 1.3 ? (w - 0.2) / 2 : w - 0.15;
  for (const x of w > 1.3 ? [-(pw / 2 + 0.04), pw / 2 + 0.04] : [0]) {
    const p = rb(g, pw, 0.14, 0.38, 0.06, bedding, x, frameH + mt - 0.03, -d / 2 + 0.34);
    p.rotation.x = -0.35;
  }
}

function storage(g, w, h, d, c, style) {
  const m = mats(c);
  const t = 0.022;
  if (style === 'bookshelf') {
    rb(g, w, h, 0.012, 0.002, m.finish, 0, 0, -d / 2 + 0.006);
    for (const s of [-1, 1]) rb(g, t, h, d, 0.004, m.finish, s * (w / 2 - t / 2), 0, 0);
    const n = Math.max(2, Math.round(h / 0.36));
    const step = (h - t) / n;
    seed = 7;
    const cols = ['#8a4b36', '#2e4a6b', '#e0b65c', '#efe9df', '#6f8f86', '#3a3735', '#c96f4a', '#9b5b6e'];
    for (let i = 0; i <= n; i++) {
      const y = i * step;
      rb(g, w - 2 * t, t, d - 0.01, 0.003, m.finish, 0, y, 0.005);
      if (i === n) break;
      let x = -w / 2 + t + 0.02;
      const end = i % 2 ? w / 2 - t - 0.25 : w / 2 - t - 0.04;
      while (x < end) {
        const bw = 0.025 + rnd() * 0.03, bh = Math.min(step - t - 0.03, 0.17 + rnd() * 0.1);
        rb(g, bw, bh, d * 0.75, 0.003, new THREE.MeshStandardMaterial({ color: cols[Math.floor(rnd() * cols.length)], roughness: 0.8 }), x + bw / 2, y + t, 0);
        x += bw + 0.004;
      }
    }
    return;
  }
  const legH = style === 'wardrobe' ? 0.06 : 0.12;
  legs4(g, w, d, legH, 0.018, m.dark, 0.05);
  rb(g, w, h - legH, d, 0.01, m.finish, 0, legH, 0);
  const n = style === 'wardrobe' ? (w > 1.1 ? 3 : 2) : Math.max(2, Math.round(w / 0.5));
  const dw = (w - 0.04) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.02 + dw * (i + 0.5);
    rb(g, dw - 0.008, h - legH - 0.05, 0.012, 0.004, m.finish, x, legH + 0.025, d / 2);
    const hy = style === 'wardrobe' ? legH + (h - legH) * 0.5 : legH + (h - legH) * 0.75;
    rb(g, 0.012, style === 'wardrobe' ? 0.3 : 0.1, 0.02, 0.005, m.metal, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), hy, d / 2 + 0.01);
  }
}

function tv(g, w, h, d) {
  const frame = new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.3 });
  const screen = new THREE.MeshStandardMaterial({ color: '#0d1117', roughness: 0.08, metalness: 0.2, emissive: '#0b1626', emissiveIntensity: 0.6 });
  const pd = Math.min(d, 0.06);
  rb(g, w, h, pd, 0.005, frame, 0, 0, 0);
  const s = mesh(new THREE.PlaneGeometry(w - 0.02, h - 0.02), screen, 0, h / 2, pd / 2 + 0.001);
  g.add(s);
}

function rug(g, w, h, d, c, style) {
  const m = mats(c);
  const t = Math.max(0.008, Math.min(h, 0.015));
  if (style === 'plain') { rb(g, w, t, d, 0.003, m.fabric, 0, 0, 0); return; }
  rb(g, w, t, d, 0.003, m.accent, 0, 0, 0);
  rb(g, w - 0.16, t + 0.002, d - 0.16, 0.003, m.fabric, 0, 0, 0);
  rb(g, w - 0.34, t + 0.004, 0.025, 0.002, m.accent, 0, 0, d / 2 - 0.17);
  rb(g, w - 0.34, t + 0.004, 0.025, 0.002, m.accent, 0, 0, -d / 2 + 0.17);
}

function plant(g, w, h, d, c) {
  const m = mats(c);
  const potH = Math.min(0.4, h * 0.25), r = Math.min(w, d) * 0.3;
  cyl(g, r, r * 0.8, potH, m.finish, 0, 0, 0, 24);
  cyl(g, 0.015, 0.02, h * 0.6, new THREE.MeshStandardMaterial({ color: '#4b3a2a' }), 0, potH, 0, 8);
  seed = 11;
  const greens = ['#3f6b3a', '#4f7d43', '#365c33', '#5b8a4c'].map((col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, side: THREE.DoubleSide }));
  const leaf = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    const y = potH + (h - potH) * (0.25 + t * 0.7);
    const a = i * 2.4, rad = (w / 2) * (0.35 + 0.55 * Math.sin(Math.PI * (0.2 + t * 0.7)));
    const s = 0.07 + rnd() * 0.06;
    const lf = new THREE.Mesh(leaf, greens[i % 4]);
    lf.scale.set(s * 1.4, s * 0.25, s);
    lf.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad * (d / w));
    lf.rotation.set(rnd() - 0.5, -a, 0.4);
    lf.castShadow = true;
    g.add(lf);
  }
}

function lamp(g, w, h, d, c) {
  const m = mats(c);
  cyl(g, w * 0.35, w * 0.38, 0.025, m.wood, 0, 0, 0, 28);
  cyl(g, 0.012, 0.012, h - 0.3, m.wood, 0, 0.025, 0, 10);
  const shade = new THREE.MeshStandardMaterial({ color: c.main, roughness: 0.9, emissive: '#ffd59a', emissiveIntensity: 0.35, side: THREE.DoubleSide });
  const s = cyl(g, w * 0.3, w * 0.48, 0.32, shade, 0, h - 0.32, 0, 32);
  s.geometry = new THREE.CylinderGeometry(w * 0.3, w * 0.48, 0.32, 32, 1, true);
  const light = new THREE.PointLight('#ffd7a0', 0.8, 4, 2);
  light.position.set(0, h - 0.25, 0);
  g.add(light);
}

function generic(g, w, h, d, c, cat) {
  const m = mats(c);
  const body = new THREE.MeshStandardMaterial({ color: c.main, roughness: cat === 'fireplace' ? 0.9 : 0.4, metalness: cat === 'refrigerator' ? 0.25 : 0 });
  if (cat === 'stairs') {
    const n = Math.max(3, Math.round(h / 0.18));
    for (let i = 0; i < n; i++) rb(g, w, (h * (i + 1)) / n, d / n, 0.005, body, 0, 0, -d / 2 + (d / n) * (n - i - 0.5));
    return;
  }
  if (cat === 'bathtub') {
    rb(g, w, h, d, 0.06, body, 0, 0, 0);
    rb(g, w - 0.12, 0.02, d - 0.12, 0.08, new THREE.MeshStandardMaterial({ color: '#cfd6d8', roughness: 0.2 }), 0, h - 0.015, 0);
    return;
  }
  rb(g, w, h, d, Math.min(0.03, w / 4), body, 0, 0, 0);
  if (cat === 'refrigerator') {
    rb(g, w - 0.02, 0.006, 0.005, 0.002, m.dark, 0, h * 0.62, d / 2);
    for (const y of [h * 0.75, h * 0.35]) rb(g, 0.02, 0.28, 0.03, 0.006, m.dark, w / 2 - 0.06, y, d / 2 + 0.01);
  } else if (cat === 'stove' || cat === 'oven') {
    rb(g, w - 0.02, 0.008, d - 0.02, 0.003, m.dark, 0, h, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.08, 0.08, 0.006, m.dark, sx * w * 0.22, h + 0.006, sz * d * 0.22, 24);
    rb(g, w * 0.8, h * 0.45, 0.01, 0.005, m.dark, 0, h * 0.2, d / 2);
  } else if (cat === 'fireplace') {
    rb(g, w * 0.55, h * 0.5, 0.02, 0.01, m.dark, 0, h * 0.1, d / 2);
  } else if (cat === 'washerDryer') {
    const door = new THREE.MeshStandardMaterial({ color: '#2a3036', roughness: 0.15 });
    const dd = mesh(new THREE.CylinderGeometry(w * 0.28, w * 0.28, 0.02, 32), door, 0, h * 0.45, d / 2 + 0.005);
    dd.rotation.x = Math.PI / 2;
    g.add(dd);
  }
}

/** Build a THREE.Group for a design item. */
export function buildFurniture(it) {
  const m = modelFor(it);
  if (m) return buildModel(it, m);
  const g = new THREE.Group();
  const [w, h, d] = it.size;
  const c = it.colors;
  switch (it.category) {
    case 'sofa': sofa(g, w, h, d, c, it.style); break;
    case 'chair': chair(g, w, h, d, c, it.style); break;
    case 'table': table(g, w, h, d, c, it.style); break;
    case 'bed': bed(g, w, h, d, c, it.style); break;
    case 'storage': storage(g, w, h, d, c, it.style); break;
    case 'television': tv(g, w, h, d); break;
    case 'rug': rug(g, w, h, d, c, it.style); break;
    case 'plant': plant(g, w, h, d, c); break;
    case 'lamp': lamp(g, w, h, d, c); break;
    default: generic(g, w, h, d, c, it.category);
  }
  if (it.category === 'rug') g.traverse((o) => { o.castShadow = false; });
  return g;
}

/**
 * A real model. If the file is still loading, the group shows the matching simple
 * shape and swaps in the model when it arrives (the group itself stays the same,
 * so its position, turn and click target are kept).
 */
function buildModel(it, m) {
  const rec = modelReady(m);
  if (rec) {
    const g = new THREE.Group();
    g.add(modelInstance(m, rec, it.size, it.colors));
    return g;
  }
  const colors = { ...baseColors(it.category, m.fallback) };
  for (const [k, v] of Object.entries(it.colors || {})) if (v) colors[k] = v;
  const g = buildFurniture({ ...it, style: m.fallback, colors });
  g.userData.loading = true;
  loadModel(m).then((r) => {
    if (!g.parent) return; // removed or rebuilt meanwhile
    for (const c of [...g.children]) {
      c.traverse((o) => { if (o.geometry && !o.geometry.userData.cached) o.geometry.dispose(); o.material?.dispose?.(); });
      g.remove(c);
    }
    g.add(modelInstance(m, r, it.size, it.colors));
    g.traverse((o) => (o.userData.pick = g.userData.pick));
    delete g.userData.loading;
  }, (err) => console.warn(`Could not load model ${m.file}`, err));
  return g;
}

/** Load the files for these items ahead of time (e.g. before rendering thumbnails). */
export function preloadModels(items) {
  return Promise.allSettled(items.map(modelFor).filter(Boolean).map(loadModel));
}

/** Catalogue of things you can add. */
const SIMPLE_LIBRARY = [
  { category: 'sofa', style: 'soft', size: [2.1, 0.82, 0.92] },
  { category: 'sofa', style: 'block', size: [2.2, 0.7, 0.98] },
  { category: 'chair', style: 'armchair', size: [0.82, 0.84, 0.84] },
  { category: 'chair', style: 'dining', size: [0.46, 0.86, 0.52] },
  { category: 'table', style: 'coffee', size: [1.1, 0.42, 0.6] },
  { category: 'table', style: 'dining', size: [1.8, 0.75, 0.9] },
  { category: 'table', style: 'round', size: [1.05, 0.75, 1.05] },
  { category: 'table', style: 'side', size: [0.45, 0.55, 0.45] },
  { category: 'table', style: 'desk', size: [1.3, 0.75, 0.65] },
  { category: 'bed', style: 'upholstered', size: [1.6, 1.1, 2.1] },
  { category: 'bed', style: 'platform', size: [1.6, 0.8, 2.05] },
  { category: 'storage', style: 'sideboard', size: [1.6, 0.78, 0.45] },
  { category: 'storage', style: 'bookshelf', size: [0.9, 1.9, 0.35] },
  { category: 'storage', style: 'wardrobe', size: [1.2, 2.1, 0.6] },
  { category: 'television', style: 'tv', size: [1.25, 0.72, 0.06], y: 0.8 },
  { category: 'rug', style: 'rug', size: [2.4, 0.01, 1.7] },
  { category: 'plant', style: 'leafy', size: [0.7, 1.5, 0.7] },
  { category: 'lamp', style: 'floor', size: [0.45, 1.6, 0.45] },
];
const ORDER = ['sofa', 'chair', 'table', 'bed', 'storage', 'television', 'rug', 'plant', 'lamp'];
export const LIBRARY = [
  ...SIMPLE_LIBRARY,
  ...Object.entries(MODELS).map(([key, m]) => {
    const [category, style] = key.split(':');
    return { category, style, size: [...m.size], real: true };
  }),
].sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || (b.real ? 1 : 0) - (a.real ? 1 : 0));

export function itemLabel(it) {
  const cat = CATEGORY_NAMES[it.category] || it.category;
  const st = STYLES[it.category] && stylesFor(it.category).find(([k]) => k === it.style);
  if (!st) return cat;
  const name = st[1];
  const word = cat.toLowerCase();
  if (name.toLowerCase().includes(word) || ['chair', 'storage', 'table', 'plant'].includes(it.category)) return name;
  return `${name} ${it.category === 'television' ? 'TV' : word}`;
}
