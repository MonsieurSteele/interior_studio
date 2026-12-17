// Furniture catalogue. Each item draws itself in a w x h box (origin top-left);
// it is placed by its bottom-centre point, so it "stands" where you drop it.

import { shade } from '../shared/color.js';

export const FABRICS = ['#e6dfd3', '#b9b1a4', '#7d8471', '#3f5a63', '#26323f', '#8a4b36', '#c49a5a', '#3a3735', '#8b6178', '#d7aaa0'];
export const WOODS = ['#d9c2a0', '#c49a6c', '#9a6b43', '#5e3e28', '#2e2622', '#e9e4dc'];
export const ACCENTS = ['#c96f4a', '#e0b65c', '#6f8f86', '#2e4a6b', '#efe9df', '#9b5b6e', '#33302d'];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function vgrad(ctx, y0, y1, c0, c1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, c0); g.addColorStop(1, c1);
  return g;
}

function legs(ctx, xs, y, h, w, col) {
  ctx.fillStyle = col;
  for (const x of xs) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y); ctx.lineTo(x + w / 2, y); ctx.lineTo(x + w / 4, y + h); ctx.lineTo(x - w / 4, y + h);
    ctx.fill();
  }
}

// deterministic pseudo random for decorative detail
function prng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

const DEFS = [
  {
    id: 'sofa', name: 'Sofa', w: 320, h: 150, fr: 0.4, place: 'floor', kind: 'fabric', main: '#b9b1a4', accent: '#c96f4a', wood: '#5e3e28',
    draw(ctx, c) {
      legs(ctx, [30, 290, 120, 200], 132, 18, 12, c.wood);
      ctx.fillStyle = vgrad(ctx, 22, 100, shade(c.main, 0.12), shade(c.main, -0.08));
      rr(ctx, 26, 22, 268, 82, 20); ctx.fill();
      ctx.fillStyle = shade(c.main, -0.16);
      rr(ctx, 8, 96, 304, 40, 12); ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = vgrad(ctx, 80, 112, shade(c.main, 0.1), shade(c.main, -0.04));
        rr(ctx, 42 + i * 80.5, 80, 78, 32, 10); ctx.fill();
      }
      for (const x of [0, 272]) {
        ctx.fillStyle = vgrad(ctx, 58, 136, shade(c.main, 0.06), shade(c.main, -0.14));
        rr(ctx, x, 58, 48, 80, 18); ctx.fill();
      }
      ctx.fillStyle = shade(c.accent, 0.05);
      ctx.save(); ctx.translate(76, 62); ctx.rotate(-0.12); rr(ctx, -26, -22, 52, 44, 12); ctx.fill(); ctx.restore();
      ctx.fillStyle = shade(c.accent, -0.1);
      ctx.save(); ctx.translate(246, 62); ctx.rotate(0.12); rr(ctx, -26, -22, 52, 44, 12); ctx.fill(); ctx.restore();
    },
  },
  {
    id: 'armchair', name: 'Armchair', w: 150, h: 150, fr: 0.19, place: 'floor', kind: 'fabric', main: '#3f5a63', wood: '#9a6b43',
    draw(ctx, c) {
      legs(ctx, [22, 128], 132, 18, 10, c.wood);
      ctx.fillStyle = vgrad(ctx, 10, 100, shade(c.main, 0.14), shade(c.main, -0.06));
      rr(ctx, 22, 10, 106, 94, 24); ctx.fill();
      ctx.fillStyle = shade(c.main, -0.14);
      rr(ctx, 6, 98, 138, 38, 12); ctx.fill();
      ctx.fillStyle = vgrad(ctx, 80, 112, shade(c.main, 0.12), shade(c.main, -0.02));
      rr(ctx, 30, 80, 90, 30, 10); ctx.fill();
      for (const x of [0, 112]) {
        ctx.fillStyle = vgrad(ctx, 56, 136, shade(c.main, 0.08), shade(c.main, -0.16));
        rr(ctx, x, 56, 38, 82, 16); ctx.fill();
      }
    },
  },
  {
    id: 'coffee', name: 'Coffee table', w: 220, h: 72, fr: 0.24, place: 'floor', kind: 'wood', main: '#c49a6c',
    draw(ctx, c) {
      ctx.fillStyle = shade(c.main, -0.3);
      ctx.fillRect(14, 14, 10, 58); ctx.fillRect(196, 14, 10, 58);
      ctx.fillStyle = shade(c.main, -0.15);
      rr(ctx, 18, 50, 184, 8, 3); ctx.fill();
      ctx.fillStyle = vgrad(ctx, 0, 10, shade(c.main, 0.12), c.main);
      rr(ctx, 0, 0, 220, 10, 4); ctx.fill();
      ctx.fillStyle = shade(c.main, -0.22);
      rr(ctx, 0, 8, 220, 7, 3); ctx.fill();
    },
  },
  {
    id: 'side', name: 'Side table', w: 80, h: 96, fr: 0.08, place: 'floor', kind: 'wood', main: '#2e2622',
    draw(ctx, c) {
      ctx.fillStyle = shade(c.main, -0.1);
      ctx.beginPath(); ctx.ellipse(40, 91, 26, 5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = c.main; ctx.fillRect(36, 12, 8, 80);
      ctx.fillStyle = shade(c.main, -0.15);
      ctx.beginPath(); ctx.ellipse(40, 12, 40, 9, 0, 0, 7); ctx.fill();
      ctx.fillStyle = shade(c.main, 0.15);
      ctx.beginPath(); ctx.ellipse(40, 9, 40, 9, 0, 0, 7); ctx.fill();
    },
  },
  {
    id: 'lamp', name: 'Floor lamp', w: 100, h: 290, fr: 0.08, place: 'floor', kind: 'accent', main: '#efe9df', wood: '#33302d',
    draw(ctx, c) {
      const g = ctx.createRadialGradient(50, 60, 4, 50, 60, 110);
      g.addColorStop(0, 'rgba(255,214,150,0.45)'); g.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = g; ctx.fillRect(-60, -50, 220, 220);
      ctx.fillStyle = c.wood; ctx.fillRect(48, 70, 4, 210);
      ctx.beginPath(); ctx.ellipse(50, 284, 26, 6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = vgrad(ctx, 0, 76, shade(c.main, 0.15), shade(c.main, -0.08));
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(76, 0); ctx.lineTo(94, 76); ctx.lineTo(6, 76); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,236,190,0.9)';
      ctx.beginPath(); ctx.ellipse(50, 76, 44, 5, 0, 0, 7); ctx.fill();
    },
  },
  {
    id: 'pendant', name: 'Pendant light', w: 130, h: 220, fr: 0.1, place: 'ceiling', kind: 'accent', main: '#33302d',
    draw(ctx, c) {
      ctx.fillStyle = '#222'; ctx.fillRect(64, 0, 2, 140);
      const g = ctx.createRadialGradient(65, 200, 4, 65, 200, 90);
      g.addColorStop(0, 'rgba(255,214,150,0.55)'); g.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = g; ctx.fillRect(-30, 120, 190, 180);
      ctx.fillStyle = vgrad(ctx, 140, 205, shade(c.main, 0.2), shade(c.main, -0.1));
      ctx.beginPath(); ctx.moveTo(55, 140); ctx.lineTo(75, 140); ctx.bezierCurveTo(120, 150, 130, 180, 130, 205); ctx.lineTo(0, 205); ctx.bezierCurveTo(0, 180, 10, 150, 55, 140); ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath(); ctx.ellipse(65, 205, 58, 8, 0, 0, Math.PI); ctx.fill();
    },
  },
  {
    id: 'plant', name: 'Fiddle-leaf plant', w: 130, h: 230, fr: 0.11, place: 'floor', kind: 'pot', main: '#c96f4a',
    draw(ctx, c) {
      const r = prng(7);
      ctx.strokeStyle = '#4b3a2a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(65, 170); ctx.quadraticCurveTo(60, 100, 68, 30); ctx.stroke();
      const greens = ['#3f6b3a', '#4f7d43', '#365c33', '#5b8a4c'];
      for (let i = 0; i < 16; i++) {
        const y = 30 + i * 8.5;
        const side = i % 2 ? 1 : -1;
        const x = 64 + side * (6 + r() * 10);
        const ang = side * (0.5 + r() * 0.7) - Math.PI / 2;
        const L = 26 + r() * 18;
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang + Math.PI / 2);
        ctx.fillStyle = greens[i % 4];
        ctx.beginPath(); ctx.ellipse(side * L * 0.55, 0, L * 0.62, L * 0.38, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(side * L * 1.05, 0); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = vgrad(ctx, 160, 230, shade(c.main, 0.1), shade(c.main, -0.2));
      ctx.beginPath(); ctx.moveTo(30, 160); ctx.lineTo(100, 160); ctx.lineTo(92, 230); ctx.lineTo(38, 230); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(c.main, -0.1); ctx.fillRect(27, 158, 76, 10);
    },
  },
  {
    id: 'shelf', name: 'Bookshelf', w: 170, h: 290, fr: 0.15, place: 'floor', kind: 'wood', main: '#9a6b43',
    draw(ctx, c) {
      const r = prng(3);
      ctx.fillStyle = shade(c.main, -0.35); ctx.fillRect(8, 8, 154, 274);
      const books = ['#8a4b36', '#2e4a6b', '#e0b65c', '#efe9df', '#6f8f86', '#3a3735', '#c96f4a', '#9b5b6e'];
      for (let s = 0; s < 5; s++) {
        const y1 = 12 + s * 54 + 52;
        let x = 14;
        if (s === 2) {
          ctx.fillStyle = '#c96f4a'; ctx.fillRect(110, y1 - 22, 26, 22);
          ctx.fillStyle = '#4f7d43'; ctx.beginPath(); ctx.ellipse(123, y1 - 30, 18, 12, 0, 0, 7); ctx.fill();
        }
        while (x < (s === 2 ? 100 : 150)) {
          const bw = 6 + r() * 9, bh = 30 + r() * 16;
          ctx.fillStyle = books[Math.floor(r() * books.length)];
          ctx.fillRect(x, y1 - bh, bw, bh);
          x += bw + 1;
        }
      }
      ctx.fillStyle = c.main;
      ctx.fillRect(0, 0, 170, 10); ctx.fillRect(0, 0, 10, 290); ctx.fillRect(160, 0, 10, 290);
      for (let s = 1; s <= 5; s++) ctx.fillRect(0, 10 + s * 54, 170, 7);
      ctx.fillStyle = shade(c.main, 0.15); ctx.fillRect(0, 0, 170, 3);
    },
  },
  {
    id: 'rug', name: 'Rug', w: 420, h: 110, fr: 0.5, place: 'rug', kind: 'fabric', main: '#e6dfd3', accent: '#8a4b36',
    draw(ctx, c) {
      const path = (inset) => {
        ctx.beginPath();
        ctx.moveTo(60 + inset * 1.4, inset); ctx.lineTo(360 - inset * 1.4, inset);
        ctx.lineTo(420 - inset * 1.4, 110 - inset); ctx.lineTo(inset * 1.4, 110 - inset); ctx.closePath();
      };
      path(0); ctx.fillStyle = c.accent; ctx.fill();
      path(9); ctx.fillStyle = c.main; ctx.fill();
      ctx.save(); path(9); ctx.clip();
      ctx.strokeStyle = shade(c.accent, 0.2); ctx.lineWidth = 3; ctx.globalAlpha = 0.6;
      for (let i = -12; i < 22; i++) {
        ctx.beginPath(); ctx.moveTo(i * 26, 0); ctx.lineTo(i * 26 + 60, 110); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i * 26 + 60, 0); ctx.lineTo(i * 26, 110); ctx.stroke();
      }
      ctx.restore();
      path(22); ctx.strokeStyle = c.accent; ctx.lineWidth = 2; ctx.stroke();
    },
  },
  {
    id: 'art', name: 'Wall art', w: 150, h: 115, fr: 0.13, place: 'wall', kind: 'accent', main: '#c96f4a', accent: '#2e4a6b', wood: '#2e2622',
    outline(ctx) { ctx.beginPath(); ctx.rect(0, 0, 150, 115); },
    draw(ctx, c) {
      ctx.fillStyle = c.wood; ctx.fillRect(0, 0, 150, 115);
      ctx.fillStyle = '#f6f3ee'; ctx.fillRect(6, 6, 138, 103);
      ctx.save(); ctx.beginPath(); ctx.rect(22, 20, 106, 75); ctx.clip();
      ctx.fillStyle = '#ece4d6'; ctx.fillRect(22, 20, 106, 75);
      ctx.fillStyle = c.main; ctx.beginPath(); ctx.arc(60, 70, 34, 0, 7); ctx.fill();
      ctx.fillStyle = c.accent; ctx.fillRect(78, 20, 50, 46);
      ctx.fillStyle = '#e0b65c'; ctx.beginPath(); ctx.arc(104, 82, 13, 0, 7); ctx.fill();
      ctx.restore();
    },
  },
  {
    id: 'mirror', name: 'Arched mirror', w: 110, h: 170, fr: 0.09, place: 'wall', kind: 'accent', main: '#b8925a',
    outline(ctx) { ctx.beginPath(); ctx.moveTo(0, 170); ctx.lineTo(0, 55); ctx.arc(55, 55, 55, Math.PI, 0); ctx.lineTo(110, 170); ctx.closePath(); },
    draw(ctx, c) {
      const arch = (i) => { ctx.beginPath(); ctx.moveTo(i, 170 - i); ctx.lineTo(i, 55); ctx.arc(55, 55, 55 - i, Math.PI, 0); ctx.lineTo(110 - i, 170 - i); ctx.closePath(); };
      arch(0); ctx.fillStyle = c.main; ctx.fill();
      arch(6);
      const g = ctx.createLinearGradient(0, 0, 110, 170);
      g.addColorStop(0, '#dfe6e8'); g.addColorStop(0.5, '#b8c3c6'); g.addColorStop(1, '#8d999c');
      ctx.fillStyle = g; ctx.fill();
      ctx.save(); arch(6); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.moveTo(20, 170); ctx.lineTo(60, 0); ctx.lineTo(78, 0); ctx.lineTo(38, 170); ctx.fill(); ctx.restore();
    },
  },
  {
    id: 'bed', name: 'Bed', w: 360, h: 200, fr: 0.45, place: 'floor', kind: 'fabric', main: '#7d8471', accent: '#efe9df', wood: '#5e3e28',
    draw(ctx, c) {
      legs(ctx, [16, 344], 186, 14, 12, c.wood);
      ctx.fillStyle = vgrad(ctx, 0, 120, shade(c.main, 0.12), shade(c.main, -0.1));
      rr(ctx, 14, 0, 332, 120, 16); ctx.fill();
      ctx.strokeStyle = shade(c.main, -0.18); ctx.lineWidth = 2;
      for (let x = 40; x < 340; x += 28) { ctx.beginPath(); ctx.moveTo(x, 10); ctx.lineTo(x, 110); ctx.stroke(); }
      ctx.fillStyle = shade(c.accent, -0.05);
      for (const x of [40, 186]) { rr(ctx, x, 70, 134, 46, 16); ctx.fill(); }
      ctx.fillStyle = vgrad(ctx, 100, 190, shade(c.accent, 0.05), shade(c.accent, -0.12));
      rr(ctx, 0, 104, 360, 84, 12); ctx.fill();
      ctx.fillStyle = shade(c.main, -0.05);
      rr(ctx, 0, 140, 360, 26, 6); ctx.fill();
    },
  },
  {
    id: 'dining', name: 'Dining table', w: 300, h: 110, fr: 0.34, place: 'floor', kind: 'wood', main: '#c49a6c',
    draw(ctx, c) {
      ctx.fillStyle = shade(c.main, -0.28);
      for (const x of [22, 268]) { ctx.beginPath(); ctx.moveTo(x, 14); ctx.lineTo(x + 10, 14); ctx.lineTo(x + 8, 110); ctx.lineTo(x + 2, 110); ctx.fill(); }
      ctx.fillStyle = vgrad(ctx, 0, 10, shade(c.main, 0.14), c.main);
      rr(ctx, 0, 0, 300, 10, 3); ctx.fill();
      ctx.fillStyle = shade(c.main, -0.2); rr(ctx, 0, 8, 300, 8, 3); ctx.fill();
    },
  },
  {
    id: 'chair', name: 'Dining chair', w: 80, h: 160, fr: 0.07, place: 'floor', kind: 'wood', main: '#2e2622', accent: '#c49a5a',
    draw(ctx, c) {
      ctx.fillStyle = c.main;
      ctx.fillRect(10, 0, 6, 160); ctx.fillRect(64, 0, 6, 160);
      ctx.fillRect(14, 90, 4, 70); ctx.fillRect(62, 90, 4, 70);
      for (let y = 8; y < 70; y += 14) ctx.fillRect(16, y, 48, 4);
      ctx.fillStyle = vgrad(ctx, 82, 98, shade(c.accent, 0.1), shade(c.accent, -0.15));
      rr(ctx, 4, 84, 72, 14, 5); ctx.fill();
    },
  },
  {
    id: 'sideboard', name: 'Sideboard', w: 300, h: 120, fr: 0.32, place: 'floor', kind: 'wood', main: '#9a6b43', wood: '#2e2622',
    draw(ctx, c) {
      legs(ctx, [20, 280], 100, 20, 10, c.wood);
      ctx.fillStyle = c.main; rr(ctx, 0, 0, 300, 102, 4); ctx.fill();
      ctx.strokeStyle = shade(c.main, -0.22); ctx.lineWidth = 2;
      for (let d = 0; d < 3; d++) {
        const x0 = 8 + d * 96;
        ctx.strokeRect(x0, 10, 92, 84);
        ctx.globalAlpha = 0.5;
        for (let x = x0 + 6; x < x0 + 92; x += 7) { ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x, 92); ctx.stroke(); }
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = shade(c.main, 0.15); ctx.fillRect(0, 0, 300, 4);
      ctx.fillStyle = '#e0b65c';
      for (const x of [96, 200]) { rr(ctx, x - 2, 44, 4, 18, 2); ctx.fill(); }
    },
  },
  {
    id: 'curtain', name: 'Curtains', w: 200, h: 340, fr: 0.18, place: 'wall', kind: 'fabric', main: '#e6dfd3', wood: '#33302d',
    draw(ctx, c) {
      ctx.fillStyle = c.wood; ctx.fillRect(0, 2, 200, 5);
      for (const [x0, x1] of [[6, 66], [134, 194]]) {
        const g = ctx.createLinearGradient(x0, 0, x1, 0);
        for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, i % 2 ? shade(c.main, -0.14) : shade(c.main, 0.06));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(x0, 6); ctx.lineTo(x1, 6); ctx.lineTo(x1 + (x0 < 100 ? 4 : 0), 340); ctx.lineTo(x0 - (x0 < 100 ? 0 : 4), 340); ctx.closePath(); ctx.fill();
      }
    },
  },
];

export const FURNITURE = DEFS;
export const furnitureDef = (id) => DEFS.find((d) => d.id === id);

/** Draw a placed item in image space. */
export function drawItem(ctx, it, defOrNull) {
  const def = defOrNull || furnitureDef(it.type) || {};
  const w = it.type === 'image' ? it.w : def.w;
  const h = it.type === 'image' ? it.h : def.h;
  ctx.save();
  ctx.translate(it.x, it.y);
  ctx.rotate(it.rot || 0);
  ctx.scale(it.scale, it.scale);
  const place = it.type === 'image' ? 'floor' : def.place;
  if (place === 'floor') {
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.55);
    g.addColorStop(0, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.scale(1, 0.12); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * 0.55, 0, 7); ctx.fill(); ctx.restore();
  } else if (place === 'wall') {
    ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 14 * it.scale; ctx.shadowOffsetY = 5 * it.scale;
  }
  if (it.flip) ctx.scale(-1, 1);
  ctx.translate(-w / 2, -h);
  if (place === 'wall') {
    // cast the wall shadow from the item's silhouette only
    if (def.outline) { def.outline(ctx); ctx.fillStyle = it.main; ctx.fill(); }
    ctx.shadowColor = 'transparent';
  }
  if (it.type === 'image') ctx.drawImage(it.img, 0, 0, w, h);
  else def.draw(ctx, { main: it.main, accent: it.accent || def.accent, wood: it.wood || def.wood || '#3a2a1f' });
  ctx.restore();
}

export function itemSize(it) {
  if (it.type === 'image') return [it.w, it.h];
  const d = furnitureDef(it.type);
  return [d.w, d.h];
}

/** Small preview canvas for the catalogue. */
export function furnitureThumb(def, px = 88) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px * 2;
  const ctx = cv.getContext('2d');
  const s = (px * 2 * 0.84) / Math.max(def.w, def.h);
  ctx.translate(px, px + (def.h * s) / 2);
  ctx.scale(s, s);
  ctx.translate(-def.w / 2, -def.h);
  def.draw(ctx, { main: def.main, accent: def.accent, wood: def.wood || '#3a2a1f' });
  return cv;
}
