// Room surfaces (walls, floors, doors, windows) -> three.js meshes, with
// paint or real-scale material textures.

import * as THREE from 'three';
import { MATERIALS, getTexture } from '../shared/textures.js';

export const DEFAULTS = { wall: '#ebe7e1', floor: '#cdbfaa', door: '#f2f0eb', window: '#f4f3f0', opening: '#ebe7e1', mesh: '#d8d4ce' };

/**
 * Box (pos, quat, size) or raw world-space triangles -> non-indexed geometry
 * in world space. Walls get rectangular holes cut for their doors/windows.
 */
export function surfaceGeometry(s, holes = []) {
  let geo;
  if (s.geom) {
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(s.geom, 3));
  } else if (s.kind === 'wall' && holes.length) {
    geo = wallWithHoles(s, holes);
  } else {
    const size = [...s.size];
    if (s.kind === 'window' || s.kind === 'door') {
      const k = size[0] < size[2] ? 0 : 2; // thin axis
      size[k] = s.kind === 'window' ? 0.012 : 0.045;
    }
    geo = new THREE.BoxGeometry(...size).toNonIndexed();
    geo.applyMatrix4(boxMatrix(s));
  }
  geo.computeVertexNormals();
  worldUVs(geo);
  return geo;
}

function wallWithHoles(s, holes) {
  const [w, h, d] = s.size;
  const alongX = w >= d;
  const L = alongX ? w : d, T = alongX ? d : w;
  const shape = new THREE.Shape();
  shape.moveTo(-L / 2, -h / 2); shape.lineTo(L / 2, -h / 2); shape.lineTo(L / 2, h / 2); shape.lineTo(-L / 2, h / 2); shape.closePath();
  const inv = boxMatrix(s).invert();
  for (const o of holes) {
    const c = new THREE.Vector3(...o.pos).applyMatrix4(inv);
    const ow = Math.max(o.size[0], o.size[2]), oh = o.size[1];
    const cx = alongX ? c.x : c.z;
    const x0 = Math.max(-L / 2 + 0.02, cx - ow / 2), x1 = Math.min(L / 2 - 0.02, cx + ow / 2);
    const y0 = Math.max(-h / 2 + 0.001, c.y - oh / 2), y1 = Math.min(h / 2 - 0.02, c.y + oh / 2);
    if (x1 - x0 < 0.05 || y1 - y0 < 0.05) continue;
    const p = new THREE.Path();
    p.moveTo(x0, y0); p.lineTo(x0, y1); p.lineTo(x1, y1); p.lineTo(x1, y0); p.closePath();
    shape.holes.push(p);
  }
  let geo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
  geo.translate(0, 0, -T / 2);
  if (!alongX) geo.rotateY(-Math.PI / 2);
  if (geo.index) geo = geo.toNonIndexed();
  geo.applyMatrix4(boxMatrix(s));
  return geo;
}

export function boxMatrix(s) {
  return new THREE.Matrix4().compose(new THREE.Vector3(...s.pos), new THREE.Quaternion(...s.quat), new THREE.Vector3(1, 1, 1));
}

/** UVs in metres, projected along each triangle's dominant axis. */
function worldUVs(geo) {
  const p = geo.attributes.position.array;
  const uv = new Float32Array((p.length / 3) * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
    n.subVectors(c, b).cross(a.clone().sub(b));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const x = p[i + k * 3], y = p[i + k * 3 + 1], z = p[i + k * 3 + 2];
      const o = (i / 3 + k) * 2;
      if (ay >= ax && ay >= az) { uv[o] = x; uv[o + 1] = z; }
      else if (ax >= az) { uv[o] = z; uv[o + 1] = y; }
      else { uv[o] = x; uv[o + 1] = y; }
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

const texCache = new Map();
function materialTexture(id) {
  if (texCache.has(id)) return texCache.get(id);
  const def = MATERIALS.find((m) => m.id === id);
  const t = getTexture(id);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  cv.getContext('2d').putImageData(new ImageData(t.srgb, 512, 512), 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / def.m, 1 / def.m);
  tex.anisotropy = 8;
  texCache.set(id, tex);
  return tex;
}

export function surfaceMaterial(s) {
  if (s.kind === 'window') {
    return new THREE.MeshStandardMaterial({ color: '#cfe3ee', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, emissive: '#b8d6e8', emissiveIntensity: 0.25 });
  }
  const f = s.finish;
  if (f?.kind === 'material') {
    const def = MATERIALS.find((m) => m.id === f.id);
    return new THREE.MeshStandardMaterial({ map: materialTexture(f.id), roughness: def.rough, side: s.geom ? THREE.DoubleSide : THREE.FrontSide });
  }
  const color = f?.kind === 'paint' ? f.color : s.color || DEFAULTS[s.kind] || DEFAULTS.mesh;
  return new THREE.MeshStandardMaterial({ color, roughness: s.kind === 'door' ? 0.5 : 0.88, side: s.geom ? THREE.DoubleSide : THREE.FrontSide });
}

/** Window frame: four bars around the glass, in the window's own frame. */
export function windowFrame(s) {
  const g = new THREE.Group();
  const [w, h, d] = s.size;
  const thin = Math.min(w, h, d) === d ? 'z' : Math.min(w, h, d) === w ? 'x' : 'y';
  const across = thin === 'x' ? d : w; // width along the wall
  const t = 0.05, depth = Math.min(w, h, d) + 0.04;
  const mat = new THREE.MeshStandardMaterial({ color: s.finish?.color || DEFAULTS.window, roughness: 0.5 });
  const bar = (bw, bh, x, y) => {
    const geo = thin === 'x' ? new THREE.BoxGeometry(depth, bh, bw) : new THREE.BoxGeometry(bw, bh, depth);
    const m = new THREE.Mesh(geo, mat);
    if (thin === 'x') m.position.set(0, y, x); else m.position.set(x, y, 0);
    m.castShadow = true;
    g.add(m);
  };
  bar(across, t, 0, h / 2 - t / 2); bar(across, t, 0, -h / 2 + t / 2);
  bar(t, h, across / 2 - t / 2, 0); bar(t, h, -across / 2 + t / 2, 0);
  bar(t * 0.6, h, 0, 0);
  g.applyMatrix4(boxMatrix(s));
  return g;
}

/** Outward horizontal normal of a wall-like box, pointing away from (cx, cz). */
export function wallNormal(s, cx = 0, cz = 0) {
  const q = new THREE.Quaternion(...s.quat);
  const [w, , d] = s.size;
  const n = (w < d ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).applyQuaternion(q);
  n.y = 0; n.normalize();
  if (n.x * (s.pos[0] - cx) + n.z * (s.pos[2] - cz) < 0) n.negate();
  return n;
}
