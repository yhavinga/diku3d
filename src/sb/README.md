# src/sb — the storybook kit in diku3d

Vendored from `../storybook` (its `src/core/rng.js`, `src/geo/builder.js`,
`src/world/{arch,house,props,furniture,boats,oldkit,oldtowers,oldwork,oldsteps}.js`).
Keep these files as close to upstream as possible so they can be re-synced; the
only edits are the import paths (`../core/*` -> `./rng.js` / `./shim.js`,
`../geo/builder.js` -> `./builder.js`).

Own files:

- `shim.js` — `SbWorld`, storybook's `World` without scene/shadows/frame loop
  (records colliders, lamps, glows, flames, smoke emitters for the caller), and
  stubs for `pbr`, `withAux`, `G`, and `cityplan` helpers.
  `materials.window/stain/festoon` are pre-set so storybook never builds its own
  shader materials.
- `flora.js` — `boxFlowers` as low-poly blob/bud geometry (no sprite atlases in
  diku3d), `atlas()` returns null and `climber()` is a no-op so sprite plants
  are left out.
- `bridge.js` — `flushToBatcher(world, batcher, chunk)`: storybook material
  names -> diku3d recipes (`SURFACE`, including `sboldstone`, `sbcopper`,
  `sbslate`, `sbshakes`, `sbcobble`, `sbflagstone` in `src/textures.js`), colour = vertex colour × aux.x
  (AO) × per-piece tone (aux.y) × gain; UVs (metres) × recipe uvScale; cloth
  drawn twice (two-sided); `window` -> `sbglass`, `festoon` and `world.flames`
  meshes -> `sbfestoon` keeping aux.zw as attribute `aSb`.

Midgaard's architectural builders (`sbCornerHouse`, `sbIndoorExterior`,
`sbTempleCrown`, `sbAltarRoof`, `sbTownWall`, `sbWallTower`, `sbGatehouse`,
`sbMarketClockTower`, `sbStreetLamp`, `sbWashingAcross`, `sbSquareExtras`) live
in `../sbmidgaard.js`. The leaded glass and festoon materials live in
`../sbglass.js` and follow the hour through `setSbHour` (`src/main.js`, next to
`toneMappingExposure`). Pass `?sb=off` to restore the original town for A/B
comparison.
