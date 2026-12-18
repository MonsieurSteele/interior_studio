# Room Studio

Interior design in the browser, starting from a 3D scan of your room.
Open the scan, then click anything to change it: repaint walls, swap the
floor, restyle or recolour furniture, move pieces around, or add new ones.

## The 3D editor (`index.html`)

- **Open a scan**: `.usdz` files from iPhone/iPad room-scanning apps built on
  Apple's RoomPlan (needs a LiDAR device), or `.glb` / `.gltf`. You can also
  drag the file onto the view.
- **Walls**: 30 paint colours or a custom one, or wall finishes (subway tile,
  zellige, brick, oak slats, wallpaper, limewash). One wall or all walls.
- **Floor**: oak, walnut, grey wash, parquet, marble, terrazzo, checkerboard,
  terracotta, concrete, carpet. Shown at real size.
- **Furniture the scan found** (sofa, chair, table, bed, storage, TV and
  appliances) is rebuilt as a 3D model at the measured size. Change its style
  and colours, resize it, turn it, drag it, duplicate or remove it.
- **Real models**: chairs, coffee and side tables, sideboard, shelving and
  plants come as detailed 3D models with real textures, stretched to the size
  the scan measured. Cushions and plant pots can be recoloured; other real
  pieces keep their own finish. Every category also has simple shapes you can
  recolour freely. Sofas, beds, TVs, rugs and lamps are simple shapes only
  for now.
- **Add furniture**: sofas, chairs, tables, beds, storage, TV, rug, plant, lamp.
- Views: 3D (walls nearest you cut away), floor plan, and inside at eye level.
- Undo/redo, save a snapshot image, and autosave in this browser.

How scans are read: RoomPlan labels each part (`Wall0`, `Door0`, `Sofa0`, …)
and stores furniture as sized boxes. `src/studio/importer.js` reads those
names, cuts door and window openings into the walls, and fits a model to
each furniture box. A scan without labels (for example a photogrammetry
mesh) opens as one shape you can paint and furnish around.

Not yet tested against a real iPhone scan; the importer is tested with a
RoomPlan-style file generated with Pixar's USD tools.

## The photo editor (`photo.html`)

The earlier prototype: re-colour walls and floors in a flat photo and place
2D furniture. Linked from the 3D editor.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Open the address Vite prints. `npm run build` writes a static site to `dist/`.

## Layout

- `src/studio/`: 3D editor (`main.js` scene, picking and panels;
  `importer.js` scan reading; `furniture3d.js` simple furniture shapes and
  styles; `models.js` real models; `surfaces.js` walls, floors and materials;
  `sample.js` sample room)
- `public/models/`: the real furniture models
- `src/photo/`: photo editor
- `src/shared/`: colours, paint palette, procedural material textures, autosave

## Credits

The real furniture models are from [Poly Haven](https://polyhaven.com) and
are CC0 (public domain). They were shrunk for the web with glTF Transform
(meshopt geometry, WebP textures).
