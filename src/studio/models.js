// Real 3D furniture models (CC0, from Poly Haven: https://polyhaven.com).
// The files in public/models/ are optimised copies (meshopt geometry, WebP textures).
// Each model is stretched to fill its item's w x h x d box, front facing +z,
// exactly like the procedural pieces in furniture3d.js.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * key `${category}:${style}` ->
 *   file      model in public/models (no extension)
 *   name      style name shown in the editor
 *   size      natural size [w, h, d] in metres, after `yaw`
 *   yaw       turn applied so the model's front faces +z
 *   fallback  procedural style shown while the file loads
 *   swatch    colour used for the dot in lists
 *   tint      recolourable parts: role -> { label, mats: [material names] }
 */
export const MODELS = {
  'sofa:chesterfield': { file: 'sofa_02', name: 'Chesterfield', size: [1.81, 0.71, 0.82], fallback: 'soft', swatch: '#1f1d1c' },
  'chair:lounge': {
    file: 'modern_arm_chair_01', name: 'Oak lounge chair', size: [0.82, 1.02, 0.99], fallback: 'armchair', swatch: '#1d1d1d',
    tint: { main: { label: 'Cushions', mats: ['modern_arm_chair_01_pillow'] } },
  },
  'chair:swivel': { file: 'mid_century_lounge_chair', name: 'Leather swivel chair', size: [1.01, 1.17, 1.19], fallback: 'armchair', swatch: '#6b4430' },
  'chair:tufted': { file: 'dining_chair_02', name: 'Tufted dining chair', size: [0.43, 0.97, 0.58], fallback: 'dining', swatch: '#3a2a22' },
  'chair:ottoman': { file: 'Ottoman_01', name: 'Leather ottoman', size: [0.88, 0.62, 0.62], fallback: 'armchair', swatch: '#2a2321' },
  'table:stone': { file: 'modern_coffee_table_01', name: 'Stone & oak coffee table', size: [1.2, 0.39, 0.6], yaw: Math.PI / 2, fallback: 'coffee', swatch: '#8d867c' },
  'table:marble': { file: 'coffee_table_round_01', name: 'Round marble coffee table', size: [1.3, 0.49, 1.3], fallback: 'round', swatch: '#c9ccd4' },
  'table:oakside': { file: 'side_table_01', name: 'Oak side table', size: [0.55, 0.55, 0.45], fallback: 'side', swatch: '#a8764a' },
  'storage:slatted': { file: 'modern_wooden_cabinet', name: 'Slatted sideboard', size: [2.44, 0.68, 0.52], fallback: 'sideboard', swatch: '#5a3c26' },
  'storage:cubes': { file: 'wooden_display_shelves_01', name: 'Cube shelves', size: [1.08, 1.56, 0.37], yaw: -Math.PI / 2, fallback: 'bookshelf', swatch: '#c08a52' },
  'storage:drawers': { file: 'drawer_cabinet', name: 'Shelves with drawers', size: [1.14, 1.88, 0.49], fallback: 'bookshelf', swatch: '#b07d4b' },
  'storage:steel': { file: 'steel_frame_shelves_03', name: 'Steel & wood shelving', size: [2.35, 2.31, 0.72], fallback: 'bookshelf', swatch: '#6b4a32' },
  'plant:tall': {
    file: 'potted_plant_01', name: 'Tall potted plant', size: [0.59, 1.35, 0.63], fallback: 'leafy', swatch: '#4f6b3a',
    tint: { main: { label: 'Pot', mats: ['potted_plant_01_pot'] } },
  },
  'plant:broadleaf': {
    file: 'potted_plant_02', name: 'Broad-leaf plant', size: [0.7, 0.84, 0.66], fallback: 'leafy', swatch: '#4f6b3a',
    tint: { main: { label: 'Pot', mats: ['potted_plant_02_pot'] } },
  },
};

export const modelFor = (it) => MODELS[`${it.category}:${it.style}`];

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// A host that can't serve the files from models/ can pass their addresses at build time:
// VITE_MODEL_URLS='{"sofa_02":"https://…"}' npm run build
const MODEL_URLS = JSON.parse(import.meta.env.VITE_MODEL_URLS || '{}');
const loads = new Map(); // file -> Promise<record>
const ready = new Map(); // file -> record once loaded

/** Start (or reuse) loading a model file. Resolves to { root, box } with the model turned to face +z. */
export function loadModel(m) {
  if (!loads.has(m.file)) {
    const url = MODEL_URLS[m.file] || `${import.meta.env.BASE_URL}models/${m.file}.glb`;
    loads.set(m.file, loader.loadAsync(url).then((gltf) => {
      const root = new THREE.Group();
      const scene = gltf.scene;
      scene.rotation.y = m.yaw || 0;
      root.add(scene);
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.geometry.userData.cached = true; // shared by every copy: never dispose
        for (const mat of [o.material].flat()) mat.userData.cached = true;
      });
      root.updateMatrixWorld(true);
      const rec = { root, box: new THREE.Box3().setFromObject(root) };
      ready.set(m.file, rec);
      return rec;
    }).catch((err) => {
      loads.delete(m.file); // let a later rebuild try again
      throw err;
    }));
  }
  return loads.get(m.file);
}

export const modelReady = (m) => ready.get(m.file);

/** A copy of a loaded model, recoloured and stretched to fill size [w, h, d] (origin at the bottom centre). */
export function modelInstance(m, rec, size, colors = {}) {
  const inner = rec.root.clone(true); // shares geometry and materials
  const tintOf = new Map();
  for (const [role, t] of Object.entries(m.tint || {})) {
    if (colors[role]) for (const name of t.mats) tintOf.set(name, colors[role]);
  }
  if (tintOf.size) {
    inner.traverse((o) => {
      if (!o.isMesh) return;
      const c = tintOf.get(o.material.name);
      if (c) o.material = tinted(o.material, c);
    });
  }
  const b = rec.box;
  const s = b.getSize(new THREE.Vector3());
  const c = b.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -b.min.y, -c.z);
  const fit = new THREE.Group();
  fit.scale.set(size[0] / s.x, Math.max(size[1], 0.01) / s.y, size[2] / s.z);
  fit.add(inner);
  return fit;
}

// Recolouring keeps the texture's detail (grain, creases) but swaps its colour:
// the texture is turned into an evenly bright grey version, then multiplied by the colour.
const greyMaps = new Map(); // material name -> texture
function greyMap(mat) {
  if (greyMaps.has(mat.name)) return greyMaps.get(mat.name);
  let tex = null;
  const img = mat.map?.image;
  if (img) {
    const w = img.width, h = img.height;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, w, h);
    const px = d.data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    const mean = sum / (px.length / 4) || 1;
    const k = Math.min(6, 205 / mean);
    for (let i = 0; i < px.length; i += 4) {
      const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      const v = Math.min(255, 205 + (l * k - 205) * 0.7); // soften the contrast a little
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
    tex = mat.map.clone();
    tex.source = new THREE.TextureSource(cv); // a clone shares its image source: give it its own
    tex.needsUpdate = true;
  }
  greyMaps.set(mat.name, tex);
  return tex;
}

function tinted(mat, color) {
  const t = mat.clone();
  t.userData = {}; // not cached: this copy belongs to one item
  t.map = greyMap(mat);
  t.color = new THREE.Color(color);
  return t;
}
