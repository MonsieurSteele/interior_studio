// A sample living room in the same shape a RoomPlan scan imports to:
// wall/door/window boxes, a floor polygon, and detected furniture boxes.

import { defaultColors } from './furniture3d.js';

const Q = [0, 0, 0, 1];
const yaw = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

export function sampleDesign() {
  const W = 5.2, D = 4.2, H = 2.6, T = 0.12;
  const x = W / 2, z = D / 2;
  const surfaces = [
    { kind: 'wall', name: 'Window wall', pos: [0, H / 2, -z - T / 2], quat: Q, size: [W + 2 * T, H, T] },
    { kind: 'wall', name: 'Back wall', pos: [0, H / 2, z + T / 2], quat: Q, size: [W + 2 * T, H, T] },
    { kind: 'wall', name: 'Left wall', pos: [-x - T / 2, H / 2, 0], quat: yaw(Math.PI / 2), size: [D, H, T] },
    { kind: 'wall', name: 'Right wall', pos: [x + T / 2, H / 2, 0], quat: yaw(Math.PI / 2), size: [D, H, T] },
    { kind: 'door', name: 'Door', pos: [x + T / 2, 1.02, 1.2], quat: yaw(Math.PI / 2), size: [0.86, 2.04, T + 0.04] },
    { kind: 'window', name: 'Window', pos: [-1.2, 1.45, -z - T / 2], quat: Q, size: [1.1, 1.35, T + 0.04] },
    { kind: 'window', name: 'Window', pos: [1.2, 1.45, -z - T / 2], quat: Q, size: [1.1, 1.35, T + 0.04] },
    { kind: 'window', name: 'Window', pos: [-x - T / 2, 1.45, -0.3], quat: yaw(Math.PI / 2), size: [1.2, 1.35, T + 0.04] },
    { kind: 'floor', name: 'Floor', geom: rect(-x, -z, x, z) },
  ];
  const item = (category, style, pos, rot, size, origin = 'scan', colors) => ({ category, style, pos, rot, size, origin, colors: { ...defaultColors(category, style), ...colors } });
  const items = [
    item('rug', 'rug', [0, 0, 0.55], 0, [2.6, 0.01, 1.8], 'added'),
    item('sofa', 'soft', [0, 0, 1.55], Math.PI, [2.1, 0.82, 0.92]),
    item('table', 'coffee', [0, 0, 0.45], 0, [1.1, 0.42, 0.6]),
    item('chair', 'armchair', [-1.75, 0, 0.35], Math.PI / 2, [0.82, 0.84, 0.84]),
    item('storage', 'sideboard', [0, 0, -1.86], 0, [1.25, 0.6, 0.42]),
    item('television', 'tv', [0, 0.62, -1.95], 0, [1.1, 0.64, 0.06]),
    item('storage', 'bookshelf', [-2.4, 0, 1.45], Math.PI / 2, [0.9, 1.9, 0.33]),
    item('plant', 'leafy', [2.15, 0, -1.65], 0, [0.75, 1.55, 0.75], 'added'),
    item('lamp', 'floor', [1.45, 0, 1.75], 0, [0.45, 1.6, 0.45], 'added'),
  ];
  surfaces.find((s) => s.name === 'Window wall').finish = { kind: 'paint', color: '#a7b39a' };
  for (const s of surfaces) if (s.kind === 'wall' && !s.finish) s.finish = { kind: 'paint', color: '#ebe3d5' };
  surfaces.find((s) => s.kind === 'floor').finish = { kind: 'material', id: 'oak' };
  return { v: 1, name: 'Sample living room', source: 'sample', surfaces, items };
}

function rect(x0, z0, x1, z1) {
  // two triangles, facing up
  return new Float32Array([x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0]);
}
