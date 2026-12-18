import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { surfaceGeometry, surfaceMaterial, windowFrame, wallNormal, boxMatrix, DEFAULTS } from './surfaces.js';
import { buildFurniture, LIBRARY, stylesFor, colorRoles, defaultColors, itemLabel, itemSwatch, isModel, preloadModels, CATEGORY_NAMES } from './furniture3d.js';
import { sampleDesign } from './sample.js';
import { MATERIALS, textureThumb } from '../shared/textures.js';
import { PAINTS, paintName } from '../shared/palette.js';
import { saveState, loadState } from '../shared/store.js';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const FABRICS = ['#e6dfd3', '#b9b1a4', '#7d8471', '#3f5a63', '#26323f', '#8a4b36', '#c49a5a', '#3a3735', '#8b6178', '#d7aaa0'];
const WOODS = ['#e2cfae', '#c49a6c', '#9a6b43', '#5e3e28', '#2e2622', '#e9e4dc', '#1f1f1f'];
const ACCENTS = ['#c96f4a', '#e0b65c', '#6f8f86', '#2e4a6b', '#efe9df', '#9b5b6e', '#33302d', '#b8925a'];
const DOOR_COLORS = ['#f2f0eb', '#e6dfd3', '#c49a6c', '#5e3e28', '#2b2b2b', '#7d8471', '#2e4a6b'];

// ---------------------------------------------------------------- state

let D = null; // the design: { name, source, surfaces[], items[], note }
let sel = null; // { type: 'surface' | 'item', id }
let tab = 'edit';
let wallScope = 'one';
let view = 'orbit';
let uid = 1;
const undoStack = [], redoStack = [];

const surf = (id) => D.surfaces.find((s) => s.id === id);
const item = (id) => D.items.find((i) => i.id === id);
const selected = () => (!sel ? null : sel.type === 'item' ? item(sel.id) : surf(sel.id));

function snapshot() {
  return {
    surfaces: D.surfaces.map((s) => ({ ...s, finish: s.finish && { ...s.finish } })),
    items: D.items.map((i) => ({ ...i, pos: [...i.pos], size: [...i.size], colors: { ...i.colors } })),
    sel,
  };
}
function pushHistory() {
  undoStack.push(snapshot());
  if (undoStack.length > 60) undoStack.shift();
  redoStack.length = 0;
  updateUndo();
}
function restore(snap) {
  D.surfaces = snap.surfaces; D.items = snap.items; sel = snap.sel;
  if (sel && !selected()) sel = null;
  rebuildAll(); renderPanel(); save();
}
function undo() { if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); updateUndo(); }
function redo() { if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); updateUndo(); }
function updateUndo() { $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length; }

// ---------------------------------------------------------------- three.js

const vp = $('#viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
vp.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a2826');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
scene.add(new THREE.HemisphereLight('#fffaf2', '#a89a88', 0.95));
const sun = new THREE.DirectionalLight('#fff1dc', 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 4;
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.12;

const roomG = new THREE.Group(), itemsG = new THREE.Group(), fxG = new THREE.Group();
scene.add(roomG, itemsG, fxG);
const objOf = new Map(); // id -> Object3D
const walls = []; // { s, obj, stub, n }
let bounds = { cx: 0, cz: 0, w: 5, d: 4, h: 2.6 };

function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry && !c.geometry.userData.cached && !c.userData.keepGeo) c.geometry.dispose();
    if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => { if (!m.userData.cached) m.dispose(); });
  });
}

const geoCache = new WeakMap(); // surface geometry arrays are immutable
function buildSurface(s, holes) {
  if (s.kind === 'opening') return null;
  let geo = s.geom && geoCache.get(s.geom);
  if (!geo) { geo = surfaceGeometry(s, holes); if (s.geom) geoCache.set(s.geom, geo); }
  const mesh = new THREE.Mesh(geo, surfaceMaterial(s));
  mesh.userData.keepGeo = !!s.geom;
  mesh.receiveShadow = true;
  mesh.castShadow = s.kind === 'wall' || s.kind === 'mesh';
  let obj = mesh;
  if (s.kind === 'window') { obj = new THREE.Group(); obj.add(mesh, windowFrame(s)); }
  obj.userData.pick = { type: 'surface', id: s.id };
  obj.traverse((c) => (c.userData.pick = obj.userData.pick));
  return obj;
}

/** Which wall each door / window / opening sits in. */
function attachOpenings() {
  const map = new Map();
  const ws = D.surfaces.filter((s) => s.kind === 'wall').map((s) => ({ s, n: wallNormal(s, bounds.cx, bounds.cz), list: [] }));
  for (const s of D.surfaces) {
    if (!['door', 'window', 'opening'].includes(s.kind)) continue;
    let best = null, bd = 0.35;
    for (const w of ws) {
      const dx = s.pos[0] - w.s.pos[0], dz = s.pos[2] - w.s.pos[2];
      const dist = Math.abs(dx * w.n.x + dz * w.n.z);
      const along = Math.abs(-dx * w.n.z + dz * w.n.x);
      if (dist < bd && along < Math.max(w.s.size[0], w.s.size[2]) / 2 + 0.2) { bd = dist; best = w; }
    }
    if (best) best.list.push(s);
  }
  for (const w of ws) map.set(w.s.id, w.list);
  return map;
}

function buildItem(it) {
  const g = buildFurniture(it);
  g.position.set(...it.pos);
  g.rotation.y = it.rot;
  g.userData.pick = { type: 'item', id: it.id };
  g.traverse((c) => (c.userData.pick = g.userData.pick));
  return g;
}

function rebuildAll() {
  for (const g of [roomG, itemsG]) { for (const c of [...g.children]) { disposeTree(c); g.remove(c); } }
  objOf.clear();
  walls.length = 0;
  computeBounds();
  const openings = attachOpenings();
  for (const s of D.surfaces) {
    const o = buildSurface(s, openings.get(s.id));
    if (!o) continue;
    roomG.add(o);
    objOf.set(s.id, o);
  }
  for (const s of D.surfaces) {
    if (s.kind !== 'wall') continue;
    const [w, h, d] = s.size;
    const stub = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), surfaceMaterial(s));
    stub.applyMatrix4(boxMatrix({ ...s, pos: [s.pos[0], s.pos[1] - h / 2 + 0.04, s.pos[2]] }));
    stub.userData.pick = { type: 'surface', id: s.id };
    stub.visible = false;
    roomG.add(stub);
    // doors and windows disappear with the wall they sit in
    const attached = (openings.get(s.id) || []).map((x) => objOf.get(x.id)).filter(Boolean);
    walls.push({ s, obj: objOf.get(s.id), stub, n: wallNormal(s, bounds.cx, bounds.cz), attached });
  }
  for (const it of D.items) { const g = buildItem(it); itemsG.add(g); objOf.set(it.id, g); }
  updateOutline();
}

function rebuildItem(it) {
  const old = objOf.get(it.id);
  if (old) { disposeTree(old); itemsG.remove(old); }
  const g = buildItem(it);
  itemsG.add(g);
  objOf.set(it.id, g);
  updateOutline();
}

function refreshSurface(s) {
  const o = objOf.get(s.id);
  if (!o) return;
  const mesh = o.isMesh ? o : o.children[0];
  if (s.kind === 'window') { rebuildAll(); return; }
  mesh.material.dispose();
  mesh.material = surfaceMaterial(s);
  const w = walls.find((x) => x.s.id === s.id);
  if (w) { w.stub.material.dispose(); w.stub.material = surfaceMaterial(s); }
}

function computeBounds() {
  const b = new THREE.Box3();
  for (const s of D.surfaces) {
    if (s.geom) for (let i = 0; i < s.geom.length; i += 3) b.expandByPoint(new THREE.Vector3(s.geom[i], s.geom[i + 1], s.geom[i + 2]));
    else if (s.pos) b.expandByPoint(new THREE.Vector3(...s.pos)).expandByPoint(new THREE.Vector3(s.pos[0], s.pos[1] + s.size[1] / 2, s.pos[2]));
  }
  for (const it of D.items) b.expandByPoint(new THREE.Vector3(...it.pos));
  if (b.isEmpty()) b.set(new THREE.Vector3(-2.5, 0, -2), new THREE.Vector3(2.5, 2.6, 2));
  bounds = { cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, w: b.max.x - b.min.x, d: b.max.z - b.min.z, h: Math.max(2.2, b.max.y) };
  const r = Math.max(bounds.w, bounds.d) / 2 + 1;
  sun.position.set(bounds.cx + r * 0.7, bounds.h + r * 1.6, bounds.cz + r * 0.9);
  sun.target.position.set(bounds.cx, 0, bounds.cz);
  Object.assign(sun.shadow.camera, { left: -r * 1.3, right: r * 1.3, top: r * 1.3, bottom: -r * 1.3, near: 0.1, far: r * 6 });
  sun.shadow.camera.updateProjectionMatrix();
}

function setView(v, instant) {
  view = v;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === v));
  const { cx, cz, w, d } = bounds;
  const r = Math.max(w, d) * (camera.aspect < 1 ? 1 / Math.sqrt(camera.aspect) : 1); // step back on tall screens
  let p, t;
  if (v === 'top') {
    p = [cx, r * 1.75 + 1, cz + 0.01]; t = [cx, 0, cz];
    controls.minPolarAngle = 0; controls.maxPolarAngle = Math.PI * 0.45;
  } else if (v === 'inside') {
    p = [cx + w * 0.36, 1.6, cz + d * 0.36]; t = [cx - w * 0.1, 1.0, cz - d * 0.1];
    controls.minPolarAngle = Math.PI * 0.2; controls.maxPolarAngle = Math.PI * 0.62;
  } else {
    p = [cx + r * 0.75, r * 0.95 + 0.6, cz + r * 1.05]; t = [cx, 0.6, cz];
    controls.minPolarAngle = 0; controls.maxPolarAngle = Math.PI * 0.48;
  }
  controls.maxDistance = r * 4 + 6;
  controls.minDistance = 0.3;
  if (instant) { camera.position.set(...p); controls.target.set(...t); controls.update(); return; }
  tween = { from: camera.position.clone(), to: new THREE.Vector3(...p), tf: controls.target.clone(), tt: new THREE.Vector3(...t), t0: performance.now() };
}
let tween = null;

// ---------------------------------------------------------------- frame loop

const outline = new THREE.LineBasicMaterial({ color: '#ff5a36', depthTest: false, transparent: true });
const hoverLine = new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.7 });
let selLines = null, hoverLines = null, hover = null;

function edgesFor(pick, mat) {
  const o = objOf.get(pick.id);
  if (!o) return null;
  let lines;
  if (pick.type === 'item') {
    const it = item(pick.id);
    const g = new THREE.BoxGeometry(...it.size);
    g.translate(0, it.size[1] / 2, 0);
    lines = new THREE.LineSegments(new THREE.EdgesGeometry(g), mat);
    g.dispose();
    lines.position.copy(o.position); lines.rotation.copy(o.rotation);
  } else {
    const mesh = o.isMesh ? o : o.children[0];
    lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), mat);
  }
  lines.renderOrder = 10;
  return lines;
}
function updateOutline() {
  for (const l of [selLines, hoverLines]) if (l) { fxG.remove(l); l.geometry.dispose(); }
  selLines = sel ? edgesFor(sel, outline) : null;
  hoverLines = hover && !(sel && hover.id === sel.id) ? edgesFor(hover, hoverLine) : null;
  if (selLines) fxG.add(selLines);
  if (hoverLines) fxG.add(hoverLines);
}

const cutBox = $('#cutaway');
function applyCutaway() {
  const c = camera.position;
  const on = cutBox.checked;
  for (const w of walls) {
    const outside = (c.x - w.s.pos[0]) * w.n.x + (c.z - w.s.pos[2]) * w.n.z > 0.05;
    const hide = view === 'top' || (on && outside); // the plan shows walls as a low outline
    w.obj.visible = !hide;
    w.stub.visible = hide;
    for (const a of w.attached) a.visible = !hide;
  }
}

function loop(now) {
  if (tween) {
    const k = Math.min(1, (now - tween.t0) / 650);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    camera.position.lerpVectors(tween.from, tween.to, e);
    controls.target.lerpVectors(tween.tf, tween.tt, e);
    if (k >= 1) tween = null;
  }
  controls.update();
  applyCutaway();
  renderer.render(scene, camera);
}

function resize() {
  const r = vp.getBoundingClientRect();
  renderer.setSize(r.width, r.height);
  camera.aspect = r.width / Math.max(1, r.height);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(vp);

// ---------------------------------------------------------------- picking + dragging

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pickAt(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects([itemsG, roomG], true);
  for (const h of hits) {
    let vis = true;
    for (let o = h.object; o; o = o.parent) if (!o.visible) { vis = false; break; }
    if (vis && h.object.userData.pick) return { ...h.object.userData.pick, point: h.point };
  }
  return null;
}

let down = null, drag = null;
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const tmp = new THREE.Vector3();

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!D || e.button > 0) return;
  const p = pickAt(e);
  down = { x: e.clientX, y: e.clientY, p };
  if (p?.type === 'item') {
    const it = item(p.id);
    floorPlane.constant = -it.pos[1];
    ray.ray.intersectPlane(floorPlane, tmp);
    drag = { it, dx: tmp.x - it.pos[0], dz: tmp.z - it.pos[2], started: false };
    controls.enabled = false;
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!D) return;
  if (drag && down) {
    if (!drag.started && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
    if (!drag.started) { pushHistory(); drag.started = true; select({ type: 'item', id: drag.it.id }); }
    pickAt(e);
    if (ray.ray.intersectPlane(floorPlane, tmp)) {
      drag.it.pos[0] = tmp.x - drag.dx; drag.it.pos[2] = tmp.z - drag.dz;
      const o = objOf.get(drag.it.id);
      o.position.set(...drag.it.pos);
      if (selLines) selLines.position.copy(o.position);
    }
    return;
  }
  if (e.buttons) return;
  const p = pickAt(e);
  const changed = (p?.id ?? null) !== (hover?.id ?? null);
  hover = p;
  if (changed) {
    updateOutline();
    renderer.domElement.style.cursor = p ? (p.type === 'item' ? 'grab' : 'pointer') : '';
    $('#hint').textContent = p ? `${nameOf(p)} · click to edit${p.type === 'item' ? ', drag to move' : ''}` : HINT;
  }
});

function endPointer(e) {
  controls.enabled = true;
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4;
  if (drag?.started) { save(); renderPanel(); }
  else if (!moved) select(down.p ? { type: down.p.type, id: down.p.id } : null);
  down = null; drag = null;
}
renderer.domElement.addEventListener('pointerup', endPointer);
renderer.domElement.addEventListener('pointercancel', endPointer);
renderer.domElement.addEventListener('pointerleave', () => { if (hover) { hover = null; updateOutline(); $('#hint').textContent = HINT; } });

const HINT = 'Click a wall, the floor or a piece of furniture to change it. Drag to orbit, scroll to zoom.';

function nameOf(p) {
  if (p.type === 'item') return itemLabel(item(p.id));
  return surf(p.id)?.name || 'Surface';
}

function select(s) {
  sel = s;
  if (tab !== 'edit') setTab('edit'); else renderPanel();
  updateOutline();
}

// ---------------------------------------------------------------- panel

function setTab(t) {
  tab = t;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
  renderPanel();
}
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

const matThumbs = new Map();
const matThumb = (id) => { if (!matThumbs.has(id)) matThumbs.set(id, textureThumb(id, 96).toDataURL()); return matThumbs.get(id); };

function finishLabel(s) {
  if (!s.finish) return s.kind === 'door' || s.kind === 'window' ? '' : 'As scanned';
  if (s.finish.kind === 'paint') return paintName(s.finish.color);
  return MATERIALS.find((m) => m.id === s.finish.id)?.name || '';
}
function finishSwatch(s) {
  if (s.finish?.kind === 'material') return `background-image:url(${matThumb(s.finish.id)});background-size:cover`;
  return `background:${s.finish?.color || s.color || DEFAULTS[s.kind] || DEFAULTS.mesh}`;
}

const ICON_X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';

let panelKey = '';
function renderPanel() {
  const b = $('#tabbody');
  const key = `${tab}:${sel?.type}:${sel?.id}`;
  if (key !== panelKey) { b.scrollTop = 0; panelKey = key; }
  if (!D) { b.innerHTML = ''; return; }
  if (tab === 'add') return renderLibrary(b);
  const s = selected();
  if (!s) return renderRoom(b);
  if (sel.type === 'item') return renderItem(b, s);
  return renderSurface(b, s);
}

function floorArea() {
  let up = 0, dn = 0;
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  for (const s of D.surfaces) {
    if (s.kind !== 'floor' || !s.geom) continue;
    const g = s.geom;
    for (let i = 0; i < g.length; i += 9) {
      v0.fromArray(g, i); v1.fromArray(g, i + 3).sub(v0); v2.fromArray(g, i + 6).sub(v0);
      const c = v1.cross(v2);
      if (c.y > 0.8 * c.length()) up += c.length() / 2;
      else if (-c.y > 0.8 * c.length()) dn += c.length() / 2;
    }
  }
  return Math.max(up, dn);
}

function renderRoom(b) {
  const wallsList = D.surfaces.filter((s) => s.kind === 'wall');
  const floors = D.surfaces.filter((s) => s.kind === 'floor' || s.kind === 'mesh');
  const others = D.surfaces.filter((s) => s.kind === 'door' || s.kind === 'window');
  const area = floorArea();
  const quick = ['#f0ece4', '#ebe3d5', '#c9c0b2', '#a7b39a', '#c9d6dc', '#6d86a0', '#c0704f', '#36483b'];
  const row = (pick, name, extra, sw) => `<button class="lrow" type="button" data-pick="${pick}"><span class="sw" style="${sw}"></span>${esc(name)}<small>${esc(extra)}</small></button>`;
  b.innerHTML = `
    <div><h2>${esc(D.name)}</h2>
      <p class="small">${D.source === 'sample' ? 'A sample room. Open your own scan with Open scan (iPhone room scans as .usdz, or .glb).' : 'Opened from your scan.'}</p></div>
    ${D.note ? `<div class="note">${esc(D.note)}</div>` : ''}
    <div class="stats">
      <div><b>${area ? area.toFixed(1) : '–'}</b><span>m² floor</span></div>
      <div><b>${wallsList.length}</b><span>walls</span></div>
      <div><b>${D.items.length}</b><span>pieces</span></div>
    </div>
    ${wallsList.length ? `<div><h3>Paint every wall</h3><div class="dots">${quick.map((c) => `<button class="dot" type="button" data-allwalls="${c}" style="background:${c}" title="${esc(paintName(c))}" aria-label="${esc(paintName(c))}"></button>`).join('')}</div></div>` : ''}
    ${floors.length ? `<div><h3>Floor</h3><div class="grid">${MATERIALS.filter((m) => m.group === 'Floors').slice(0, 6).map((m) => `<button class="tile" type="button" data-allfloor="${m.id}"><img alt="" src="${matThumb(m.id)}">${m.name}</button>`).join('')}</div></div>` : ''}
    <div><h3>Furniture</h3><div class="list">${D.items.map((it) => row(`item:${it.id}`, itemLabel(it), it.origin === 'scan' ? 'from scan' : 'added', `background:${itemSwatch(it)}`)).join('') || '<p class="small">Nothing yet. Use Add furniture.</p>'}</div></div>
    <div><h3>Room</h3><div class="list">${[...floors, ...wallsList, ...others].map((s) => row(`surface:${s.id}`, s.name, finishLabel(s), finishSwatch(s))).join('')}</div></div>
    <p class="small">Working from a flat photo instead? Try the <a href="./photo.html">photo editor</a>.</p>`;
  b.querySelectorAll('[data-pick]').forEach((el) => (el.onclick = () => { const [type, id] = el.dataset.pick.split(':'); select({ type, id: +id }); }));
  b.querySelectorAll('[data-allwalls]').forEach((el) => (el.onclick = () => {
    pushHistory();
    for (const s of wallsList) { s.finish = { kind: 'paint', color: el.dataset.allwalls }; refreshSurface(s); }
    changed();
  }));
  b.querySelectorAll('[data-allfloor]').forEach((el) => (el.onclick = () => {
    pushHistory();
    for (const s of floors) { s.finish = { kind: 'material', id: el.dataset.allfloor }; refreshSurface(s); }
    changed();
  }));
}

function head(title, tagHtml) {
  return `<div class="head"><div><h2>${esc(title)}</h2>${tagHtml || ''}</div><button class="btn icon" type="button" id="close" aria-label="Done editing" title="Done">${ICON_X}</button></div>`;
}
function bindClose() { $('#close').onclick = () => select(null); }

function renderSurface(b, s) {
  const isWall = s.kind === 'wall';
  if (s.kind === 'door' || s.kind === 'window') {
    const cur = s.finish?.color || DEFAULTS[s.kind];
    b.innerHTML = `${head(s.name, `<span class="tag">${s.kind === 'door' ? 'Door' : 'Window frame'}</span>`)}
      <div><h3>${s.kind === 'door' ? 'Door colour' : 'Frame colour'}</h3><div class="dots">${DOOR_COLORS.map((c) => `<button class="dot" type="button" data-c="${c}" aria-pressed="${cur === c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div></div>`;
    bindClose();
    b.querySelectorAll('[data-c]').forEach((el) => (el.onclick = () => {
      pushHistory();
      s.finish = { kind: 'paint', color: el.dataset.c };
      if (s.kind === 'window') rebuildAll(); else refreshSurface(s);
      changed();
    }));
    return;
  }
  const curPaint = s.finish?.kind === 'paint' ? s.finish.color : null;
  const curMat = s.finish?.kind === 'material' ? s.finish.id : null;
  const groups = s.kind === 'floor' ? ['Floors', 'Walls'] : ['Walls', 'Floors'];
  b.innerHTML = `${head(s.name, `<span class="tag">${esc(finishLabel(s) || s.kind)}</span>`)}
    ${isWall ? `<div class="scope chips"><button class="chip" type="button" data-scope="one" aria-pressed="${wallScope === 'one'}">This wall</button><button class="chip" type="button" data-scope="all" aria-pressed="${wallScope === 'all'}">All walls</button></div>` : ''}
    <div><h3>Materials</h3>${groups.map((g, i) => `${i ? `<h3 style="margin-top:12px">${g === 'Walls' ? 'Wall finishes' : 'Floor finishes'}</h3>` : ''}<div class="grid">${MATERIALS.filter((m) => m.group === g).map((m) => `<button class="tile" type="button" data-m="${m.id}" aria-pressed="${curMat === m.id}"><img alt="" src="${matThumb(m.id)}">${m.name}</button>`).join('')}</div>`).join('')}</div>
    <div><h3>Paint</h3>${PAINTS.map((g) => `<div class="swatches" style="margin-bottom:10px">${g.colors.map(([n, c]) => `<button class="paint" type="button" data-c="${c}" aria-pressed="${curPaint === c}" title="${n}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>`).join('')}
      <label class="custom"><input type="color" id="custom" value="${curPaint || '#a7b39a'}"> Mix your own colour</label></div>
    ${s.finish ? '<div class="row"><button class="btn" type="button" id="reset">Back to as scanned</button></div>' : ''}
    <p class="small">Materials are shown at real size, so tiles and boards match the room's actual dimensions.</p>`;
  bindClose();
  const targets = () => (isWall && wallScope === 'all' ? D.surfaces.filter((x) => x.kind === 'wall') : [s]);
  const apply = (finish, push = true) => {
    if (push) pushHistory();
    for (const t of targets()) { t.finish = finish && { ...finish }; refreshSurface(t); }
  };
  b.querySelectorAll('[data-scope]').forEach((el) => (el.onclick = () => { wallScope = el.dataset.scope; renderPanel(); }));
  b.querySelectorAll('[data-m]').forEach((el) => (el.onclick = () => { apply({ kind: 'material', id: el.dataset.m }); changed(); }));
  b.querySelectorAll('.paint').forEach((el) => (el.onclick = () => { apply({ kind: 'paint', color: el.dataset.c }); changed(); }));
  const cc = $('#custom');
  cc.addEventListener('pointerdown', () => pushHistory(), { once: true });
  cc.addEventListener('input', () => apply({ kind: 'paint', color: cc.value }, false));
  cc.addEventListener('change', () => changed());
  $('#reset')?.addEventListener('click', () => { apply(null); changed(); });
}

function renderItem(b, it) {
  const roles = colorRoles(it.category, it.style);
  const styles = stylesFor(it.category);
  const palette = (role) => role === 'wood' ? WOODS
    : role === 'accent' ? (it.category === 'table' || it.category === 'storage' ? ['#2e2622', '#b8925a', '#c9cccf', '#efe9df'] : [...ACCENTS, ...FABRICS.slice(0, 3)])
    : ['table', 'storage', 'stairs'].includes(it.category) || (it.category === 'bed' && it.style === 'platform') || (it.category === 'chair' && it.style === 'dining') ? WOODS
    : it.category === 'plant' ? ['#c96f4a', '#efe9df', '#33302d', '#6f8f86', '#d9c2a0']
    : ['refrigerator', 'stove', 'oven', 'dishwasher', 'washerDryer', 'sink', 'toilet', 'bathtub', 'fireplace'].includes(it.category) ? ['#e9eaea', '#c9cccf', '#2b2b2b', '#efe6d6', '#7d8471', '#2e4a6b']
    : FABRICS;
  const real = isModel(it);
  const orig = (role) => real ? `<button class="dot orig" type="button" data-role="${role}" data-c="" aria-pressed="${!it.colors[role]}" title="As the model comes" aria-label="Original colour"></button>` : '';
  const dots = (role) => `<div><h3>${roles[role]}</h3><div class="dots">${orig(role)}${palette(role).map((c) => `<button class="dot" type="button" data-role="${role}" data-c="${c}" aria-pressed="${it.colors[role] === c}" style="background:${c}" aria-label="${c}"></button>`).join('')}<input type="color" data-role="${role}" value="${it.colors[role] || '#888888'}" aria-label="Custom ${roles[role]} colour"></div></div>`;
  const cm = (v) => Math.round(v * 100);
  const field = (k, label, i, min, max) => `<div class="field">${label}<input type="range" id="${k}" min="${min}" max="${max}" value="${cm(it.size[i])}"><output>${cm(it.size[i])} cm</output></div>`;
  b.innerHTML = `${head(itemLabel(it), `<span class="tag ${it.origin === 'scan' ? 'scan' : ''}">${it.origin === 'scan' ? `Found in your scan · ${esc(CATEGORY_NAMES[it.category] || it.category)}` : 'Added'}</span>`)}
    ${styles.length > 1 ? `<div><h3>Style</h3><div class="chips">${styles.map(([k, n]) => `<button class="chip" type="button" data-style="${k}" aria-pressed="${it.style === k}">${n}</button>`).join('')}</div></div>` : ''}
    ${['main', 'accent', 'wood'].filter((r) => roles[r]).map(dots).join('')}
    <div class="card">
      ${field('sw', 'Width', 0, 10, 500)}
      ${field('sd', 'Depth', 2, 1, 400)}
      ${it.category === 'rug' ? '' : field('sh', 'Height', 1, 5, 300)}
      <div class="row">
        <button class="btn" type="button" data-turn="-15">Turn left</button>
        <button class="btn" type="button" data-turn="15">Turn right</button>
        <button class="btn" type="button" data-turn="180">Turn around</button>
      </div>
    </div>
    <div class="row"><button class="btn" type="button" id="dup">Duplicate</button><button class="btn" type="button" id="del">Remove</button></div>
    <p class="small">Drag it in the room to move it. ${it.origin === 'scan' ? 'The scan measured its size; styles are fitted to that size.' : ''}${real && !Object.keys(roles).length ? ' This is a real model, so its colours are fixed. Pick one of the simple styles to choose your own colours.' : ''}</p>`;
  bindClose();
  b.querySelectorAll('[data-style]').forEach((el) => (el.onclick = () => {
    pushHistory();
    const prev = defaultColors(it.category, it.style);
    it.style = el.dataset.style;
    // pieces you added take the new style's natural size; scanned ones keep the measured size
    const lib = LIBRARY.find((l) => l.category === it.category && l.style === it.style);
    if (it.origin !== 'scan' && lib) it.size = [...lib.size];
    // keep colours the person chose, refresh the ones still on default
    const next = defaultColors(it.category, it.style);
    for (const k of Object.keys(next)) if (it.colors[k] === prev[k]) it.colors[k] = next[k];
    rebuildItem(it); changed();
  }));
  b.querySelectorAll('.dot[data-role]').forEach((el) => (el.onclick = () => { pushHistory(); it.colors[el.dataset.role] = el.dataset.c; rebuildItem(it); changed(); }));
  b.querySelectorAll('input[type=color][data-role]').forEach((el) => {
    el.addEventListener('pointerdown', () => pushHistory(), { once: true });
    el.addEventListener('input', () => { it.colors[el.dataset.role] = el.value; rebuildItem(it); });
    el.addEventListener('change', () => changed());
  });
  for (const [id, i] of [['sw', 0], ['sd', 2], ['sh', 1]]) {
    const el = $('#' + id);
    if (!el) continue;
    let pushed = false;
    const once = () => { if (!pushed) { pushHistory(); pushed = true; } };
    el.addEventListener('pointerdown', once);
    el.addEventListener('keydown', once);
    el.addEventListener('input', () => { it.size[i] = el.value / 100; el.nextElementSibling.textContent = `${el.value} cm`; rebuildItem(it); });
    el.addEventListener('change', () => { pushed = false; save(); });
  }
  b.querySelectorAll('[data-turn]').forEach((el) => (el.onclick = () => turn(it, +el.dataset.turn)));
  $('#dup').onclick = () => {
    pushHistory();
    const c = { ...it, id: uid++, pos: [it.pos[0] + 0.3, it.pos[1], it.pos[2] + 0.3], size: [...it.size], colors: { ...it.colors }, origin: 'added' };
    D.items.push(c); rebuildItem(c); select({ type: 'item', id: c.id }); save();
  };
  $('#del').onclick = () => removeItem(it);
}

function turn(it, deg) {
  pushHistory();
  it.rot += (deg * Math.PI) / 180;
  const o = objOf.get(it.id);
  o.rotation.y = it.rot;
  updateOutline(); save();
}
function removeItem(it) {
  pushHistory();
  D.items = D.items.filter((x) => x !== it);
  const o = objOf.get(it.id);
  if (o) { disposeTree(o); itemsG.remove(o); objOf.delete(it.id); }
  sel = null; hover = null;
  updateOutline(); renderPanel(); save();
}

// library thumbnails, rendered once off screen
let libThumbs = null;
function libraryThumbs() {
  libThumbs ||= preloadModels(LIBRARY).then(renderThumbs);
  return libThumbs;
}
function renderThumbs() {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
  r.setSize(160, 160);
  r.toneMapping = THREE.NeutralToneMapping;
  const sc = new THREE.Scene();
  sc.environment = scene.environment;
  sc.environmentIntensity = 0.6;
  sc.add(new THREE.HemisphereLight('#ffffff', '#9a9083', 1.4));
  const dl = new THREE.DirectionalLight('#ffffff', 1.6); dl.position.set(2, 4, 3); sc.add(dl);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  const urls = LIBRARY.map((l) => {
    const g = buildFurniture({ ...l, colors: defaultColors(l.category, l.style) });
    sc.add(g);
    const [w, h, d] = l.size;
    const s = Math.max(w, h * 1.1, d);
    cam.position.set(s * 1.45, h * 0.55 + s * 0.85, s * 2.05);
    cam.lookAt(0, h * 0.45, 0);
    r.render(sc, cam);
    const url = r.domElement.toDataURL();
    sc.remove(g); disposeTree(g);
    return url;
  });
  r.dispose();
  return urls;
}

function renderLibrary(b) {
  b.innerHTML = `<p class="small">Click a piece to add it to the middle of the view, then drag it into place. Pieces marked <span class="tag">Real</span> are detailed 3D models.</p>
    <div class="grid">${LIBRARY.map((l, i) => `<button class="tile" type="button" data-lib="${i}"><img alt="">${esc(itemLabel(l))}${l.real ? '<span class="tag">Real</span>' : ''}</button>`).join('')}</div>`;
  libraryThumbs().then((th) => b.querySelectorAll('[data-lib] img').forEach((img, i) => { img.src = th[i]; }));
  b.querySelectorAll('[data-lib]').forEach((el) => (el.onclick = () => {
    const l = LIBRARY[+el.dataset.lib];
    pushHistory();
    const it = { id: uid++, category: l.category, style: l.style, size: [...l.size], pos: [controls.target.x, l.y || 0, controls.target.z], rot: 0, origin: 'added', colors: defaultColors(l.category, l.style) };
    if (l.category === 'rug') D.items.unshift(it); else D.items.push(it);
    rebuildItem(it);
    select({ type: 'item', id: it.id });
    save();
  }));
}

function changed() { renderPanel(); updateOutline(); save(); }

// ---------------------------------------------------------------- load / save

function adopt(design, keepHistory) {
  D = design;
  for (const s of D.surfaces) s.id ??= uid++;
  for (const it of D.items) it.id ??= uid++;
  uid = Math.max(uid, ...D.surfaces.map((s) => s.id + 1), ...D.items.map((i) => i.id + 1));
  sel = null; hover = null;
  if (!keepHistory) { undoStack.length = 0; redoStack.length = 0; }
  rebuildAll();
  setView('orbit', true);
  setTab('edit');
  updateUndo();
}

let saveT = 0;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => saveState(D, 'studio'), 800);
}

async function openScan(file) {
  const busy = $('#busy');
  busy.hidden = false;
  busy.textContent = 'Opening scan…';
  try {
    await new Promise((r) => setTimeout(r, 30));
    const { importScan } = await import('./importer.js');
    const d = await importScan(file);
    adopt(d);
    save();
  } catch (err) {
    console.error(err);
    busy.textContent = `Couldn't open that file: ${err.message || err}`;
    setTimeout(() => (busy.hidden = true), 4000);
    return;
  }
  busy.hidden = true;
}

$('#scan').onchange = (e) => { const f = e.target.files[0]; if (f) openScan(f); e.target.value = ''; };
vp.addEventListener('dragover', (e) => e.preventDefault());
vp.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) openScan(f); });
$('#sample').onclick = () => { adopt(sampleDesign()); save(); };
$('#undo').onclick = undo;
$('#redo').onclick = redo;
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
$('#export').onclick = () => {
  fxG.visible = false;
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  fxG.visible = true;
  $('#dlgimg').src = url;
  $('#dlglink').href = url;
  $('#dlg').showModal();
};

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea')) return;
  const mod = e.metaKey || e.ctrlKey;
  const it = sel?.type === 'item' ? item(sel.id) : null;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && it) { e.preventDefault(); removeItem(it); }
  else if (e.key.toLowerCase() === 'r' && it && !mod) turn(it, e.shiftKey ? -15 : 15);
  else if (e.key === 'Escape') select(null);
});

async function boot() {
  resize();
  let d = null;
  try { d = await loadState('studio'); } catch { d = null; }
  adopt(d && d.v === 1 && d.surfaces ? d : sampleDesign());
  renderer.setAnimationLoop(loop);
}
boot();

