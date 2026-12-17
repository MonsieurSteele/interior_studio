import { computeFeatures, smartSelect, polygonMask, combine, stamp, maskBBox } from './mask.js';
import { composite, defaultCorners } from './render.js';
import { MATERIALS, textureThumb } from '../shared/textures.js';
import { FURNITURE, FABRICS, WOODS, ACCENTS, furnitureDef, drawItem, itemSize, furnitureThumb } from './furniture.js';
import { PAINTS, paintName } from '../shared/palette.js';
import { drawSampleRoom } from './sample.js';
import { saveState, loadState } from '../shared/store.js';

const $ = (s) => document.querySelector(s);
const view = $('#view');
const vctx = view.getContext('2d');
const MAX = 1400;

const S = {
  W: 0, H: 0, base: null, baseCv: null, feat: null, comp: null, compCv: null,
  surfaces: [], sel: null, items: [], selItem: null,
  tool: 'move', mode: 'add', tol: 22, brush: 26,
  compare: false, split: 0.5, tab: 'surfaces', poly: [], persp: false,
  dirty: true, hover: null,
};
let uid = 1;
const undoStack = [], redoStack = [];

// ---------------------------------------------------------------- photo

function setBase(src, w, h) {
  const k = Math.min(1, MAX / Math.max(w, h));
  const W = Math.round(w * k), H = Math.round(h * k);
  S.W = W; S.H = H;
  S.baseCv = document.createElement('canvas');
  S.baseCv.width = W; S.baseCv.height = H;
  const bctx = S.baseCv.getContext('2d', { willReadFrequently: true });
  if (src instanceof ImageData) bctx.putImageData(src, 0, 0);
  else bctx.drawImage(src, 0, 0, W, H);
  S.base = bctx.getImageData(0, 0, W, H);
  S.feat = computeFeatures(S.base);
  S.comp = new ImageData(W, H);
  S.compCv = document.createElement('canvas');
  S.compCv.width = W; S.compCv.height = H;
  view.width = W; view.height = H;
  S.surfaces = []; S.items = []; S.sel = null; S.selItem = null; S.poly = [];
  undoStack.length = 0; redoStack.length = 0;
  S.dirty = true;
}

async function withBusy(fn) {
  $('#busy').hidden = false;
  await new Promise((r) => setTimeout(r, 30));
  try { await fn(); } finally { $('#busy').hidden = true; }
}

async function loadPhoto(file) {
  await withBusy(async () => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    setBase(img, img.naturalWidth, img.naturalHeight);
    URL.revokeObjectURL(url);
  });
  setTool('wand');
  setTab('surfaces');
  changed();
  flash('Tap a wall to select it, then pick a paint colour.');
}

function loadSample(demo = true) {
  const { canvas, surfaces } = drawSampleRoom();
  setBase(canvas, canvas.width, canvas.height);
  for (const d of surfaces) {
    const s = newSurface(d.name);
    s.mask = polygonMask(S.W, S.H, d.polys, d.holes);
    if (d.corners) s.corners = d.corners;
  }
  if (demo) {
    const byName = (n) => S.surfaces.find((s) => s.name === n);
    byName('Back wall').finish = { kind: 'paint', color: '#a7b39a' };
    byName('Floor').finish = { kind: 'material', id: 'oak', reps: 4, aspect: 1, rotate: false };
    addItem('rug', 700, 900, true);
    addItem('sofa', 760, 745, true);
    addItem('plant', 1085, 700, true);
    addItem('lamp', 430, 735, true);
    addItem('art', 870, 440, true);
    S.selItem = null;
    S.sel = byName('Back wall').id;
  }
  S.surfaces.forEach((s) => (s._dirty = true));
  S.dirty = true;
}

// ---------------------------------------------------------------- model

function newSurface(name) {
  const s = { id: uid++, name: name || `Surface ${S.surfaces.length + 1}`, mask: new Uint8Array(S.W * S.H), finish: null, shade: 1, bright: 1, hidden: false };
  S.surfaces.push(s);
  S.sel = s.id;
  return s;
}
const selSurface = () => S.surfaces.find((s) => s.id === S.sel) || null;
const selItem = () => S.items.find((i) => i.id === S.selItem) || null;

function maskChanged(s) { s._bbox = null; s._dirty = true; s._ov = null; S.dirty = true; }
function finishChanged(s) { s._dirty = true; S.dirty = true; }

/** copy-on-write so undo snapshots can share mask buffers */
function editableMask(s) { s.mask = s.mask.slice(); return s.mask; }

function ensureSurface() {
  return selSurface() || newSurface();
}

function snapshot() {
  return {
    surfaces: S.surfaces.map((s) => ({ ...s, finish: s.finish && { ...s.finish }, corners: s.corners && s.corners.map((c) => [...c]), _cache: null, _ov: null })),
    items: S.items.map((i) => ({ ...i })), sel: S.sel, selItem: S.selItem,
  };
}
function restore(snap) {
  S.surfaces = snap.surfaces.map((s) => ({ ...s, _dirty: true, _bbox: null }));
  S.items = snap.items.map((i) => ({ ...i }));
  S.sel = snap.sel; S.selItem = snap.selItem;
  S.dirty = true;
}
function pushHistory() {
  undoStack.push(snapshot());
  if (undoStack.length > 40) undoStack.shift();
  redoStack.length = 0;
  updateUndo();
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
  changed();
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
  changed();
}
function updateUndo() {
  $('#undo').disabled = !undoStack.length;
  $('#redo').disabled = !redoStack.length;
}

function changed(panel = true) {
  S.dirty = true;
  requestDraw();
  if (panel) renderPanel();
  updateUndo();
  scheduleSave();
}

function addItem(type, x, y, quiet) {
  const def = furnitureDef(type);
  const scale = (def.fr * S.W) / def.w;
  const pos = { floor: [S.W / 2, S.H * 0.82], rug: [S.W / 2, S.H * 0.95], wall: [S.W / 2, S.H * 0.42], ceiling: [S.W / 2, S.H * 0.38] }[def.place];
  const it = { id: uid++, type, x: x ?? pos[0], y: y ?? pos[1], scale, rot: 0, flip: false, main: def.main, accent: def.accent, wood: def.wood };
  if (!quiet) pushHistory();
  if (def.place === 'rug') S.items.unshift(it); else S.items.push(it);
  S.selItem = it.id;
  return it;
}

async function addImageItem(file) {
  const url = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
  const img = new Image(); img.src = url; await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  pushHistory();
  const it = { id: uid++, type: 'image', src: url, img, w, h, x: S.W / 2, y: S.H * 0.82, scale: (S.W * 0.25) / w, rot: 0, flip: false };
  S.items.push(it);
  S.selItem = it.id;
  setTool('move');
  changed();
}

// ---------------------------------------------------------------- drawing

let raf = 0;
function requestDraw() { if (!raf) raf = requestAnimationFrame(draw); }

function overlayFor(s) {
  if (s._ov) return s._ov;
  const cv = document.createElement('canvas');
  cv.width = S.W; cv.height = S.H;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S.W, S.H);
  const d = img.data, m = s.mask;
  for (let p = 0; p < m.length; p++) {
    if (!m[p]) continue;
    d[p * 4] = 255; d[p * 4 + 1] = 90; d[p * 4 + 2] = 54; d[p * 4 + 3] = m[p] * 0.45;
  }
  ctx.putImageData(img, 0, 0);
  s._ov = cv;
  return cv;
}

const px = () => S.W / view.getBoundingClientRect().width; // image px per screen px

function draw() {
  raf = 0;
  if (!S.base) return;
  if (S.dirty) {
    composite(S.base, S.surfaces, S.comp, S.feat);
    S.compCv.getContext('2d').putImageData(S.comp, 0, 0);
    S.dirty = false;
  }
  const W = S.W, H = S.H, k = px();
  vctx.clearRect(0, 0, W, H);
  vctx.drawImage(S.compCv, 0, 0);
  for (const it of S.items) drawItem(vctx, it);

  const s = selSurface();
  if (s && S.tool !== 'move') vctx.drawImage(overlayFor(s), 0, 0);

  // selected furniture frame + handles
  const it = selItem();
  if (it && S.tool === 'move' && !S.compare) {
    const [w, h] = itemSize(it);
    vctx.save();
    vctx.translate(it.x, it.y); vctx.rotate(it.rot); vctx.scale(it.scale, it.scale);
    vctx.setLineDash([6 / it.scale * k, 5 / it.scale * k]);
    vctx.lineWidth = 1.5 * k / it.scale; vctx.strokeStyle = '#fff';
    vctx.strokeRect(-w / 2, -h, w, h);
    vctx.restore();
    for (const [hx, hy, kind] of handles(it)) {
      vctx.beginPath(); vctx.arc(hx, hy, 9 * k, 0, 7);
      vctx.fillStyle = kind === 'rotate' ? '#fff' : '#ff5a36'; vctx.fill();
      vctx.lineWidth = 2 * k; vctx.strokeStyle = kind === 'rotate' ? '#ff5a36' : '#fff'; vctx.stroke();
    }
  }

  // perspective corners
  if (S.persp && s && s.finish?.kind === 'material' && !S.compare) {
    const c = cornersOf(s);
    vctx.beginPath(); c.forEach(([x, y], i) => (i ? vctx.lineTo(x, y) : vctx.moveTo(x, y))); vctx.closePath();
    vctx.lineWidth = 2 * k; vctx.strokeStyle = '#ff5a36'; vctx.setLineDash([8 * k, 6 * k]); vctx.stroke(); vctx.setLineDash([]);
    for (const [x, y] of c) { vctx.beginPath(); vctx.arc(x, y, 10 * k, 0, 7); vctx.fillStyle = '#fff'; vctx.fill(); vctx.strokeStyle = '#ff5a36'; vctx.stroke(); }
  }

  // polygon in progress
  if (S.poly.length) {
    vctx.beginPath();
    S.poly.forEach(([x, y], i) => (i ? vctx.lineTo(x, y) : vctx.moveTo(x, y)));
    if (S.hover) vctx.lineTo(S.hover[0], S.hover[1]);
    vctx.lineWidth = 2 * k; vctx.strokeStyle = '#ff5a36'; vctx.stroke();
    S.poly.forEach(([x, y], i) => { vctx.beginPath(); vctx.arc(x, y, (i ? 5 : 8) * k, 0, 7); vctx.fillStyle = i ? '#ff5a36' : '#fff'; vctx.fill(); });
  }

  // brush cursor
  if ((S.tool === 'brush' || S.tool === 'erase') && S.hover && !S.compare) {
    vctx.beginPath(); vctx.arc(S.hover[0], S.hover[1], S.brush, 0, 7);
    vctx.lineWidth = 1.5 * k; vctx.strokeStyle = '#fff'; vctx.stroke();
  }

  // before / after
  if (S.compare) {
    const x = S.split * W;
    vctx.save(); vctx.beginPath(); vctx.rect(0, 0, x, H); vctx.clip(); vctx.drawImage(S.baseCv, 0, 0); vctx.restore();
    vctx.fillStyle = '#fff'; vctx.fillRect(x - 1.5 * k, 0, 3 * k, H);
    vctx.beginPath(); vctx.arc(x, H / 2, 18 * k, 0, 7); vctx.fill();
    vctx.fillStyle = '#1c1b1a'; vctx.font = `700 ${12 * k}px Manrope, sans-serif`; vctx.textAlign = 'center'; vctx.textBaseline = 'middle';
    vctx.fillText('◀ ▶', x, H / 2);
    const tag = (t, tx, align) => { vctx.font = `700 ${13 * k}px Manrope, sans-serif`; vctx.textAlign = align; vctx.fillStyle = 'rgba(0,0,0,.55)'; const w = vctx.measureText(t).width + 16 * k; vctx.fillRect(align === 'left' ? tx : tx - w, 12 * k, w, 26 * k); vctx.fillStyle = '#fff'; vctx.fillText(t, align === 'left' ? tx + 8 * k : tx - 8 * k, 25 * k); };
    tag('Before', 12 * k, 'left'); tag('After', W - 12 * k, 'right');
  }
}

function cornersOf(s) {
  if (s.corners) return s.corners;
  if (!s._bbox) s._bbox = maskBBox(s.mask, S.W, S.H);
  return s._bbox ? defaultCorners(s._bbox) : [[0, 0], [S.W, 0], [S.W, S.H], [0, S.H]];
}

function handles(it) {
  const [w, h] = itemSize(it);
  const tf = (lx, ly) => {
    const c = Math.cos(it.rot), s = Math.sin(it.rot);
    const X = lx * it.scale, Y = ly * it.scale;
    return [it.x + X * c - Y * s, it.y + X * s + Y * c];
  };
  return [[...tf(w / 2, -h), 'scale'], [...tf(0, -h - 28 * px() / it.scale), 'rotate']];
}

function hitItem(it, x, y) {
  const [w, h] = itemSize(it);
  const dx = x - it.x, dy = y - it.y;
  const c = Math.cos(-it.rot), s = Math.sin(-it.rot);
  const lx = (dx * c - dy * s) / it.scale, ly = (dx * s + dy * c) / it.scale;
  return lx >= -w / 2 && lx <= w / 2 && ly >= -h && ly <= 0;
}

// ---------------------------------------------------------------- pointer

function toImg(e) {
  const r = view.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * S.W, ((e.clientY - r.top) / r.height) * S.H];
}

let drag = null;

view.addEventListener('pointerdown', (e) => {
  if (!S.base) return;
  const [x, y] = toImg(e);
  const k = px();
  view.setPointerCapture(e.pointerId);
  if (S.compare) { drag = { kind: 'split' }; S.split = x / S.W; requestDraw(); return; }

  const s = selSurface();
  if (S.persp && s && s.finish?.kind === 'material') {
    const c = cornersOf(s);
    const i = c.findIndex(([cx, cy]) => Math.hypot(cx - x, cy - y) < 22 * k);
    if (i >= 0) { pushHistory(); s.corners = c.map((p) => [...p]); drag = { kind: 'corner', i, s }; return; }
  }

  if (S.tool === 'move') {
    const cur = selItem();
    if (cur) {
      const h = handles(cur).find(([hx, hy]) => Math.hypot(hx - x, hy - y) < 18 * k);
      if (h) {
        pushHistory();
        drag = h[2] === 'scale'
          ? { kind: 'scale', it: cur, d0: Math.hypot(x - cur.x, y - cur.y), s0: cur.scale }
          : { kind: 'rotate', it: cur };
        return;
      }
    }
    const hit = [...S.items].reverse().find((it) => hitItem(it, x, y));
    if (hit) {
      S.selItem = hit.id;
      pushHistory();
      drag = { kind: 'item', it: hit, dx: x - hit.x, dy: y - hit.y, moved: false };
      if (S.tab !== 'furniture') setTab('furniture'); else renderPanel();
      requestDraw();
      return;
    }
    S.selItem = null;
    const p = Math.round(y) * S.W + Math.round(x);
    const surf = [...S.surfaces].reverse().find((sf) => !sf.hidden && sf.mask[p] > 127);
    S.sel = surf ? surf.id : null;
    if (surf && S.tab === 'furniture') setTab('surfaces'); else renderPanel();
    requestDraw();
    return;
  }

  if (S.tool === 'wand') {
    pushHistory();
    const sf = ensureSurface();
    const m = smartSelect(S.feat, x, y, S.tol);
    combine(editableMask(sf), m, S.mode);
    maskChanged(sf);
    changed();
    return;
  }

  if (S.tool === 'poly') {
    if (S.poly.length >= 3 && Math.hypot(S.poly[0][0] - x, S.poly[0][1] - y) < 16 * k) { finishPoly(); return; }
    S.poly.push([x, y]);
    renderOptions();
    requestDraw();
    return;
  }

  if (S.tool === 'brush' || S.tool === 'erase') {
    pushHistory();
    const sf = ensureSurface();
    editableMask(sf);
    stamp(sf.mask, S.W, S.H, x, y, S.brush, S.tool === 'erase');
    maskChanged(sf);
    drag = { kind: 'brush', s: sf, last: [x, y] };
    requestDraw();
  }
});

view.addEventListener('pointermove', (e) => {
  if (!S.base) return;
  const [x, y] = toImg(e);
  S.hover = [x, y];
  if (!drag) { if (S.tool !== 'move' || S.poly.length) requestDraw(); return; }
  if (drag.kind === 'split') S.split = Math.max(0, Math.min(1, x / S.W));
  else if (drag.kind === 'corner') { drag.s.corners[drag.i] = [x, y]; finishChanged(drag.s); }
  else if (drag.kind === 'item') { drag.it.x = x - drag.dx; drag.it.y = y - drag.dy; drag.moved = true; }
  else if (drag.kind === 'scale') { drag.it.scale = Math.max(0.05, drag.s0 * (Math.hypot(x - drag.it.x, y - drag.it.y) / Math.max(1, drag.d0))); }
  else if (drag.kind === 'rotate') {
    const [w, h] = itemSize(drag.it);
    void w;
    const cx = drag.it.x + Math.sin(drag.it.rot) * h * drag.it.scale / 2;
    const cy = drag.it.y - Math.cos(drag.it.rot) * h * drag.it.scale / 2;
    drag.it.rot = Math.atan2(x - cx, -(y - cy));
  } else if (drag.kind === 'brush') {
    const [lx, ly] = drag.last;
    const d = Math.hypot(x - lx, y - ly);
    const steps = Math.max(1, Math.ceil(d / (S.brush * 0.3)));
    for (let i = 1; i <= steps; i++) stamp(drag.s.mask, S.W, S.H, lx + ((x - lx) * i) / steps, ly + ((y - ly) * i) / steps, S.brush, S.tool === 'erase');
    drag.last = [x, y];
    drag.s._ov = null; drag.s._bbox = null;
  }
  requestDraw();
});

const endDrag = () => {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.kind === 'brush') { maskChanged(d.s); changed(); return; }
  if (d.kind === 'item' && !d.moved) undoStack.pop();
  changed(d.kind !== 'split' && d.kind !== 'item');
  if (d.kind === 'item' || d.kind === 'scale' || d.kind === 'rotate') renderPanel();
};
view.addEventListener('pointerup', endDrag);
view.addEventListener('pointercancel', endDrag);
view.addEventListener('pointerleave', () => { S.hover = null; requestDraw(); });
view.addEventListener('dblclick', () => { if (S.tool === 'poly' && S.poly.length >= 3) finishPoly(); });

function finishPoly() {
  const pts = S.poly;
  S.poly = [];
  if (pts.length < 3) { renderOptions(); requestDraw(); return; }
  pushHistory();
  const sf = ensureSurface();
  combine(editableMask(sf), polygonMask(S.W, S.H, [pts]), S.mode);
  if (pts.length === 4 && S.mode === 'add') {
    const byY = [...pts].sort((a, b) => a[1] - b[1]);
    const [tl, tr] = byY.slice(0, 2).sort((a, b) => a[0] - b[0]);
    const [bl, br] = byY.slice(2).sort((a, b) => a[0] - b[0]);
    sf.corners = [tl, tr, br, bl];
  }
  maskChanged(sf);
  renderOptions();
  changed();
}

// ---------------------------------------------------------------- tools

const HINTS = {
  move: 'Drag furniture to place it. Tap a wall or floor to select that surface.',
  wand: 'Tap a wall, floor or cabinet to select it. If it spills, lower the sensitivity or switch to Subtract.',
  poly: 'Tap the corners of an area, then tap the first point to close. A floor outlined with 4 corners gets correct perspective.',
  brush: 'Paint over areas to add them to the selected surface.',
  erase: 'Paint over areas to remove them from the selected surface.',
};

function setTool(t) {
  S.tool = t;
  if (t !== 'poly') S.poly = [];
  document.querySelectorAll('.tool').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t));
  $('#hint').textContent = HINTS[t];
  view.style.cursor = t === 'move' ? 'default' : 'crosshair';
  renderOptions();
  requestDraw();
}

function renderOptions() {
  const o = $('#options');
  const t = S.tool;
  const s = selSurface();
  let h = '';
  if (t !== 'move') {
    h += `<label>Editing <b>${esc(s ? s.name : 'a new surface')}</b></label>`;
    h += `<button class="btn" id="o-new" type="button">New surface</button>`;
  }
  if (t === 'wand' || t === 'poly') {
    h += `<span class="seg"><button type="button" data-mode="add" aria-pressed="${S.mode === 'add'}">Add</button><button type="button" data-mode="sub" aria-pressed="${S.mode === 'sub'}">Subtract</button></span>`;
  }
  if (t === 'wand') h += `<label>Sensitivity <input type="range" id="o-tol" min="6" max="60" value="${S.tol}"></label>`;
  if (t === 'brush' || t === 'erase') h += `<label>Size <input type="range" id="o-brush" min="4" max="120" value="${S.brush}"></label>`;
  if (t === 'poly' && S.poly.length) {
    h += `<button class="btn" id="o-done" type="button" ${S.poly.length < 3 ? 'disabled' : ''}>Close shape</button><button class="btn" id="o-cancel" type="button">Cancel</button>`;
  }
  o.innerHTML = h;
  o.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { S.mode = b.dataset.mode; renderOptions(); }));
  $('#o-tol')?.addEventListener('input', (e) => (S.tol = +e.target.value));
  $('#o-brush')?.addEventListener('input', (e) => { S.brush = +e.target.value; requestDraw(); });
  $('#o-done')?.addEventListener('click', finishPoly);
  $('#o-cancel')?.addEventListener('click', () => { S.poly = []; renderOptions(); requestDraw(); });
  $('#o-new')?.addEventListener('click', () => { pushHistory(); newSurface(); changed(); renderOptions(); });
}

document.querySelectorAll('.tool').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));

// ---------------------------------------------------------------- panel

function esc(v) { return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function setTab(t) {
  S.tab = t;
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
  if (t !== 'surfaces') S.persp = false;
  renderPanel();
  requestDraw();
}
document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

const thumbCache = new Map();
function swatchStyle(s) {
  if (!s.finish) return 'background:repeating-linear-gradient(45deg,transparent 0 4px,rgba(127,127,127,.25) 4px 6px)';
  if (s.finish.kind === 'paint') return `background:${s.finish.color}`;
  return `background-image:url(${matThumbUrl(s.finish.id)})`;
}
function matThumbUrl(id) {
  if (!thumbCache.has(id)) thumbCache.set(id, textureThumb(id, 64).toDataURL());
  return thumbCache.get(id);
}
function finishLabel(s) {
  if (!s.finish) return 'Original';
  if (s.finish.kind === 'paint') return paintName(s.finish.color);
  return MATERIALS.find((m) => m.id === s.finish.id)?.name || '';
}

const ICON = {
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeoff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
};

function targetPicker(label) {
  if (!S.surfaces.length) return `<div class="empty">Select a surface first: use <b>Smart</b> or <b>Outline</b> on the left and tap a wall or floor in your photo.</div>`;
  const opts = S.surfaces.map((s) => `<option value="${s.id}" ${s.id === S.sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  return `<div class="target">${label}<select id="target"><option value="">Choose a surface…</option>${opts}</select></div>`;
}
function bindTarget() {
  $('#target')?.addEventListener('change', (e) => { S.sel = +e.target.value || null; renderPanel(); flashSel(); });
}

let flashTimer = 0;
function flashSel() {
  // briefly show the selected surface's outline even in Select mode
  const s = selSurface();
  if (!s) return;
  clearTimeout(flashTimer);
  const prev = S.tool;
  if (prev !== 'move') return;
  vctx.drawImage(overlayFor(s), 0, 0);
  flashTimer = setTimeout(requestDraw, 700);
}

function renderPanel() {
  const b = $('#tabbody');
  const s = selSurface();
  if (S.tab === 'surfaces') {
    const rows = S.surfaces.map((x) => `
      <div class="srow" data-id="${x.id}" aria-selected="${x.id === S.sel}" role="option" tabindex="0">
        <span class="sw" style="${swatchStyle(x)}"></span>
        <span class="nm">${esc(x.name)}<br><span class="fin">${esc(finishLabel(x))}</span></span>
        <button class="ib" data-act="hide" title="${x.hidden ? 'Show' : 'Hide'} changes" aria-label="Toggle visibility">${x.hidden ? ICON.eyeoff : ICON.eye}</button>
        <button class="ib" data-act="del" title="Delete surface" aria-label="Delete surface">${ICON.trash}</button>
      </div>`).join('');
    let detail = '';
    if (s) {
      const mat = s.finish?.kind === 'material';
      detail = `<div class="card">
        <input type="text" id="s-name" value="${esc(s.name)}" aria-label="Surface name">
        <div class="chips">${['Wall', 'Accent wall', 'Floor', 'Ceiling', 'Cabinets', 'Trim', 'Splashback'].map((n) => `<button class="chip" type="button" data-name="${n}">${n}</button>`).join('')}</div>
        ${s.finish ? `
        <div class="field">Light &amp; shadow<input type="range" id="s-shade" min="0" max="150" value="${Math.round(s.shade * 100)}"><output>${Math.round(s.shade * 100)}%</output></div>
        <div class="field">Brightness<input type="range" id="s-bright" min="60" max="140" value="${Math.round(s.bright * 100)}"><output>${Math.round(s.bright * 100)}%</output></div>` : ''}
        ${mat ? `
        <div class="field">Pattern repeats<input type="range" id="s-reps" min="1" max="20" step="0.5" value="${s.finish.reps}"><output>${s.finish.reps}</output></div>
        <div class="field">Stretch<input type="range" id="s-aspect" min="25" max="400" value="${Math.round((s.finish.aspect ?? 1) * 100)}"><output>${Math.round((s.finish.aspect ?? 1) * 100)}%</output></div>
        <label class="check"><input type="checkbox" id="s-rot" ${s.finish.rotate ? 'checked' : ''}> Turn pattern 90°</label>
        <label class="check"><input type="checkbox" id="s-persp" ${S.persp ? 'checked' : ''}> Adjust perspective (drag the 4 corners)</label>` : ''}
        <div class="row">
          <button class="btn" type="button" id="s-paint">Paint it</button>
          <button class="btn" type="button" id="s-mat">Change material</button>
          ${s.finish ? '<button class="btn" type="button" id="s-clear">Reset to photo</button>' : ''}
        </div>
      </div>`;
    }
    b.innerHTML = `
      <p class="small">Each surface is a part of the room you can re-finish. Tap one in the photo with <b>Select</b>, or make a new one with <b>Smart</b> or <b>Outline</b>.</p>
      <div class="list" role="listbox">${rows || '<div class="empty">No surfaces yet. Pick <b>Smart</b> and tap a wall.</div>'}</div>
      <div class="row"><button class="btn" type="button" id="s-new">New surface</button></div>
      ${detail}`;
    b.querySelectorAll('.srow').forEach((r) => {
      const id = +r.dataset.id;
      r.onclick = (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        const sf = S.surfaces.find((x) => x.id === id);
        if (act === 'hide') { pushHistory(); sf.hidden = !sf.hidden; S.dirty = true; changed(); return; }
        if (act === 'del') { pushHistory(); S.surfaces = S.surfaces.filter((x) => x.id !== id); if (S.sel === id) S.sel = null; changed(); renderOptions(); return; }
        S.sel = id; renderPanel(); renderOptions(); flashSel(); requestDraw();
      };
      r.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.click(); } };
    });
    $('#s-new').onclick = () => { pushHistory(); newSurface(); setTool('wand'); changed(); };
    if (s) {
      $('#s-name').onchange = (e) => { pushHistory(); s.name = e.target.value.trim() || s.name; changed(); renderOptions(); };
      b.querySelectorAll('[data-name]').forEach((c) => (c.onclick = () => { pushHistory(); s.name = uniqueName(c.dataset.name, s); changed(); renderOptions(); }));
      slider('#s-shade', (v) => { s.shade = v / 100; finishChanged(s); return `${v}%`; });
      slider('#s-bright', (v) => { s.bright = v / 100; finishChanged(s); return `${v}%`; });
      slider('#s-reps', (v) => { s.finish.reps = v; finishChanged(s); return v; });
      slider('#s-aspect', (v) => { s.finish.aspect = v / 100; finishChanged(s); return `${v}%`; });
      $('#s-rot')?.addEventListener('change', (e) => { pushHistory(); s.finish.rotate = e.target.checked; finishChanged(s); changed(false); });
      $('#s-persp')?.addEventListener('change', (e) => { S.persp = e.target.checked; if (S.persp) setTool('move'); requestDraw(); });
      $('#s-paint').onclick = () => setTab('paint');
      $('#s-mat').onclick = () => setTab('materials');
      $('#s-clear')?.addEventListener('click', () => { pushHistory(); s.finish = null; finishChanged(s); changed(); });
    }
  } else if (S.tab === 'paint') {
    const cur = s?.finish?.kind === 'paint' ? s.finish.color : null;
    b.innerHTML = `${targetPicker('Painting')}
      ${PAINTS.map((g) => `<div><h3>${g.group}</h3><div class="swatches">${g.colors.map(([n, c]) => `<button class="paint" type="button" data-c="${c}" aria-pressed="${cur === c}" title="${n}"><i style="background:${c}"></i>${n}</button>`).join('')}</div></div>`).join('')}
      <label class="custom"><input type="color" id="p-custom" value="${cur || '#a7b39a'}"> Mix your own colour</label>
      <p class="small">Colours keep the room's real light and shadow, so a shaded corner stays shaded. Screens vary: check a physical sample before buying paint.</p>`;
    bindTarget();
    const apply = (c, push = true) => {
      const sf = selSurface();
      if (!sf) { flash('Choose a surface to paint first.'); return; }
      if (push) pushHistory();
      sf.finish = { kind: 'paint', color: c };
      finishChanged(sf);
    };
    b.querySelectorAll('.paint').forEach((p) => (p.onclick = () => { apply(p.dataset.c); changed(); }));
    const cc = $('#p-custom');
    cc.addEventListener('pointerdown', () => pushHistory(), { once: true });
    cc.addEventListener('input', (e) => { apply(e.target.value, false); requestDraw(); });
    cc.addEventListener('change', () => changed());
  } else if (S.tab === 'materials') {
    const cur = s?.finish?.kind === 'material' ? s.finish.id : null;
    const groups = ['Floors', 'Walls'];
    b.innerHTML = `${targetPicker('Applying to')}
      ${groups.map((g) => `<div><h3>${g}</h3><div class="grid">${MATERIALS.filter((m) => m.group === g).map((m) => `<button class="tile" type="button" data-m="${m.id}" aria-pressed="${cur === m.id}"><canvas data-thumb="${m.id}" width="96" height="96"></canvas>${m.name}</button>`).join('')}</div></div>`).join('')}
      <p class="small">Tip: for a floor, outline it with 4 corner taps (or use <b>Adjust perspective</b> in Surfaces) so boards and tiles recede correctly.</p>`;
    bindTarget();
    paintThumbs(b);
    b.querySelectorAll('.tile').forEach((t) => (t.onclick = () => {
      const sf = selSurface();
      if (!sf) { flash('Choose a surface first.'); return; }
      pushHistory();
      const m = MATERIALS.find((x) => x.id === t.dataset.m);
      const keep = sf.finish?.kind === 'material' ? sf.finish : null;
      sf.finish = { kind: 'material', id: m.id, reps: m.reps, aspect: keep?.aspect ?? 1, rotate: keep?.rotate ?? false };
      finishChanged(sf);
      withBusy(async () => { draw(); }).then(() => changed());
    }));
  } else {
    const it = selItem();
    let detail = '';
    if (it) {
      const def = it.type === 'image' ? null : furnitureDef(it.type);
      const pal = !def ? null : def.kind === 'wood' ? WOODS : def.kind === 'fabric' ? FABRICS : def.kind === 'pot' ? ['#c96f4a', '#efe9df', '#33302d', '#6f8f86', '#d9c2a0'] : [...ACCENTS, '#b8925a'];
      const dots = (key, list, val) => `<div class="dots">${list.map((c) => `<button class="dot" type="button" data-k="${key}" data-c="${c}" aria-pressed="${val === c}" style="background:${c}" aria-label="${c}"></button>`).join('')}<input type="color" data-k="${key}" value="${val}" aria-label="Custom colour" style="width:30px;height:30px;border:0;padding:0;background:none"></div>`;
      detail = `<div class="card">
        <b>${esc(def ? def.name : 'Your item')}</b>
        ${def ? `<div><h3>Colour</h3>${dots('main', pal, it.main)}</div>` : ''}
        ${def?.accent ? `<div><h3>Accent</h3>${dots('accent', [...ACCENTS, ...FABRICS.slice(0, 3)], it.accent)}</div>` : ''}
        ${def?.wood && def.kind !== 'wood' ? `<div><h3>Legs &amp; frame</h3>${dots('wood', WOODS, it.wood)}</div>` : ''}
        <div class="field">Size<input type="range" id="f-size" min="5" max="400" value="${Math.round(it.scale * 100)}"><output>${Math.round(it.scale * 100)}%</output></div>
        <div class="field">Tilt<input type="range" id="f-rot" min="-45" max="45" value="${Math.round((it.rot * 180) / Math.PI)}"><output>${Math.round((it.rot * 180) / Math.PI)}°</output></div>
        <div class="row">
          <button class="btn" type="button" id="f-flip">Flip</button>
          <button class="btn" type="button" id="f-front">To front</button>
          <button class="btn" type="button" id="f-back">To back</button>
          <button class="btn" type="button" id="f-dup">Duplicate</button>
          <button class="btn" type="button" id="f-del">Remove</button>
        </div>
      </div>`;
    }
    b.innerHTML = `${detail}
      <div><h3>Add to the room</h3><div class="grid">${FURNITURE.map((d) => `<button class="tile furn" type="button" data-f="${d.id}"><canvas data-fthumb="${d.id}"></canvas>${d.name}</button>`).join('')}</div></div>
      <label class="btn" for="f-upload" style="align-self:flex-start">Add your own cut-out (PNG)</label><input type="file" id="f-upload" accept="image/png,image/webp" hidden>
      <p class="small">Drag items on the photo to place them. The orange handle resizes, the white one rotates. Items sit on their base, so drop them where they would touch the floor.</p>`;
    b.querySelectorAll('[data-fthumb]').forEach((c) => {
      const t = furnitureThumb(furnitureDef(c.dataset.fthumb), 88);
      c.width = t.width; c.height = t.height;
      c.getContext('2d').drawImage(t, 0, 0);
    });
    b.querySelectorAll('[data-f]').forEach((t) => (t.onclick = () => { addItem(t.dataset.f); setTool('move'); changed(); }));
    $('#f-upload').onchange = (e) => { const f = e.target.files[0]; if (f) addImageItem(f); e.target.value = ''; };
    if (it) {
      b.querySelectorAll('.dot').forEach((d) => (d.onclick = () => { pushHistory(); it[d.dataset.k] = d.dataset.c; changed(); }));
      b.querySelectorAll('input[type=color][data-k]').forEach((inp) => {
        inp.addEventListener('pointerdown', () => pushHistory(), { once: true });
        inp.addEventListener('input', () => { it[inp.dataset.k] = inp.value; requestDraw(); });
        inp.addEventListener('change', () => changed());
      });
      slider('#f-size', (v) => { it.scale = v / 100; return `${v}%`; });
      slider('#f-rot', (v) => { it.rot = (v * Math.PI) / 180; return `${v}°`; });
      $('#f-flip').onclick = () => { pushHistory(); it.flip = !it.flip; changed(); };
      $('#f-front').onclick = () => { pushHistory(); S.items = [...S.items.filter((x) => x !== it), it]; changed(); };
      $('#f-back').onclick = () => { pushHistory(); S.items = [it, ...S.items.filter((x) => x !== it)]; changed(); };
      $('#f-dup').onclick = () => { pushHistory(); const c = { ...it, id: uid++, x: it.x + 30, y: it.y + 10 }; S.items.push(c); S.selItem = c.id; changed(); };
      $('#f-del').onclick = removeSelectedItem;
    }
  }
}

function removeSelectedItem() {
  const it = selItem();
  if (!it) return;
  pushHistory();
  S.items = S.items.filter((x) => x !== it);
  S.selItem = null;
  changed();
}

function uniqueName(n, self) {
  let name = n, i = 2;
  while (S.surfaces.some((x) => x !== self && x.name === name)) name = `${n} ${i++}`;
  return name;
}

/** range input: live update, one undo step per gesture */
function slider(sel, fn) {
  const el = $(sel);
  if (!el) return;
  const out = el.nextElementSibling;
  let pushed = false;
  el.addEventListener('pointerdown', () => { if (!pushed) { pushHistory(); pushed = true; } });
  el.addEventListener('keydown', () => { if (!pushed) { pushHistory(); pushed = true; } });
  el.addEventListener('input', () => { const t = fn(+el.value); if (out) out.textContent = t; requestDraw(); });
  el.addEventListener('change', () => { pushed = false; changed(false); });
}

function paintThumbs(root) {
  const list = [...root.querySelectorAll('[data-thumb]')];
  let i = 0;
  const step = () => {
    const c = list[i++];
    if (!c || !c.isConnected) return;
    c.getContext('2d').drawImage(textureThumb(c.dataset.thumb, 96), 0, 0);
    setTimeout(step, 0);
  };
  step();
}

let flashT = 0;
function flash(msg) {
  const h = $('#hint');
  h.textContent = msg;
  h.style.color = '#fff';
  clearTimeout(flashT);
  flashT = setTimeout(() => { h.textContent = HINTS[S.tool]; h.style.color = ''; }, 3500);
}

// ---------------------------------------------------------------- header

$('#photo').onchange = (e) => { const f = e.target.files[0]; if (f) loadPhoto(f); e.target.value = ''; };
$('#sample').onclick = () => withBusy(async () => loadSample(true)).then(() => { setTool('move'); setTab('surfaces'); changed(); });
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#compare').onclick = () => {
  S.compare = !S.compare;
  $('#compare').setAttribute('aria-pressed', S.compare);
  if (S.compare) flash('Drag across the photo to compare before and after.');
  requestDraw();
};
$('#export').onclick = () => {
  const cv = document.createElement('canvas');
  cv.width = S.W; cv.height = S.H;
  const ctx = cv.getContext('2d');
  ctx.drawImage(S.compCv, 0, 0);
  for (const it of S.items) drawItem(ctx, it);
  const url = cv.toDataURL('image/png');
  $('#dlgimg').src = url;
  $('#dlglink').href = url;
  $('#dlg').showModal();
};

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea')) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selItem()) { e.preventDefault(); removeSelectedItem(); }
  else if (e.key === 'Enter' && S.poly.length >= 3) finishPoly();
  else if (e.key === 'Escape') { S.poly = []; S.persp = false; renderOptions(); renderPanel(); requestDraw(); }
  else if (!mod && { v: 1, w: 1, o: 1, b: 1, e: 1 }[e.key]) setTool({ v: 'move', w: 'wand', o: 'poly', b: 'brush', e: 'erase' }[e.key]);
});

new ResizeObserver(() => requestDraw()).observe(view);

// ---------------------------------------------------------------- persistence

let saveT = 0;
function scheduleSave() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    saveState({
      v: 1, W: S.W, H: S.H, base: S.base.data, uid,
      surfaces: S.surfaces.map(({ id, name, mask, finish, corners, shade, bright, hidden }) => ({ id, name, mask, finish, corners, shade, bright, hidden })),
      items: S.items.map(({ img, ...rest }) => rest),
    });
  }, 1200);
}

async function boot() {
  const saved = await loadState();
  if (saved && saved.v === 1) {
    try {
      setBase(new ImageData(new Uint8ClampedArray(saved.base), saved.W, saved.H), saved.W, saved.H);
      S.surfaces = saved.surfaces.map((s) => ({ ...s, _dirty: true }));
      S.items = await Promise.all(saved.items.map(async (it) => {
        if (it.type !== 'image') return it;
        const img = new Image(); img.src = it.src; await img.decode();
        return { ...it, img };
      }));
      uid = saved.uid || 1000;
      S.sel = S.surfaces[0]?.id ?? null;
    } catch (err) {
      console.warn('Could not restore saved design', err);
      loadSample(true);
    }
  } else {
    loadSample(true);
  }
  setTool('move');
  setTab('surfaces');
  updateUndo();
  requestDraw();
}

boot();
