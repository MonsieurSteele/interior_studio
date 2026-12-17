// A procedurally painted sample room (one-point perspective) with its surfaces
// already outlined, so the app can be tried without a photo.

export const SW = 1400, SH = 934;

const BW = { x0: 380, y0: 170, x1: 1020, y1: 600 }; // back wall
const WIN = [[470, 235], [720, 235], [720, 470], [470, 470]];
const DOOR = [[1110, 231], [1250, 178], [1250, 754], [1110, 661]]; // on right wall

const poly = {
  ceiling: [[127, 0], [1273, 0], [1020, 170], [380, 170]],
  left: [[0, 0], [127, 0], [380, 170], [380, 600], [0, 855]],
  right: [[1273, 0], [1400, 0], [1400, 855], [1020, 600], [1020, 170]],
  back: [[380, 170], [1020, 170], [1020, 600], [380, 600]],
  floor: [[380, 600], [1020, 600], [1400, 855], [1400, 934], [0, 934], [0, 855]],
};
// skirting boards (excluded from walls)
const base = {
  back: [[380, 586], [1020, 586], [1020, 600], [380, 600]],
  left: [[0, 830], [380, 586], [380, 600], [0, 855]],
  right: [[1020, 586], [1400, 830], [1400, 855], [1020, 600]],
};

function path(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function fillGrad(ctx, pts, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([t, c]) => g.addColorStop(t, c));
  ctx.fillStyle = g;
  path(ctx, pts);
  ctx.fill();
}

export function drawSampleRoom() {
  const cv = document.createElement('canvas');
  cv.width = SW; cv.height = SH;
  const ctx = cv.getContext('2d');

  fillGrad(ctx, poly.ceiling, 0, 0, 0, 170, [[0, '#f3f1ed'], [1, '#e6e3dd']]);
  fillGrad(ctx, poly.left, 0, 0, 380, 0, [[0, '#b2aa9e'], [1, '#c5beb3']]);
  fillGrad(ctx, poly.right, 1020, 0, 1400, 0, [[0, '#cbc4b9'], [1, '#ddd8cf']]);
  fillGrad(ctx, poly.back, 380, 0, 1020, 0, [[0, '#dcd6cd'], [0.35, '#e6e1d8'], [1, '#ddd7ce']]);
  fillGrad(ctx, poly.floor, 0, 600, 0, 934, [[0, '#9c8a74'], [1, '#b4a28a']]);

  // creases where planes meet
  ctx.strokeStyle = 'rgba(70,60,50,0.28)';
  ctx.lineWidth = 2;
  for (const [a, b] of [[[127, 0], [380, 170]], [[1273, 0], [1020, 170]], [[380, 170], [1020, 170]], [[380, 170], [380, 600]], [[1020, 170], [1020, 600]]]) {
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
  }

  // floor boards hint
  ctx.strokeStyle = 'rgba(70,52,36,0.18)';
  ctx.lineWidth = 1.4;
  for (let i = -14; i <= 14; i++) {
    const xb = 700 + i * 46;
    ctx.beginPath(); ctx.moveTo(700 + (xb - 700) * 1, 600); ctx.lineTo(700 + (xb - 700) * 2.55, 934); ctx.stroke();
  }

  // window: sky, frame, sill, and the sunlight it throws on the floor
  fillGrad(ctx, WIN, 0, 235, 0, 470, [[0, '#9fc3dc'], [1, '#dde9ef']]);
  ctx.fillStyle = '#86a27a';
  path(ctx, [[470, 430], [560, 400], [640, 418], [720, 395], [720, 470], [470, 470]]); ctx.fill();
  ctx.strokeStyle = '#f4f2ee'; ctx.lineWidth = 12;
  path(ctx, WIN); ctx.stroke();
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(595, 235); ctx.lineTo(595, 470); ctx.moveTo(470, 352); ctx.lineTo(720, 352); ctx.stroke();
  ctx.fillStyle = '#efece7'; ctx.fillRect(456, 470, 278, 10);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = 'rgba(255,236,200,0.28)';
  path(ctx, [[470, 610], [720, 610], [810, 820], [430, 820]]); ctx.fill();
  ctx.restore();

  // door on the right wall
  ctx.fillStyle = '#efece6'; path(ctx, DOOR); ctx.fill();
  ctx.strokeStyle = '#d7d2c9'; ctx.lineWidth = 8; path(ctx, DOOR); ctx.stroke();
  ctx.fillStyle = '#b8a27a'; ctx.beginPath(); ctx.arc(1230, 430, 6, 0, 7); ctx.fill();

  // skirting
  ctx.fillStyle = '#f3f1ec';
  Object.values(base).forEach((p) => { path(ctx, p); ctx.fill(); });

  // corner shading (ambient occlusion)
  const ao = (pts, x0, y0, x1, y1) => fillGrad(ctx, pts, x0, y0, x1, y1, [[0, 'rgba(60,50,40,0.16)'], [1, 'rgba(60,50,40,0)']]);
  ao([[380, 170], [420, 170], [420, 600], [380, 600]], 380, 0, 420, 0);
  ao([[1020, 170], [980, 170], [980, 600], [1020, 600]], 1020, 0, 980, 0);
  ao([[380, 170], [1020, 170], [1020, 200], [380, 200]], 0, 170, 0, 200);

  // light sensor-like noise so it behaves like a photo
  const img = ctx.getImageData(0, 0, SW, SH);
  const d = img.data;
  let seed = 9;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const n = ((seed / 2147483647) - 0.5) * 6;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  const surfaces = [
    { name: 'Back wall', polys: [poly.back], holes: [WIN, [[456, 470], [734, 470], [734, 480], [456, 480]], base.back] },
    { name: 'Left wall', polys: [poly.left], holes: [base.left], corners: [[0, -85], [380, 170], [380, 600], [0, 855]] },
    { name: 'Right wall', polys: [poly.right], holes: [DOOR, base.right], corners: [[1020, 170], [1400, -85], [1400, 855], [1020, 600]] },
    { name: 'Floor', polys: [poly.floor], holes: [], corners: [[380, 600], [1020, 600], [1400, 855], [0, 855]] },
    { name: 'Ceiling', polys: [poly.ceiling], holes: [] },
  ];
  surfaces[0].corners = [[380, 170], [1020, 170], [1020, 600], [380, 600]];
  return { canvas: cv, surfaces };
}
