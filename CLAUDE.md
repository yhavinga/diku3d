# diku3d

A browser viewer that builds Midgaard at load time out of the stock Merc 2.1
`.are` files. `README.md` explains what it is and how it works; this file is
the part that isn't visible from the code. `LEARNINGS.md` is the
round-by-round log the traps below are promoted from — fuller, dated, with
the measurement that settled each finding; add to it at the end of a round.

## Running and checking

    python3 serve.py            # http://localhost:8173/

There is no build step, no bundler, no test framework and no linter. So
"run the project's checks before calling it done" means, in order:

    for f in src/*.js src/rules/*.js; do node --check "$f" || echo "$f"; done
                                        # nothing else will catch a syntax slip; one
                                        # `node --check a.js b.js` checks only a.js
    node tools/import-check.mjs         # every module actually loads
    node tools/parse-check.mjs          # the .are reader, over all 45 areas
    node tools/layout-check.mjs         # layout quality per area
    node tools/world-check.mjs          # structural faults across stages
    node tools/game-check.mjs; node tools/magic-check.mjs; node tools/rules-check.mjs
    node tools/rise-check.mjs; node tools/sentinel-check.mjs   # the dracolich's first blow; a sentinel's reach
    node tools/audio/boss-music-check.mjs; node tools/audio/voice-check.mjs
    node tools/server-check.mjs; node tools/site-sockets-check.mjs   # need `cd server && npm ci`
    node tools/hostile-check.mjs; node tools/ssh-check.mjs           # a client that breaks the rules; the terminal gateway
    node tools/csp-check.mjs            # index.html's inline scripts against the policy nginx and serve.py send

`layout-check` prints a walkable percentage per area. That number is the
project's main quality metric — if a change drops it, the change is wrong.
Midgaard should read 97%, and the mean across the 43 areas 95.4% (streets
may run up to 12 cells since wave 13; at 6 they were 93% and 94%).
Two areas that leave town on the same side fight over the same cells; hood
is laid whole (`LAID_WHOLE` in `layout.js`) so it cannot land in the desert.

Anything touching `build.js`, `textures.js` or `actors.js` has to be looked at
in a browser. Screenshots are how nearly every real defect here was found, and
none of them would have shown up in a unit test.

`window.diku` is exposed for exactly that. `diku.places()` works out somewhere
worth standing from whatever areas are loaded — water, a square, a street, a lit
interior, a shop, a sealed gate, a crowd — and `diku.shoot('water')` stands
there and faces what makes it worth seeing. `diku.find('fountain')` searches
room names, prose, sector and contents. Also `goto(vnum, yaw, pitch)`,
`look(x, y, z, yaw, pitch)`, `applyTime('night')`, and the objects themselves:
`layout`, `built`, `world`, `game`, `quality`, `options`. Set
`diku.state.benchmark = true` to halt the render loop when measuring, and
`diku.state.paused = false` to move without grabbing the mouse.

The headless browser checks live in `tools/judge/headless/` (copy one to
`/tmp/pw`, serve a checkout, pass its port): `walkable`, `slopewalk` and `ramps`
for the ground, `thirdperson` for the camera, `views` for the two views' arrow
keys and the view a browser keeps, `wimpy` for a mobile that flees, `presence`,
`mp-onlook` for what a second page sees of a first, and `xss` for markup and
script a link or a name could carry into the page. `slopewalk`, `ramps`, `boss-music-check`
and `voice-check` carry a deliberate fault (`--fault`, `--break`,
`--break-rule`) that must make them fail: run it when you change the check.

`tools/judge/shots.md` is the judging protocol. The judge is an independent
agent that drives the world through that API, looks up real references, and
returns ranked faults. Its prompt is never softened to make a round pass.

## Understand this before touching the layout

A Diku world is a graph, not a plan. Midgaard is provably non-Euclidean: all 24
two-step routes off the Market Square that could commute disagree. `layout.js`
therefore does four things in order — **place** (breadth-first, scoring each
candidate cell by how many of the room's *other* exits it satisfies), **relax**
(sweep back, move rooms that would join up more exits than they break),
**spread** (rooms take only the even coordinates), **route** (walk each exit
through the free cells between).

**How much room is there to do better? Almost none, and this is measured.**
Label each direction with a vector (north = -z, east = +x, up = +y). A
direction-consistent embedding exists exactly when every cycle in the graph
sums to zero. Midgaard has 107 in-world edges over 100 reachable rooms, so a
cycle space of dimension 8 — and **7 of those cycles do not close**. The
residuals are small: (0,0,1), (1,0,0), (-2,0,1), (2,0,-1), (2,0,1), (1,0,6),
(0,0,6), on the exits #3042s, #3104s, #3107s, #3114e, #3115e, #3120e, #3120s.

Cut those 7 and every remaining cycle closes — verified by rebuilding the
spanning tree on the remainder and counting. With streets limited to six cells
`layout.js` portalled 8 edges (one off the floor); a street may bend round a
residual, so with the 12-cell reach Midgaard keeps only 3 archways. There is no
clever layout waiting to be found.

Two things that look like better answers and are not:

- **A smaller cut.** A greedy hitting set finds 3 edges touching all 7 broken
  cycles, which is *not* sufficient: two cycles sharing an edge have a sum that
  avoids it, and 4 cycles were still open afterwards. Measured, not assumed.
- **Unfolding into a covering space** — duplicating a room whenever a route
  reaches it at a new coordinate. Every cycle closes by construction, but it
  does not terminate here: the 7 bad cycles generate translations, so copies
  spiral. Capped at 2, 4, 8 and 20 copies per room the totals are exactly
  100×cap and the exits that still will not fit *grow* — 26, 48, 90, 212.

Rooms only ever sit on even grid coordinates. Everything between them is either
a routed street or gets built on. Collapsing that back to direct grid adjacency
is the obvious "simplification" and it was measured: Midgaard goes from 93%
walkable to 54%.

**A cell is not a street.** The grid pitch is 13 m, and an open-air room used to
pave every metre of its own cell, so a room, a routed street and another room
came to 39 m of continuous ground — measured by a 36-ray sweep, against 6–12 m
for a real town lane. Rooms cannot move, but a lane only needs a corridor: every
side of an open-air city cell with no way out of it now brings the frontage
behind it forward 3.2 m, and every corner between two ways out is built on too.
Facades finish 6.6 m apart and Main Street's nearest one went 14.5 m → 5.1 m.
Squares are exempt by the mud's own name for them (`SQUARE` in `build.js`),
because a market square six metres across is not a market square.

Wall sides are allocated once, in `layout.js` (`layout.sides`). `build.js` reads
them and never allocates its own — two doors in one wall is the failure mode.

**Rooms are furnished from their own prose.** Diku descriptions are formulaic
about fittings and usually name the wall too — "the bar is set against the
northern wall", "a fireplace is built into the western wall" — and that is a
placement instruction, not scenery. `readFittings()` in `build.js` reads it, the
same move `pickMaterials` already makes on the room name. Two things it has to
guard: "a small entrance to *the bar* is in the northern wall" is a doorway
(hence the lookbehind), and "to the east is the bar" is a direction, so a
taproom is recognised by its own *name* and not by a room that points at one.
Where the named wall is also the wall with the door in it — the Grunting Boar's
fireplace is in the western wall and west is its only way out — the fitting
slides along to clear the opening rather than moving to a wall the mud did not
choose.

## Traps that have already cost time

- `EffectComposer` applies its *own* pixel ratio to every pass. Hand it CSS
  pixels and the whole scene silently renders at half resolution and is upscaled
  on the way out. All sizing goes through `quality.js`; don't call
  `renderer.setPixelRatio` anywhere else.
- Normal maps in `textures.js` come from a Sobel over the height field scaled by
  `size / 22`. Raise that and every surface looks mouldy. Albedo also passes
  through a gamma lift, because it is consumed in linear space — palettes that
  look right as flat swatches come out nearly black without it.
- The sun's shadow map is manual: `shadowMap.autoUpdate = false`, redrawn when
  the player crosses a six-metre grid line. Anything that moves the sun must
  reset `shadowAnchor` or the shadows freeze pointing the old way.
- `Batcher.add` takes geometry already transformed into world space and derives
  UVs from position and normal. Geometry handed in unpositioned gets garbage UVs.
- Escape is the browser's own pointer-lock release and fires whatever you bind
  it to, so anything that closes on Escape also costs you the mouse. Every panel
  closes on the key that opened it -- `E` for examine, `I`/`B`/`K` for the game
  sheets, `O` for options, which re-locks on the way out. Escape still works, but
  nothing may depend on it.
- The camera looks down -Z at yaw 0, so its forward is `(-sin, 0, -cos)`. Facing
  a point needs `atan2` of the *negated* offset, and standing back from it means
  moving along `+(sin, cos)`. Getting that backwards points `diku.shoot()` at the
  wall behind you, which is how it shipped for an hour. The same sign shipped
  wrong in `hud.js` for far longer: forward is `(-e8, -e10)` out of the world
  matrix, but north is *-z*, so a bearing is `atan2(fx, -fz)` and not
  `atan2(fx, fz)`. The compass read the reciprocal — north said south — and the
  minimap wedge, fed the same value, came out mirrored and was right only facing
  north or south. Check it against the layout, not against the algebra: face
  yaw 0 at #3014 and the room the mud calls north of it must be at a smaller z.
- Never put anything at a room's exact centre. That is where the player arrives,
  and both a fountain and a mobile have been stood on top of already.
- A room placed directly above an open-air room turns that street into a tunnel.
  `layout.js` pushes anything reached by going *up* from open ground three levels
  clear; Midgaard's "In the air..." rooms are why. Those rooms are then
  unreachable, so `build.js` skips their geometry entirely — an archway and a
  signpost built for one hang over the town, which a review duly reported as a
  floating gate.
- `assets.js` `choose(names, seed)` defaults its seed. Callers asking only "does
  this model exist?" pass none, and `undefined * n` is `NaN`, which indexes
  nothing — so the temple kit silently never placed.
- **Blender's roll operators aim Z, not X.** `townsperson.py` meant to roll
  every bone so its local X swings forward and back;
  `calculate_roll(type="GLOBAL_POS_X")` aims the bone's **Z** axis there
  instead, so the keyed axis was the sideways one — not the exporter's doing.
  Measured then: the left shin travelled 0.247 m *across* the figure and
  0.012 m along it, and people walked with a shoulder leading. Do not patch it
  at load time: conjugating whole rotation tracks catches the rest pose too (a
  glTF track holds the bone's entire local rotation), and that put one arm
  0.16 m out of its socket and turned each foot a quarter turn off its leg. The "detached foot" and the arm slot a judge reported were
  the compensation, not the model. The rolls are set explicitly at the source
  now; after the regeneration the same measurement (force `actions.walk` to
  weight 1, sample a shin's world position into `figure.worldToLocal()` for a
  couple of seconds) reads 0.286 m along against 0.048 across. Nothing about
  this is visible in a still — and a still is also how a figure gets caught in
  bind pose: `state.benchmark` halts the loop before `actors.update`, so the
  mixer runs one `update(0)` at build time to pose the skeleton.
- **A text halo is ink too.** The name-label plate was replaced with three
  passes of `rgba(0,0,0,0.9)` at blur 10/6/3, which is a lot of black spread
  over a wide soft oval — so against a dim interior it still read as a dark
  blob over the figure's head, only with a rounder edge. Measured: hiding one
  label *lifted* the patch around a figure by 3.4 of luminance. A thin
  `strokeText` outline plus one soft shadow does the same job for legibility
  and now the label lifts that patch by 1.2 instead. Test it that way: hide the
  label and see which direction the local brightness moves.
- **Ambient occlusion with no floor annihilates interiors.** `GTAOPass` at
  `blendIntensity = 1` multiplies the whole ambient term by its visibility
  buffer. Out of doors that survives, because the sun is a separate direct term
  AO never touches. Indoors there is no sun — ambient is the only light there
  is — so an enclosed corner comes out at *literally RGB 0*, in hard-edged
  rectangles that follow the geometry. Measured at 6.5% of the frame in the
  temple. `blendIntensity` (set in `render.js`, with the measurement behind
  its current value) leaves part of the ambient standing so no enclosed corner
  reaches zero; `scale` is an exponent on the result and is tuned with it.
  **Switching the default preset from `medium` to `high` is what turned this on
  for everyone** — `medium` has `ao: false`. A change that only flips a setting
  can still be the change that ships a bug.
- **How much of the light is the sun is a number, and it was wrong by an order
  of magnitude.** On a clear day the sun delivers about eight times what the
  whole sky does onto a horizontal surface. Measure it by zeroing
  `sun.intensity` and re-reading the composited frame: it was 29% at noon, and
  that one figure is most of why every frame read flat. The proof it matters:
  with the sun that weak, switching off every shadow in town changed a noon
  frame by 0.33%. It reads 72% now. Two things move with it — bloom thresholds
  are read in linear HDR *before* exposure, so quadrupling the sun without
  quadrupling them blooms every lit wall; and the ambient coming down means the
  **GTAO floor no longer clears the toe of the tone curve**. `blendIntensity`
  is not a taste setting, it is tied to how much ambient there is to take away.
- **`SkyEnvironment` builds its own `Sky`.** It is a second material with a
  second set of injected uniforms, and anything set on the visible sky has to
  be set on it too or the town is lit by a different sky than the one over it.
  This is how night came to be a black screen: the floor setter was kept for the
  visible sky and thrown away for the bake, so the sky you could see was deep
  blue and the sky everything was lit by was black.
- **Order matters inside the sky shader injection.** Cloud added *after* the
  ceiling that holds the sky to 60 multiplies an already-capped value by its own
  gain, puts the whole sky over the bloom threshold and lifts half the frame.
- **A probe that leaves `state.benchmark` on poisons the next measurement.**
  The loop is what redraws the shadow map after `applyTime`, so with it halted
  the next frame is measured against the *previous* hour's shadows. That is how
  a dusk square that is entirely in shadow came out reading 53% sunlit.
- **Measuring a post-processing pass by disabling it measures a different
  picture.** `EffectComposer` ping-pongs buffers and a pass with `needsSwap`
  changes the parity when it is skipped. Set its strength to 0 instead.
- **Blender puts a model's origin on the floor.** A wall sconce's bracket is two
  metres up its own bounding box, so placing the model at the height of the
  flame hangs the bracket two metres above it — which is the floating flame that
  was reported. Read `library.get(name).bounds` and align to that.
- **Darkening a floor towards its perimeter belongs indoors only.** Out of doors
  the cell next door is painted flat, so the two meet at 0.55 against 1.0 and
  the join is a razor-straight rectangle on the ground, parallel to the world
  axes. That is the level editor showing through.
- **Measure the composited frame, not `renderer.render()`.** Five rounds of
  "black bar" hunting were done with a detector that rendered the scene to an
  offscreen target, bypassing `EffectComposer` — so it never saw GTAO, and GTAO
  was the bug. At one camera it reported 0.07% near-black where the real frame
  had 9.68%. The instrument said fixed five times while the user kept seeing it.
  Read the real back buffer instead: `composer.render()` then `gl.readPixels`
  in the *same task*, before the browser composites — that works without
  `preserveDrawingBuffer`. Anything measured any other way is measuring a
  different picture than the one being complained about.
- **A `CanvasTexture` of text on transparency should not have mipmaps** — but
  for legibility, not because it makes black rectangles. three uploads it
  non-premultiplied and `glGenerateMipmap` averages RGB and alpha separately, so
  black glyph ink bleeds into transparent background and distant labels go
  muddy. `generateMipmaps = false`, `minFilter = LinearFilter`.
  Mipmapping cannot produce a solid black plate: **a box filter conserves the
  mean of every channel.** A canvas that is a fifth ink stays a fifth ink at
  every level (mean alpha held at 30/255 from level 0 to the 1×1), so
  minification can only ever produce a faint veil. A solid dark card behind a
  label is a semi-opaque plate, tone-mapped to near-black.
- **"A bug of the right shape" is not "this bug".** One reported black rectangle
  turned up four different culprits — a corridor to an unbuilt room, unlit
  window panes at `0x14110e`, the arch's voussoirs, and the label plate. All
  four were real and all four are better fixed. Each time the fix was called
  done without reproducing the reported symptom first, and three times it came
  straight back. Reproduce, then fix, then reproduce again.
- **To find what a black shape is, hide things, don't reason about it.** Three
  rounds went into a "black bar" by theorising from screenshots. What settled it
  in two minutes: `actors.group.visible = false` to halve the search space, then
  hide meshes by bounding-box signature until the shape vanished. It was the
  `stone_arch` voussoirs. Raycasting was actively misleading — it reported the
  wall *behind* the thing.
- **An arc length has to be measured on the radius the blocks sit on.**
  `build_stone_arch()` sized its 11 voussoirs by the opening radius `r` while
  placing them on `ring_r = r + 0.21`: 0.512 m blocks on a ring wanting 0.517.
  Five millimetres each, eleven times, and the ring is a fan of separate plates
  with lit wall showing between them. Regenerate assets after touching
  `tools/blender/*.py` — running `props.build_stone_arch()` before the fix
  produced a byte-identical file, which is how it was confirmed the committed
  model matched the source and the source was at fault.
- **Anything at RGB 0 is a bug, not a shade.** Three separate black rectangles
  were reported as one: a corridor built to a room that was never built, the
  plate behind a name label (`rgba(12,10,8,0.72)` — sprites are tone mapped, and
  ACES takes an sRGB 12 to nearly zero, so a "dark glass panel" was 72% opaque
  black), and unlit window panes at `0x14110e`. Nothing outdoors under a sky is
  ever zero; when something reads as a hole, measure the pixel before looking
  for geometry.
- **V runs the other way out of Blender.** glTF writes `v = 1 - v`, so on every
  model `uv.v` correlates `-1` with world Y while everything out of `Batcher`
  correlates `+1`. The normal map's green channel is a direction in that space,
  so leaving it flipped inverts the relief on all fifty models — mortar stands
  proud of its blocks, chamfers climb out of joints instead of falling into
  them. `digest()` negates V for this reason. The check is three lines and worth
  re-running after any asset change: correlate `uv.getY(i)` against
  `position.getY(i)` over vertices whose normal is near-horizontal, on one
  procedural mesh and one `InstancedMesh`. They must agree in sign.
- A detail normal has to be **structureless**. It used to be the material's own
  normal map sampled 6.3x smaller, which is fine for plaster and dirt and wrong
  for anything with a bond: it stamps a miniature copy of the courses inside
  every block, so one wall reads as 90 cm ashlar and 14 cm brick at once. It is
  a separate isotropic grain map now, in world units, not a multiple of the tile.
- `wet` in a recipe is damp collecting in the low patches. That is right for a
  street and wrong for a floor, and `planks`, `marble` and `flagstone` are mostly
  indoors — it was putting rain puddles on the floorboards of the tavern.
  `planks` and `marble` are dry; `flagstone` keeps a trace at 0.16; `cobble` is
  not dry at all.
- **Calibrate a shader gate on what the shader samples, not on the source
  histogram.** Both wetness gates were set against the macro map's raw pixels;
  the mip/bilinear-filtered sample converges to the local mean (0.76–0.91,
  above the 0.58 gate edge), so the entire wet system — overcast's 1.9, rain,
  `setWetness` — had never changed a pixel and nobody had A/B-measured it.
  A/B every feature once at birth.
- **The sun's shadow map is drawn around the camera of the last rendered
  frame.** `goto()` *after* `applyTime` leaves the destination outside the
  shadow frustum and every shaded face measures lit. Camera first, then the
  hour, let a frame render, then freeze and measure.
- **A thin ledge near a wall's inner face leaks sunlight.** three renders
  a front-sided material's back faces into the shadow map, so anything
  within the shadow bias of that face is lit. Baked surfaces use
  `shadowSide = DoubleSide`; keep it on new ones.
- **`timber` is the half-timbered wall pattern, not a wood.** Posts,
  beams, frames and fences are `oak` or `wood`, or they come out as
  barber-pole stripes.
- **A vertex census lies about surfaces.** A log-cabin gable read "open" by
  vertex count (a log wall's vertices sit only at the ends) and a roof prism
  reported "0 cells affected" (six vertices, none mid-span). Sample triangle
  surfaces or raycast; never count corners.
- **Outdoor shade needs its blue taken out, and night needs a moon above
  the horizon.** The sky term is pure open sky, so shade read B/R 1.7 until
  `setSkyBleach` took part of the hue out; and the night light used to be
  the sun at −8°, lighting nothing. Both are time-preset keys now
  (`skyBleach`, `moon`) — keep them when adding a preset.
- **The sky follows the mud's clock** (game.js `clock()`: a mud hour is
  `WEATHER_SECONDS`, 120 s, by day and `NIGHT_SECONDS`, 60 s, from 20:00 to
  5:00, so a day is 39 minutes with nine of them night) and its barometer; on a
  server the server's, whatever the page's options say (the `weather` message
  carries `frac`, and the page runs the rest of the hour on). main.js
  `presetAt` mixes the four TIMES presets by the sun's elevation (`phaseAt`,
  `mixPreset`); at a preset's own hour (`PRESET_HOUR`) it is that preset, the
  same object, so a held hour draws what it always drew. A key a preset may
  leave out needs its default in `PRESET_DEFAULTS`, a colour key goes in
  `COLOUR_KEYS`, and a colour *times* an intensity mixes as light (the
  hemisphere does: dawn's 0.082 of a sky colour and noon's 32 under a black
  sky half, mixed apart, put a sky half of 16 half way). `relight` rebakes
  only per `LIGHT_STEP` (1/60 h, two seconds by day) or `COVER_STEP` of the deck,
  never per frame. `diku.applyTime(name)` and `?time=` pin the light for the
  tools (`'clock'` lets go); the options' `clock` and keys 1-5 hold a page
  alone's clock. The shops read `weather.hour`; no client sets an hour of its
  own. Whether the page is on a server is `game.mirror.puppet` -- there is no
  `game.puppet`, and reading it took every server's page for one alone.
- **A HemisphereLight has no occlusion, and three.js filters lights by the
  *camera's* layers, not the object's.** The noon ground-bounce hemisphere lit
  the temple's inside like the street; a layers split needs a second render
  pass. `Batcher` writes an `aIndoor` vertex flag and the light loop mixes the
  hemisphere down indoors — new batched geometry must keep that flag right.
- **Underground rooms inherit nothing from the surface recipe.** Buried rooms
  were getting lit window panes, a floor gap open to the sky (room floors stop
  at ROOM/2 = 5 m, routed passages start at HALF = 6.5 m) and pitched roofs
  breaking up through the graveyard turf. Anything built per-room must be
  checked against buried rooms explicitly.
- **Underground has no sky, and three things forget it.** Hiding the town
  with `visible = false` also hides it from the shadow pass, so the noon sun
  shone into a lair three levels down; the night "sun" is the moon at -8°,
  a light from *below* that draws lines up buried corners; and a metal
  underground reflects nothing bright and renders at RGB 0. Anything built
  per-room has to be checked in the sewer as well as in the town.
- **Test a prose vocabulary over all 45 areas before shipping it.** `pond`
  took Midgaard's park pond into the bog set, `chapel` matched a street in
  hood.are, `den` as a substring matches "Gamgee Resi**den**ce". The
  reject-list is as load-bearing as the match-list.
- **`scene.fog.color` is an LDR display colour and the sky is HDR.** At noon
  the sky's linear radiance is ~3.1 against the fog colour's 0.64, so even a
  100% fog blend reads ~5× darker than the sky behind it — a distant object
  can never dissolve into the sky through fog colour alone. The horizon ring
  writes the fog *transmittance* into its alpha instead and lets the real sky
  supply the haze.
- **`kit.py` `timber()` used to build inside-out when the longest side ran
  along Y** — axis 1 placement is an odd permutation and reversed the chamfer
  ring's winding. Fixed, but the shape of the bug generalises: after any
  permutation-based placement, verify face orientation by sampling normals,
  not by eye; backface culling hides the error from every front-on look.
- **Everything underground uses `buriedTwin()`**, not only the sewer's
  recipes, and anything that takes no shadow needs `sunless: true` or the
  noon sun reaches it through the rock. Check any new material with a
  noon-vs-night diff of an underground room: it must be zero beyond
  rounding. Below ground the lights are divided by the hour's exposure, so
  half-float rounding leaves one level on part of the frame and SMAA a few
  flips where an edge sits on its threshold (#5011 about 16,800 pixels, 7
  over 2 levels; the sewer #7001 21,805, 115 over 2), while a real leak
  moves hundreds of thousands (907,102 with `DIKU_BURIED` stripped from three
  materials). Count the pixels more than 2 levels off, not the ones that differ.
- **Cloning a material drops its `defines` and `onBeforeCompile`.** A
  clone of a buried surface loses `DIKU_BURIED` and reflects the sky
  underground. Copy defines, hooks and `defaultAttributeValues` explicitly.
- **`env` in a recipe scales what a surface mirrors, through its own
  uniform.** three r185 overwrites `envMapIntensity` with
  `scene.environmentIntensity` for any material without its own envMap, so
  `decorate()` and `honourEnv()` (textures.js) carry it as `dikuEnv` and
  apply it to `radiance` only: it composes with the hour's preset and fx.js's
  indoor cut, leaves the diffuse sky alone, and is skipped underground. A
  new world material with its own hook calls `honourEnv()` *last*; a clone
  loses it like every other hook. On dark rough surfaces the sky's sheen is
  most of what lights the shade, so their `env` decides how black a forest
  is at dusk. Figures take the same sky share as the walls (`SHARED_LIGHT`
  in dress.js); check a torso against the wall behind it after any material
  change.
- **"Indoor" for a placed model comes from the walls (`openAir`), not the
  mud's INDOORS flag**, and indoor reflections lose the sky's hue — or
  metal reads blue.
- **Rain asks both** (main.js `underSky`): the mud's `outdoor` and the
  build's `openAir`. Mud School is out of doors by its flags and has a
  ceiling, and it rained through it. The streaks ride the camera, so they
  are also cut inside each ceiling's box (build.js `cover`, rain.js
  `setCovers`), or a shop seen from the street has rain on its floor. A
  value kept per room in world y goes up in build.js `raise`'s relief loop with
  the room's centre, or it stays at the Shire's old ground.
- Figures are kept out of the sun's shadow map, so their contact shadows are
  placed by hand in `actors.js` and have to be told where the sun is:
  `applyTime()` calls `actors.setSun()`. Miss that and every person in the town
  goes back to standing on nothing, which is exactly the fault that made a judge
  call the whole scene a stack of composited layers.
- UVs coming out of Blender are in metres and must be **multiplied** by
  `material.userData.uvScale`, which is already `1/tile`. Dividing tiles the
  texture tile-size-squared times too often and reads as a dark grid.
- **glTF out of Blender, three more ways.** The exporter writes a key at
  frame f to time f/fps, so a clip keyed from frame 1 holds its first frame
  and hitches every loop — bake from 0. It bakes a `.scale` track on every
  bone, which resets any scale you set on a bone at load. And in a
  multi-material mesh every material after the first gets white vertex
  colours; export one object per material. three also drops the dots from
  bone names: `grip.R` is `gripR`.
- **A walk clip's stride is measured, not assumed.** `motion.js` sets the
  walk playback rate from the rig's `stride` (m per cycle) and the clip
  length. Change a walk cycle and re-measure it as the median backward speed
  of the foot that is low *and* moving back, or every figure skates.
- **three r185 has a BatchedMesh program-cache bug** (`colorTexture` vs
  `_colorsTexture`), patched by a getter in `quality.js`. If the vendored
  three is ever updated, check whether the patch is still needed.
- **Never toggle a light's `visible` per frame.** The visible-light count
  is part of every shader's program key; the pool moves in precompiled
  steps (0/2/4/8/all) for that reason.
- **Visibility is measured per cell (`src/cull.js`)** and hidden objects are
  put back for the shadow pass. Anything new that renders must survive
  `?cull=off` vs on with a zero-pixel diff; a new mesh that should never be
  culled (sky, UI in world) has to opt out there, not be special-cased.
- **Zones (`src/zones.js`): the rules engine holds all 44 areas, the
  renderer one zone.** A mobile outside the drawn zone has a room and no
  body, the server/client split the multiplayer plan wants. Each zone lays
  out from a fixed root, so `?room=` never changes a layout. Three things
  bite on teardown: a long-lived module that captures `built` or figures
  (AO mesh lists, aura maps, decal pools, the title reel) keeps a whole zone
  alive — find it with a heap snapshot, not by guessing; a build that
  patches a *shared* baked material's shader must check it has not already
  (the second zone's shader would not compile); and never dispose shared
  materials, or the next zone recompiles every program.
- **Coincident surfaces flicker, and depth precision is never why** (near
  0.1 m gives ~0.1 mm at 10 m). Two boxes that both fill a corner always
  share two planes: one must own the corner. End a piece a few mm *inside*
  the one it meets, never exactly on its face. Measure with
  `tools/judge/zfight.js` (id colours, near plane nudged: coverage cannot
  move, so only depth ties change; a repeated identical render is the
  control for animation) and sweep a zone with
  `tools/judge/headless/zsweep.mjs`; `tools/coplanar-check.mjs` lists
  coplanar overlaps inside the `.glb` files. `instances.add` with an
  unknown model name places nothing and says nothing — the stone room kit's
  corner pillars were missing for that reason.
- **Textures bake in workers and are cached under a hash of the whole of
  `src/textures.js`** (`src/bakery.js`): any edit there invalidates every
  entry, deliberately, because recipes lean on shared helpers. A bake must
  stay deterministic — all 389 maps are byte-identical across bakes, worker
  vs main thread, cache vs fresh — and `?bake=fresh` bypasses the cache.
  A module worker has no import map: the worker imports the hashed text
  from a Blob URL with `'three'` rewritten through `import.meta.resolve`.
  Only ask IndexedDB for keys known to exist (a miss queues behind other
  workers' writes: 69 s of worker time once), and write only after the
  last bake. `buildScene`, grass and `populate` now run as generators in
  100 ms slices (`inSlices`) so the bar climbs; keep new build work inside
  them.
- **Pixel-diffing two page loads measures noise unless three things are
  frozen:** `Math.random`, the time uniforms injected through
  `onBeforeCompile` (reachable only via `renderer.properties.get(m).uniforms`)
  and the torch flicker in `quality.js` LightPool — 30–80% of pixels
  otherwise differ between two loads of the same code.
  And the grass wind: `grass.still = true` on the LOD named `grass`, because
  `GrassField.update` rewrites its time uniform on every render. (A diff of
  a tree that only added a recipe once read 0.4 of mean level: that was the
  AO denoise noise taking its place in the `Math.random` stream, fixed in
  `ScaledGTAOPass._generateNoise`.) Underground, SMAA's HDR edge threshold
  follows the exposure (`smaaThreshold`), or the hour shows in the outlines.
  And the hour itself: without `?time=` (or `diku.applyTime`) the light
  follows the mud's clock, and two loads are two hours.
- **A ring around the world is never "far".** The camera is always inside
  the horizon's bounding sphere, so every distance-based exclusion (cull.js
  `AO_REACH`, culling) misses it. Its strips face the camera with normals
  straight up, GTAO called them occluded, and GTAO's screen-fixed noise
  slid over the hills when turning — the "flickering hills" were that, not
  depth precision (near 1.0 instead of 0.1 left 30% of it). `render.js`
  keeps `horizon-*` out of the AO pass. Measure turning flicker with
  `Z.swim()` (tools/judge/zfight.js), which corrects for the turn;
  `Z.measure({ all: true })` also counts alpha-cut and horizon surfaces.
- **Wall allocation is greedy and depends on order** (`layout.js`
  `allocate`): it tries five fixed orders and keeps the best by walkable
  passages, then doorless exits, then wrong walls — and the old order is
  always one of them, so walkability cannot drop. A one-way exit names a
  wall in the room it *arrives* in too; count it when a stair picks its
  wall. `tools/exit-check.mjs --strict` is the guard: 0 doorless exits,
  every one-way opening barred, ≤52 wrong walls, ≤8 corner arches.
- **The game has more than one player now (`game.players`, `bind(pc)`).**
  The bound player is Merc's `ch`; rules modules follow it through
  `k.onBind`, and a line built inside `withPlayer` reads the new binding.
  Standalone must stay byte-identical — check with a seeded trace, and run
  `node tools/server-check.mjs` (needs `cd server && npm ci`) after any
  change to `game.js` or `src/rules/`.
- **The room a body is counted in is game.js `createRoomCounter`**, read
  from the layout alone (cells, links, the world's exits, shells.js) so that
  a page and the server count alike: inside a walled room's walls or its
  doorway that room, on a street its nearer end -- but a walled end only
  once inside its walls: out past its doorway a street to a room out of
  doors is that room's (the user, 2026-10-14) -- on open ground the nearest
  room the level's open ground reaches, else the last room. Never count from
  `built.rooms` centres: the page moves 182 of them off the grid. Against
  where a body can really walk it decides otherwise on 12.8% of samples, all
  open ground that build.js's geometry cuts off (`roomcount.mjs` measures
  it; `mp-room.mjs` holds page and server to each other). main.js
  `currentRoom()` (HUD, sound, arrow keys) is that counter too. One
  exception the user chose: down in Midgaard's river channel under the
  bridge's deck a body is in #3200 Under the Bridge, not #3051 whose cell it
  is (game.js `underDeck`, and roomcount.mjs's reference rule with it).
- **What the rules do to the page's own objects does nothing on a server.**
  `k.actors` (the drawn zone's hinges, figures) is absent there, so a rule
  that changes something the page draws has to reach the page over the
  link: doors come in `doors`, gates in `gates`, mobiles in `mob`. A door
  opened on the server stood shut on every page, collider and all, until
  `doors` existed.
- **The server walks where the page walks** (`server/world.mjs` `judge`).
  The page's ground runs on where the mud joins nothing -- grass between
  and round the rooms, streets that cross or touch, ledges -- and the old
  rule, a room change only along an exit, put players back at 2,849 places
  in the home zone alone. A report is now refused only inside the rock, as
  a jump to a room no exit leads to, through a walled room's wall or shut
  door, or too fast. Which rooms are walled is `isOpenAir`, in shells.js so
  build.js and the server share it; where their walls stand is a model of
  build.js's (`WALL_LINE`, `TREE_LINE`, `DOOR_HALF`). Every way up or down
  with a door has a lid now, read from its words (shells.js `wayLid`: a
  slab, trapdoor, grate, stone, boards, forcefield or coffin lid), and the
  judge holds a body to it; only the four ways the words make plain passages
  (`passageBetween`) are taken whatever their door says, and in a lid's or a
  drop's shaft a body counts in the room below (shells.js `shaftAt`, which
  the judge, game.js's counter and main.js `currentRoom()` share). After changing
  how a room is walled, a doorway's width or a lid, run
  `tools/judge/headless/walkable.mjs`: it puts every step the page allows,
  in every zone, through the real `judge`, and none may be refused. It is
  only a test of what it reaches: with the lids left out of the page it must
  refuse at the lids, and at 0.5 m it cannot follow a flight steeper than
  about 51° or narrower than 1.34 m between its sides.
- **A typed direction is never a move on the server** (`game.walk` is the
  page's own, so the server answers "Alas, you cannot go that way."). The
  SSH gateway (`server/ssh.mjs`) walks one the way a page does, in
  `server/walker.mjs`, which takes the judge's wall line from world.mjs
  (`createStride` is the walking, for any client that is not a page;
  `createWalker` the terminal's around it). After changing the judge, a doorway or how a room is
  walled, run `node tools/ssh-check.mjs` too: it counts the walking body's
  refused positions, and there must be none. A typed direction is read in
  any case, by interp.c's prefix rule, on a page (interp.js
  `typedDirection`, asked by link.js) and at a terminal (term.mjs
  `directionOf`): a phone capitalises "Down", and the server refuses it.
- **Headless, nav.js sees no walls, so a route must keep to its cells**
  (`findPath`: the A* search and the pull that straightens it both stay in
  the cells they were given). The server's mobiles and the gateway's walker
  plan with a nav that has no geometry; a pull across the whole grid took
  #3012 south straight through the Armoury round which its street goes,
  and the judge refused every such walk. world-check's "route that leaves
  its street" holds it over every zone.
- **Slopes are judged on the hill's own grade, and the feet follow them exactly**
  (player.js `gradeAlong`, `follows`). The first rule compared one frame's rise
  with one frame's run, with the feet's own easing lag in the rise: at 60 Hz that
  read any slope over ~14 degrees as a wall, a body sliding along a fence (a
  millimetre of run, a centimetre of seam) as a wall at any slope, and the feet
  stood 0.17 m in a hill going up and 0.25 m over it going down. Now the grade is
  `field` ahead against behind over the body's width (not the platform's `rest`:
  a stair's treads on a hill are field platforms, and a tread is STEP_UP's), and
  the feet are eased only onto a tread, where the ground under last frame's feet
  is not where they were. `topAt` reads a `field` at the true point, not clamped
  to the rectangle (the clamp put a grade x radius step at every seam), and the
  ground meshes must stay within ~2 cm of it (`buildReliefGround` cuts a tile
  finer where two triangles sag more than `RELIEF_SAG`; the Dump's is 0.125 m).
  `slopewalk.mjs` holds all of it, at 60 Hz stepping: the faults are a function
  of the step, and a real-time headless frame (30 Hz) hid them.
  **A floor's height has one reader**: surface.js `topAt`, for a `slope` plane
  (Midgaard's ramps) and a `field` (relief.js, the Shire and the Dump) alike;
  player.js, view.js, nav.js, the tools and the server's `mounds()`/`liftAt`
  all ask it, and relief.js is pure (no three.js) so that the page and the
  server draw the same hills. `walkable` and `thirdperson` read the platform,
  not the picture, and could not tell a floating road: `ramps.mjs` casts a ray
  down onto the built mesh (2 cm), also for the rolling ground, and must fail
  for a float, a steep, a server fault, and a server that leaves the hills or
  the heaps out.
- **Midgaard's river is sunk** (shells.js `sunkRivers`, `RIVER_DROP`): the
  water rooms whose text says the banks are too steep to climb lie 3 m down
  in a channel, as a negative lift the judge and nav.js share; layout.js
  `BESIDE` puts #3200 beside the bridge after `relax`.
- **Streets the mud does not join are kept apart, not just drawn**
  (build.js `crossingPlan`): where two such streets share a cell, one is
  carried 3.5 m over the other on stairs and a deck, or
  their lane is split by an iron railing, from a search over heights per
  edge (`solveCrossings`). An edge may be up only between two cells that can
  hold the street there or bring it down, or a street ends in a drop; a lane
  two streets share is split, never roofed. Anything a body must not climb
  is held above 1.76 m -- a jump lifts the feet 1.14 m and a step goes 0.62
  m more -- so parapets hold to 1.9 m (`CROSS_HOLD`), fences to 2.0. Passes
  run Midgaard, its graveyard, the desert, then anywhere streets of two
  regions the fences keep apart cross; a later pass keeps the heights an
  earlier one built (`planned`). Where an arm of a cell carries three
  streets the mud keeps apart no heights part them: Midgaard's two tangles
  are laid again (layout.js `UNTANGLE`, paths, same walls). Out in the open
  nothing else builds a crossing's corners: they are rock or masonry to the
  deck's height. The river's deck stays at grade.
- **A fence that does not close is clutter** (build.js `fencePlan`): the
  zone's rooms are split into regions joined without boot-shut doors and
  guards, and a region other than the largest is fenced round only where
  the fence closes it -- no own street into a cell another region's street
  shares, every doorless gap onto a closed region's ground or the guard's
  own. A gap is sealed when it leads only on to its own way (a crossing, an
  arch, a corridor, a walled room), and a cell shared only by streets of
  rooms the mud joins both ways is no leak. In a walled room's cell the
  building's walls are the line, with a wing to the cell's edge where the
  region's ground turns the corner (`e.wings`): a run there stood 0.2 m off
  the face and hid the windows. Every zone; a gate between two rooms out of
  doors has its street walled. The graveyard closes because three rooms are
  moved into the cell their own exit names (layout.js `BY_EXIT`, each with
  the rooms stacked on it): placed by breadth, it and the park came out
  interleaved.
- **Search for a layout fix with every guard in the score.** The first
  answers for the tangles and the graveyard each moved a door and broke
  exit-check's ceiling of 52 wrong walls; searched again with the walls
  held or wrong walls capped, both had answers that cost none.
- **Below the ground a building fits under the ground** (`fitUnder`): a
  level below 0 has the ground's slab over it, and cull.js keeps hidden
  things in the shadow pass, so anything taller lays its shadow on the turf
  above and leaves its colliders standing there (galaxy's town did both).
- **A 'D' reset sets both sides of a door** (are.js `mirrorDoor`, and on
  every repop): db.c sets only the one it names, and 24 stock resets name
  one side, which left a lid shut seen from one room and open from the other.
- **A flat material from assets.js's tag table is not a world surface.**
  `oak` there is a plain brown for shoes and belts, without the baked
  materials' hooks, and a kit model wearing it in a room without sun read
  RGB (13,12,15) beside boards at (78,59,38): the light it took was the
  sky's blue. A model placed as part of the world wears a baked recipe.
  Tell light from colour by setting the material white and reading the
  pixel.
- **Below the ground is a level, not a cave.** build.js's `buried` means a
  cave; actors.js's `isBuriedRoom` means level < 0 or in the rock. A cellar
  a level down (wyvern #1634) got a pitched roof that stood up through the
  floor above it. Code that means "under the ground" tests the level. A lid
  between a buried room and one that is not is lit per side: its underside,
  its shaft and its linings belong to the room below.
- **A light hidden inside a model only shows at night.** The "blue
  thresholds" were a cyan point light in every portal arch since the first
  commit; noon drowned it. Find a colour cast by switching lights off one
  at a time.
- **Modelled animals take a fill light (`beastlight.js`)** like people do
  (`dress.js`); without it they were RGB 0 indoors. A new creature module
  must go through `buildModelledBeast`.
- **Sound needs a gesture, and "enter" is the wrong one.** Headless and
  devtools Chrome autoplay, so a silent title is only reproducible in a
  normal browser.
- **A prose word is matched against name + area together** in
  `pickMaterials`: `den` hit "Miden'nir" and turned 108 rooms into caves.
  Whole words only, and run the vocabulary over all 45 areas.
- **Room house rows are built late** (`rowJobs`, built by `buildLanes`):
  anything reading a room cell's colliders before that will not see them.
- **The title is up before the world is built** (index.html, over
  `assets/title-still.webp`), and `boot()` wires most of the title late.
  A new control on it that starts or needs the game must go through
  `holdTitle` (title.js), or a click on it during the build reaches a game
  that does not exist yet. Re-render the still with
  `tools/judge/headless/title-still.js` if the reel's first shot changes.
- **Wrap every headless and Blender run in `timeout`** (GNU timeout in
  /opt/homebrew/bin); a hung headless Chrome never returns.
- **A player's body is a fake proto through `personOf`** (actors.js
  `createPlayerFigure`, `player: true`), and people.js `youngPlayer` dresses
  it: hero faces, the new hair, the `hero_*` outfits, the athletic build.
  Mobiles must not change with it. `tools/mobile-looks.mjs` writes
  `personOf` over every mobile as JSON; run it before and after, and `cmp`
  the two files.
- **A body is shaped at load by bone scale only.** The exporter bakes a
  translation on every bone, so a moved bone is put back by the first
  frame; `.scale` tracks are stripped (`clipsOf`), so scale holds. A layer
  added after the mixer (posture, lean, the robe spring) multiplies onto
  bones the clips key. On a bone no clip keys, such as an arm in a carry
  pose, it accumulates frame after frame unless it puts back its own last
  output first (`turnBy`).
- **Every clip on all four rigs, and a .glb never merges.** `buildPerson`
  throws on a CLIPS entry a rig lacks (person_male, person_female, troll,
  minotaur). Branches that change `tools/blender/*.py` merge as text; then
  regenerate the models once from the merged sources and hold them with
  `tools/glb-clips.mjs` (every old clip at 0 difference, each branch's new
  clips against that branch's own build) and `tools/glb-meshes.mjs`. A new
  gait goes on `carriedClip`'s list, or the arm that holds a weapon pumps
  it over the head.
- **The over-the-shoulder camera is held by `tools/judge/headless/thirdperson.mjs`**
  (copy it to /tmp/pw; `--places market,temple` for a subset, all ten
  places take 30 minutes): a camera inside geometry must stay 0, a figure
  under 2% black, feet within 3 cm. The colliders are wall footprints, not
  faces (the Boar's bar wall stands 0.38 m in front of its), so view.js
  casts one ray from the eye near them; and only the arm's length is eased,
  never the vector, which swung the camera through the altar.
- **Over the shoulder a lamp at the hand is on the robe.** An effect light
  placed for the first-person eye washes your own figure white seen from
  behind (inverse square at 0.15 m). Effects that light their caster take
  `close(w)` into account.
- **The server boots in under two seconds, and deploy waits for it to listen.**
  The Shire's hills worked out at boot took the production host from about 2 s
  to 18.2 s, and deploy.sh's checks fell into the 502 nginx gives until the
  server listens. Anything heavy the server needs goes behind a lazy getter
  (`z.relief`, `z.lumps` in world.mjs) and is touched in a `setImmediate`
  after `listening` (mud.mjs); deploy.sh polls `:4000/ws` for up to 60 s. In
  relief.js the terms that do not depend on `quiet` (which the fit changes
  up to fourteen times) are worked out once. Time `bootWorld` before and after
  adding a table to it.
- **One town's feature in a shared builder reaches every town.** The kerb,
  step and gutter were written in `buildHouseRow`, which every area uses, and
  a Mahn-Tor street differed from main in 399,760 pixels (ident.mjs, with
  `Math.random`, the time uniforms and the torch flicker frozen; control 0).
  They ask `footedHere(cell)` now. Diff a street of another area, frozen,
  before calling a Midgaard-only change Midgaard-only.
- **Mahn-Tor is frozen by one predicate** (shells.js `isFrozen`: the area's
  file and the words together, 19 rooms), asked by build.js, snow.js and the
  frost climate in zones.js, which restores every value on leaving. A wall is
  not a drift: rime on a vertical face is a trace, snow settles on tops
  (noon snow-white at #2363 went 50% to 17%). An `ice` tag on a model needs
  `TAG_OVERRIDES` in assets.js, or the baked rink ice of the same name wins
  before any alias. A relief on a snow roof draws a chequerboard under a low
  sun (`snowroof` normalScale 0.05). Night haze at the hour's own density, not
  1.3x it (main.js FROST), or the far city is a flat grey wall.
- **Presence is a threat, not a glance** (presence.js). `BOSS_GAP` is 6 levels,
  so to a level-1 player every cityguard is a boss, and "turned to look at
  you" made Main Street go cold. It rises only for a boss that is fighting you
  or your group, or is aggressive and `canSee`s you; it is slew-limited, so
  at 0 the frame is exactly the unmoved one; and the dracolich in its heap or
  before its skull lifts (2.4 s into `rise`) is not one. That 2.4 is written
  twice (`SKULL_LIFT`, and the `waking` test in audio.js): change both.
  `presence.mjs` must keep (a) 0 in Midgaard with every boss facing the player.
- **A boss's music is the family of the boss** (soundmap.js `bossFamilyOf`):
  vnum, then vnum block, then an ordered word list, first match wins, so
  "dracolich" is undead and "minotaur mage master" a minotaur. A word added
  to a list can move a boss: `boss-music-check.mjs` holds all 122 surveyed
  endbosses to a family and a clip that exists (`--break` must fail). The
  threat state keeps the family it chose, since `presence.cause` empties
  before the threat does.
- **A sentinel fights out to `SENTRY` (`BREAK - MELEE`, 10.8 m) and no
  further, never out of its room, and walks home.** With only a `face` order a
  caster between `MELEE` and `BREAK` could not be touched and could not touch;
  at the leash with the foe out of reach it must break the fight off, or the
  rim is a safe band. `sentinel-check.mjs` has three checks that failed before.
- **The dracolich rises, then strikes first** (game.js `RISES`, `RISE_SECONDS`
  4, `rising()`). Nobody's melee lands on the heap, kick and backstab are
  refused, and the frame the rise ends it makes its first round at once
  (`mobRound`, not the next pulse): the group used to get in first.
  `rise-check.mjs` over three seeds. Anything that reads "is it fighting" for
  presence, music or a blow must ask `rising` too.
- **A long body's chase stops where `separate()` stops it.** `separate()` keeps
  `0.42 + r + h/2` from the player (2.3 m for the dracolich) and the chase
  stopped at 2.15, so a six-metre dragon walked on the spot at its foe for 70%
  of a fight; the stop is at least that room plus 0.12 now (a long body in the
  same measurement went 53% to 4%). While fighting a body turns at
  `1 + 0.5h`, not `1 + 1.4h`, or it is 1.8 rad off a foe circling it. A roar
  waits for a gap the clip fits in before the next blow (`swingIn`): a
  presentation clip may never push a blow off its frame.
- **A one-shot reaction must not restart on the next blow.** Two blows in a
  round land 0.62 s apart and a `stagger` lasts 0.96 s: the restart pulled the
  body up into its guard for a frame and threw it back (0.30 s to 0.10 s into
  the clip, your own head 35 cm). A body in the first 60% of its stagger
  carries the next blow, in motion.js `react` (mobiles) and actors.js
  `perform` (players), two paths with a guard each. `staggers()` is the one
  measure (a quarter of the hit points, or a striker 1.5x as tall); view.js
  and link.js call it with fx.js `land`'s strength; the view's figure is null before it is
  built and after it is disposed.
- **A clip for one model goes behind that model's own gait flag.**
  beasts.py makes `heap` and `rise` only for `gait["rise"]` and `fight`,
  `attack`, `attack2` and `roar` only for `gait["menace"]`, so the plain dragons'
  .glb files stay byte-identical. Hold it with
  `MODELS=beast_dracolich node tools/glb-clips.mjs <old> assets` (the variable
  names models other than the four person rigs): every old clip at 0
  difference but the one you meant to replace.
- **On a server "you" is a per-reader fact.** A hit that carried `to: null,
  player: true` was "you" on every watcher's page; hits name their victim
  (`toCh`) and `encode` resolves it for each reader. Casts, swings and wards of
  other players reach everyone in the caster's room or within 40 m
  (`SEEN_SPELLS`, mud.mjs), and their bodies turn to the foe on the watcher's
  page, since their facing is where their camera looks. `mp-onlook.mjs` fails if
  any event carries `fromPlayer`/`toPlayer` on a watcher, and has the facing
  check (0 degrees; 162 without the fix).
- **A spell cast in a fight is cried, not recited.** magic.js puts `fighting`
  on the cast event and voices.js picks the `cry` delivery (`nx`/`cx` clips)
  for it. A new spell for a caster voice goes on `CRY_SPELLS`, with its clips,
  and `voice-check.mjs --break-rule` must still fail.
- **The per-address socket cap is an operator setting.** `LIMITS.socketsPerSite`
  is 4; `LIMITS.siteSockets` (`{ site, n }`, first match, an address or a
  prefix, every address under a prefix sharing one count) overrides it, read by
  `capFor(host)` from `DIKU_SITE_SOCKETS` (`<prefix>/<len>=<n>`, comma
  separated) which the unit file takes from an `EnvironmentFile` on the
  server. Its value lives there and not in the repository; a bad entry throws
  and names itself. `site-sockets-check.mjs`.
- **#5011 is a cavern of 32.5 by 24.5 m** (shells.js `GREAT_CAVERN`, found from
  its words), not the ten-metre box: game.js, nav and server/world.mjs count
  a body in it by those walls, and build.js throws if another room is built
  at its level in the six cells it opens into. Its green is a pool within
  about 8 m of the dracolich; the pale lights that keep a player from being a
  black silhouette sit at y + 3.2, and the rim light must stay under the
  level where the bloom tells noon from night.
- Figures are skinned meshes: one draw each, no instancing, and a second pass if
  they cast shadows. They are kept out of the shadow map and culled past 46 m.
- Large soft sprites are the most expensive thing per pixel in the scene. The
  chimney smoke was 910 particles 3.2 m across; nothing else came close.
- **A mobile that has fled is out of the fight until its body has arrived**
  (game.js `fled`). do_flee puts it in the next room at once; here its body
  runs there, and while it ran the next blow started a fight and `moveMobs`
  cancelled the flight ("caught on the way"): a wimpy smurf "fled" 15 times a
  minute and never left the road. `facingTarget` and `attackSlot` skip a
  fleeing mobile; `wimpy.mjs` holds it.
- **A wandering mobile caught on the way fights where it stopped** (game.js
  `moveMobs`), updating `slot.anchor` (for non-sentinels) when `slot.travel` is
  cancelled by a fight. Without that, a mob walking a long corridor (`#7044` to
  `#7043` is 58 m) still had its `anchor` over `LEASH` (26 m) behind it, turned
  round at once to run back to the old room, crossed `BREAK` (14 m) and made
  the standing player flee at full health for -25 exp. `stopFighting(ch, true)`
  must clear every player and mobile fighting `ch` (fight.c `stop_fighting`),
  not only `ch.fighting`, or the second player in a group is left fighting a
  fled mobile and fined -25 exp; and `playerRound()` only charges a flee when
  the player actually walked away past `BREAK`, never when standing still or
  when the foe is dead.
- **Headless nav has no `built.portals` and no wall colliders** (nav.js,
  walker.mjs): vertical portal links (`dir >= 4`, 192 exits including `#3711`
  down to the Cage Room and the Arena's `up` to `#3760`) synthesize an arch at
  `link.side` (or a room corner when all four walls hold alleys); headless
  `randomSpot` keeps walled rooms inside `ROOM - 2` (inside `WALL_LINE = 5.35`);
  `walker.mjs` `spotIn` applies `w.liftAt` (not only mound lifts) and keeps
  recalled offsets inside a walled room's walls, and walks alleys through their
  own `alley.path` cells and exact `entryDir`/`exitDir` doorways so bent
  corridors (`#7043 <-> #7044`, hitower, Mahn-Tor) never clip a room's wall.
- **Who is here is your room, or within 9 m on your own floor** (interp.js
  `charsHere`, `onYourFloor`: under half a storey up or down). Flat 9 m took
  Mud School's bears from the dungeon under the arena, and `kill bear` began
  a fight neither side could ever reach, since `MELEE` and `BREAK` measure in
  three dimensions; 997 of 2,509 built rooms have a room a storey above or
  below within 9 m. A new "near you" test needs the floor as well as the map.
- **A shopkeeper, guildmaster or trainer is found in your room** (game.js
  `mobsHere(pred, reach)`: your room, or within `reach` across a doorway),
  as act_obj.c find_keeper, do_practice and do_train do. The terminal's
  walker ends a step at a random spot in a room, and 44% of those in the
  Bakery are over 6 m from the baker: by distance alone list, buy, practice
  and train answered "You can't do that here." A new "is anyone here to deal
  with" asks `mobsHere`.
- **The command line's "corpse" is the nearest, Merc's the newest.**
  Autoloot and autosac work on the corpse `mobDied` just made, through
  `getFrom` and `sacrifice`; `interpret('get all corpse')` looted an older one
  lying closer. A body sent `gone` before its fall has begun fades out
  standing, so `removeBody` waits for the fall.
- **The skill bar takes `Z X C H J L N` in order, and game-ui.js reads it
  before its own `KEYS`**: a key bound on one of those letters never fires for
  a class whose bar reaches it (a thief's `L` is pick). Check
  `rules/skills.js` `KEYS` before taking a letter.
- **A mobile's event keeps its `slot` key even when it is null** (link.js
  `local()` turns a mobile this page does not know into null), so "a player's
  line" is `event.slot === undefined`, not a falsy slot; the command line's
  Talk tab rests on it. Your own side of a conversation comes as a command
  reply (`send(text, { talk: true })`), which the server passes on.
- **Who hears what can only be tested on a server's game**: a standalone
  game's `roomcast` returns at once (`!multi`). Make it with `server: {}` and
  `addPlayer`, as rules-check's socials and scan cases do.
- **Nothing a client sends is the game's own object.** A page's click is an
  `op` with references (`{o}`, `{m}`, `{p}`); mud.mjs `decode` used to pass any
  other JSON object on as an "options object", and one message made a million
  gold, a 500d500 sword, or an object without `values` that threw in the tick
  and ended the process. Every op now has its argument shape in mud.mjs `OPS`:
  a new op, or a new argument to one, needs its shape there, or the page's own
  call is refused and logged. A verb that acts on a thing a client names checks
  where the thing is (`k.atHand`, `ground.includes`) and does not trust its
  caller. `hostile-check.mjs` is that client; run it after touching mud.mjs,
  accounts.mjs, store.mjs or a verb in `OPS`.
- **Nothing in the tick or in a socket's event may throw.** A throw in the
  `setInterval` or in a `ws` handler ends the mud for everyone. Per-session
  work goes through mud.mjs `endSession` (stack logged, on the dashboard, the
  body taken out unsaved, the socket closed) or sets `s.failed` inside
  `game.tick`; `game.tick` itself is not wrapped.
- **A check before an `await` is not a check after it.** `login` and `create`
  tested `s.pc` and `accounts.exists` and then waited 50 ms for scrypt: two
  logins on one socket left a second body in the world, two creates of one
  name overwrote a password. One at a time per socket (`oneAtATime`), the name
  reserved (`beingCreated`), and everything asked again after the wait.
- **Typed lines are cleaned once, where they come in** (mud.mjs `command`: C0,
  DEL, C1, U+2028/2029, the bidi overrides), and what a terminal is sent is
  cleaned again where it is written (term.mjs `clean`; a tab becomes a space,
  the area files have them between words). Any text term.mjs writes that it
  did not compose goes through `clean()`; what is typed at a terminal passes
  `typable()` first, and a log line quotes outside text through `quoted()`
  (a client's DISCONNECT reason arrives as an ssh2 error message: one was
  logged at 8,079 characters). A literal U+2028 in a JS regex literal is a
  syntax error, and in a string it is silently a bidi override in the source:
  an editor turned the escape into the character in two rounds running. Build
  such a pattern from character codes, and afterwards scan the files for raw
  U+2028-202E and U+2066-2069.
- **Limits by address count by `limitKey`** (store.mjs; an IPv6 address by its
  /64: one /64 is 2^64 addresses), in the mud and in the terminal gateway
  alike; logs, `users`, the dashboard and bans keep the full address. A name has a count of its own across addresses (20 wrong passwords
  in ten minutes pause its password logins; a reconnect by token still works).
  A ban is an address or a prefix, matched by bits: as a suffix of the string,
  `1.2.3.4` also banned `11.2.3.4`.
- **The page runs under a Content-Security-Policy**, the same text from
  nginx-diku3d.conf and serve.py, so every local and headless run is under
  production's. An inline `<script>` in index.html needs its hash in both
  (`csp-check.mjs` says which); `on*=` attributes and `eval` do not run. A
  worker is under the policy of its own script's response, which is why
  script-src has `blob:`. In nginx a `location` with an `add_header` of its own
  inherits none of the server's: the `.glb` one repeats all three.
- **`el()` in game-ui.js takes text, not markup**, and the boot's error is
  shown as text: names of objects, shops and wardens come from area files or
  from whatever server a player typed in, and `?areaDir=` (the page's own
  origin only) and `?areas=` (file names only) from a link. `xss.mjs` holds it.
- **The terminal gateway owns its sockets** (gateway.mjs: `net.createServer`
  and ssh2's `injectSocket`). ssh2's `end()` only half-closes, so a client that
  stayed was held and counted for good; `hangUp` destroys the socket after
  `letGoMs`. ssh2 1.17.0 drops a client's data only when the channel's window
  is exactly 0, so a paused channel is bounded by the `heldInput` watch on the
  socket, not by the window. `client.on('error')` is attached before any early
  return, or a reset after a cut takes the gateway down. term.mjs sends lines
  to the game at 15 a second, because mud.mjs drops what a socket sends past
  30: a 300-line script got 57 lines answered. `heldOutput` bounds what is
  kept for a client that stops reading, as `heldInput` does what it sends.
  ssh2's `ok()` returns undefined once a session has its channel: a second
  shell or exec request is ignored, where it threw in the handler.
- **The Mud School's Arena is one hall** (shells.js `isHallRoom`, build.js
  `hallOf`/`buildHall`): its 25 rooms lose their walls, kit, roofs, ceilings,
  windows and props, their floors (sand) run to the cell edge, the corridors
  between them are floor only, and `buildHall` lays the rest -- sand, columns
  with torches, the outer wall with banners, benches and practice dummies,
  iron chandeliers at `HALL_BAND` and one ring of bunting, a beamed ceiling at
  `HALL_H` 13.6 m. #3760, one level up over the north wall, stands inside it
  as a loge on two columns, its roof left off (`underHall`); the rope under
  it ends at its floor. The layout still
  walls them, so no cell moves; the server must not (`walled` in
  server/world.mjs skips `isHallRoom`), or every step across the hall is
  refused. The rooms' `up` exits are knotted ropes to ceiling hatches.
  The title offers a saved game first, then a new one in the school
  (`#enter`) or at the Temple of Midgaard (`#enter-town`, which title.js
  holds like the others). Clicking `#enter`, `#connect-alone`, or `#continue`
  (when saved outside Midgaard) during boot cancels Midgaard's `buildScene` /
  `populate` / `precompile` on the next slice (`inSlices(..., cancelled)`),
  disposes any partial group, and builds the target zone directly without
  running `crossTo` or the title reel. Keep `crossingPlan`/`solveCrossings`,
  `buildReliefGround` and `buildLanes` yielding so clicks aren't queued behind
  multi-second synchronous work.
- **Enclosed zones take no direct sun (`built.sunlit`).** A zone with no
  open-air or roofless-ruin room (`school`, `drow`, `mobfact`, `limbo`) cannot
  rely on the ±34–44 m shadow map frustum to block the sun: a 115 m hall leaks
  direct sunlight onto every floor outside that moving square (and everywhere
  on `low`). `main.js` zeroes `sun.intensity`, shafts, figure cast-sun smears
  and shadow updates when `built.sunlit === false`. Do not suppress sun on
  `vIndoor` outside the frustum globally — `INDOOR_ASSETS` (`wall_solid`,
  `temple_wall_solid`, roofs) carry `aIndoor = 1` on their exterior faces too.
  In `actors.js`, `indoorAt`/`walledAt` fall back to `built.hall` for the
  Arena's odd-odd column cells, which have no room or passage of their own.
- **No storybook festoons.** Strings of coloured glass jars are a later
  century's fairground; lines hung across lanes, over a market's masts and in
  the arena are cloth pennants (`sbBunting`) in the dyes of the time --
  madder, woad, weld, undyed linen between -- and few of them: one lane in
  nine, masts on market squares only, one ring in the arena.
- **Storybook kit (`src/sb/`, `src/sbglass.js`, `src/sbmidgaard.js`)**:
  gated to the storybook towns -- `SB_TOWNS` in build.js, Midgaard and New
  Ofcol (`ofcol.are` + `ofcol2.are`) -- through `sbTown(room)` and
  `footedHere(cell)`; never test an area file by name for a storybook branch.
  The Shire gets cottages, not town houses (`sbShireHere`,
  `buildSbCottageRow`, `buildSbShireCottage`, roses in `buildShireHouse`).
  All of it is bypassed cleanly with `?sb=off`. Room roles come from
  `sbRoomRole` names: `isKeep` (Ofcol's Golden Citadel: gold ashlar,
  battlements, bartizans, stone interiors and flagged floors) and `isFarm`
  (rubble, boarded loft, thatch) change the whole `sbIndoorExterior`. An
  enclosed corridor in a storybook town gets an outside (`sbCorridorSkin`):
  its plaster wall boxes and ceiling slab are pulled 0.06 m in on walled
  sides so the skin at `HALF - 0.02` never shares a plane with them, and its
  0.8 m stubs into rooms are covered 0.03 m proud; a corridor stacked on
  another (the citadel's) carries its skin down to the lower one's top
  (`sbBelow`), so no slot of sky shows between them. A street carried over
  another gets a segmental arch on the deck's face (`sbUnderArch`, springing
  at 2.4 m, no collider), and a stair's treads stop 1.2 cm short of its side
  walls (`TREAD_IN`): flush, their ends flickered through the walls' faces.
  The Shire's watermill is a stone leat with a turning wheel (`sbMillRace`
  plus actors.js `millwheel`, the one decor that animates a mesh: give a
  mesh on a batched material a `color` attribute or it renders black). Every
  `sb*` builder preserves `build.js`'s exact footprints, doorway openings
  (`DOOR_W=3.2, DOOR_H=3.1`), colliders, and `buildShopSign` clearances; surface
  foundations stay above `y = -1.6` so nothing pokes through sewer ceilings
  (`y = -2.4`), `sbTempleCrown`/`sbAltarRoof` start `+0.06 m` above `pos.y + CEIL`
  with `skip: ['-y']` to prevent ceiling z-fighting, and repetitive house/corner/
  indoor builders set `world.geo.lean = true` to avoid chamfered beam triangle
  bloat — and `src/sb/house.js` must preserve `wasLean` when `style.detail` is
  omitted (otherwise `style.detail === 'lean'` evaluates false and inflates
  `wood` by ~1.13M triangles). In `src/sb/bridge.js`, outdoor masonry must never
  map to diku3d's `DIKU_BURIED` recipes (`brick`/`ashlar` carry `BURIED_MARK`
  and go black at distance; map to `firebrick`/`dressing`/`sboldstone`).
  Diku3d's `dusk` preset sits at sun `elevation = 9.5°`, so `src/sbglass.js`
  maps `uWindowGlow` (~0.82) and `festoonUniforms.uNight` (~0.31, flames
  `aSb.y = 0.08`) to light ~48% of windows and all street/wall lanterns at dusk;
  Midgaard street lamps use `radius: 13.5` (not `26`) so `LightPool`'s `2.6x`
  night boost produces pools of light rather than a uniform orange wash.

## merc21

A submodule pinned to the 1993 release, unmodified. Build output stays local
(`merc21/.git/info/exclude`), and `.gitmodules` sets `ignore = dirty` so the
rebuilt binary doesn't show up as a change in the parent. On macOS:

    make CC=cc NOCRYPT="-DNOCRYPT -Dunix" L_FLAGS="-O"

`-Dunix` because Apple clang defines `__unix__` but not bare `unix`, which is
what `merc.h` tests; `-DNOCRYPT` because macOS has no libcrypt.

## Assets

`assets/*.glb` are modelled, but not by hand: `tools/blender/*.py` generates
them and is the source. Regenerate the lot from inside Blender with

    import sys; sys.path.insert(0, ".../tools/blender")
    import build_all; build_all.run()

They carry **geometry only**. Every object is tagged with a material named
`MAT:timber`, `MAT:rooftile` and so on, and `src/assets.js` swaps in the baked
procedural material of that name at load. Blender owns silhouettes, bevels and
clean normals; `textures.js` still owns every surface. A tag with no recipe in
`textures.js` needs an alias or a flat material in `assets.js` — otherwise it
silently comes out dressed as stone, which is how the townspeople ended up with
skin made of masonry.

Everything is placed as instances batched per chunk, and every placement falls
back to the procedural geometry it replaces if the model is missing, so a
half-built library still runs. `?assets=off` forces the fallback everywhere.

## Constraints

- No dependencies beyond the vendored three.js in `vendor/`, which is committed
  on purpose so a clone runs offline. Nothing is fetched from outside the
  repo at runtime. Every texture is still generated at boot; sounds and music
  are not: footsteps, ambience and music are committed ElevenLabs clips in
  `assets/audio/` (Opus in OGG, listed with their prompts in `manifest.json`),
  loaded lazily after the game begins, and the synth in `audio.js` is what
  plays until a clip has loaded or if it is missing (one console warning names
  the file). Regenerate with `node tools/audio/generate.mjs [--force] [ids]`
  (key in the gitignored `.env.elevenlabs`; `--post` redoes only the ffmpeg
  stage from `tools/audio/raw/`, free); `tools/audio/analyze.mjs` and
  `map-check.mjs` are the checks, since nobody can listen in CI. Which clip
  plays where is the one table in `src/soundmap.js`.
- The DikuMUD and Merc licences (in `merc21/`) forbid commercial use and require
  the credits to stay. They are reproduced on the title screen and in the README.
