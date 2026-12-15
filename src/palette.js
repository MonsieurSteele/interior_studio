// Paint colours, grouped. Generic names – not tied to any paint brand.
export const PAINTS = [
  { group: 'Whites', colors: [['Swan', '#f6f4ef'], ['Chalk', '#f0ece4'], ['Linen', '#ebe3d5'], ['Bone', '#e2dacb'], ['Ivory mist', '#efe8da']] },
  { group: 'Neutrals', colors: [['Greige', '#c9c0b2'], ['Pebble', '#b7b3ab'], ['Mushroom', '#a89c8c'], ['Clay', '#c4a48a'], ['Taupe', '#8c7d6e']] },
  { group: 'Greens', colors: [['Mint', '#cfe0d2'], ['Sage', '#a7b39a'], ['Eucalyptus', '#8a9c8a'], ['Olive', '#6e7350'], ['Forest', '#36483b']] },
  { group: 'Blues', colors: [['Mist', '#c9d6dc'], ['Sky', '#a9c4d8'], ['Denim', '#6d86a0'], ['Teal', '#2f5d62'], ['Navy', '#26324a']] },
  { group: 'Warm', colors: [['Peach', '#efc7a5'], ['Blush', '#e2c3b8'], ['Ochre', '#c99a45'], ['Terracotta', '#c0704f'], ['Rust', '#94482e']] },
  { group: 'Deep', colors: [['Burgundy', '#6b2a30'], ['Aubergine', '#4b2f3d'], ['Espresso', '#3d2b22'], ['Charcoal', '#3a3a38'], ['Ink', '#1f2328']] },
];

export function paintName(hex) {
  for (const g of PAINTS) for (const [n, c] of g.colors) if (c === hex) return n;
  return hex.toUpperCase();
}
