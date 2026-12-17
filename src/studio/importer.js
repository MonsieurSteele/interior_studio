// Turn a room scan file into a design.
// RoomPlan exports (.usdz) name their parts: Wall0, Door0, Window0, Floor0,
// Sofa0, Table1, Storage2 ... We classify every mesh by the nearest name that
// matches, keep walls/doors/windows as boxes, the floor as its real outline,
// and furniture as sized boxes that get swapped for 3D models.

import * as THREE from 'three';
import { USDLoader } from 'three/addons/loaders/USDLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { defaultStyle, defaultColors } from './furniture3d.js';

const SURFACE_KINDS = [['window', /window/], ['door', /door/], ['opening', /opening/], ['wall', /wall/], ['floor', /floor/]];
const CATEGORIES = [
  ['washerDryer', /washer|dryer/], ['refrigerator', /refrigerator|fridge/], ['dishwasher', /dishwasher/],
  ['television', /television|\btv\b/], ['fireplace', /fireplace/], ['bathtub', /bathtub/], ['toilet', /toilet/],
  ['storage', /storage|cabinet|shelf|wardrobe/], ['stove', /stove/], ['oven', /oven/], ['sink', /sink/],
  ['stairs', /stair/], ['sofa', /sofa|couch/], ['chair', /chair/], ['table', /table|desk/], ['bed', /\bbed/],
];
// things with an obvious front that usually stand against a wall
const FACES_ROOM = new Set(['sofa', 'chair', 'bed', 'storage', 'television', 'refrigerator', 'stove', 'oven', 'dishwasher', 'washerDryer', 'fireplace', 'sink', 'toilet']);

function classify(obj) {
  for (let o = obj; o; o = o.parent) {
    const n = (o.name || '').replace(/[_\-.]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    if (!n) continue;
    // group names like "Object_grp" / "Arch_grp" say nothing on their own
    for (const [k, re] of SURFACE_KINDS) if (re.test(n)) return { type: 'surface', kind: k };
    for (const [k, re] of CATEGORIES) if (re.test(n)) return { type: 'item', category: k };
  }
  return null;
}

async function loadObject(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const buf = await file.arrayBuffer();
  if (['usdz', 'usd', 'usdc', 'usda'].includes(ext)) {
    // parse() builds the scene synchronously; textures (unused here) load later
    return new USDLoader().parse(ext === 'usda' ? new TextDecoder().decode(buf) : buf);
  }
  if (ext === 'glb' || ext === 'gltf') {
    const gltf = await new GLTFLoader().parseAsync(buf, '');
    return gltf.scene;
  }
  throw new Error(`Room Studio can open .usdz, .usd, .glb or .gltf scans – not .${ext}`);
}

function makeItem(category, centre, rot, [w, h, d]) {
  const style = defaultStyle(category, [w, h, d]);
  return { category, style, pos: [centre.x, Math.max(0, centre.y - h / 2), centre.z], rot, size: [w, h, d], origin: 'scan', colors: defaultColors(category, style) };
}

export async function importScan(file) {
  const root = await loadObject(file);
  root.updateMatrixWorld(true);

  const meshes = [];
  root.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position) meshes.push(o); });
  if (!meshes.length) throw new Error('No geometry found in this file.');

  // overall bounds -> units and centring
  const all = new THREE.Box3().setFromObject(root);
  const ext = all.getSize(new THREE.Vector3());
  const unit = Math.max(ext.x, ext.y, ext.z) > 60 ? 0.01 : 1; // centimetre files
  const off = new THREE.Vector3(-(all.min.x + all.max.x) / 2, -all.min.y, -(all.min.z + all.max.z) / 2);
  const fix = (v) => v.add(off).multiplyScalar(unit);

  const surfaces = [], items = [], raw = [];
  const counts = {};
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();

  const tables = [];
  for (const m of meshes) {
    const c = classify(m);
    if (c?.category === 'table') tables.push(fix(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3())));
  }

  for (const m of meshes) {
    const c = classify(m);
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox;
    m.matrixWorld.decompose(pos, quat, scl);
    const size = bb.getSize(new THREE.Vector3()).multiply(scl).multiplyScalar(unit);
    size.set(Math.abs(size.x), Math.abs(size.y), Math.abs(size.z));
    const centre = fix(bb.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld));

    if (!c || (c.type === 'surface' && c.kind === 'floor')) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      const p = g.attributes.position.array;
      const out = new Float32Array(p.length);
      for (let i = 0; i < p.length; i += 3) {
        out[i] = (p[i] + off.x) * unit; out[i + 1] = (p[i + 1] + off.y) * unit; out[i + 2] = (p[i + 2] + off.z) * unit;
      }
      const col = !c && m.material?.color ? '#' + m.material.color.getHexString() : undefined;
      (c ? surfaces : raw).push({ kind: c ? 'floor' : 'mesh', name: c ? 'Floor' : (m.name || 'Scan'), geom: out, color: col });
      continue;
    }
    if (c.type === 'surface') {
      counts[c.kind] = (counts[c.kind] || 0) + 1;
      const label = { wall: 'Wall', door: 'Door', window: 'Window', opening: 'Opening' }[c.kind];
      // walls exported as planes have no thickness
      if (c.kind === 'wall') { if (size.x < 0.02 && size.z > size.x) size.x = 0.1; else if (size.z < 0.02) size.z = 0.1; }
      // doors and windows must stand proud of the wall they sit in
      else { const k = size.x < size.z ? 'x' : 'z'; size[k] = Math.max(size[k], 0.16); }
      surfaces.push({ kind: c.kind, name: `${label} ${counts[c.kind]}`, pos: centre.toArray(), quat: quat.toArray(), size: size.toArray() });
      continue;
    }
    // furniture: keep only the turn around the vertical axis
    const e = new THREE.Euler().setFromQuaternion(quat, 'YXZ');
    let rot = e.y;
    let [w, h, d] = size.toArray();
    if (Math.abs(e.x) > 0.7 || Math.abs(e.z) > 0.7) { const t = Math.max(w, h, d); h = Math.min(h, t); } // odd export, keep upright
    if (c.category === 'chair' && tables.length) {
      // dining chairs face the nearest table
      const t = tables.reduce((a, b) => (Math.hypot(b.x - centre.x, b.z - centre.z) < Math.hypot(a.x - centre.x, a.z - centre.z) ? b : a));
      if (Math.hypot(t.x - centre.x, t.z - centre.z) < 1.3) {
        const fx = Math.sin(rot), fz = Math.cos(rot);
        if (fx * (t.x - centre.x) + fz * (t.z - centre.z) < 0) rot += Math.PI;
        items.push(makeItem(c.category, centre, rot, [w, h, d]));
        continue;
      }
    }
    if (FACES_ROOM.has(c.category)) {
      const fx = Math.sin(rot), fz = Math.cos(rot);
      if (fx * -centre.x + fz * -centre.z < 0) rot += Math.PI;
    }
    items.push(makeItem(c.category, centre, rot, [w, h, d]));
  }

  // No floor in the scan? Make one from the walls' footprint.
  if (!surfaces.some((s) => s.kind === 'floor') && surfaces.some((s) => s.kind === 'wall')) {
    const b = new THREE.Box3();
    for (const s of surfaces) if (s.kind === 'wall') b.expandByPoint(new THREE.Vector3(...s.pos));
    const [x0, z0, x1, z1] = [b.min.x, b.min.z, b.max.x, b.max.z];
    surfaces.push({ kind: 'floor', name: 'Floor', geom: new Float32Array([x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0]) });
  }

  const recognised = surfaces.length + items.length;
  return {
    v: 1, name: file.name.replace(/\.[^.]+$/, ''), source: 'file',
    surfaces: recognised ? surfaces.concat(raw) : raw,
    items,
    note: recognised ? null : 'This file has no labelled walls or furniture, so it is shown as one scanned shape. You can still paint it and add furniture.',
  };
}
