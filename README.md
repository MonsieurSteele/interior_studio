# Room Studio

An interior design visualiser that runs in the browser (phone or desktop).
Photograph a room, then try new paint colours, materials and furniture on it.

## What it does

- **Surfaces**: mark walls, floors, ceilings or cabinets with Smart select (tap),
  Outline (tap corners) or the brush and eraser.
- **Paint**: 30 colours plus a custom picker. The photo's light and shadow are kept.
- **Materials**: wood floors, parquet, marble, terrazzo, tile, concrete, carpet,
  brick, slats, wallpaper. Drawn in perspective, with adjustable corners.
- **Furniture**: sofa, chairs, tables, lamps, plant, shelves, rug, bed, art,
  mirror, curtains, or your own PNG cut-out. Move, resize, rotate, recolour.
- Before/after slider, undo/redo, export as an image, autosave in the browser.

## Run it

No build step and no dependencies. Serve the folder over HTTP (ES modules
don't load from `file://`):

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Status

Early prototype. Smart select still over-selects on some photos; its
thresholds are being tuned (see `smartSelect` in `src/mask.js`).

## Layout

- `index.html`, `styles.css`: page and styling
- `src/main.js`: app state, tools, panels, drawing
- `src/mask.js`: smart select, polygon and brush masks
- `src/render.js`: re-colouring with preserved shading, perspective texture mapping
- `src/textures.js`: procedural material textures
- `src/furniture.js`: furniture catalogue and drawing
- `src/palette.js`: paint colours
- `src/sample.js`: built-in sample room
- `src/store.js`: IndexedDB autosave
