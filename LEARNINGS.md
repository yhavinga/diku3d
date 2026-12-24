# Learnings

What the rounds taught, round by round. CLAUDE.md keeps the curated traps —
the ones you must know before touching a file; this is the fuller log they
are promoted from, with the measurements that settled each one. Add to the
top, date the section, keep the numbers: a finding without its measurement
is an opinion.

## 2026-12-24 — Early title-click zone cancel; Arena shadow-frustum sun leak; bunting instead of festoons

- **Clicking "enter the mud school" during boot waited for all 624 rooms of
  Midgaard to finish building, then tore them down and rebuilt Mud School.**
  `holdTitle` now exposes `.choice` + `onStart`, `inSlices` (`buildScene` /
  `populate`) and `precompile` take a `cancelled` predicate, and `boot()`
  loops on `wantedZone()`: an early click on `#enter`, `#connect-alone`, or
  `#continue` (for a save outside Midgaard) aborts the Midgaard build on the
  next slice, disposes any partial group via `disposeZoneGraph`, and raises
  the target zone directly (skipping the title reel and `crossTo`).
  Profiling the cancel latency caught two synchronous blocks that froze the
  main thread before the first slice: `solveCrossings` ran up to 400k
  backtracking tries without yielding (~3.3 s on home), `buildLanes` ran
  ~0.95 s without yielding, `buildReliefGround` ran across 980×928 m without
  yielding, and `relief.range` sampled at 1.5 m across the unclipped 2600 m
  ground plane. Making `crossingPlan`/`solveCrossings` (iterative DFS yielding
  every 4,096 tries, identical order), `buildReliefGround` and `buildLanes`
  generators and clamping `relief.range` to the bilinear grid brought mid-build
  abort latency from 3,899 ms down to **11–16 ms**, and total click-to-playable
  Mud School time to **~1.1 s** (vs 14.8 s full Midgaard boot + crossing).
- **The 115 m Arena outgrew the sun's shadow frustum.** `quality.js` spans
  34/38/44 m around the player (`shadowAnchor`, snapped to 6 m), and `low` has
  no shadow map at all: outside that square Three.js's `getShadow()` returns
  1.0, so at clear noon the outer strip of Arena sand blazed in direct sun
  (`#3742` corner 14.72% of the frame lit up to +153 luma; on `low`, 100% of
  the floor read RGB 228,216,192 against 112,98,75), and the shadowed square
  walked with the player. Four zones have zero open-air or roofless-ruin rooms
  (`school`, `drow`, `mobfact`, `limbo`); `build.js` now flags `built.sunlit`
  and `main.js` zeroes `sun.intensity`, light shafts, figure cast-sun smears
  and shadow redraws when `!built.sunlit` (verified across `low`/`medium`/
  `high`/`max`: floor holds 100-113 near / 87 far on all four, and recalling
  to Midgaard restores `sunlit: true`, `sunIntensity: 22` and live shadows).
  Also fixed two `aIndoor` misses in the hall: `buildHall`'s `flushToBatcher`
  needed `{ indoor: true }` for bunting/benches/notice board, and `actors.js`
  `indoorAt`/`walledAt` fell back to `built.hall` so the 64 iron torch sconces
  on the Arena's odd-odd column cells stopped mirroring blue sky.
- **The storybook festoons were anachronistic** (the user's eye, not a
  check): glowing jars of coloured glass on a wire read as fairy lights.
  Replaced by `sbBunting`, cloth pennants in storybook's own stall-cloth dyes
  (props.js CLOTHS: madder 0xa8483a, woad 0x486a8c, weld 0xc9a43c, linen
  0xe2d6bc), every other one undyed so a line is not a rainbow; and thinned:
  lane lines 0.40-0.51 of the hash instead of 0.40-0.68, square masts only in
  markets and no diagonals, the arena's 24 strings down to a ring of four.

## 2026-12-20 — The Mud School's Arena as one hall; the title's new-game choice

- **"Ceilings can barely be seen in this huge Arena" was 25 small stone
  boxes.** Making it one hall without moving a cell: the layout keeps walling
  the rooms (zones.js `wallsOf` feeds its corridor routing, so changing
  `isOpenAir` would re-lay the zone), build.js drops their walls, kit corner
  piers, roofs and ceilings, and the server stops holding steps to their
  walls (`walled` skips `isHallRoom`). Walkable over the school zone:
  421,722 steps, none refused. Missed on the first try, each found by
  screenshot: 100 free-standing kit corner piers (kit must be null in the
  hall), rooftile roofs under the hall's ceiling (`buildRoof` for kit-less
  rooms), and 25 iron ladders to round mouths floating where the walls were
  (the `up` fixture assumes a wall: ropes from ceiling hatches instead).
- **A taller hall swallows the room above it.** At 13.6 m the ceiling is over
  #3760's floor (7.15 m), so the Safe Room stands in the hall: with its roof
  left off and two columns under its open edge it reads as a loge over the
  way in -- "you feel as if you are being watched". Measured after:
  walkable school 418,436 steps none refused, thirdperson 480 poses clean.
- **macOS empties /tmp under a long session**: the headless checks' Playwright
  install there lost its files twice (`Cannot find module .../index.mjs`).
  Keep it somewhere that is not cleaned.
- **Indoor floors stop at `ROOM / 2`.** With the walls gone the 1.5 m strip to
  the cell edge was bare ground 0.47 m lower; hall rooms floor to `HALF`.

## 2026-12-18 — Underpass arches and flicker, the Shire's mill, the citadel's stacked corridors

- **The ~5,000 px flicker under Ofcol's Village street was a stair tread, not
  the corner houses.** Rays cast along the underpass found two faces at the
  same z: an extruded stair side wall (from `HALF` up to `half`, 4.5 m high)
  and a 0.457 m stair tread whose end lay in that wall's outer plane. Drawing
  treads 1.2 cm short of the walls (`TREAD_IN`, platforms unchanged) removes
  it in every crossing, `?sb=off` too.
- **The batched materials colour by vertex.** A mesh made in actors.js with
  `materials.wood` (a `MeshStandardMaterial` with `vertexColors: true` and the
  `DIKU_DETAIL` patch) rendered pitch black until it was given a `color`
  attribute; the mill wheel carries one of silvered oak.
- **The Golden Citadel's "floating" corridor was a stack.** Every level-1 and
  level-2 corridor between its upper chambers stands over a corridor one level
  down; between the lower one's slab (5.65 m) and the upper one's floor (7.6 m)
  was 1.95 m of open air, which from the court read as a dark slot through
  the keep. Carrying the upper skin down that far (`sbBelow` = 'corridor')
  closes it; 'empty' (nothing down to the ground) carries it to the ground
  with colliders.

## 2026-12-12 — Storybook beyond Midgaard: New Ofcol and the Shire

- **The storybook kit was Midgaard-only by fifteen `'midgaard.are'` tests.**
  Folding them into `sbTown(room)` / `footedHere` over `SB_TOWNS` turned New
  Ofcol (206 rooms, the same kind of busy town still in plain box houses) into
  a storybook town in one step: house rows, fillers, corner houses, kerbs,
  lamps, festoons and interiors carry over unchanged because they only read
  the grid. Midgaard-only dressing keyed on vnums (squares, temple, mayor)
  stays Midgaard's without further gating.
- **A name decides what a room is outside, and a cottage skin on everything
  was wrong twice.** New Ofcol's Golden Citadel (30 rooms over 5 levels) came
  out as a ring of half-timbered cottages with plaster corridor boxes between
  them; its farm (barn, coop, shed, slaughterhouse) as three-storey town
  houses in the fields. `sbRoomRole.isKeep` / `isFarm` fixed both from names
  alone; the citadel now reads as a castle from the town gate (aerial and
  eye-level screenshots), its corridors as crenellated curtain walls.
- **Enclosed corridors had no outside.** `buildAlley` drew a 13 m corridor as
  the rooms' inner plaster box both sides with a flat slab on top, which only
  ever showed from outside where rooms stand in the open (citadels, farms).
  The skin had to stand 0.02 m inside the cell edge with the box pulled 0.06 m
  in -- and the slab and wall ends trimmed on walled sides only, since open
  ends must still meet the next cell -- or the slab's side band and the box
  ends showed 2 cm proud of it. The 0.8 m between a corridor's cell edge and
  a room's wall is a plaster stub drawn flush with the cell edge; it is
  covered by a sheet 0.03 m proud of it.
- **`let builtAbove` collided with a local `const builtAbove` in `raise`**:
  assigning the module variable from inside `raise` hit the local's temporal
  dead zone and threw `Cannot access 'builtAbove' before initialization` at
  load. Module-level hooks set by `raise` are prefixed `sb`.
- **The Shire's "cottage in its own garden" filler was a 12 m plaster box.**
  The storybook kit's own `cottage` kind (one storey, dormers, a cross wing,
  flower boxes, porch hood) in a drystone-walled garden open to the street
  matches the hobbit houses next to it; colliders come from the kit's
  `world.colliders` (type `box`, `hw`/`hd`), read before the garden wall adds
  its own. `thatch` and `boards` had to be added to `bridge.js` `SURFACE`.

## 2026-12-11 — Midgaard storybook polish, lighting contrast, interiors & triangle diet

An independent visual judge pass (126 screenshots across Midgaard at noon,
dusk, night, and `?sb=off`) exposed 20 ranked faults. Measuring and fixing the
actionable Midgaard items yielded five concrete findings:

- **`house.js` silently clobbered `world.geo.lean = true`.** Both
  `buildSbHouseRow` and `buildSbFiller` set `world.geo.lean = true` before
  calling `sbHouse()`, where line 114 overwrote it with
  `style.detail === 'lean'` (`false` when omitted), sweeping every half-timber
  beam with 8-sided chamfered multi-segment profiles instead of 4-sided boxes.
  Preserving `wasLean` when `style.detail` is undefined cut `wood` from
  2,120,874 to 985,976 tris (-53.5%) and total scene triangles from 9,648,392
  to 7,906,583 (-1.74M tris even after adding interior dressing and 3D ivy).
- **Night's uniform orange wash came from `radius: 26` street lamps, not house
  spill.** Live `LightPool.grid` mutation in `#3044` Poor Alley showed removing
  all 709 `0xffa65a` house-spill lights barely darkened the lane, while
  removing `0xffc182` street lamps (`intensity: 26, radius: 26`, boosted `2.6x`
  after dark) dropped it dark immediately — neighbouring lamps 26 m apart
  overlapped into a flat wash. Tightening Midgaard's `buildStreetLamp` to
  `intensity: 16, radius: 13.5`, tightening window pools to `radius: 5.0`, and
  enabling storybook wall lanterns (`style.lantern` in `buildSbHouseRow`, plus
  entrances/gatehouses at `intensity: 7.0–7.5, radius: 9.5`) restored clear
  golden light pools with moody dark gaps between lamps.
- **Dusk window and lantern blackout came from diku3d's `9.5°` dusk sun.**
  `TIMES.dusk.elevation` is `9.5°`, where the old `setSbGlassHour` curve gave
  `uWindowGlow = 0.26` (~4% of `cityHour` panes lit) and `uNight = 0.14`
  (leaving street lamps and festoons unlit). Shifting `setSbGlassHour` to `0.82`
  at `9.5°` (~48% of panes lit, `0` above `18°`), `uNight` to `(15 - e) / 18`,
  and lantern flame `aSb.y = 0.08` lit both facades and lanterns cleanly at
  dusk while staying off at noon (`58°`).
- **Gatehouse "voussoir spikes" were 12 cm deep dark radial slits.** In
  `oldwork.js:464`, `0.006` rad gaps (`2.8 cm` wide, `12 cm` deep) between 15
  `oldstone` voussoirs exposed unlit pitch-black radial side walls while the
  front faces blended into the wall's own ashlar texture. Narrowing the gap to
  `0.0012` rad, lowering relief to `0.075 m`, and switching to alternating
  `freestone` (`0xefe6d6` / `0xd6cab6`) eliminated the spikes completely.
- **Pavement, masonry scale, interiors, and verification.** Rebuilding `sbcobble`
  with elliptical crowns, cohesive grey-brown granite tones, and wandering
  courses; tightening `sbflagstone` joints and `sboldstone` courses (80 cm ->
  43 cm); adding `sblimewash` interior plaster, `sbDayPane` leaded daylight
  windows, oak wainscot, ceiling joists, and prose-faithful `sbDressInterior`
  (checking `plan.clear`, `winSpans`, and torch clearance); replacing smooth
  dark turret funnels with stepped `freestone` corbels; switching painted doors
  off dark `planks` onto `paint`; implementing 3D stemmed `climber()` ivy/roses
  and `sbAlleyExtras` — verified cleanly with all 15 Node checks passing,
  `walkable.mjs --zones home` (19,772,192 steps, 0 refused),
  `thirdperson.mjs` (5 places / 800 poses, 0 inside, 0 black, 0 feet),
  18-room `zsweep.mjs` (0 interior/paving z-fighting), and `?sb=off`
  (`sbMats: []`) + Shire/Sewer isolation checks.

## 2026-11-26 — vertical portals, bent corridors, and fleeing at full health

Three player notes: Mud School's `#3711` down to the Cage Room and the Arena's
up exit to `#3760` still refused with exits listed; and in the sewer below the
Thieves' Guild (`#7043`), Rook and Sienna broke off fights at 20/20 HP after
one round, losing 25 exp each with wimpy 4-5.

- **192 vertical portals were invisible headless.** `nav.js` `route` fell back to
  a synthetic arch when `built.portals` was empty only for `dir < 4`. Headless
  (server and terminal gateway / `createStride`), all 192 vertical `portal`
  links — including `#3711` down to `#3712` and all 25 Arena rooms up to
  `#3760` — returned `null`. Falling back to `link.side` (or a room corner when
  all four walls hold alleys) clears all 192.
- **Bent corridors, walled-room spots, and hill lifts in `walker.mjs`.** Walking
  alleys via their own `alley.path` cell centres and `entryDir`/`exitDir`
  doorways (instead of headless `nav.js`'s wall-blind string-pull), confining
  headless `randomSpot` inside `ROOM - 2` for walled rooms, clamping recalled
  offsets inside `WALL_LINE`, and using `w.liftAt` in `spotIn` (not only mound
  lifts) took the offline `createStride` sweep over all 5,755 open exits from
  222 failures (192 vertical portals, 23 wall clips including `#7043 <-> #7044`,
  7 hill-relief off-the-map) to 0 real failures.
- **A wandering mob caught mid-walk still held its old room as `slot.anchor`.**
  In the sewer below the Thieves' Guild, `#7043` to `#7044` is a 58.1 m, 7-cell
  corridor (well over `LEASH = 26 m`). When a wandering aggressive mob (`#7001`
  bat, `#7002` rat) engaged a player on arrival, `moveMobs` cleared
  `slot.travel` without moving `slot.anchor`, so on the next frame
  `dist2(slot.pos, slot.anchor) > LEASH^2` sent the mob sprinting back to its
  old room; once past `BREAK` (14 m), `playerRound()` fired `breakOff(true)`
  ("You flee from combat! You lose 25 exps.") at 20/20 HP. Reproducing `#7001`
  walking `#7044 -> #7043` into Sienna triggered `breakOff(true)` at 20/20 HP on
  the first run; updating `slot.anchor` on non-sentinels caught mid-walk,
  making `stopFighting(ch, true)` clear every player and mobile fighting `ch`
  (Merc `fight.c:stop_fighting`, fixing two-player group fights when a wimpy
  mob flees), and gating `playerRound()`'s `breakOff(true)` on the player
  actually having moved away past `BREAK` (never when standing still or when
  the foe is dead) eliminated all false flees while preserving real walk-away
  flees. `rules-check.mjs` and `ssh-check.mjs` hold all cases.

## 2026-11-17 — a baker, a cage room and a guild, from the terminal

Three reports from players, two of them at the terminal gateway: list in
the Bakery said "You can't do that here." with the baker listed; "Down" in
Mud School's #3711 was refused with the Cage Room in the exits; and at the
west end of Main Street south to the Guild of Magic Users was refused.

- **Merc asks the room, and a distance is not a room.** shopHere, buy and
  sell found a keeper within 6 m of the eye, practice a guildmaster within
  6 m and train a trainer within 9 m. On a page a player walks up to the
  counter; the terminal's walker ends a step at a random spot in the room,
  and 44% of 400 such spots in #3009 were over 6 m from the baker. game.js
  `mobsHere` is find_keeper's rule (in your room, or within reach across a
  doorway) for all three. At the gateway list refused 7 of 12 walks into
  the bakery before, 0 of 12 after. In rules-check, from the far corner of
  the mage guild, 9.9 m from the guildmaster, practice failed and now
  works, and so does train 9.9 m from the sailor.
- **A phone capitalises the first letter of a line.** link.js took a line
  as a direction only as the exact lowercase word, so "Down", "D", "DOWN"
  and "East" went to the server, which has no body to walk and refused.
  Not proven to be what the player typed; the page reads it in any case
  now, as term.mjs already did.
- **A straight line is only as honest as the grid it is drawn on.** nav.js
  `findPath` confined its A* search to a street's cells and then pulled the
  path taut with `clearLine`, which looked at every cell. On the page the
  walls stop the pull; on the server and at the gateway nav has no geometry,
  every sample is open, and #3012's street to #3017, which goes round the
  Armoury, was pulled straight through it. The walker rehearses every walk
  with the server's judge, which refused "through the wall of #3020", so the
  terminal said "Alas, you cannot go that way." Across all zones 588 routes
  left their street (world-check's new invariant); the gateway's walker over
  all 5,216 exits, offline on a simulated clock, was refused 90 times through
  a wall and 14 off the map before, 21 and 5 to 7 after. At the gateway,
  #3012 south: 6 of 6 refused before, 0 of 6 after.
- **The sweep is cheap and finds what nobody typed.** createStride with a
  stub link and setTimeout, `performance.now` and `Date.now` on one simulated
  clock walks every exit in the world in 3 s. It also found what is still
  open: 183 ways up or down that the walker cannot take at all, among them
  #3711 down to the Cage Room, #3030 down to the sewer and the temple's own
  way up. They are `portal` links, and nav.js `route` finds a vertical
  portal only through `built.portals`, which build.js fills on a page and
  the server leaves empty. The remaining 21 wall refusals are mostly the
  wall of the start or target room itself, in small rooms that join each
  other on two sides (hitower, Mahn-Tor's "Lost in the Mist").

## 2026-11-15 — a bear under the floor

A player at the terminal gateway, in Mud School's Center of Arena (#3734):
fighting the bear, and nothing happened, no blow either way.

- **"Here" was 9 m on the map, at any height.** interp.js `charsHere`, the
  get_char_room behind every command that names someone (kill, cast,
  consider, look, backstab, steal), took a mobile or a player in another
  room as here when it stood within 9 m flat. Mud School's dungeon lies under
  its arena, #3748 right under #3734, so from the arena's centre the bears
  7.6 m down behind the shut grate were listed by `look` and could be
  named. `kill bear` began the fight out of reach, the bear walked to 2.18 m
  flat beneath the player, and the reach (`MELEE`, 3.2 m) and the break-off
  (`BREAK`, 14 m) are both measured in three dimensions: 7.9 m apart,
  neither could strike and the fight never ended, and every typed direction
  answered "No way!  You are still fighting!". Out of the room, a body is
  here now only within 9 m and less than half a storey (3.8 m) up or down.
- **It was not Mud School's alone.** 997 of the 2,509 built rooms have
  another room a storey or more above or below within 9 m flat; the Temple
  of Midgaard stands over the sewer.
- **Placing a player by teleport did not reproduce it.** A first headless
  run put the character in #3751 beside the bears, and the fight ran
  normally. What the player said, "I am in the center of arena", was the
  clue; a server, the gateway and a new character in #3734 with a bear
  walked to #3748 below gave "You attack the bear." and then twelve seconds
  of nothing, and "They aren't here." with the fix. rules-check's five new
  checks: four fail on the old code.

## 2026-11-14 — rain under a roof, and practising a spell

Two reports from a player in one sitting: it rained inside rooms, and at
level 3 with four practices `practice magic missile` said "You can't
practice that."

- **Two predicates answer "is there sky", and rain asked the wrong one.**
  The room record's `outdoor` is the mud's flags; `openAir` is whether the
  build put walls and a ceiling round it. Eight rooms are the first and not
  the second (Mud School's three, which every new character starts in, both
  Taverns of the Sun, two guard houses, An impressive house), and the
  streaks fell through their ceilings: 1,974 pixels of rain in #3757 and
  1,078 in #5230, 0 now. Rain, snow and the wind and rain beds ask both. The
  54 rooms the other way round (Haon Dor's deep forest, the hood's
  courtyards, the holy grove) stay dry, as they were.
- **A particle volume that rides the camera falls into every room near it.**
  The rain is a 19 m cylinder round the camera, so from a street it fell on
  the floor of every shop seen through its doorway: 50 of the 55 walled
  rooms with a door onto open air in the home zone, 54,208 pixels. build.js
  records the box each ceiling keeps dry (`cover`), rain.js takes the
  nearest 24 and discards a fragment inside one: 0 to 2 pixels left per
  room, the control's own noise. The three left raining are the hood's
  ruins, which have no roof. Open squares, looking up over the roofs, moved
  0 to 7 pixels of 7,000 to 16,000.
- **The relief lifts a room after it is built.** The Shire's houses go up
  with the ground under them at the end of build.js `raise`, centre and all; a
  box recorded at the ceiling stayed at the old height and the rain fell in
  the top of Bag End (2.52 m up), the barn (3.54) and Gamgee Residence (4.0).
  Anything kept per room in world y goes up in that loop too.
- **A pixel diff of the rain needs the rain unmistakable.** Two composited
  frames with the rain hidden differed by 217 to 803 pixels at a few levels
  (grass, flames, shader time), and a count at "more than 2 levels" read
  that as rain still falling indoors. Streaks drawn saturated red and a
  change of more than 60 counted: control 0 or 1.
- **Practice looked spells up in the combat skills.** interp.js searched
  game.js `SKILLS`, the combat half of const.c's table, so every spell was
  refused. magic.c `skill_lookup` walks the table in its order, spells
  first; searching `SPELL_SKILLS` and then `SKILLS` gives the same answer
  for every prefix a player can practise, and the spells no class reaches
  by LEVEL_HERO, missing from the list, end in the same refusal either way.

## 2026-11-13 — the sky on the mud's clock

The question was whether a page on a server sees the server's time and
weather. It did not. The light was one of four presets the player picked
(default dusk), and nothing read the mud hour the server sent with every
weather message. Rain fell only under the Weather option's `auto`, whose
default was `clear`, so the log could say "It starts to rain." over a dry,
clear street. The fix puts the sun on the mud's clock, changes the light
gradually, and makes a server's page take the server's sky.

- **A day of 39 minutes, nine of them dark.** What other games do: GTA V,
  RDR1 and RDR2 48 min, FFXIV 70, Guild Wars 2 two hours, ESO about six;
  Merc's point-pulse hour is 30 s, a day of 12 minutes. A mud hour here is
  120 s by day and 60 s in Merc's dark hours (20:00 to 5:00). At an even
  120 s the night look held from about 19:26 to 5:34, 20 minutes of 48 (42%),
  where GW2 and ESO spend a third of theirs in the dark, Minecraft lets you
  sleep through its night and RDR2 runs its night faster; now it is about 11
  of 39. Making the night lighter was the other answer and was not taken: the
  night look is what the judge rounds tuned, and it is already film's
  day-for-night (blue moonlight, a sky floor, the lamps lit), mean luma 34 on
  the Market Square against 46 at dusk. The weather walks once an hour as
  Merc's does, so a shower lasts minutes rather than seconds. The calendar is read off the wall clock at that pace, with the part
  of the hour already gone, so a restarted server and a page alone come up at
  the same hour.
- **Mix the tuned presets; don't write a fifth.** The light at an hour is the
  two presets either side, weighted by the sun's elevation (night below -6°,
  dawn or dusk at their own 8° and 9.5°, noon from 35°), and at a preset's own
  hour the mix returns the preset object itself. So a held hour, `?time=` and
  every tool that calls `applyTime` draw exactly what they drew before.
- **A colour times an intensity mixes as light.** Dawn's hemisphere is 0.082
  of its sky colour, noon's is 32 under a black sky half (the ground
  bounce). Mixing the colour and the intensity separately puts a sky half of
  16 half way, brighter than either end. The two halves are mixed as the
  light they give, and the intensity is taken back out.
- **One directional light is the sun and the moon in turn.** Each fades over
  four degrees either side of the horizon, so the light changes over while it
  is all but out.
- **The dip at sunset was not the light changing over.** On the Market
  Square facing west (mean luma, HUD cropped out) 19:00 read 28.2 against
  33.7 for night and 46.4 for dusk, and it was first put down to the sun and
  the moon both being out. Zeroing the directional light moved every hour of
  the twilight by 0 to 7%. Taking key groups from night one at a time at
  19:00 found it: the hemisphere +3.5, the sky's floor +1.8, the exposure
  +1.2, env +0.4, and nothing else up. The dusk half of the mix is a sky lit
  by a sun 9.5 degrees up (the dusk preset whole at 19:00 reads 46.5), and
  with the sun on the horizon it gives next to nothing, while night's fill
  was in at two thirds. That fill (`NIGHT_FILL`) now mixes on a clock of its
  own, all night's by the time the sun is on the horizon, night's share
  (1 - e/e0)^1.5: 46.5, 45.0, 39.4, 38.0, 35.0, 34.0 down to 33.9 from dusk to
  night, and 33.8, 34.2, 41, 52.6, 73.3 at dawn. Eased instead of the power,
  it came in early enough to put 18:36 at 49.1, over dusk itself.
- **A rebake every two seconds is cheap.** One relight, synced by a 1-pixel
  `readPixels`, costs 0.87 ms against 0.19 for the sync alone; a composited
  frame is 8.75 ms. `relight` redraws when the sun has gone 1/60 of a mud
  hour or the deck has moved 0.02, and the shadow map with it.
- **`game.puppet` does not exist.** The flag is `game.mirror.puppet`; read
  as `game.puppet` it was undefined, and a connected page took itself for one
  playing alone. The first connected run timed out on it.
- **A stored option is not a choice.** options.js saves every value whenever
  any one changes, so nearly every returning player had `time: 'dusk'` and
  `weather: 'clear'` stored without having chosen them. The fields are now
  `clock` and `sky`, and the old two are dropped on load.
- **Checked against a server in the same process** (a scratch script with
  `startMud` and a page that logs in), with `noon` and `clear` stored on the
  page: the page's clock is the server's within 0.0003 h; the server moved to
  18:19 gives dusk, 21:30 night at an hour a minute (1.001) alongside the
  server; a second after the server's sky goes RAINING the page is
  overcast with rain at 0.17 and building, at 0.65 25 s later; CLOUDLESS
  again leaves no rain and a clear sky 25 s later. rules-check has the four
  sunlight lines, the pace by day and by night, a held clock and the
  jeweller's 9-to-17 by the mud's hour.

## 2026-11-10 — a security review, and what a hostile client could do

The repository is public and the server takes anyone. A read of `server/`,
the deploy files and whatever in `src/` handles a socket's or a link's input
found the following; the first two were reproduced before anything was
fixed, and every fix has a check that fails on 7231b89.

- **A click-action carried whatever a client made up.** mud.mjs `decode`
  turned `{o}`, `{m}`, `{p}` into server objects and passed any other object
  through. Against a throwaway server: `take` with a made-up money object
  took a new character from 0 to 1,000,000 gold; a made-up 500d500 weapon was
  taken and wielded; `take` with an object that had no `values` threw in
  save.js `writeObj` inside the tick's `setInterval`, and the process exited.
  Every op now names its argument shape (`OPS`), the verbs check where a thing
  is, and a session whose work throws is ended alone. `hostile-check.mjs`:
  49 of its 59 checks fail on 7231b89 (41 errors reach the process), all pass.
- **A link could run script on the page.** `fetchText` throws `cannot read
  <url>: HTTP 404`, the url came from `?areaDir=`, and the boot's error went
  into `innerHTML`: `/?areaDir=<img src=x onerror=...>` ran. Script on the
  origin can rewrite the remembered server address, after which the connect
  form sends a name and a password elsewhere. The error is text, `areaDir`
  is the page's own origin only, `el()` in game-ui.js takes text, and the
  page has a Content-Security-Policy. `xss.mjs`: 14 of 20 fail on 7231b89.
  With the policy alone on the old code no script ran but 11 still fail (the
  markup is still made), so the fix and the policy each hold without the
  other.
- **The policy was found by running under it.** Starting from `'self'`, each
  source was added for a measured violation: `blob:` for the texture workers
  (a worker takes its policy from its own response, and a worker's violation
  never reaches the page's listener: it shows as a failed bake), `data:` for
  the favicon and SMAA's lookup textures, `ws: wss:` for the connect form.
  Cloudflare injects nothing into the page (Rocket Loader off, no beacon in
  the HTML it serves), and the inline scripts' hashes as it serves them are
  the ones in the policy.
- **Two logins at once on one socket left two bodies**, the first with no
  session until a restart; two creates of one name overwrote a password.
- **A typed line went to other players as sent**: ESC, BEL and a newline in
  a `say` arrived whole, a spoofed line in the page's console and an escape
  sequence in a terminal.
- **Floods the reports limit did not cover**: `note post` rewrote
  notes.json whole at up to 600 posts a second (an alias of twenty at thirty
  lines a second), and `password` queued a scrypt a call. Ten notes an hour,
  a board of 2000, one password change at a time and counted by the guard.
- **Per-address limits were per IPv6 address.** Now per /64, with a count per
  name across addresses and 500 sockets in all.
- **The gateway never let go.** A refused session's connection stayed for as
  long as its client did; a connection that sent no byte had no timer at all;
  a reset after the per-minute cut was an uncaught `ECONNRESET` that ended the
  gateway; four megabytes with no newline were all kept; a client that
  ignored its window put 33.6 MB into a paused channel. It holds 8 from an
  address and 250 in all, destroys what does not hang up, and cuts a
  connection with over 256 KB unread. A 300-line script got 57 lines answered
  before (mud.mjs drops past 30 messages a second) and all 300 now, in about
  28 s. `ssh-check`: 16 of its 25 new checks fail on the old gateway.
- **The gateway, a second pass.** An exec refusal held its connection for
  the handshake's 20 s (3.0 s now). A client's DISCONNECT reason becomes
  ssh2's error message and went into the log whole: 8,079 characters, 211
  now, and 2 of 17 log lines of a hostile session carried control characters.
  A second shell or exec request on a session threw in the handler (ssh2's
  `ok()` returns undefined then), which ended the connection's input watch.
  Output for a client that stopped reading was kept without limit (1 MB
  now). Its per-address counts go by `limitKey`, checked end to end over
  `::1` from two addresses of one /64. `ssh-check`: 20 of the 94 fail on the
  first pass's code.
- **`npm ci` ran install scripts as root** on the server; with
  `--ignore-scripts` ssh2 has no native binding, every cipher falls back to
  `node:crypto`, and a real OpenSSH 9.9 played with chacha20-poly1305 and
  AES-GCM/CTR.
- **Read the escape one level up before calling a sink open.** The review
  reported the dashboard's ban list as unescaped; `tile()` escapes its third
  argument, and escaping at the call would have doubled it.

## 2026-10-27 — what a player asked for in one afternoon

One player's afternoon in the game, read back: eleven requests and faults,
built in three tracks that touched no file in common, each change shown
failing on the code before it.

- **`areas` was one column of 45 lines in a console 520 px high.** Merc's
  `do_areas` prints two names to a line, the first half down the left; 22
  lines now, whole at 1080p, three lines short at 720p.
- **Wearing over a worn object destroyed it.** Merc keeps worn gear in
  `carrying`, so `remove_obj` has nothing to put back; here equipment is a
  list of its own and the replaced object fell out of both (13 checks red:
  "0 carried, 1 worn of 2").
- **`config +autoloot` and `+autosac` were read by nothing.** The fix had
  two traps of its own: the command line's "corpse" is the nearest one, so
  `get all corpse` after a kill looted an older corpse lying closer; and a
  sacrifice in the frame of the kill sent the body `gone` before its fall
  began, so the figure faded out standing. Seen only in screenshots taken
  0.45, 0.9 and 1.5 s after the blow.
- **"Wimpy smurfs stay in the room" was a fault, not Merc's odds.** The
  doors a flee may take match Merc's rule in all 20 village rooms with a
  wimpy mobile (a one-exit home keeps it one time in three, (5/6)^6); but
  while the body ran to the next room the mobile was still a target, the
  next blow started a fight, and `moveMobs` cancelled the flight. Measured:
  15, 6 and 10 flights a minute over three seeds, never off the road;
  after, it leaves 9 to 19 s after fleeing (a smurf runs at 1.3 m/s).
- **A headless deadline counts from the event it waits for.** `wimpy.mjs`
  first gave the body 45 s from the start of the run; when the coin flips
  came 35 s in, it failed on correct code. Now 45 s from the flight.
- **The Talk tab could not be built from the console's input.** The console
  was handed text and a class, and a player's say, a tell and the HUD's
  every other line all arrived as `faint`. game-ui.js marks what is talk;
  a mobile's event keeps its `slot` key even as null, so the test is
  `=== undefined`. Your own tell and channel line come back as command
  replies, so they need the mark at the source (`send(text, { talk: true })`).
- **A key that looks free may be the skill bar's.** The command line's pin
  took `L`, which `rules/skills.js` hands to the sixth skill on the bar (a
  thief's pick), and the bar is read first; it is `U` now, one of the two
  letters (`U`, `Y`) nothing else had taken.
- **One click was a fight.** A click while the mouse is held swung at
  whatever you faced; it now asks first for a mobile not fighting you.
  `diku.look` frames through your own eyes, so a check "over the shoulder"
  has to set the view again after it -- the first run of the click check
  was first person twice and said so only in its screenshots.
- **Aliases are expanded where the commands run**, so they work in a page,
  on a server and over ssh alike, and the server logs the commands they
  stand for. A direction inside one does not move you on a server: the
  page and the ssh walker walk bare directions before the server sees them.

## 2026-10-23 — render checks: two faults the frozen diff found

- **The cave's noon-vs-night difference was SMAA, not a leaking material.**
  `ScaledGTAO` and the rest were innocent: with SMAA off, #5011 and the sewer
  (#7001) differ by one level of rounding between the hours (max 1, no pixel
  over 2). SMAA's edge test is an absolute luma step of 0.1 in the linear HDR
  buffer, *before* the hour's exposure, and a buried surface is lit `REF /
  exposure` so that the exposure cancels: the same wall is 3.8x brighter in
  the buffer at noon (0.165) than at night (0.62) and different edges got
  smoothed -- bone and stalactite outlines in the cave, mortar lines in the
  sewer. Cave 23,778 px differing (max 40) -> 16,865 (max 3, one px over 2);
  sewer 83,579 (max 105) -> 21,735 (166 px over 2, sparse flips where an edge
  sits on the threshold). `smaaThreshold` in render.js scales the test by
  `0.62 / exposure` underground, so night is byte-identical to before and
  outdoors is untouched. Breaking three buried materials on purpose moves
  907,102 px, so the probe sees a real leak.
- **A pixel diff between two builds needs the grass still and the GTAO noise
  fixed.** `GrassField.update` runs on every render (it is an LOD) and
  rewrites `uGrassTime` from `performance.now()`, so zeroing the uniform does
  nothing: set `grass.still = true` on the LOD named `grass`. And the AO
  denoise noise is a `SimplexNoise` shuffled with `Math.random` at pipeline
  creation, so its place in the stream depended on how many uuids had been
  drawn before it: a tree that only added one unused recipe differed from
  its parent by 268,922 px (mean 0.38) at #3014 and 510,859 (mean 0.66) at
  #3001, all in the shade, none with the AO pass off. `_generateNoise` runs
  on a fixed stream now: the same two frames differ by 0 px.

## 2026-10-23 — wave 20, the rest: Mahn-Tor, ground that rolls, bosses

### Mahn-Tor, a frozen city

- **Say what is wintry once.** About sixty lines of mahntor.are speak of
  snow, ice and cold. shells.js `isFrozen` takes the area and the words
  together: 19 rooms, all of Mahn-Tor's city and wastes, none of the other
  44 areas. build.js, snow.js and the frost climate in zones.js all ask it.
  The climate restores every value exactly on leaving the zone, and Midgaard
  rendered to the pixel as before.
- **A wall is not a drift.** First pass, the walls wore snow like the
  ground, and at noon 50% of the frame at #2363 was snow-white. The mud
  says the buildings are made from the rock of the mountain, so rime is a
  trace on a vertical face, the bank at a wall's foot 0.6 m (it was 1.9), and
  snow settles on tops, ledges and roofs. Noon in the frost climate takes
  sun 0.55 and exposure 0.72, with the bounce turned towards neutral white (a
  blue one made every lit wall blue-white): 50% fell to 17%.
- **Ice on a model is an override.** `assets.js` finds a baked surface of the
  tag's own name before any alias, so the gates and icicles wore the opaque
  rink ice. `TAG_OVERRIDES` makes `ice` take the translucent ice block.
- **White at noon was the next fault, and a sampled map fixed it.** Snow on
  the cliff and the plateau lay as a 5 m lattice and read as polka dots; the
  ground was over 200 in 12.4% of a noon frame from the air. The cliff
  is dark rock with snow where it settles (steep slopes above 33 degrees shed
  it), and the patches come from world-space maps of 83 and 138 m, not from
  the tile. From the air that share is 0.2%. A new recipe in textures.js
  invalidates every bake and shifted a Midgaard frame faintly (mean 1.3,
  max 119, 769 pixels over 8: accepted, but known).
- **A tile relief on a snow roof is a chequerboard.** Low sun on `snowroof`
  at normalScale 1.1 drew a black-and-white checker. It is 0.05 now, with
  detail 0.
- **The cliff.** Stacked filler boxes under the city were replaced by
  masses of bedded, fractured rock (`tools/blender/mahntor_cliff.py`, six
  .glb files) set into the slope by `buildHills`, with a brow roofing the
  ledge and scree at the foot; walkability, colliders and the climb are
  untouched. Cost, from the north, 818k to 1.185M triangles and the render
  time 4.7 to 8.0 ms (from the city: 675k to 712k, 4.4 to 5.7 ms). Walkable over the zone
  equals the base.
- **A post must be clear of what is tall.** The minotaur stood through the
  gate: a mobile's post is on a ring 2.1 to 3.6 m round the room's centre,
  and the gatehouse's wall and towers lay on it. A post within 1.2 m of a
  collider that is as tall as a person is turned round the room, 0.3 rad at
  a time, to the first clear angle (home zone 18 posts to 4, Mahn-Tor 2 to
  0). A guard at a grand gate stands with the gate behind him.
- **Night fog was the hour's own, times 1.3.** From the air at night the far
  city, keep and cliff vanished into a flat grey-blue wall (106,115,132)
  where the moonlit snow is under 60. Frost haze 1.3 to 0.65 and the fog's
  mix towards the cold colour 0.25 to 0.08 put the shapes back.
- **The relief wave's kerbs served every town.** `buildHouseRow` is shared;
  the rebased tree differed from main in 399,760 pixels of a Mahn-Tor street
  (ident.mjs with Math.random, time uniforms and torch flicker frozen;
  control 0). Rows ask `footedHere(cell)` now, true for Midgaard's rooms,
  and the same street is identical to main's, 0 pixels.

### A boss has presence (src/presence.js)

- **Facing you is not a threat.** The first rule raised presence for any
  boss-class mobile that turned to look at you. `BOSS_GAP` is 6 levels, so to
  a level-1 player every cityguard is a boss, and Main Street would have
  gone cold and dark. A boss counts when it is fighting you or your group, or
  is aggressive and `canSee`s you (an unwoken mobile's prototype affects
  stand in). `presence.mjs` holds it: (a) a level-1 player in Midgaard with
  every boss turned to face them keeps presence at exactly 0 (5 rooms); (b)
  Mahn-Tor's aggressive gate guard raises it to 0.68; (c) a non-aggressive
  level-15 minotaur facing a level-1 player does not.
- **Slew-limited, not smoothed.** The value climbs at 1/1.5 per second and
  falls at 1/3, so it reaches exactly 0 in finite time and at 0 the grade,
  fog and lens are the unmoved frame (0 pixels at #3014 and #2363). Full
  weight within 15 m, none past 22, chest height through `sightBlocked`.
  At 1 the lens closes 4 degrees and the arm drops 0.3 m; the grade is in
  the output pass, an S-curve that keeps warm light warm and darkens sky
  and corners, with a minimum of 9 to 10 at night and in the cave, so the grade never
  makes RGB 0 (the first grade was flat and grey). One drum hit falls when the mood turns, at most every 20 s.
- **A dracolich in its heap is not yet a presence.** It counts from the moment
  its skull lifts, 2.4 s into the rise (`SKULL_LIFT`), which is also when its
  piece starts.

### Boss music, nine families

- **A boss fights to its own piece.** `bossFamilyOf` (soundmap.js) reads a
  boss by vnum, then by vnum block, then by an ordered word list, and the
  first match wins: "dracolich" is undead, "minotaur mage master" a minotaur.
  `fightPieceFor` returns `boss:<family>`. `tools/audio/boss-music-check.mjs`
  holds 122 surveyed endbosses in 43 areas to a family and to a clip that
  exists (beast 23, dragon 17, titan 17, sorcerer 15, endboss 14, undead 10,
  giant 10, elemental 9, demon 7); `--break` points one family at a missing
  clip and must fail.
- **The piece follows presence before the first blow**, and `audio.js`
  keeps the family it chose, because `presence.cause` empties a few seconds
  before the threat does and the piece must not change meanwhile.
- **Looping.** Nine pieces of 93 to 116 s at -23 LUFS. The loop points were
  searched over the raw 120 s take for the best match of head and tail (rhythm,
  eight-band spectrum, level), `post.cutHead` and `cutTail` in generate.mjs.
  The 100 s generations were discarded for their loops. 27,225 credits for 19
  generations. The first nine had a choir; seven were redone at battle
  tempo, bass drums and a gong in a ritual pulse, and the undead and sorcerer
  pieces were kept as they were.

### A sentinel steps out

- **A caster 9 m from a sentinel could not be touched, or touch.** Every
  Mahn-Tor minotaur is ACT_SENTINEL. game.js gave a fighting sentinel a
  `face` order only, with `MELEE` at 3.2 m and `BREAK` at 14 m, so anyone
  between them cast for ever. It steps out now as far as `SENTRY`
  (`BREAK - MELEE`, 10.8 m) from its post and never out of its room, and at
  either limit with the foe still out of reach it breaks the fight off (else
  the foe is safe at the rim, still inside BREAK) and walks home, turned
  the way it was reset. `tools/sentinel-check.mjs`, 8 checks, 3 failing
  before: a guard closes from 9 m and lands a blow at 2.9 s; a caster kiting
  at range gets 7 casts and 6 break-offs, takes 0 damage, and pulls the
  guard to 10.3 m. A keeper stays at his counter. Open: a caster at about
  13.5 m, casting only while it walks home, can still kite it.

### Ground that rolls

- **A floor's height has one reader.** A platform may carry `slope` (a plane)
  or `field` (relief.js's function of x, z over a floor `rest`), and `topAt`
  in surface.js is the only thing that reads it: player.js `groundAt`,
  view.js `blocked`, nav.js, the build-time tagging and the tools. The
  server's `mounds()` and `liftAt` take the same terraces and inclines by
  the same rule. `ramps.mjs` holds each ramp to the picture over it (ray down,
  2 cm), the player, the mobiles' grid, the server and a grade; with a float,
  a steep and a server fault it fails. Walkable and thirdperson had read
  the platform, not the picture, so neither could have told.
- **Midgaard's relief.** Houses stand on a rounded plinth, a worn step and a
  gutter stone under 0.32 m, as height-field geometry, so no collider. The
  river banks are earth, cosine profile, 45 degrees on average and 57 at
  steepest ("too steep to climb" in the mud's words), turf above, stone in
  tongues from two noises. The Temple Square is a tier up: `TERRACE_LIFT` 0.9
  m, three ramps of 3.96 degrees, one plane to a cell. 1.0 m would leave the
  marble steps one riser of 0.2 m. A cambered street was not done (a crown
  must meet each neighbouring floor at a cell edge), nor worn hollows in the
  cobble recipe (any edit to textures.js invalidates all 389 bakes).
- **The Shire is a bowl of hills.** relief.js is pure and shared: build.js lifts
  everything in the Shire's box by `at(x, z)` (a vertical shear, so walls stay
  upright), and the server reads the same heights. Roads climb at most 7
  degrees, lanes 9; a pad under every walled room is level over its footprint
  and a few metres before each door; a smial is cut into its hillside with
  the hill let rise behind it; another area's ground is not moved. The first
  version barely rose (1.5 to 4 m) and read as a village on a plain; the bowl
  closes round it at 15 to 30 m. The Dump's heaps are lumps a body climbs only
  where they are under 40 degrees (`MAX_SLOPE`). `?hills=off` shows the flat
  ground. Blades of grass had grown on the buried flat ground under the
  hills, so the village was in tall reeds (build.js `keepOff`).
- **A feature the page always draws costs the server its boot.** Booting the server
  went from about 2 s to 18.2 s on the production host once the hills were
  worked out there, and deploy.sh's checks fell in the gap (nginx answers 502
  until the server listens). The hills are linear in `quiet`, which the fit
  changes up to fourteen times, so the terms that do not depend on it (hill
  field, pad pulls) are worked out once; the server takes `z.relief` and
  `z.lumps` lazily and touches them in a `setImmediate` after it listens;
  and deploy.sh polls `:4000/ws` up to 60 s before checking anything. Boot
  is 1.7 s (18.2 s before), "server luistert na 4.2 s" in the deploy log.
  Heights against the version before: 18 of 31,494 sample points differ, by
  0.1 mm (float order).
- **Walking it.** `slopewalk.mjs` walks the real player at 60 Hz with every
  collider taken away over seeded points on the Shire, the Dump and the ramps
  (320, 320 and 12 walks): 0 walks refused under 30 degrees, 0 airborne
  frames, the feet within 2.6 cm of the mesh at worst on the Shire and 3.2 cm
  on the Dump, the sole within 4.6 cm. Each of four faults (`sunk`, `float`,
  `wall`, `lag`) makes it fail.
- **The neighbour's rock stops a body.** Moria's gate vista had no colliders,
  and a body could walk into it. The vista returns its bodies' colliders in
  the zone's frame (`Player.addColliders`); 10 vistas, 312 boxes in the home
  zone. The report that led there (walking through walls from #1116 north)
  was not reproduced (the colliders were the same at two commits, 2,584 walks
  clean); noclip, `N`, which is "north" in a MUD, was the likelier explanation,
  never confirmed with the reporter. A NOCLIP marker stays at
  the top of the screen now, and the server's judge overrules noclip.

### Battle cries

- **A cast in a fight is not an incantation.** The six casters' voices read a
  spell slowly and evenly (`say`). magic.js records `fighting` on the cast
  event, and voices.js plays the same words exclaimed (`cry`: stability 0.4,
  style 0.65 to 0.8, speed 1.0 to 1.05) when the caster was fighting and the
  spell has a cry (`CRY_SPELLS`: 31; the monster and witch voices cry every
  spell they have). A mobile falls back to its own instance's `fighting`.
  324 clips, the real name and the cipher (`nx`, `cx`), about 1,770 credits;
  `voice-check.mjs --break-rule` proves the section can fail.

### Players in sight of each other (server)

- **Other players' casts were invisible, and a hit on someone else was a hit on
  you.** On a server only the caster was sent the cast, so a watcher saw
  nothing. `SEEN_SPELLS` (cast, spell, spell-fizzle) now go to everyone in the
  caster's room or within 40 m, with the words blanked; room lines carry
  `dam` and `maxHp` so the flinch and the thud are sized; the roster carries
  `affectedBy` so a ward is drawn round the body. Then the second fault:
  a hit named its victim by `to: null, player: true` meaning "you", which was
  true only for the one it was for. A hit carries `toCh` and each reader's
  encoder resolves it, and a victim the page does not know is not drawn.
  `mp-onlook.mjs` has Anna cast at a mobile, at Bob (PvP) and be breathed on,
  with Cleo's page watching: no event may carry `fromPlayer` or `toPlayer`,
  no hit may land on "you" or on nobody, and none of the you-only effects
  (shake, the hurt wash, the on-the-player sound) may fire. +0.4 kB per cast.
- **Their facing is where their camera looks.** In a fight that is anywhere.
  A remote body turns to its foe for as long as it fights or swings, within
  14 m (`FACE_REACH`), unless it is running (3.5 m/s); a cast faces its
  target for the wind-up plus 0.8 s. Swings, kicks and flinches start on the
  blow's own `delay`, as the view's do. Against the foe it faces by 0 degrees,
  and 162 degrees without the fix.

### Server doors

- **ws allowed 100 MiB a message, any number of sockets, and a JSON.parse of
  each on the game's thread; a password cost 50 ms of scrypt a try.** Now a
  message is 64 KiB at most (the largest a page sends is 73 bytes), an address
  has 4 sockets (a household behind one IPv4), a socket 30 messages a second
  with a burst of 60 (a sprint sends 14, fast typing 24), and five wrong
  passwords for a name from an address in ten minutes pause that pair for a
  minute, doubling to thirty, without running scrypt. A ping heartbeat frees
  half-open sockets and an 'error' listener keeps an oversized message from
  taking the server down.
- **The cap can be raised by the operator.** `LIMITS.siteSockets` is a list of
  `{ site, n }`, first match wins, `site` an address or a prefix. `capFor(host)`
  answers, and every address under a listed prefix shares one count (privacy
  addresses rotate the low 64 bits). `server/main.mjs` reads it from
  `DIKU_SITE_SOCKETS`, `<prefix>/<len>=<n>` separated by commas, which the
  unit file takes from an `EnvironmentFile` on the server and which is not in
  the repository; a bad entry throws and names itself, and the start-up line
  says how many are set. `tools/site-sockets-check.mjs`: the address
  forms (IPv4, IPv6, IPv4-mapped), the malformed ones, and a real mud that
  refuses the fifth socket from a listed /64.

### The dracolich

- **A boss that is a pile of bones until someone fights it.** A weathered
  undead dragon (17.2k triangles, budget 18,000) with a `heap` clip and a
  four-second `rise` clip; `RISES` ({5010}) and `RISE_SECONDS` in game.js.
  Until it is up it cannot swing or breathe, the boss piece waits for the skull
  to lift (2.4 s), and mist and green fire kindle. The clock starts on the
  frame the fight does, and `rising()` is the game's answer, for the rules
  and the page alike.
- **Whoever wakes it strikes second.** The group attacked first, which a player
  called unfair. Nobody's melee lands on the heap (`ctx.rising`, in
  `damage`; kick and backstab say "has not risen yet"), and on the frame the
  rise ends it makes its first round at once (`mobRound`, split out of the
  pulse), instead of waiting for the next one. `tools/rise-check.mjs` over
  three seeds: rise ends at 4.00 s, its first blow at 4.00 s, the warrior's
  at 8.9, 17.9 and 5.9 s.
- **A dragon's roar is a living thing's.** In a fight the dracolich was silent,
  its death a man's `death_human`, its breath a living dragon's `cr_dragon`
  and its fall a man in mail. It has seven clips of its own (whispers, jaw
  snaps, hollow calls, cracking bones, a breath through the ribs, a collapse
  into a heap; 792 credits), `fall: false`, and plain skeletons take the
  bone sounds. It no longer whispers its idle sound while fighting. Not
  fixed: every fireball, flamestrike, gas breath and burning hands plays
  `spell_roar`, which is `cr_dragon` (soundmap.js:100).
- **It walked on the spot for 70% of a fight.** An inspection with a sheet:
  after the rise it was stuck 2.3 m from its foe, `think()`'s chase never
  arrived, it stood upright like a horse, its bite moved the head 0.44 m, and
  it lagged a circling foe by 1.78 rad. The rules were faithful; the
  presentation was not. `separate()` keeps `0.42 + r + h/2` from the player
  (2.3 m for the dracolich) while the chase stopped at 2.15, so it pushed
  against that room all fight. The stop is now at least that plus 0.12. It
  is every long body's: a second long-bodied mobile in the same
  measurement (the run called it `brass`) walked 53% of its fight and walks 4%.
  Then a fight stance of its own (`beasts.py dracolich_menace`: low chest,
  forelegs wide, neck in an S, wings half raised, tail lashing), `attack`
  with a wind-up and a lunge, `attack2` a foreclaw (`hitFrame.attack2`,
  swung 40% of the time), a `roar` when it takes up a new foe (a fight resumed
  after 4 s counts as a new one; it waits for a gap the clip fits in before the
  next blow, up to 3 s, so it can never push a blow off its frame), turning
  at 0.5 rather than 1.4 of its height while fighting (a six-metre body at the
  sitting rate was 1.8 rad off), and a call every 2 to 4 s (`fightEvery`). Walking
  70% to 5%, head travel 0.44 to 2.21 m, circling-foe error 1.78 to 0.31 rad,
  attacks per 10 s 5.3 to 6.3, voice per 10 s 2.1 to 3.7. Scale stays 0.8:
  at 1.0 its fight pose overruns `GREAT_ARENA` by 0.4 m and the lair would
  have to move.
- **The dragon is byte-identical.** The new clips are made only for a gait with
  `menace`, as `rise` is, so the plain dragons' glb files did not change.
  `beast_dracolich.glb` alone did, every old clip at 0 difference but
  `attack`, which it replaces. `glb-clips.mjs` names other models with
  `MODELS=beast_dracolich`.

### The great cavern, #5011

- **"The walls and ceiling seem miles away."** The dracolich's room was a
  ten-metre box. shells.js `greatCavern` gives it 32.5 by 24.5 m of broken
  rock under a dome, a roof that comes low where #5010 lies over the centre,
  pillars, a stair railed to its open foot, and bones of earlier
  adventurers strewn thick round the lair and sparse by the way in. game.js,
  nav and `server/world.mjs` count a body in the room by these walls, not by
  the box's. `build.js` checks that nothing is built at that level for six
  cells west and north, and throws if a neighbour appears.
- **Green belongs to the dracolich.** Round one lit the cavern evenly green.
  The green is a pool within about 8 m of the heap now, the rest is grey-brown
  rock lit cold, with pale lights at y + 3.2 along the way from the stair to
  the heap. Eight of them at intensity 5 left the walls and corners black and a
  player there a silhouette; twelve at 9 and then 12, and two more at 14 and
  then 16 in the south-west corner (walls close, the pool's lights far), did
  not. The pool's rim light went from 20 at y + 2.4 to 16 at y + 3.6, held
  below the level where the bloom would tell noon from night in a cave.
  Thirdperson over the cavern: 720 poses, 0 inside, 0 black.

### The stagger

- **A blow that reads.** `staggers(strength, striker, victim)`: a quarter of
  the victim's hit points, or a striker half as tall again (a minotaur over a
  person), throws the torso back and twists it, flings the arms out, drops the
  hips and plants the rear foot a step back (no slip while it bears weight)
  for 0.96 s (`rig.py anim_stagger`) on all four person rigs, played by
  mobiles, your body and others'. Every old clip at 0 difference and the
  meshes equal. The clip gets `GESTURE_WEIGHT`, like a cast: at weight 1 it
  is half an idle.
- **A one-shot restarted by the next blow is a fault of its own.** Two blows
  in a round land 0.62 s apart and a stagger lasts 0.96 s. The restart pulled
  the body up into its guard for a frame and threw it back: Mahn-Tor's clip
  went from 0.30 s back to 0.10 s into the clip, and your own head jumped 35
  cm. A body still in the first 60% of its stagger carries the next blow in
  the reel (motion.js `react`, actors.js `perform`); `reel.mjs` has a control.
- **Asked too early, it throws.** The view's figure is null before it is made
  and after it is disposed, and a blow landing then asked it whether it could
  stagger.

### Smaller

- **Rest sits on the ground, sleep lies on it.** Both played `sit`, written for
  a bench 0.46 m high, so a resting player sat on nothing and a sleeper sat
  upright. `rest_ground` and `sleep` (6 s each) have the pelvis within 2 cm
  of the floor and the lowest point 0.1 to 0.4 cm off it, with head and trunk
  clearances positive on all four rigs; the camera eases down 0.85 m for
  rest and 1.25 m for sleep, and the weapon is laid beside the body.
- **A spell or a blow turns the body to whom it is aimed at.** It held the camera's
  yaw, so a fireball at a target behind the caster left the hand backwards:
  3.12 rad off, 0 after, with a pinned camera too.
- **Cloth is dyed.** Royal blue, jade and turquoise are synthetic. A
  player's palette is woad blues, madder and kermes reds, weld yellow, lichen
  plum, forest and olive green, walnut and undyed linen, with gold or silver
  thread; clerics keep crimson, woad and forest green. `mobile-looks.mjs` was
  byte-identical.
- **Sanctuary and bless seen from outside** are lit from a lamp 1.5 m above
  the head, not at the chest, which whited the frame out; indoors the mantle
  eases to the same thin rim.
- **A minotaur's head was near black** lit from behind by a fire: skin gets
  an albedo floor of 0.07 (`TINT_FLOOR.skin`, dress.js).
- **A wall torch's flame floated 0.3 m off its sconce**; a window surround
  inside a walled room was lit as the street. Both follow the room now.
- **A rich room reads from its words:** "a huge bed, piles of furs, rich
  furnishings, candles everywhere" gets a four-post bed in furs, hides, a bull
  banner, chests and candelabra (Mahn-Tor's master bedroom, #2396).

### Open at the end of the round

- Settled after this entry: `mp-two` timed out at line 59 because the
  connect form hides its own opener and a new character starts in the Mud
  School, not the temple (the test clicks `#connect-back` and stands them in
  their start room); the underground noon-vs-night difference and Midgaard's
  faint shift are the render-checks entry above. `walkable.mjs --shut` after
  another walkable did not crash again in four orders and 25 launch cycles;
  it was seen with 89 Chrome processes running, so keep the whole crash
  output if it comes back.
- The Ice Worm wastes (#2351 to 2359) are level -1 and have a black sky and a
  stepped edge from above; the proposal, an open lower valley like the sunk
  river, has not been answered.

## 2026-10-20 — the first minutes: Mud School, as Merc starts you

- **Play the first minute as a beginner, headless, before judging
  onboarding.** A new character stood in #3001, 3.5 m from a level-50
  executioner labelled "HOLDS THE WAY UP" with "click — attack" under him,
  and one click killed it. The label was the gate rule from before every
  area was loaded (game.js `gates`): the strongest mobile beside an exit
  into another zone holds it, and nothing beside the temple stair is
  stronger. In the mud the executioner is there for killers and thieves
  (spec_executioner) and holds no way. Nanny puts a level-0 character in
  #3700 in the school's banner, vest, shield and class weapon (comm.c
  CON_READ_MOTD); both page and server do that now (`schoolKit`), and the
  stair to the school has no warden.
- **Mud School's lessons are in its signs.** Over all 45 areas the prose
  and extra descriptions quote a command to type 60 times; 47 of them are
  the school's. hud.js `keyFor` puts the key beside each ('EQUIPMENT' [I], go
  'WEST' [←], 'SCORE' [Enter]); a quote that is no command ('zeus street',
  'I'm …') gets none. Folded, the prose keeps the sentences that say what to
  do: the temple's "(type 'up' to go to MUD SCHOOL.)" is its last sentence,
  and it used to fold away at 30 s.
- **Three school rooms were streets.** "A Room in Mud School", "Furey's
  Training Room" and "Hatchet's Guild Room" are CITY without INDOORS, so
  they were built open to the sky with half-timbered fronts, and clutter.js
  hangs a sign only indoors: the school's first sign ("If you are a new
  character, you should go 'WEST'") was missing. A CITY room named a room
  is roofed now (shells.js `NAMED_ROOM`): of the 1,113 open-air rooms it
  takes exactly those three. walkable.mjs over the school: 217,328 steps,
  none refused, doors open or shut.
- **The server counts your room in its frame, not on your report.** A
  typed direction ends in do_look "auto" now. On a server the page sent
  `look` right behind the position report that had it in the new room, and
  the server answered with the room it had left: `position()` stores the
  report, and `playerFrame` counts the room on the next tick. The page waits
  for the room in the server's own `self` instead.
- **A mobile is made the first time someone sees it.** server-check's
  "a warden slain opens the gate" found its warden only because the
  executioner stood in the temple with the players; with no warden there
  the check stands a player beside one first.

## 2026-10-15 — wave 20: third person, and players who look like heroes

### A wash is a lamp before it is a shader

- **Seen from outside, heal turned the cleric white from the shoulders
  down.** The aura shell was the suspect. It is rim-only (`pow(rim, 3.2)`),
  and switching the effects off one at a time (a probe flag in `auraPulse`,
  `takeLight` and `motes`) settled it in one run. The cause was the
  windup's point light at the hand, which over the shoulder is a hand's
  breadth off the robe. At 0.15 m, inverse square makes even 4.5 of
  intensity about 200 on the cloth. Lifted 0.8 m it is about 12. Heal's
  landing lamp had stood at the chest, lighting the robe from inside, and
  now stands 1.3 m over it. A light that is right from the eye is wrong
  from behind.

### Players, not people (people.js `youngPlayer`)

- **The odds that make a crowd make an old player.** `ELDER` gives a mage
  0.5 and a priest 0.35. A player is a fake proto through the same
  `personOf`, so half of all mages came out grey-bearded under a pointed
  hat, and `hair_fringe` (a tonsure) read as bald. Players now take a path
  of their own after the trade is read: young or hero face, no `HAIR_OLD`,
  short beards at most.
- **The guard for "mobiles unchanged" is a byte compare.**
  `tools/mobile-looks.mjs` runs `personOf` over all 768 mobile protos
  at three instances, 2304 calls. It held identical across all four
  changes that touched people.js.
- **A lineup of eight names is not a distribution.** With ivory taken out
  of the cleric robes, all eight test names came out crimson or wine. Over
  30 names the same `strHash` spreads 7/8/7/8. Ivory itself read as a
  bathrobe, or with a hood as a nun, in every lineup.

### Shaping a body at load

- **Bone scale is the only tool.** The exporter bakes a translation track
  on every bone (32 channels a clip), so a bone moved at load is put back
  by the first frame. `clipsOf` strips the `.scale` tracks, so scale
  survives. The athletic build scales the clavicles 1.15 with the upper
  arm at the inverse, taking the shoulder span from 0.346 to 0.417 m, and
  the chest 1.04 with the neck at the inverse.
- **An additive layer on a bone no clip keys accumulates.** The posture
  layer multiplies onto bones after the mixer. On the staff arm, which the
  carry pose holds unkeyed, the turn added up every frame until the staff
  stood horizontal. `turnBy` puts back its own last output before adding
  again. Keyed bones (spine, chest) are reset by the mixer, which is why
  the locomotion lean can simply multiply.
- **The hero light is one uniform, not a define.** `dikuHero` (0 for
  mobiles, 1 for players) adds a sky-tinted rim and a daytime camera-side
  fill. Programs went 601 to 602 on building a player figure, as on the
  base. Figure luma by day: front 16.9 to 22.9, back 35.6 to 48.8; night
  +1 to +2, sewer 0.

### Cadence, not slip

- **The default pace is a run, the sprint a sprint.** player.js WALK is
  4.8 m/s and SPRINT 9.5. The only run clip has a natural speed of 3.6 m/s,
  so it played at 1.33x and 2.6x. The feet did not skate: the old code
  scaled the playback to the ground. The cadence was wrong instead, 7.3
  steps a second at a sprint. `jog` (3.2 m a cycle, 3 steps/s) and
  `sprint` (4.1 m, 4.4 steps/s) put both near 1x.
- **Facing held, the legs went the wrong way.** While aiming, the body
  faced the camera and played the forward run while moving sideways. Page
  slip was 139% of ground speed for a strafe and 196% backwards. With
  `strafe_l/r` and `back`, blended by direction, it is 18% and 9%.
- **A gait keyed with both arms pumping swings the weapon.** A sprint with
  a sword put the blade over the head every stride. `carriedClip`'s list
  of clips that take the carry pose on the holding arm has to grow with
  every new gait.
- **A player's one-shot is half itself.** The idle under a clip stays at
  weight 1, and three averages by weight. A cast's lunge read halved until
  the gestures played at 5, five parts in six.

### Merging Blender branches

- **Three agents changed rig.py at once, and the .glb do not merge.** The
  sources merge as text; the CLIPS tuple and `make_all` conflict by hand.
  The models were regenerated once from the merged sources, then held two
  ways:
  - every clip of the pre-merge build at 0 difference;
  - every branch's new clips (and new meshes, compared by name) at 0
    difference against that branch's own build.
  The build is deterministic, so both held exactly, every time.
  `tools/glb-clips.mjs <refDir> <newDir> [clips]` and
  `tools/glb-meshes.mjs <ref.glb> <new.glb> [regex]` do the comparing (save
  the old files with `git show HEAD:assets/x.glb` before regenerating).
- **What it costs.** person_male.glb went from 8.5 to 12.2 MB and
  person_female from 5.9 to 10.1: four hero outfits, two faces, six
  hairstyles and 14 clips, with LODs.

### The camera over the shoulder

- **30 of 2208 poses had the camera inside something**, by
  `tools/judge/headless/thirdperson.mjs` over ten places. 19 were at the
  market fountain and 4 at the Boar's bar. Three causes:
  - easing the camera as a vector swung it along the chord between two
    safe places, through the altar steps and the fountain;
  - walls stand in front of their colliders (the Boar's bar wall by 0.38 m,
    the sewer's bars by 0.4);
  - a camera over a low obstacle looked through its edge.
  After the fixes it is 0. The price: arms under 1.2 m went from 71 to 139
  (the camera now comes in where it used to look through the fountain), and
  turning by the fountain the arm can drop 2 m in one frame.
- **Easing the vector also made every mouse turn lag.** Only the length is
  eased now; the direction is the one just checked.

### What an art review found, and what it did not

- **A buckle hung like a belt lands on the shin's twin.** `hang()` on a
  belt gave its buckle box 100% `skirt2`. That holds in every archetype
  since the first outfits: the peasant, the watch, the rogue. It only
  showed once a player sprinted, when the heel's kick swung the gilt plate
  round the knee and out behind the hips. It was found by reading the
  weights per material and height band (`tools/glb-weights.mjs`), after a
  side strip showed something flat at the hip. The hero outfits are fixed;
  the townsfolk's buckles still hang that way.
- **"Idle is dead" was aliasing.** Six frames over 5 s of a 2 s loop,
  sampled once a second, show one pose. Sampling a bone's travel over time
  settles it: the old idle moved a hand 1.5 cm, so it was alive but slight.
  `idle_hero` moves it 8 to 15 cm.
- **A headless strip misses what is short.** At 70 to 120 ms a screenshot,
  a fireball's flash and colour spray's cone fall between frames; the
  review called them invisible.

### Testing a figure from outside

- **In a pinned side shot W runs at the camera.** player.js moves along the
  camera's facing, and pinned that is the side camera's. Moving
  `player.position` in a rAF loop at a set speed is what makes a side
  strip.
- **A pinned camera also keeps the body's facing.** A backstab shot pinned
  never turned to its victim and showed nothing of the lunge.

## 2026-10-14 — wave 19

### Midgaard's two tangles laid again (layout.js `UNTANGLE`)

- **Why two heights could not part them.** In both tangles an arm of a cell
  (-3,5 west at Poor Alley, -1,17 south at the Concourse) carried three
  streets the mud keeps apart. A split lane has two halves and a crossing
  two heights, and roofing one street down another's lane was ruled out in
  wave 18, so no assignment exists; a third height would not help either.
  "Arms with three such streets" predicted both tangles but is not the whole
  story: with Poor Alley moved off its arm, 7 cells were still unsolved.
- **The search.** Each street of an unsolved cluster laid again by
  `routePath` (same walls or free ones; shared cells priced 3 or 8, or a
  cell blocked), singly and in pairs, scored by what `crossingPlan` then left
  unsolved (2.7 s an evaluation; `w19/untangle*.mjs`). The first answer
  (3132-3139 into Penny Lane from the north) moved a door: exit-check went
  52 -> 53 wrong walls, over its ceiling. Searched again with the walls
  held, three streets: Emerald Avenue #3132-#3117 round the east of the
  Concourse's corner (5 -> 7 cells), Poor Alley round the south of the
  Armoury, West Gate to Wall Road round the west of Poor Alley. Unsolved
  19 -> 0, wrong walls unchanged, planar shortcuts 410 -> 413 (ceiling
  raised with the user's OK: every new one is a built crossing).
- **The table holds paths, not a rule.** Asked to prefer a cell, the router
  took the old route at equal cost; an `avoid` list of streets blocked the
  one cell the right route crosses. So `UNTANGLE` lists the steps, and keeps
  them only where they are a street out of the same walls.

### The desert's crossings (build.js, third pass)

- The 3 x 3 desert is a torus (its exits wrap round); C3 x C3 is not planar,
  so some streets must cross. With two heights the solver parts all 20 of
  its cells.
- **Out in the open nothing builds a crossing's corners** (`buildLanes`
  houses only a town's), and a body walked round the corner from one street
  onto the other. The cell is now solid to the deck's height but where a
  street runs: in the desert a block of the massif in sandstone, in the
  country the same crags in grey, masonry where a town street passes.
- **Looks.** Plain `cliff` boxes read as a wooden blockout: triplanar
  sandstone's beds on every tread top are boards. Treads are rock under a
  skin of sand; decks are paved in sand; the split lane's rail is a rib of
  the rock. A 1 cm gap between a deck slab and its parapets showed from the
  side as a black line along every deck, the town's too (`SEAM`).

### Fences that close (build.js `fencePlan`, `regionsOf`)

- A gap is sealed where it leads on to nothing but its own way: a crossing,
  an arch/gate/shaft, a corridor between two walled rooms, a walled room.
- A cell two regions' streets share is not a leak when every two streets in
  it are of rooms the mud joins both ways round (the desert's guards).
- A fourth crossing pass, in every zone, for cells where streets of two
  regions meet and one is fenced; later passes keep the heights earlier
  ones built (`planned`), instead of skipping any cluster a carried street
  takes part in.
- Fences in every zone now (the user's go).
- **In a walled room's cell the building is the line.** Out of town a
  walled room stands free on the grass, and a fence edge in its cell stood
  0.2 m off its face (walls at 5 m, outer skin to 5.7, the run at 5.9-6.4),
  2.24 m of pale stonewall over the windows: catacomb's houses, school's,
  wyvern's tower rooms (205 of the 958 edges outside home stood in such
  cells). In Midgaard it never showed, because the house rows fill the
  strip. Now such an edge builds no run, only a wing from inside the
  building's outer skin to the cell's edge, at an end where the region's
  ground goes on round the corner, in the building's own masonry. A hollow
  tree is round and keeps its run. The oblique sheets showed pale bands
  along the houses; what they were took the same view on main, then a shot
  from outside at eye level.

### The graveyard (layout.js `BY_EXIT`)

- Park and graveyard both grew south from the Concourse and came out
  interleaved. Laid whole (`LAID_WHOLE`) the graveyard moved all of
  Midgaard: 40 unsolved cells. So rooms were moved into the cell their own
  exit names (beside a neighbour they have an exit to), searched one at a
  time, the zone laid again and its crossings and fences planned for each
  (4 to 8 minutes an evaluation; `w19/grave-moves*.mjs`), keeping a move
  only with nothing unsolved, no passage lost and no wrong wall more. The
  first answer moved Emerald Avenue #3133 too and cost four wrong walls;
  with wrong walls capped, three moves: #3112 west of #3113, #3606 west of
  #3600, #3650 north of #3648. Cells its streets share with the park's
  12 -> 0, and the graveyard closed (the last move: closed regions
  27 -> 28).
- **A room moves with its column.** #3606 moved and its tomb #3607 under
  it stayed in the old cell: the way down became a portal, the flight led
  nowhere (ways: flights 270 -> 266), and mp-hatch's tomb test failed. A
  move now takes every room stacked on it by ways up and down, level by
  level.

### Small ones

- #3121/#6016: the town wall now also faces the country's own ground beside
  a town cell (the forest floor north of Emerald Avenue).
- The cabin (#6010): a walled end of a street only once inside its walls
  (game.js counter, roomcount.mjs reference; the user's rule).
- mp-hatch.mjs comment about currentRoom brought up to date.

### Measured, against main (wave 18)

- Home zone: crossing cells 33 -> 100, unsolved 0; fenced regions closed
  16 -> 28, leaky 0.
- exit-check strict ok, Midgaard's wrong walls 18 -> 17; planar no hard
  faults, shortcuts 410 -> 412 (ceiling 413); layout-check Midgaard 97%,
  mean 95.44%.
- walkable, all 32 zones open and shut: none refused. werklijst door/guard
  pairs open 4,484 -> 1,618, shut 4,141 -> 1,347; the wave-15 review's
  door/guard places still walked open 108 -> 71, shut 12 -> 10.
- roomcount spec 14.99% -> 19.02%: hitower 0.01% -> 90.44% is grass round
  the tower that no room reaches since the Shadow Grove is fenced; home
  0.01% -> 0.39% is real, ground by the bog counted in #8306 behind its
  reeds. The counter does not know the fences; the user: ship now, the
  counter next.

## 2026-10-14 — wave 18

### Midgaard's river in its channel (wave18-river)

- **"The riverbanks are too steep to climb" is a channel.** shells.js
  `sunkRivers` takes every water room whose text says so, and the water
  rooms of its area joined to it on its level (#3200–#3205), 3 m down
  (`RIVER_DROP`); server/world.mjs `mounds` and build.js `mounds` carry it as
  a negative lift, so the judge and nav.js stand a body on the water's floor.
  Only midgaard.are says it. build.js `riverPlan`/`buildRiver` build the bed,
  quays with parapets (the north and south ones own the corners), decks where
  a street crosses the water (6), the Levee's stair, the rapids down to #5001,
  the bridge #3051 on an arched wall, and the culvert where the river leaves
  under the city wall (its footing needed colliders of its own: walkable
  refused one step there, "off the map", until it had them).
- **"Under the Bridge" was 58 m from the bridge.** layout.js `BESIDE` moves
  #3200 into the cell west of #3051 after `relax` (two rooms swap; the first
  try, as a placement rule, moved 105 rooms and cost walls and shortcuts).
- **Counting under the deck.** game.js counts a body in the channel under the
  bridge in #3200, not in #3051 whose cell it is (user, 2026-10-14);
  roomcount.mjs's reference rule took the same exception, and its "game
  against spec" went from 732 decisions to 0 in all zones.
- **planar-check's ceiling went 408 → 410** (user's OK): the swap adds two
  shortcut cells.

### The crossings (wave18-bridges)

- **Two heights and a railing.** Where two streets share a cell and the mud
  joins neither pair of their rooms, each street gets 0 or 3.5 m at every
  edge and middle it crosses (build.js `crossingPlan`, `solveCrossings`,
  backtracking capped at 400k tries per cluster). A stair is an arm whose two
  ends differ (47°, 7 risers of 0.5 m in 3.2 m), or the whole of a plain
  straight cell beside the cluster (15°), or the arm of a plain bend. 32 of
  Midgaard's cells, and one of the graveyard's over the Concourse; two
  tangles (Poor Alley, 9 cells; the Concourse by the park, 10, one cell with
  four streets) and one of the graveyard's paths with the park's (9) have no
  answer and are left (user, 2026-10-14).
- **v2 ended streets in a 3.5 m drop.** A cluster's edge could be up where
  the cell beyond was a bend with no stair: 11 of 25 cells. An edge is up
  only between two cells that can hold the street there or bring it down.
- **v2 roofed lanes for three cells at a time.** Stacking two streets in an
  arm they share cost nothing; with the drop gone it cost stairs, and the
  shared arm is now always split, each street on a half: at one height an
  iron railing between (kerb 0.3, bars to 2.0 m, held to 2.1), at two the
  upper street's own stair and deck, which cross over the lower in the
  middle. The halves are parity unknowns per street per edge (union-find
  with parity), tied across an edge for free.
- **A parapet is held to 1.9 m** (`CROSS_HOLD`): a jump lifts the feet
  1.14 m and a step goes 0.62 m more, so at 1.5 m a body left a deck for the
  street under it.
- walkable home, open and shut: none refused; ways, doorways and crossings
  as on main; roomcount home street samples +337, "walled outside" −0.31.

### Small faults (wave18-fixes)

- **Bag End's passages had a 1.6 m collider across them.** buildSmialHill's
  toe strip ran the whole of every side without a face; it is cut open
  across a side with an exit (4.6 m, `SMIAL_TUNNEL` either side).
- **Galaxy's town a level down stood through the grass.** Rows of up to
  9.6 m plus roofs and chimneys, filler houses to 12 m, corner houses, the
  town wall (8.4) and its towers (11.7): 471 colliders above y = 0 over the
  zone, and the roofs' shadows on the turf, because cull.js keeps hidden
  things in the shadow pass. On a level below the ground they now fit under
  the slab above (`fitUnder`, `UNDER_CLEAR` 7.05 m): 0.
- **A 'D' reset sets one side of a door.** db.c's reset_area does, where
  do_open and do_close set both; 24 stock resets name one side only, and
  #910's trapdoor stood shut above and open from #918, where `up` said
  "The trapdoor is closed." and `open trapdoor` "It's already open.". The
  way back takes the reset's state too (are.js `mirrorDoor`, and on every
  repop; user, 2026-10-14).
- **The pit kerb at 0.9 m was not a fault on the page.** With #4772's
  stone open, walking at the pit from its front takes a body down to #4700
  through the portal before the kerb; the "jumps or types down" in wave 17's
  notes is the flood of the measuring tools, which has no portals.
- Measured on the branch: walkable none refused in all 32 zones, open and
  shut; roomcount over all zones 15.41% → 14.98%, home 1.78% → 0.00% (its
  "not walkable" open ground, 2.14%, was what the smial toe strips cut
  off); doorways' "streets
  that cannot be walked inside their own cells" 146 → 137 (home 60 → 58,
  galaxy 7 → 0); mp-room, mp-hatch and the throne's trapdoor (#910/#918)
  pass.
- main.js `currentRoom()` is the game's counter now; the coffin (#3460) is a
  model with its lid (Blender `hatches.py`), tinted on the lid's instanced
  primitive, because instanceDoorLeaves draws from `doorPrimitive`.

### Fences round what the mud keeps apart (wave18-fences)

- **The review's door/guard places were still walked.** Of the 112 places
  the wave-15 review saw with the doors open, 111 were still walked in wave
  18; in Midgaard's zone 37 of 38.
- **The rule** (build.js `fencePlan`, `buildFences`; the user, 2026-10-14,
  Midgaard's zone first): split the zone's rooms into regions joined by
  exits that are neither a boot-shut door nor into a guard's room (sentinel,
  aggressive, not wimpy); leave the largest open; fence every other one
  round -- its rooms' cells, its streets, the open cells it closes in -- with
  a gap where a street crosses the line, the gate's width where a door hangs
  on that edge. A street between two regions is the side's the door does
  not hang on, or the guard's. The fence is the ground's: iron at the
  graveyard, a sand ridge in the desert, reeds on peat in the marsh, a
  hedge in the fields and the Shire, a wall in a town -- all held to 2.0 m.
- **A fence that does not close is clutter, and most did not.** The first
  version fenced 237 edges and closed three places (the marsh's). The
  werklijst's own step positions showed why: the graveyard's paths and the
  park's share cells where the crossings found no answer, and the desert --
  in the mud a 3 x 3 maze whose exits wrap round -- is laid out as long
  streets that cross each other all over its nine rooms. Where a region's
  own street runs into a cell another region's street shares, no fence parts
  them. The rule now fences a region only if it closes: no such cell, and
  every doorless gap onto a closed region's ground, or the region is the
  guard's (a fixpoint). 16 regions close (the Shire's field and pig pen,
  the nomad camp, ten of the marsh's, the Green Dragon's cave, the Goblin
  Headquarters); 12 do not (the graveyard, eight of the desert's, the
  Marshy Forest, the Oozing Bog).
- **What it did to the werklijst**: door/guard pairs over home's open
  ground 7122 → 3242; the patch that joins the most rooms 146 → 128 rooms;
  the review's places still walked 37 → 35 (doors open). The graveyard keeps
  its old railing, now 1.9 m tall (the model's 1.1 m stood in front of a
  2.2 m collider).
- **The desert's sand ridge is its own mesh** (`duneRidge`): the dune
  model pressed thin came out as separate humps with sharp tips and an
  unseen wall between them; ends that stop short of the ground show a slit
  of shadow under them, so both ends come down to the sand.
- **A gate between two rooms out of doors has its passage walled**: the
  East Gate (#3041/#3053), shut, was walked round over the next cells'
  ground; the five such gates in the zone (East, West, the graveyard's
  grate, one in the forest, one in the bog) have their streets walled along
  both sides where no other street runs through.
- The crossings took the graveyard's paths in a second pass, only in
  clusters no Midgaard street takes part in: all at once, they joined two of
  Midgaard's clusters and none of the three had an answer (29 cells where
  Midgaard alone had 32). One more cell is carried: the graveyard's path
  over the Concourse at (-3,20).
- **Final, measured**: walkable all 32 zones, open and shut, none refused;
  home's door/guard pairs 7122 → 2962 (open); the review's places walked
  with the doors open 37 → 35 in home (the marsh's three), with them shut
  4 → 2 (the East Gate and the grate closed by the gate walls; the forest
  edge by Emerald Avenue, #3121/#6016, and the cabin, #6010, are left --
  the cabin's is the street outside its own shut door, which the werklijst
  names after the cabin); ways and crossings as on main. server-check
  failed once on "of the roster only the rows that changed" and passed on a
  rerun with no server code changed: a timing check.
- **What is left of tracks 2 and 3**: the graveyard, the desert and the
  rest of the werklijst's door/guard places in other zones wait on the
  crossings (cells two regions' streets share), and those wait on the
  layout: with two heights the solver has no answer for them.

## 2026-10-09 — wave 17

### Trapdoors, one-way drops and sealed rooms (wave17-hatches, wave17-hatchkit)

- **Each lid is what its words say.** shells.js `wayLid` reads a way up or
  down with a door from the room texts: of the 71 doors, 26 tomb slabs (13
  tombs), 22 trapdoors, 6 grates, 6 stones, 4 of floorboards, 4 forcefields
  and 2 coffin lids; 4 are only passages (#3416/#3418 a tunnel and a
  staircase, #6154/#6153 steps) and keep their open flight. Stacked ways get
  a steep narrow flight (60°, 1.3 m wide; STEP_UP 0.62 takes 0.475 m
  risers) under a hole the size of a hatch (1.46 × 1.7 m, a tomb's 2.3 m
  long) instead of the 5.3 × 4.0 m stair hole; ladders, pits and climbs get
  a leaf, and their portals exist only while it is open. Shut, a lid is
  floor from above and a stop from below; one state per lid over all its
  faces. Models from Blender (`tools/blender/hatches.py`: trapdoor leaf and
  frame, tomb slab and kerb, floor grate); the coffin is procedural, because
  the sarcophagus's lid is part of its one mesh.
- **One-way drops are shafts.** The 12 one-way ways down have nothing to
  climb back up, and the judge's both-ways allowance is gone for exactly
  those. The werklijst's sealed and one-way places went from 15 to 1 in
  each mode: what is left is galaxy's black hole (#9325), whose one-way
  street shares its only cell with the Pleiades' street, so walling it cut
  that one (the fix is in layout.js). All places: 509 → 494 with every door
  open, 532 → 488 shut (door/guard 107 → 83).
- **The black hole, after (wave17-blackhole, 51df8d1).** Its street could
  not move: its one cell lies between #9324's north wall and #9325's south
  wall, and #9324's only free wall faces the Pleiades' street. So a pass
  after the allocation lays any other pair's street out of the cells of a
  street that build.js walls in (`leadsNowhere`'s test in layout terms),
  and keeps the new route only if it shares no more cells. The Pleiades'
  street went round, nine cells as before; the other 32 zones' layouts are
  byte-identical, and in galaxy nothing else moved. Galaxy's places: 34 →
  31 with every door open, 35 → 32 shut, the sealed one among them. Seen
  from the grass above, galaxy's town (level −1, under the level-0 ground
  at −0.47 m) puts the tops of its three-storey houses up through the
  turf; that was so before and is not fixed.
- **The judge** holds a body to the lid again: `stairBetween` is gone,
  `passageBetween` covers the four lidless passages, and in a lid's or a
  drop's shaft below the floor above a body counts in the room below
  (`shaftRoom`).
- **The room under a shut lid, after (wave17-shaft).** The game's counter
  and the page's own room (main.js `currentRoom()`, which a typed move goes
  by) still said the room above, so `up` under hitower's shut trapdoor
  answered "Alas, you cannot go that way.". The shaft map is shells.js's now
  (`shaftsOf`, `shaftAt`), shared by the judge, the counter and the page:
  the move changed nothing in the judge (0 differences in 773M points over
  the 12 zones with a shaft; a threshold moved by 1 cm is caught), and
  mp-hatch.mjs reads 37 ok on hitower's trapdoor and on a tomb, against 29
  ok and 8 failed on the code before. On the server one map keyed by the
  cell alone would have lost a shaft: chapel's #3405 and galaxy's #9301
  both lie at cell 0,0 on level 0 of their own zones, hence the frame each
  zone's shafts are keyed in. A test that took any answer to `up` had been
  passing in the tomb on "No way! You are still fighting!": a graveyard
  mobile was on the body the whole time.
- **Walkable did not test the lids until a control said so.** Run with the
  lids left out of the page and every door shut, it must refuse at the lids;
  the first time it refused nowhere, because at 0.5 m samples it cannot
  follow a flight steeper than about 51° without settling on the highest
  tread it can step to, and a flight narrower than 2 × (0.25 + 0.42) m has no
  sample between its side colliders. Now the control refuses 37 times, all
  at lids, with every one of the 26 lid flights refused at least one way.
  15 ways up are still out of its reach (the 13 tombs, chapel #3421 and
  wyvern #1647); player.js's own body climbs out of all five lids tried.
- **Measured.** walkable over every zone: none refused, 84.1M steps with the
  doors open, 83.4M shut. ways: 504 and 504, flights 283 → 270, drops 0 → 12,
  climbs 69 → 70, exactly 13 changed. crossings: dead 3 → 1 (#3405 and #9301
  cross now; their triggers stood over the old stair holes). mp-hatch.mjs on
  hitower's trapdoor (#1317) and a tomb (#3606), two pages on a server and
  standalone: 28 ok each. Draw calls and triangles: the graveyard 345 → 356
  and 2.20M → 2.24M, hitower 146 → 116 and 612k → 373k. `?cull=off` against
  on: no pixel inside any lid.
- **Traps.** assets.js's flat tag materials have none of the baked ones'
  hooks: the trapdoor frame in `oak` read RGB (13,12,15) in hitower beside
  boards at (78,59,38), and set white it read (101,128,169), so the light
  was blue and not the colour; frames and braces wear the baked `wood` now.
  Stair plans are built after the room loop, with the batch's indoor flag
  off: anything built per stair inside a walled room passes `indoor` itself.
  build.js's `buried` means a cave, actors.js's `isBuriedRoom` level < 0: a
  pitched roof was built for wyvern's cellar (#1634) a level down and stood
  up through the floor above; roofs stop at level 0 now (513 walled rooms
  lie below it, none of them an outdoor sector without INDOORS). A lid
  between an underground room and the open is lit per side: lit as the
  graveyard, the shut slab seen from inside the tomb went from (48,45,37) at
  noon to (7,7,10) at night, and with its underside, shaft and linings in the
  room below it moves by at most 4 levels. player.js stands a body on the
  highest platform within its radius, so a 1.5 m hole with a tread at floor
  height is walked across, and the world's ground plane 0.47 m under a street
  floor is an invisible step out of any shaft through it (`plan.groundCut`).
  Two streets in one cell: walling one cuts the other. Additive blending is
  invisible in daylight (the forcefield is a translucent sheet). A noon and
  night diff needs a noon-to-noon control after the same frames, the torch
  flicker pinned and the grass held still (`built.grass.still`).
- **Left.** Four ways whose sides boot in different states (#910/#918 and
  others) are shut while either side says shut, so E from the open side
  first closes them; with `?assets=off` a pit shows an upright leaf in an
  arch. (The room under a shut lid and the black hole are fixed: above.)

### The room the game counts you in (wave17-room)

- **The rule is the user's:** inside a walled room's walls, or in one of
  its doorways, that room; anywhere on an open-air room's cell, that room;
  on a street, its nearer end (where streets share a cell, of one with the
  last room at an end); on open ground, the nearest room the level's open
  ground reaches -- every open-air room a two-way street leaves, and what
  two-way streets join to those; else the last room. game.js
  `createRoomCounter` reads it from the layout alone (cells, links, the
  world's exits, shells.js), so a page and the server count alike: 0 of
  64,000 decisions differ between a page and node in 32 zones, and 0 of
  61.7M between game.js and the reference in roomcount.mjs.
- **Against where a body can really walk** (`roomcount.mjs`: a flood of
  every step player.js allows, 18.9M samples, each rule carrying its own
  last room): decided otherwise 41.80% → 12.81%, home 18.2% → 1.9%, rooms
  and streets 0.00%. All of the rest is open ground the layout joins and
  build.js's geometry keeps apart, which no rule over the layout can see:
  arachnos 88% and dwarven 94% (a ground plane walled off by gorges and
  massifs, reached only by falling), redferne 96.6% (#7914, which no street
  leaves), dylan 70.5%, mahntor 18.6%, grove 13.1%, catacomb 6.9%, and in
  home Bag End's Pantry (#1137) and Bedroom (#1136): a 1.6 m collider across
  the whole width of each corridor, so no body walks into either.
- **Cost:** 1-4 ms to build for the home zone, 3-11 ms for the server's
  counter over every zone; 3 µs a decision, 10 µs on open ground.
- **Seeded is not repeatable without the clock.** game.js reads the mud's
  calendar off `Date.now()` at boot, and game-check's wandering line moves
  with the hour (171 room changes at one, 155 at another). With the clock
  stood still (`node --import freeze-clock.mjs`: `Date.now = () => const`)
  game, magic and rules-check came out byte-identical before and after.
  server-check needs the real clock: frozen, two of its rates read Infinity.
- **Traps.** The page moves `built.rooms` centres (182 off the grid for a
  stair hole, 4 lifted): count from grid centres. Feet, not the eye. Ties to
  the lower vnum: the page and the server iterate `built.rooms` in different
  orders. A flood that stores feet as float32 loses the steps that land
  exactly `STEP_UP` higher, and juargan's ground plane came apart from its
  city. A street's nearer end can be a room the body never entered, so the
  last room is no evidence of where it has been: one rejected rule counted
  #6131, behind its one-way gate, over the whole home zone.
- **A test of a rule change has to fail on the old rule.** mp-room.mjs's
  first three legs passed on the old count too. The final one fails 7 checks
  on 1e6994c and passes 33 now: round the inn the page counted #3008, the
  room above it; on the grass west of the gate, a sewer room 8.85 m below
  the eye; half up the inn's flight, the room upstairs, because the old count
  turned at the eye's 3.8 m (feet 2.08 on the server, 3.04 on the page,
  whose centres are moved).
- **Still a rule of its own:** main.js `currentRoom()`, for the HUD, the
  sound and the arrow keys. On open ground and at shared street cells it
  can name another room than the one the game counts.
- **After the lids the figure rose, and no way was lost.** roomcount over
  every zone read 15.41% where it had read 12.81%: juargan 0.00% → 87.30%
  (catacomb went 6.9% → 0.00% with the re-laid corridors). With one tool on
  329f42a and on f72677b, juargan's geometry differs only on level 3: the
  edge wave17-hatches builds along an elevated open-air room's way-up side,
  in #4776 A valley, and the kerb of #4772's pit, 0.62 → 0.9 m. Its city
  (72 rooms, level 0) and the grass round it (551k samples) had never been
  walkable to each other; they were one piece because the flood's union
  counts a fall both ways, and a body could fall off the back of #4776's
  climb into the city and off the hills onto the grass. The edge closed
  the fall into the city, so the grass's piece holds no room of its level
  and the reference keeps the last room where the counter names a city
  room. The climb still walks: its inner treads reach the portal. The pit
  kerb at 0.9 m means a body jumps into an open pit or types `down`; it
  can no longer walk in.

### Doorways, and corridors that wall each other off (wave17-doorways)

- **The census** (`tools/judge/headless/doorways.mjs`, from the layout
  alone): of 2,717 doorways of walled rooms in 33 zones, 2,380 come out on
  their own exit's street. 317 do not: 203 on another pair's doorstep, 13
  breaking out, 101 where two corridors (streets between walled rooms)
  cross. 14 zones have none.
- **The werklijst's street kind is not doorways, and no routing lowers it
  for free.** Re-allocating every street with a price on shared cells
  lowered it 276 → 270, wrong walls 52 → 48, and took 12 of the 178 reviewed
  touches (ofcol's three among them). But door/guard rose 91 → 94 (the Dump's
  27-cell lane re-routed past the graveyard paths), Luxan's shop in ofcol
  reached the grass, and 35 more pairs of streets ran side by side. Not
  taken. Most of the street kind is open streets crossing, which is
  PLAN_BRIDGES. Ofcol's bedroom (#636) lies west of the village's column of
  rooms and its house (#635) north-east of it; every gap in the column is a
  one-cell street between linked rooms, so it needs a room moved or a bridge.
- **What the werklijst cannot see: a corridor through another's cell is
  shut.** Each corridor stands a wall across the other's way. Walking every
  street inside its own cells in the page (`doorways.mjs --page`), 155 of
  2,604 cannot be walked from one room to the other on 1e6994c, 131 of them
  corridors that share a cell with a corridor. The werklijst lists joins, and
  a way cut off joins nothing. Hitower's library entrance (#1437) opened
  north onto plaster a metre past its door frame, a sewer line (#7129) onto
  brick.
- **86725c4:** after the allocation, a corridor that shares a cell with
  another pair's street is laid again between the same two doorsteps (a
  shared cell priced at three), and kept only if it shares fewer cells, the
  zone gets no more, no open street gains a meeting with a corridor or a
  walled doorstep, and no clear street is spoilt. No room, door or open
  street moves: 10 corridors in 5 zones. Offenders 317 → 301, cells two
  corridors share 35 → 24, two streets 430 → 409, streets that cannot be
  walked 155 → 147, none newly. layout-check and exit-check are
  byte-identical, walkable refuses nothing (doors open and shut), ways and
  crossings read the same. zones.js hands the layout build.js's walled test,
  read once per world: `classifyCanopy` only ever adds, and build.js fills it
  per zone.
- **Traps.** Picking the best trial by one score in priority order lets it
  win on an earlier measure while it worsens a later one: require no worse
  on every measure. A street routed round a crossing runs beside the other
  instead: count touches, not only shared cells. A town's corridors are part
  of its fence; moving one opened ofcol onto its grass. A flood along a
  street must step over one-sample gaps, or every upper-floor doorway reads
  as impassable (526 → 155). A room's exit back into itself (the Void) keeps
  its one-cell stub; priced, it loops round the room. A running walkable
  ignores SIGTERM: `kill -9` it and its Chrome.

### One file per `node --check`

- `node --check a.js b.js` checks a.js and hands b.js to it as an argument:
  with b.js broken it exits 0. CLAUDE.md's first check, the agent brief and
  deploy.sh's smoke test all ran it over a glob, so since 2026-08-02 they
  checked `src/actors.js` alone. Found by the wave17-room builder; all 66
  files pass one at a time. Now a loop, one file per call.

## 2026-10-09 — the werklijst: where the world joins what the mud keeps apart

- **`walkable.mjs --work` lists every place a body walks from one room into
  another that no open exit joins.** A body is in a room on an open-air
  room's cell or inside a walled room's walls (`walledAround`, exported from
  world.mjs for this), on a street on a street's cell, and anywhere else on
  open ground, which a union over the samples joins into patches. Over the
  32 zones with every door open: 509 places, 337 where two rooms or streets
  touch and 172 patches of open ground; with every door shut, 37 more where
  a body walks round a door the resets shut. By kind: street 276, open 127,
  door/guard 91, sealed 9, one-way 6.
- **Three things the first version counted wrong.** Turning back halfway down
  a one-way street crosses the middle, where the judge's label changes ends:
  not a way between the rooms. The gate at the far end of a one-way exit is a
  wall in the open-doors walk too, since the page opens it only coming down
  the street. And a reviewer found that a wimpy aggressive is no guard (game.js
  `aggrOn` lets it jump only a sleeper) and that, with every door shut, a door
  no reset shuts is no shut door; those two moved 25 places out of door/guard.
- **The review.** Haiku looked at 419 of the places, two screenshots each, and
  a script found all of its 1,300-odd quotes literally in the texts they name;
  Sonnet decided the 82 it could not: 314 to separate, 105 fine. One Haiku
  agent ran into an image limit after about 60 screenshots and wrote what it
  "saw" from the texts for 68 places; those were looked at again in batches of
  17. A reviewer's notes are worth less than its verdict: Haiku called dozens
  of places a missing wall.
- **No walled room is missing a wall.** A probe every 0.5 m along each side's
  wall line, 1 m up, found all four walls of every walled room standing in all
  32 zones; only the sewer's pipes, which are not boxes, failed the probe. What
  reads as a missing wall is a doorway that opens onto another room's street
  -- the ofcol bedroom's north door comes out on the village square's -- and
  with the street crossings of PLAN_BRIDGES that is most of the street kind.
  The rest: roads that run into a river whose bank the mud calls steep, the
  graveyard and the park running into each other, tombs open with no stone,
  a city gate with no wall beside it, a 0.7 m gap in the floor at hitower's
  upper doorway (#1350), sealed rooms entered on foot (#6131 the spider web,
  the black hole, Mid-Air), and one-way drops climbed back up (#3002, #3029,
  #7036).
- **The room the game counts you in.** game.js `nearestRoom` is the nearest
  room centre in 3D, from the eye. Over 16.4M samples of open ground in the
  32 zones it is a room on another level 35.1% of the time, a walled room the
  body is outside of 50.6%, a room it cannot walk to 27.0%; on Midgaard's
  streets 27% of samples count as a room that is neither end of the street.
  The room of the cell (inside the walls of a walled one), a street's nearer
  end, and on open ground the nearest room on the level that can be walked to
  take the first, third and fourth to 0%; on 16.7% of open ground no room on
  the level can be walked to at all.
- **Trapdoors.** 71 doors are on ways up or down: 51 shut and 6 locked at
  boot, 8 with a key that exists. Their texts (288 quotes, all literal) say
  what they are, and it is often not a staircase: the graveyard's 26 tomb
  stones are "placed face up in the ground", there is a vent in a ceiling, a
  coffin in the middle of a room, a hatchway "securely fastened" that a
  ladder climbs to.

## 2026-10-09 — doors on a server

- **A door opened on the server stayed shut on the page.** Reported at
  #3700: "You open the door.", and no leaf moved. The rules swing a door's
  hinge themselves (rules/world.js `syncDoor`, through `k.actors.doors`),
  and on a server there are no hinges, so nothing reached the page but the
  line of text. The page kept the exit flags it booted with: its leaf, its
  collider and its subtitle said shut, and a second E closed a door it had
  never shown open. Gates had their own message (`gates`); doors had none.
  Now the server sends each page its zone's doors, [room, direction, shut
  and locked bits], whenever they change, and the page sets its exits from
  them and swings the hinge through the same `setExitFlags`
  (game.js `mirror.doors`), quietly for the first list on a zone. On a local
  server with two pages in #3700: one opens, both leaves swing open with the
  sound, the opener walks through into #3744 with nothing refused, the
  other shuts it and both swing shut. `k.actors` is used twice more in the
  rules, for a mobile's clip and its respawn, and both come over in `mob`.

## 2026-10-09 — north and west walls

- **A wall facing north or west had an inside-out collider.**
  `buildIndoorWall` wrote its box as `x - t*0.2 .. x + dx*t + t*0.2`, which
  for dx or dz = -1 gives x0 > x1, and player.js does not sort a box. So the
  wall was a strip 0.42 m wide that a body met 0.14 m past the plaster:
  5.14 m from the middle, against 4.44 m at a south or east wall, with the
  camera looking out through the wall at the street. A census of every
  collider in all 32 zones (addCollider instrumented in the page): 3,980 of
  50,999 inverted, every one from `addWall` -- 1,436 whole walls, 2,544
  halves beside a doorway -- and nothing from anywhere else. Fixed by
  sorting the two ends; in moria, hitower and chapel exactly the inverted
  boxes changed and every other collider is byte-identical.
- **At 20 fps a sprint went straight through.** main.js clamps dt at 0.05 s,
  so a sprint is a 0.475 m step, wider than the strip. player.js's own
  update, 40 frames at dt 0.05 into each wall of #3003, #3006, #3009 and
  #3010: through every north and west wall (6.6 to 20.8 m out), stopped at
  4.4 m by every south and east one. After the fix all of them stop at 4.4.
- **A thicker wall cut off no way.** A flood from every room's arrival
  point, 45 m and two levels round it, listing the rooms it walks to: after
  the fix 8 pairs fewer, none of them along an exit -- #1124 to #1121,
  #6134 to #6131 (the spider web, which has no exits), and hitower's #1382
  on level 2 to six rooms on level 0 -- and none gained. crossings.mjs and
  ways.mjs read the same before and after.
- **Ofcol's grass was reached by squeezing past a wall.** walkable's steps
  there fell from 3.75M to 0.44M. The grass round the zone (743k samples)
  met the rest at two places only, a 0.8 m gap between the outside of a west
  wall and the street beside it (cells 8,8 and 12,-2), which a 0.84 m body
  passed only by standing 0.4 m into the wall. With the fix ofcol is shut in,
  as every south and east wall already shut it. Elsewhere walkable lost
  2-10% of its steps, the strips along the walls; with every door open and
  every door shut it refuses nothing (84.1M and 83.4M steps).
- **Clutter had been placed against the broken walls.** clutter.js finds a
  wall by probing the colliders and never found an inverted one, so against
  a north or west wall it stood things at the plaster, and against a south
  or east one it refused any floor thing whose footprint reached the
  collider's 0.14 m strip in front of the plaster. A cage or a chest in a
  kit room (stone face 5.13 m out) stood only against north and west walls:
  cages N 6, W 3, S 0, E 0. With only the walls fixed, 4 things lost their
  place (the Watermill's millstones, the torture room's hanging skeletons)
  and 16 left their wall. Now the strip is no obstacle to what stands against
  the wall (`offWall`), a probe that hits it reads the plaster, and on the
  floor the room to walk round a thing is not wanted against a wall but the
  thing stops at the plaster. Of 528 placements 494 are where they were and
  none is missed that was placed before.

## 2026-10-09 — the server walks where the page walks

- **The page's ground is not the mud's graph, and the server believed only
  the graph.** Reported outside the West Gate: walking south from #3052 onto
  the grass, the server put the player back 50 times in a minute. The live
  log had `no open way from #3052 to #3043` (inside the gate, the gate's
  street touches Wall Road's) and `off the map` (on the grass). Measured by
  flooding every step player.js allows and putting each one through the
  server's own check: at street level in the home zone 3.7M half-metre
  samples are walkable, and 76% of them lie on no room's cell or street
  cell, nor next to one. The old rule (a room change only along an exit,
  nothing far from a room) refused at 5,093 places in 27 of the 32 zones
  with anything built: 2,268 off the map, 2,825 without an exit. The
  street-crossing exception of 96a19d9 covered a handful of them.
- **The rule now** (`server/world.mjs` `judge`): every step is believed,
  except a report inside the rock, a jump to a room no open exit leads to,
  a step through a walled room's wall or shut door, and anything too fast.
  With it, `tools/judge/headless/walkable.mjs` finds no refused step in any
  of the 32 zones with anything built: 87.7M steps, with every door open and
  again with every door shut. Split over five processes by `--zones`, that
  takes seven minutes, six of them the home zone.
- **Walls the server can know.** Which rooms are walled is `isOpenAir`,
  moved into shells.js with the style classifiers it reads. The move was
  checked by classifying all 2,568 rooms before and after: identical. A box
  wall's inner face is at 5.0 m and its outer face at 5.7 m; a body stops at
  4.46 m inside and 6.12 m outside, so the line the judge holds a step to,
  `WALL_LINE` 5.35, sits clear of both. The one exception walking found is
  the hollow tree #6153: a walker in the wood reached the corner of the box,
  outside the bark. Its wall is round (hollow to 4.2–4.9 m, bark from
  6.0 m), so the judge holds it to `TREE_LINE` 5.4.
- **North and west walls are thinner than south and east.** Found here,
  fixed in the next round (above). In `buildIndoorWall` the collider of a wall facing -x or -z is an
  inverted box (x0 > x1), so its collision band is 0.42 m wide instead of
  1.82 m. Measured with `resolvePoint` in #3002, #3003, #3006, #3009 and
  #3010: a body stops 5.16 m from the centre at a north or west wall, inside
  the wall's inner skin, against 4.46 m at a south or east one. A Haiku
  survey of build.js turned it up; it was then measured.
- **A lock number of 2 is a door no thief can pick.** are.js kept the D
  line's number raw, so a 2 read as `EX_CLOSED`. That made 96 exits wrong,
  and 18 of them, with no D reset, were shut for good without being doors:
  nothing could open them and build.js built no door there, so the page
  walked through where the rules refused. They are now read as db.c reads
  them: 472 doors, where 454 were.
- **A one-way stair is climbed both ways in the page.** #3002 down to
  #7026, #3029 down to #7043, and the pits #7022 and #7036 are one-way in
  the mud, but their flights are stairs. A step onto another level now
  takes an exit either way.
- **build.js builds no trapdoor.** There are 71 doors on ways up or down,
  and their resets shut 57 of them: the graveyard's tombs, hitower's
  trapdoors and vent. Over every one of them build.js stands a flight, a
  ladder or a shaft and nothing to shut it, so a body walks through while a
  typed `down` is refused. The old rule put a player on those stairs back.
  The judge now takes a stair whatever its door says (`stairBetween`), and
  the run with every door shut is how this showed up.
- **Falls are long, and fast at the end.** The deepest fall per zone:
  canyon 84.1 m (from the highest ledge down to the ground plane), olympus
  61.3 m, hitower and draconia 53.7 m. At player.js's 24 m/s² the last tenth
  of a second of 84 m is 6.4 m, past the 6 m that `MAX_CLIMB` allows in one
  report. A fall now has its own limit, `MAX_FALL` 70 m/s.
- **A flood with the judge in it needs the judge's room in its state, and
  that room must follow from the point.** Out in the open the judge first
  kept whichever room the walker came from. Every room that walked onto the
  grass then brought its own copy of the grass, and the flood ran out of
  memory. Now a point in the open counts as the nearest room, as game.js
  counts it: 4.3M states in the home zone.
- **Check the checker against the report.** With the old rule the flood
  refused in exactly the cell of the live log. On a local server, a page
  walking on the keys from #3052 south, east, north and west across the
  grass was put back 0 times, and the server's position stayed equal to the
  page's.

## 2026-10-09 — the title before the world

- **The title waited for everything.** It came up on the last line of
  `boot()`, after the bake, 283 models, the build, the mobiles and every
  shader. Measured on diku3d.com in headless Chromium on an M-series Mac:
  31.7 s to the title on a first visit, 17.7 s of it `precompile` (579
  programs: five light-pool levels times the materials), 9.0 s once the
  driver's shader cache is warm, 6.6 s on a repeat visit (3.5 s of it
  raising the town). A quit reloads the page, so it cost the 2.5 s verse
  plus the repeat visit. The title is now in the first paint (75 ms locally)
  and the world builds behind it; after a quit it is back as the page
  reloads.
- **A shader cache can outlive the browser profile.** A fresh Chromium
  profile compiled the same 579 programs in 0.9 s right after a cold run
  took 17.7 s: Metal keeps its own cache outside the profile. A first visit
  cannot be reproduced on a machine that has already compiled them once, so
  keep the cold number when you have it.
- **Hold the click, don't rebuild the wiring.** Everything that starts the
  game is wired late in `boot()`, against a game that does not exist while
  the title is up. `holdTitle` (title.js) puts capture listeners on those
  same elements first: before the world is ready they stop the event, bring
  the loading screen forward and replay the click on `release()`. Only the
  server form had to open early, so `createConnectUi` moved up and reads the
  game through `getGame()` when the form is sent.
- **Render a stand-in wide.** The still behind the early title is
  2560x1080 at the camera's own vertical fov, and `object-fit: cover` crops
  only its sides on any screen up to 2.37:1, which is exactly what the reel
  shows there, so the still and the first live frame match.
- **Input stays responsive behind the build.** Event Timing on clicks every
  200 ms while it ran: a median delay of 22 ms, worst 0.3 s, and 0.3–0.5 s
  in the switch from the still to the reel.

## 2026-10-04 — wave 14: hybrids, and streets that bend

- **Hybrids (wave14-hybrids):** a shared taur rig (centaurs ×14, lamias ×48),
  harpies ×37 (hopping gait; feathered to the collarbone — a bare female
  torso read as uncanny and was sent back), minotaurs ×30 as a fourth people
  file (`minotaur.glb`), golems ×16 with a BEASTS `surface` per prose
  material, goats, upright fire newts, centipedes. The bird `fly` clip beat
  fore and aft: spread wings need yaw-pitch-roll order. +11.3 MB. Extra clips
  in a people file need both `animalLife` and `buildPerson` to know them.
- **Curves (wave14-curves):** houses are prisms over four corners following
  a street-face function, party walls on the curve's normal (no sky wedges),
  UVs in each face's own plane, colliders as thin axis-aligned strips. Room
  middles stay pinned ±3.4 m (lamp, prose props, arrival). Lit windows take
  a `rot`. Turning cells: median sightline 4.7 → 3.6 m.
- **Rooms dressed by their own words:** `den` as a substring matched the
  area name "Miden'nir" (pickMaterials tests name + area) and gave 108 rooms
  the cave look; plains/tree-lined-lane prose now overrides a CITY sector,
  and a building's name builds a room. Cloud rooms and Miden'nir's mountain
  tunnels are still wrong.
- **Process:** a hung headless Chrome stalls an agent for 600 s; wrap every
  headless and Blender run in `timeout`. A git push of large assets once
  hung for 20 min and went through at once on retry.

## 2026-10-03 — wave 13: the town closes in, and the world beyond the gates

- **Layout (wave13-planar, Fable; wave13-reach):** `tools/planar-check.mjs`
  audits the embedding (fidelity 92.5% both walls, crossings from both
  sides, load-order identical). The street reach of 6 cells dated from the
  first commit and was never measured: at 12, Midgaard 93 → 97%, mean
  94.57 → 95.44%, wrong walls 177 → 73, no area drops, the squares and Main
  Street pixel-identical. Height does not close a horizontal residual (an
  up/down edge only adds y); it only buys free cells, and a longer street
  buys more. Miden'nir placed room by room moved 107 of Midgaard's rooms;
  laid whole (`LAID_WHOLE`) nothing moves, wrong walls 52.
- **Crossings (wave13-gates):** a gate stood free at the cell edge with a
  routed street behind it (non-Euclidean residual, not a layout bug), had no
  collider, and its portcullis grooves lay in the pier faces. Now an arch in
  a stone lodge between the street's houses, one collider, `crossingFrame()`
  and `built.crossings`; ghost bars 18 → 0, reachable backs 17 → 0. Read
  "which crossing am I at" from where the player stands, not `roomVnum`.
- **Vistas (wave13-vista):** 44 of 82 crossings show the neighbour's real
  rooms built by the same builder near the gate, outlines to 300 m;
  +0.15–0.55 ms. Every whole-area builder (frontage, sand, rock, grass) has
  to respect another zone's ground in both directions; rock must reach the
  ground or be dropped (92 floating pieces → 0).
- **#3001 (wave13-temple):** four faults made the steps unclimbable — no
  trigger at the doorway, no blocker at the landing's face, no step-down in
  player.js (43 airborne frames going down), PgUp skipping the steps.
  `tools/judge/headless/temple-walk.mjs` and `gate-walk.mjs` guard both.
- **Fauna:** pastimes and alarms per creature read from its own prose
  (`temperOf`); a location-keyed bone must be keyed in every clip.
- **Cozy Midgaard (wave13-cozy):** the "spacy" feel was the 194 routed cells
  between rooms, each 13 m of bare paving. Rows of narrow houses with jetties,
  steps and bends: median sightline in routed cells 19.0 → 9.5 m, open sky
  0.80 → 0.68; squares unchanged. `tools/judge/cozy.js` measures it. A piece
  sunk into a face draws a flicker line where they cross; one that only
  touches it cannot.
- **Sound:** a 200 Hz harmonic comb in four ambience beds was the "electric
  buzz" (temple 20 dB over its floor); `post.hum` notches it.

## 2026-10-03 — wave 12: other players, sound, and the last of build.js

### A server beside the page (wave12-server)

- `server/` (Node, `ws` 8.18.3 pinned with a lockfile) runs the same
  `game.js`, `src/rules/` and `magic.js` as the page. Merc's `char_list` is
  `game.players` plus `bind(pc)`: the bound player is Merc's `ch`, and the
  rules modules follow it through `k.onBind` because they capture `state`
  once at install. Standalone was proved unchanged by a seeded ten-minute
  trace (4 classes, fights, deaths, resets): byte-identical against main.
- Boot 0.22 s for 2,568 rooms / 1,856 mobiles / 34 zones; tick 1.2–1.5 ms
  with 3–4 players. Load (walking + talking): 1 player 0.88 KB/s and 3.9%
  of a core, 10 → 3.8 KB/s and 8.6%, 50 → 8.8 KB/s each (89% positions)
  and 18.3%.
- Clock-driven NPC strolls (`timedRand`) only partly agree across tabs:
  0.67 m apart after 15 s against 1.20 m for `Math.random`. Frame timing
  and local avoidance in `motion.js` cause the rest.
- Traps: events carry `fromCh`/`toCh` and are re-derived per reader, never
  null for someone else's blow; a string built inside `withPlayer` reads the
  new binding (the thief shouting "Boromir is a bloody thief!" was Boromir);
  removing the bound player mid-command breaks the command, so quit/deny are
  deferred; `serialize()` stamps `savedAt` and must be stripped before
  diffing; zones overlap in coordinates, the server offsets them by `SPAN`.
- PvP is Merc 2.1's `is_safe`/`check_killer`, except that ROOM_SAFE refuses
  it (2.1 only reads the flag for summon), marked DIVERGES.

### The server's second round (wave12-server2)

- Shops, gates and positions come from the server now (protocol 2: `shop`,
  `gates`, `at`). Position reports are judged against room cells, streets,
  open exits and speed (45 m/s, 30 m/s vertical, +3 m slack): 210 typed
  steps in a browser and 50 load-test walkers gave 0 refusals, after a fix —
  `layout.passageAt` keeps one street per cell, so two crossing streets read
  as an illegal jump (14 refusals in 60 steps). CPU for 50 walkers 21.3%
  against 20.8%.
- The temple mound's 1.2 m lift is replicated in `server/world.mjs` and must
  come off a report before its room is worked out.
- Notes, snoop, mset/oset/rset, ban/allow, wizlock, per-player resting,
  reconnect by token, player corpses, backstab on players. Left out: mload,
  switch/return (a mobile has no body of its own on the clients). Clicking
  a player twice within 4 s murders them: DIVERGES, pending the owner.

### Sound from ElevenLabs (wave12-audio, wave12-audio2)

- 112 clips, 14 MB of Opus/OGG: footsteps per surface, 23 ambience beds,
  12 music pieces, combat, doors, spells, 18 creature voices, positional
  fountains/hearths/forges, rain on roofs. 27.4k of 121,850 monthly credits
  (SFX ~11 credits/s, a 75 s piece ~1,030). Boot time unchanged: clips load
  lazily after the context exists.
- A browser keeps the AudioContext suspended until a gesture, and the
  gesture on the title is "enter", which ended the title music unheard; a
  "♪ music" button now appears only while the context is suspended. Headless
  Chromium and the devtools Chrome both autoplay, so neither reproduces it.
- Composition plans refuse `force_instrumental` (422): leave out `lines`.
  Music returns its own length with silent tails. Ambience carries a lot
  under 50 Hz: high-pass at 80 Hz before levelling. Soft footsteps come back
  as swishes, so cut steps on prominence relative to the clip, and continuous
  one-shot sheets on silence (`findRuns`). Decoded audio is float32: 50
  preloaded one-shots are ~50 MB mono, so the one-shots are mono.

### The Mud School's creatures (wave12-beasts)

- Lizard, rabbit, snail, beast and blob are new bodies (`creatures.py`);
  boar, fox/wolf and bear gained pastimes (root, sniff, haunch, snarl, howl,
  rear). Strides declared vs measured agree to <2% except the rabbit's run.
  +2.76 MB of models; the deer rebuilds byte-identical.
- Modelled animals indoors read RGB 0–5 against walls at 80–140: no light
  reached them at all. `beastlight.js` gives them the share of local light
  `dress.js` gives people; zero outdoors by day.
- Don't name an animal clip `sit` or `lean` — motion.js drives those for
  seating. The lizard's spine wave direction was measured, not reasoned:
  the reasoned one slipped 2.7 cm on the run.

### The last of build.js (wave12-polish)

- Temple Square corner: corner posts of `closeCorners` ran to CEIL+SLAB and
  shared a plane with a corridor ceiling strip; 106 → 0 px. Horizon lanes
  per style: far ties 314 → 8 px over 16 seam views, `Z.swim` 1.56% → 0.20%.
- `wall_door`: the tie was the architrave's foot in the plinth's face, not
  the threshold (50 mm proud). Read the sweep's `at`, not the report.
- The blue night thresholds were a cyan point light inside every portal
  arch since the first commit; noon drowned it.
- Moria's tunnels are FOREST+INDOORS: 565 trees underground → 0 with burrow
  words and "a canopy room must lead to open ground or forest". Trees under
  anything built: 158 → 0.
- Ways up/down (`tools/judge/headless/ways.mjs`, 504 exits): shown
  vertically 390 → 490, nothing 6 → 0, barred 19 → 0. Ladders and steps
  claim their stretch of wall and take the torches down.
- Raised open-air towns stand on hills (`buildHills`): six zones, earth
  where gentle, rock past 44°; rooms up in the air by their own words keep
  hanging.

## 2026-10-03 — wave 11: the hills, and every exit a door

### Every exit a doorway (wave11-exits)

- exit-check over 34 zones: wrong wall 385 → 157, doorless 73 → 0 (plus
  15 arches standing free → 8 in corners, all in The Void), one-way
  openings 36 → 40, all now barred. Mud School: 0 of each. Midgaard 93%,
  mean 94.567 (was 94.534), home zone 579 rooms, layouts deterministic;
  laying out home 21 → 76 ms.
- Causes: a stair took the first free wall west/east/north/south even when
  an exit named it (#3702's stair took the west wall and #3704 looked
  sealed); archways claimed a wall only at the end they were walked from;
  `routePath` took the first shortest route and the greedy pass gave walls
  in link order; the far end of a one-way street got an open doorway.
- Fixes: `allocate()` over five orders; streets re-laid at a cost (length
  +1 for a wrong wall, +3 for a wall another exit needs); archways claim
  both ends; up/down links without a wall are ladders (`sewer_ladder`) or
  shafts (`sewer_pit`) indoors; arches sit in a wall or corner with a dark
  threshold that follows the half-circle, two front faces (one double-sided
  plane was invisible to AO from one side), exposure-corrected, drifting.
- One-way gates open only for the camera; mobiles still walk through them.
- First round's arches stood free mid-room and showed the outdoors through
  an indoor arena wall; the coordinator sent it back. Look at both sides.
- rules-check (approved by the user): the janitor test now waits until he
  has stopped travelling and drops the bottle at a free spot in his room.
- Open: `wall_door`'s oak threshold is coplanar with its stone (the largest
  school flicker); Void rooms have grass stair flights hanging through
  them; Moria has a conifer in a tunnel and a tree through a cave ceiling.

### The flickering hills were GTAO (wave11-depth)

- The user's still matched #3053 at dusk. Depth ties beyond 150 m over 40
  views: 173 px in all (near 0.2: 133; 0.3: 117) — precision was never the
  story. Frame-to-frame change of far pixels while turning 2 px/frame
  (`Z.swim`): 33–49% with GTAO, 0.08–1.9% with the horizon out of the AO
  pass; near 1.0 left it at 30%. Cause: the horizon ring always contains
  the camera, so `AO_REACH` never excluded it; its up-facing strips read as
  occluded and the screen-fixed noise swam over them.
- Fix in `ScaledGTAOPass`: `horizon-*` hidden for the AO pass only.
  Draw calls −2..−6, triangles −7k..−22k (the temple interior had been
  drawing the horizon into AO too); the hills come out lighter and clean.
- Reversed-Z was not built; reading r185 it would need float depth on the
  composer targets, occlusion.js's depth copy reworked, and the decals'
  `polygonOffsetUnits` (not flipped by three) fixed by hand.
- Left for build.js: all horizon styles share `ridgeR`, so raised styles
  tie at area seams. A lane per style (town 0, forest 4, hills 8, desert
  12, marsh 16 m) measured 151 → 58 far tie px over six views.
- A cross-load frame diff is invalid once a merge changes boot-time
  `Math.random` use, even with the seeded harness: compare against main
  with the change reverted.

## 2026-10-03 — wave 10: bake beside the page

### Workers and a cache for the texture bake (wave10-bake)

- Boot on this Mac, home zone: ready 11.7–12.6 s → 6.2 s first visit, 5.0 s
  repeat; the bake 6.9–7.7 s → 1.1 s (8 workers; 4 gave 2.05 s, 12 gave
  0.88 s) → 0.12 s from cache. Longest main-thread task during boot 7.7 s
  → ≤ 0.24 s. Crossing school → home still ~4 s, but its longest task went
  2.7 s → 0.3 s. Cache: 65 MB deflated per channel, constant channels
  dropped, against 290 MB raw RGBA.
- `createMaterials` split into `bakeJobs` (98 bakes) / `runBake` (pixels
  only, the old functions unchanged) / assembly; without baked input it
  still bakes synchronously, so node tools keep working.
- Proof of sameness: 389 maps byte-identical (fresh vs fresh, worker vs
  main, cache vs fresh); every material's properties, defines, hook source,
  program key and texture bytes equal to main; composited frame 0 px at
  #3014, #3001, #7009, #3700 with randomness, time uniforms and torch
  flicker frozen. #6128 differs even against itself within one load.
- Traps: an IndexedDB miss waits behind other workers' write transactions
  (69 s of worker time for 9 s of baking); compressing in the same worker
  slows its next bake (1.6 vs 1.1 s); module workers have no import map.
- Open: `writing_7400` (wall text drawn on a main-thread canvas) is not
  identical between loads; grass `stats.ms` is now wall time.

### Exits against doorways (coordinator)

- `tools/exit-check.mjs`: over 34 zones, 5,324 exits — 385 open in another
  wall than their direction, 88 have no doorway at all (an archway link
  drawn at neither end; the compass step cuts through the wall), 36
  openings lead where the mud has only a one-way exit. The Mud School:
  8 doorless exits in four facing west/east pairs (#3702/#3704, #3712/#3714,
  #3743/#3744, #3748/#3752), #3705's north door in its east wall.

## 2026-10-03 — wave 9: every area, one zone at a time

### The flicker the user saw from the start (wave9-zfight)

- Z-fighting, from 13 separate causes, none of them depth precision:
  half-timber corner posts ending in the side wall's infill plane
  (`kit.py`), window surround sides running through head and sill
  (`actors.js`), indoor walls all spanning full width, two street blocks
  both filling a corner, Shire corridor roofs ending on the room's wall
  (the user's "painted board" at #1125 was the walkway's thatch gable),
  vault linings, sewer mouths and floors, dune rims, gatehouse parts, the
  bakery oven, gravel and grass patches. Each fixed by 2–20 mm (one 0.11 m)
  or by letting one piece own the joint; no polygonOffset.
- Home zone sweep (578 rooms × 4 headings × level/up): 829,498 → 38,292
  flicker px; median per room 180 → 18. User's spots: 12,585 → 158 and
  15,378 → 7. School, Arachnos and High Tower down 43–91%.
- The plain stone room kit asked for `corner` instead of `wall_corner`, so
  its corner pillars had never been placed; they are now (a visible
  change), and it still asks for `roof` instead of `wall_roof` (left alone).
- Remaining: #5022 fungus on the cave wall (4.2k px), wood-on-wood in
  benches, sewer tunnel undersides, the High Tower door frame, and a
  fountain reading ~5k px only in a full sweep (23 px from the same camera
  directly). A chimney block floats inside #1125.
- Regenerating some Blender modules changes models outside the work
  (`statue_worm`, palms, cushions, refuse heap): their committed `.glb` is
  out of date against its source.

### Zones (wave9-zones)

- All 44 areas in `area.lst` load at boot; 1,856 mobiles, 1,440 of them
  outside the drawn zone with a room and no position, moving room to room.
  Engine cost 0.23 ms/pulse in node against 0.13 for nine areas; 0.33 vs
  0.31 ms/frame in the browser. 34 zones: home (nine areas), Ofcol + New
  Ofcol together, every other area alone; 86 crossings, all checked by
  world-check to land in a placed room.
- `layoutWorld` gained `roots`: arrival rooms the zone's start cannot walk
  to (High Tower, Miden'nir, Moria, Redferne). Home layout unchanged room
  for room, Midgaard 93%, mean 94.6%.
- Crossing: home → school 0.9–1.1 s ready, school → home 3.7–4.0 s (build.js
  2.7 s of it). Five round trips: geometries/textures/programs flat, heap
  242 → 246 MB levelling off — after six leaks were found that had grown it
  ~190 MB per trip (AO mesh lists, spell auras, sanctuary records, ground
  decals, the title reel, grass shaders patched twice).
- Open: the sky area (all sector AIR, never built); crossings still drawn as
  the old barred gate (build.js should draw an open arch with the area
  name); `actors.js` label canvases are never released (~256 KB per mobile
  name); most new areas are dressed generically — Arachnos is stone
  corridors, the Chapel open streets, Moria has floating rocks.

### Jump and compass steps (coordinator)

- Every jump peaked at 0 cm: the frame that set the velocity still read as
  grounded by height, and the next frame zeroed it. Rising now never counts
  as standing.
- A compass glide was a straight lerp with no collision — 1.63 m deep
  through the Market Square plinth. It now asks nav.js's grid (held to the
  cells the line crosses) and grazes edges by ≤0.18 m.

## 2026-10-03 — wave 8: a recipe's env, made to count

### Sanctuary you can see from across the square (wave8-sanct)

- The old aura was a soft rim on the body's own edge: a sticker-thin
  outline that vanished on white clothing. Now a backface-only shell
  pushed out along the normals makes a white-gold mantle just outside the
  silhouette, a soft breathing pool of light on the ground (decal mode 8,
  strength tied to exposure: ~0.12 at noon, ~0.42 at night), rising motes,
  a swell on cast, a flare on an absorbed blow, a 1.6 s fade on expiry,
  and a breathing screen-edge tint in your own view. RGB ≥ 250 inside the
  figure box: 0–1 new pixels in every scene.
- **A halo has to widen with distance.** A fixed 8 cm is two pixels at
  20 m; 7 cm up to 24 cm, scaled down for small figures, and its intensity
  falls up to 60% with distance × darkness, or a night figure becomes a
  black cut-out in a white blob.
- **A backface shell draws over the body's own folds** (bright scribbles
  through the Mudmonster). The render targets have no stencil, so the
  shell's vertex stage pushes it 0.35 m back along the view ray: any shell
  in front of the body fails the depth test. Signed `n·v` keeps folded
  pieces from lighting up.
- The first ground ring had ticks and a hard double edge and read as an
  RTS selection marker: light on the ground has to look like light.
- `decal()` may steal any slot ≥ mode 3, so the ring checks ownership
  every frame. A fade-out cannot be measured with one `update(0.016)`;
  step the clock.

### A help screen (wave8-help)

- `?` and `F1` open `src/help.js`, a self-contained module with its own
  capture-phase keydown listener (it swallows keys while open, holds
  `state.paused`, re-locks through `player.requestLock()`). It touched no
  existing module, which is what let it run beside two other agents.
- The skill-bar rows are read from `game.actions()` at open time — the bar
  is built per class, and the first version's hand-written "kick, backstab,
  … in order" was wrong for every class.

### env on world materials (wave8-env)

- **The bug.** Under r185 every material without its own envMap has its
  `envMapIntensity` overwritten by `scene.environmentIntensity`, so every
  `env` in `textures.js` had been decoration since the upgrade — only
  dress.js honoured it. Fixed with a `dikuEnv` uniform applied to
  `radiance` in `decorate()`, and `honourEnv()` for everything decorate()
  does not reach (decals, `TAG_MATERIALS`, fountain water, window glass,
  the cloned `fur-sleek`, the held-weapon clone — whose ×0.7 had never
  applied because the clone lost the hook). Assigning `scene.environment`
  per material was rejected: it replaces the hour's intensity instead of
  composing with it, scales the diffuse sky too, and needs updating on
  every sky rebake.
- **A/B at birth, same frozen frame** (separate page loads drift ±4 luma
  from animation — the instrument is: freeze, read with every
  `envMapIntensity` forced to 1, read again): cobble 0→1.15 changes 49% of
  the 3014 noon frame by +5.4 luma; iron 1→1.4 +4.6 where seen; plaster
  0.7 / thatch 0.55 −0.5 (matte); wet cobble in rain 45% of the frame.
  Sewer 7009/7110: 0 px.
- **Relight.** Foliage, bark and duff had been written at 0.3–0.45 while
  the number did nothing; with it biting, the forest went blacker (RGB 0 at
  6128 dusk up), so they rose to 0.55–0.85 and the Douglas-fir furrow
  `0x160e0a` (0.6% albedo, darker than soot) to `0x26180f`. Net: sun share
  at noon 72.6 → 72.3%, town frames within ±0.7 luma, 6128 dusk RGB 0
  1.74 → 1.44%, graveyard RGB 0 0.037 → 0.011%, torsos unchanged against
  walls (≤0.8 sRGB step), draw calls/triangles/programs identical.
- **Wrapping an `onBeforeCompile` needs its own program key.** three's
  default key is the hook's source; every wrapped material would share the
  wrapper's source and one program.
- **`buriedTwin` must treat an `honourEnv`-only material as plain**, or it
  takes it for someone else's shader and the sky shows underground.
- Still open: forest RGB 0 at dusk (1.4%) is GTAO on sRGB-1 needles —
  0.00% with AO off. And underground noon-vs-night is **not** zero on main
  either (~95k px at 7009, bloom at 0, same before and after this change):
  the hour still reaches buried rooms by some path not yet found.
- `probe.js` `H.classify` throws on sprites (raycaster without a camera).

## 2026-09-28 — wave 7: below and inside

### Outdoor script time (wave7-cpu2)

- **V8 boxes a double passed to a function it doesn't inline.** Every sphere
  test passing four numbers allocated; hot tests now take `(array, offset)`.
  Graveyard allocation at the cap 79 → 34 MB/s.
- **One 26 m grid over all static instances and batch pieces** (~1,470
  cells) replaced 7,700 per-mesh buckets of ~2.5 instances each; standing
  still skips the sweep when nothing it depends on changed.
- **Draw order decides which coplanar surface wins.** Merging regions per
  zone would have cut graveyard calls 521 → ~457 but moved 350–1,800 pixels,
  with every cull decision identical; rejected by the zero-pixel rule.
- **A cull-order A/B must restore full instance buffers first** and clear
  each batch's `_seenStamp`, `_cullCamera` and `_indirectMine`, or stale
  state hides real differences.
- **Headless rAF runs at 120 Hz**; script per frame at the 30 fps cap is
  ~1.4× the uncapped figure — always say which was measured.
- Script time −25 to −45% outdoors (graveyard 9.4 → 7.0 ms at the cap,
  Market 8.9 → 5.8), frame interval p90 33.5 ms at the 30 fps cap, 0 pixels
  changed over 27 cameras. Left: ~70 program switches a frame where one
  material is drawn by batched, instanced and plain meshes.

### The Shire, stairs and the district's blood (wave7-fittings)

- **`timber` is a wall pattern, not a wood.** On a beam or post it shows a
  random crop of plaster and braces — white-and-brown barber poles on every
  stone doorway in Midgaard. Anything smaller than a wall is `oak`/`wood`.
- **grass.js grows blades on every upward grass surface not marked indoor**,
  so turf running over a room grew through Bag End's ceiling (`addTurf`
  splits and marks those triangles). It treats a surface as covering the
  lawn only above 8 mm: lay floors 12 mm up.
- **An outdoor roof built inside a walled-room loop inherits the indoor
  flag**; clear it for roofs and hills.
- **Every single-cell corridor between rooms is a 13 m shed** with walls on
  the cell edges; hills and roofs can't cover it, so Shire passages are
  narrowed to tunnels under turf or thatched walks.
- Indoor rooms without a trade drew from the outdoor clutter list — the
  cartwheel in the Shiriff Post, nettles on floorboards. They get a
  household list now.
- The Shire: thatch-and-turf roofs, round painted doors, round windows with
  flower boxes, smials as hills with stone faces, fenced gardens, the mill's
  wheel. No Man's Land has its watch fires lit at night.

### Every named noun (wave7-nouns)

- Noun coverage in the nine areas 346/386 → 369/386 (`tools/noun-check.mjs`
  with a placement dump from `tools/noun-probe.js`). The temple altar has
  its seated Odin, the firedeath its bed of fire, the entrance its faces.
- **A statue face needs its own ~5 mm grid**; at 14–16 mm, surface-following
  cuts narrower than a cell turn a face into a mask.
- **Carved strips must be laid on everything under them**; a beard strand
  extended past the beard found no surface and hung off the chest.
- **White marble against the temple's white walls vanishes at the far end
  of the hall**; the statue needed a dark cloth behind it.
- **The flame shader reads one scale per flame** — hearth fires have been
  1.9× high, not the 1.15× asked for.
- **The room lookup covers the whole 13 m cell**, forest outside the great
  tree included; an indoor camera spot must be within 4.2 m of the room's
  middle and visible from it.
- Furniture switches off past 32 m, so a focal piece seen down an axis is
  placed with the walls (`put(…, { far: true })`).

### Metals, bark and stone (wave7-materials)

- **three r185 overwrites `envMapIntensity` with `scene.environmentIntensity`
  on every draw for any material without its own envMap.** Every recipe's
  `env` has had no effect on world materials; only dress.js, which reads it
  into its own uniform, honours it. (Correcting the earlier line in this
  log.) Making it work would relight the whole world — a decision, not a fix.
- **A glTF model has no `aIndoor` flag**, so a sconce on a tavern wall
  reflected the open sky. Indoor placements get a copy of the geometry with
  the flag; "indoor" comes from the walls (`openAir`), not the mud's INDOORS
  flag, which covers ~44 Haon Dor forest rooms. Indoors, reflections lose
  the sky's hue entirely — a metal has no diffuse to hide it.
- **A height step of ~0.005 per texel already tilts a normal 45°.** The
  pumice walls and blue joint lines were the normal map (confirm with
  normal strength 0). Still steep: rooftile 77°, thatch 73°, mail 85°, rope
  75°, dirt/gravel 66°.
- **A creature's coat multiplies its recipe texture**; ooze averaged 0.37,
  so the Mudmonster came out at 3% albedo. Make such textures near-white.
- Bark tiles halved, normals halved, oak ridges 3 × 27 cm, plate ends
  staggered so trunks don't read as thatch.

### Spell source, stalled melee, the fountain (wave7-combat)

- **`game.js`'s player position is the eye; a mobile's is its feet.** Any
  reach to a mobile must subtract 1.72 m, or MELEE 3.2 is 2.7 along the
  ground — the bartender fight that stalled for 9 s with no events.
- **A hand-relative offset is rotated by the hand's quaternion before the
  camera's.** Check by projecting both points to the screen; the cast point
  sat ~100 px above the fist.
- **A curve's first control point decides where it heads first**; a
  sideways bow 0.6 m from the lens leaves the frame and comes back as a
  beam from the sky.
- **Pushing out of a box or circle towards its centre has no sideways
  component**; a round obstacle needs an explicit sidestep (`skirt()`), or
  held W stops dead at the fountain.
- Deterministic 60 Hz sequences: override `requestAnimationFrame` and
  `performance.now` in the page and set `quality.preset.fps = 0`.
  Sanctuary test: `tools/judge/sanctuary.js`.

## 2026-09-28 — wave 6: what the rooms say they are

### Main-thread CPU (wave6-cpu)

- **three r185 checks `object.colorTexture` for BatchedMesh, which does not
  exist** (it is `_colorsTexture`), so every batched draw without instance
  colours counted as a program change: ~160 `getProgram` calls a frame,
  31 ms/s and ~20 MB/s of garbage at the Market Square. A getter on
  `BatchedMesh.prototype` fixes it. Count program changes before blaming
  draw calls. three's opaque sort also ignores "batched"; `opaqueSort`
  adds it.
- **three recomputes the matrices of hidden subtrees.** ~15k of 17k scene
  nodes are bones of figures hidden past range — 64 ms/s. A hidden figure
  now holds its descendants until it is shown (`holdWhileHidden`).
- **Measure CPU per second of wall time, not per frame**: at 10 fps a frame
  costs about twice what it does at 30, because the processor is barely
  kept busy.
- **Freeze `performance.now`, `Math.random` and `Date.now` for pixel A/B**;
  otherwise some cameras differ by 5–80 px between two renders of one frame.
- Main-thread CPU −18 to −33% in every playing state (standing still at
  #3014 284 → 222 ms/s, walking 359 → 286). Remaining largest non-render
  cost: cull.js (~22 ms/s standing, ~40 walking) and occlusion.js.

### Impostors, occlusion and the stutter (wave6-perf)

- **The number of visible lights is part of every shader's key.** Toggling
  a pooled lamp's `visible` recompiled everything in view — a 517 ms first
  step at #5028. The light count now moves in steps (0/2/4/8/all), each
  compiled at load; keeping all lights on costs ~5 ms on grass.
- **`compileAsync` must run with the composer's render target bound**, or
  every program comes out in the wrong colour space and none is reused.
- **three's `readRenderTargetPixelsAsync` leaves its pixel-pack buffer
  bound while waiting**, and every other `readPixels` in that window fails
  silently. Use `occlusion.js`'s `readPixelsAsync`.
- **Leave a card's averaged normal unnormalised**; renormalised it lit 9%
  too bright.
- **p90 right after an idle pause is the GPU clocking up**: the first frame
  after 100 ms idle ran 22–41 ms against 9 steady. Discard ~20 frames.
- The sewer drew the forest overhead because the actors' trees weren't
  under the zone groups; #7201 1,008 → 244 calls. Far trees are cards baked
  at load from 8 bearings × 2 elevations, dithered 80–95 m (`?lod=off`);
  whatever a depth pyramid of the static world hides is skipped
  (`?occlusion=off`). Market 751 → 420 calls, 6.44 → 1.84 M tris; Haon Dor
  1,119 → 348, 13.4 → 3.5 M.

### Rendering correctness (wave6-renderfix)

- **Anything below ground must be dressed as buried, not only the sewer's
  recipes.** Marble, door leaves, items, props, furniture and figures were
  lit by the sky underground; 40 underground rooms differed noon-vs-night
  by 3.70 mean luma, now 0.13. `buriedTwin(material, { sunless })`.
- **Things that take no shadow get the sun through the rock** — door leaves
  and skinned bodies were lit by the noon sun 7 m down. `sunless: true`.
- **A thin line on the sky may be real geometry far away.** The "smoke
  line" was the #3120 chain. Hiding children under `surface` does nothing,
  because zone routing turns them back on each render; go one level down.
- **A glowing shell brightest inside its own outline draws a ghost copy.**
  Sanctuary sits 1.2 cm off the skin and lights only the silhouette edge.
- **Covered corridors met above-ground rooms with an open 0.8 m slot each
  side of the doorway** — the sky through the temple wall. `closeCorners`.
- Outdoor figures and the first-person hands get a night fill
  (`OUTDOOR_FILL = 1 - daylight`); a night cityguard 53% → 7% of pixels
  under luma 12.
- In probes, re-render with everything visible before a screenshot: with
  the loop halted the shot is the last frame drawn, maybe with things hid.

### What the rooms say they are (wave6-proseshell)

- **A cloned material keeps its maps but not its `defines` or
  `onBeforeCompile`.** A tinted stone door lost `DIKU_BURIED`, reflected the
  sky and came out white underground. Copy defines, shader hooks and
  `defaultAttributeValues` onto every clone.
- **Anything on a raised floor needs `platform.base` set to the level it
  rises from**, or nav marks it blocked and figures stay at level height;
  `wallNear`/`clearOf` must measure from the raised ground or leaning breaks
  (the temple leaner went 62/80 → 0 until they did).
- **Cracks drawn from Worley cell edges read as crazy paving**; threshold a
  smooth field at its middle for wandering hairlines.
- **Clutter hung in a rock cave sits on the lining's crowns (5 − 0.86 m).**
- `readShell` is asked of rooms only; a passage takes
  `pickMaterials(room, area, true)` or it inherits its end room's walls.
- The temple stands on a 1.2 m podium and not higher because the cull's eye
  sample sits at the level's base + 1.72 m. Boot +1.2 s (murals 168 ms,
  faces and blood ~70 ms, three new bakes ~250 ms).

### The first minute and the melee (wave6-playfix)

- **Clouds and haze must be scaled to the sky's brightness.** The noon sky
  is ~3 in linear units before tone mapping, so a white of 1.0 is a grey
  smudge; lighting a cloud by the sun makes it black against the light at
  dusk.
- **Floating text must be clamped against the panels**, not only kept apart
  from itself — pushing numbers upward to avoid overlaps is what walked them
  onto the minimap. Samples on a panel: 18 → 0; foe plates 75/135 → 0.
- **An empty-handed overhead chop reads as a held object**: the zombie's
  "bow" was its raised bare forearm. Unarmed figures use the low blow.
- **Scale body parts with uniform bone scales only**; a non-uniform parent
  scale shears its children as they rotate. After shortening legs, lower
  the body and shorten the stride by the same factor (halflings 1.06–1.11 m
  with their own proportions).
- Two judge findings were timing, not bugs: the "misplaced" fireball was
  still in flight, and the "faint" spells were still in their 0.62 s
  wind-up. Check a frame's time against the event before chasing it.
- Melee standoff 2.0 m from the camera, the shield held 70% to the side
  outside `block`; you start facing the first exit that leads outdoors.

### Nature and terrain (wave6-nature)

- **The height-to-normal bake is steep**: a height step of 0.04 already
  tips a normal past 45°, so a recessed bed joint turns the top of every
  course into an upward strip that catches and reflects the sky — the blue
  lines in the burnt district. Confirm with `normalScale = 0`.
- **A shader projection must include the instance matrix**; the existing
  surface-position value leaves it out, which is fine for mottling and
  wrong for projecting onto instanced rocks (`triplanar`).
- **Moss or a cap built as a second mesh always shows an edge.** Grow it in
  the shader from facing and noise (`moss` 0–1).
- **Geometry that should shade smooth must compute normals while still
  indexed and go in with `normals: true`**; the batcher unrolls the mesh.
- Burned is cold char; only prose that says the floor is hot keeps glowing.

### Set pieces from the prose (tools/blender/setpiece.py)

- **Blender's front is three's +Z.** The glTF exporter maps Blender −Y to
  three +Z, so kit.py's old comment ("front at −Y becomes three's −Z") was
  wrong; `FACE_ROT[d]` turns Blender +Y toward d. `localBox()` in build.js
  converts Blender-frame boxes to world colliders.
- **Seen from a fortress's gate, east is the viewer's left** (Blender −X);
  the "northeast" tower first went up on the west.
- **A raised drawbridge must be shorter than its arch**, or it hides the
  lowered portcullis the prose also asks for.
- **The albedo lift takes a raw 0x2f to ~0x59**, so a "black" stone needs
  block colours of 0x12–0x1f. Cellular ridge lines in a glossy material's
  colour or relief tile into a crackle net; keep them in roughness only.
- **The underground `caverock` renders as a dark slab in daylight**; outdoor
  reuse of cave pieces swaps it for `crag`.
- The Market Square statue is what its own description says it is: the
  Midgaard Worm coiled round the Palace of Midgaard.

## 2026-09-27 — people, animals, and a town that walks

Five agents in parallel, each in its own worktree with its own port and a
headless GPU Chromium (`/tmp/pw/shot.mjs`, Playwright over Metal), because the
shared chrome-devtools and Blender MCP instances serialise everything. Blender
runs headless per agent: `Blender -b --factory-startup --python-expr …`.
`lib.py` had the main checkout's path hard-coded, so a worktree's models
landed in the wrong `assets/`; it derives it from `__file__` now.

### Motion (src/nav.js, src/motion.js)

- **Stride is the median backward speed of the foot that is low *and*
  moving back.** On the old clip the swinging foot passes lower than the
  planted one; a height-only test gave 0.16 m per cycle. The mean runs
  25–35% fast because of heel-off; a multiplier sweep put the minimum slip
  at the median.
- **Pace comes from the rig, not from a constant.** A duck at human pace
  needed its walk clip at 7× speed. Pace = stride / cycle length.
- **Two passages can share a street cell.** `passageAt` names one owner and
  build.js builds the cell twice. Before the room rule was fixed, 78 of 179
  room changes went through a third room.
- **Axis-aligned boxes round rotated props seal trails shut.** Use the
  rotated footprint.
- **`RenderPass.clearDepth` clears before `setRenderTarget`,** so it clears
  whatever target was bound last, not its own.
- **A swing in progress has to win.** A flinch laid over a swing cancelled
  the blow about to land, and the next beat's wind-up cut the first swing
  off before its hit frame.
- **Merc resolves a whole round on one pulse.** Every event needs its own
  presentation beat or four blows land on one frame.
- Measured: 60 s over six areas, 249 figures, zero frames inside a wall
  collider, sideways drift 0° at p99; 10 minutes of Midgaard headless: 161
  room changes by 23 of 71 mobiles, sentinels and shopkeepers never moved.

### Animals (tools/blender/beasts.py)

- **Blender 5.2's glTF exporter writes white vertex colours for every
  material after the first** in a multi-material mesh — the eyes came out
  as white marbles. One object per material.
- **Smooth-blending chain segments end to end makes a bead at every joint.**
  Join a chain with a plain minimum, then blend it into the body.
- **A distance field returning 1e3 outside a part's box breaks marching**
  unless every step is capped — one eye came back 269 m up.
- `export_force_sampling=False` and linear keys halved the files.
- 15 bodies, 2 draws each; Shire barn with 14 animals 5.0 → 4.9 ms.

### Grass, bark and leaves (src/grass.js, wave5-ground)

- **Camouflage came from bump detail, not colour.** The grass colour varied
  4%; a strong fine bump made 28% of lit variation. The forest floor had the
  same fault. Measure the rendered frame's variation, not the texture's.
  Close turf at #1128: 24.7% → 7.9%.
- **Alpha-tested textures need coverage-preserving mips**, or a meadow or a
  fir crown thins to nothing with distance. Every `cutout` recipe now gets
  them automatically.
- **Cut-out foliage in the AO pre-pass darkens itself** — a field of cards
  occludes itself, and under overcast that is most of the light. Grass
  supplies its own pre-pass material (`userData.aoMaterial`) that stays out.
- **Chevron bark came from projecting each trunk facet on its own slant**
  and a bark texture that didn't repeat vertically; trunks are 16-sided now
  with bark wrapped up them.
- **Distance hiding must only undo what it hid itself**, or it re-shows
  blocks the visibility cull hid behind walls.
- Blender: re-read mesh data after switching edit mode; a reference taken
  before pointed at the UV data. When sampling a big triangle cell by cell,
  don't count coverage twice.
- 512k clumps as one mesh per 24 m block, 1.5 s to build, +0.3–0.6 ms and
  ~+15 calls a frame; `diku.built.grass.still = true` for pixel diffs.

### Measured visibility (src/cull.js)

- **Visibility is measured, not declared.** For the camera's cell the solid
  world is rendered as distance cubes from 11 points; every sight line that
  leaves the cell unobstructed marks an opening, and outside things draw
  only through those openings. A shell with a gap in it only ever culls
  less, so nothing else has to cooperate. ~38 ms per cell, spread 1.5 ms a
  frame. 408-view sweep: 766 → 373 calls, 10.7 → 3.6 M triangles, 90 → 0
  views over 1,200; 136 composited-frame diffs 0 pixels apart from 1–4
  pixels through hairline sewer cracks.
- **A view-dependent cull must never drop shadow casters**: the shadow map
  is reused while you turn. three builds the main draw list before the
  shadow pass, which is what lets hidden objects be put back for it alone.
- **An instanced mesh's bounding sphere spans a whole 832 m region**, so
  three never frustum-culls it and it draws every instance into the shadow
  map; cull per instance.
- **The GPU here waits on draw calls, not triangles**: hiding all foliage in
  the heaviest forest view saved 0–2 ms of 15–17. No foliage LOD yet.
- Measure cubes against the cell and its neighbours only (32 → 8.8 M tris);
  they must see 40 m or they cut rays short and invent leaks. Disposing a
  geometry that shares buffers with a batch frees the batch's too. three
  picks winding per object, so mirrored instances need their own mesh.
- The #3005 archway was the "up" exit to "In the air…", which is never
  built; it is gone. Dusk bloom veiled half the bog because the whole sky
  quarter round a low sun was over threshold; the visible sky is capped
  below it at dawn and dusk except the disc and a thin ring.

### Figures that read indoors (dress.js, motion.js)

- **(Wrong on world materials under r185 — see wave 7.) A recipe's `env` scales the diffuse sky light as well as reflections**
  (three's `envMapIntensity` does both). Wool at 0.22 against the wall's
  0.72 gave a coat a third of the wall's light — indoors nearly all the
  light there is. People now take 0.75 of the sky like the walls; `env`
  only affects shine.
- **A colour multiplied over a texture averaging 0.56 comes out at half the
  albedo it was given.** Garments now average to the colour they're given.
- **A material without the indoor/underground treatment is lit by the sky
  wherever it stands** — underground at night, black. Figures share the
  walls' treatment through `SHARED_LIGHT`.
- **Separation pushes read as sliding.** Spend them on the body that is
  walking, never push backwards, stop a step before overlap. Barn: backward
  speed 0.6 → ≤0.08 m/s, turn rate capped at 150°/s.
- **An upward ray does not reliably find the roof it is under**: 525 of
  2,800 went through a sewer vault. Cap anything placed from one.
- Secretary torso vs wall 19/34 → 46/28; torsos under luma 8 at dusk
  54–99% → 0–10%. The "black band across the eyes" was a dark fringe
  hairstyle level all round at eye height.

### Props from the prose (src/clutter.js, tools/blender/clutter.py)

- **A doorway wall has no collider beyond its jambs**, so measuring outward
  from the room centre found the "wall" at 6.2 m. Clamp walled rooms to
  ROOM/2; the stone and temple kits' inner face raycasts at 5.13 m.
- **Gold at metalness 0.9 renders black in a dark lair**; a heap needs the
  less metallic `coin` material and a light of its own.
- **Props placed through build.js's `instances` above ground draw behind
  walls from the street** (+22 calls in the Market Square); route indoor
  props through the furniture batch, which switches off past 32 m.
- The vocabulary reads prose, extra descriptions and fixed objects, and its
  reject list is as long as its match list ("no …", "has been stolen",
  "entrance to the tomb", "well-paved", "chain mail", "your chest").
  `tools/clutter-check.mjs [--all | --kind X]`; `diku.built.stats.clutter`.
- Blender's vertex-colour trap struck again (every painting blank); colours
  go out as the `_col` attribute, as people.py does.

### Room shells by kind (src/shells.js)

- **three puts only a front-sided material's back faces in the shadow map**,
  so a 3 cm ledge on the inside of a stone-kit wall was "shaded" by the
  wall's own inner face — inside the shadow bias — and came out lit: the
  judge's white streaks along the mortar, and at dusk whole courses of the
  Park Cafe lit by the sun through a closed room. `shadowSide = DoubleSide`
  on every baked surface. Find such leaks by setting `sun.intensity = 0`.
- **A forest fir's crown reaches 3.6 m × its scale** (up to 2.6×), so a tree
  a whole cell away grew through the cabin's logs. Check planted trees
  against walled rooms' boxes, not cell edges.
- The shell is chosen from name and prose, never the sector (the sector
  lies — LEARNINGS' sewer round); rooms off Bag End inherit the smial shell
  through the door they share. `tools/shell-check.mjs [--table]`.
- New hooks: a surface generator may set `s.emit` and a recipe `glow` for
  an emissive map (the lair's glowing floor cracks); `Batcher.add(…,
  { keepUv: true })` for curved surfaces with their own UVs;
  `ceilingOf(room, cell, layout)`.

### Text that is never cut, and a title that shows the world (hud3)

- **Text typed out over time is laid out over time**, so every still and
  every layout measurement caught the room description half-written — the
  judge's "cut mid-word". Lay text out whole; animate only how it is shown
  (a CSS mask sweep that runs even with the render loop halted).
- **Combat events wait for their beat**, so after a teleport they appear in
  the wrong room. Clear the queue on a jump, and end a fight when the foe is
  beyond 14 m and neither in your room nor the next (`loseTouch`, Merc's
  stop_fighting without the penalty).
- **`nav.sightBlocked` tests collision boxes, not what is drawn**; to judge
  a framing, raycast `built.group`.
- **The judge's harness hides `#title` and unpauses by hand**; anything that
  runs during the title must stop itself then, or it pulls the camera away
  from every `goto()`.
- Floating combat text: 54 of 81 overlapping pairs over a 15 s fight → 0 of
  80, by moving each new number up until it touches nothing on screen.

### Rigs: grazing, skirts, giants, faces (wave4-rigs)

- **The beast rigs face −Y.** Face angles need `atan2(y.z, -y.y)`, and a
  positive turn about X tips the front down.
- **Neck skinning has to cover every joint.** A neck graded straight from
  chest to top bone folds at the joint it skips — that was why horses could
  not graze. `("chain", …)` weights in `beasts.Solid`.
- **A thigh-twin skirt bone must take over from the hips within ~12 cm below
  the hip joint**; lower, sitting drags cloth half into the seat.
- **Reposing a parent bone moves everything below it.** The troll's hunch
  tipped its feet 3.6 cm × scale into the floor; check foot flatness after
  any repose.
- **`_loft_scale` now refuses a descending table.** The female, wererat,
  mind-flayer and skull tables were top-down and built with one width all
  the way up — the female face had the chin's width to the crown.
- **Cloned textures start at version 0**, which three treats as nothing to
  upload; set `needsUpdate` on the clone.
- Where a planted foot cannot reach, the body dips to meet it rather than
  the foot sliding: every one of the 30 beasts now reports zero walk and run
  slip.

### Furniture by trade (tools/blender/furniture.py)

- **`bmesh … uv.verify()` names a new UV layer `Float2`, and `join()` keeps
  only layers matching the active part's names.** Every timber, prism and
  loft joined onto a box exported with its UVs at (0,0) — flat paint.
  `unwrap()` forces `UVMap`; check any new Blender module for UVs stuck at 0.
- **Frustum culling is not occlusion culling.** Indoor batches drew behind
  walls from the street (+116 calls in the Market Square) until pieces past
  32 m were switched off; instanced repeats of 16+ are never culled at all,
  one bounding sphere covering the whole town.
- **Stone-kit rooms' inner face is at 5.10 m, with buttresses 0.62 m proud
  at ±2.32–3.38 m along every wall** — the Boar's old hearth had one inside
  its fire. Raycast the walls before placing anything against them. The
  fitting frame's "along" axis runs against the world axis on the south and
  west walls.
- The trade comes from the shopkeeper first, the room name second; only
  taverns get tables, and the smithy gets a forge and anvil, not bottles.
  All 197 bench seats raycast at 45.5 cm, so life's seat fit is unchanged.

### Atmosphere: shade, conifers, moon, windows, horizons (wave4-atmos)

- **Outdoor shade was blue because nothing took the sky's colour out of it
  outdoors** — the diffuse sky term was pure open sky with no warm share
  from sunlit walls. Bleaching part of the hue (`setSkyBleach`, 0.55 at
  noon) is enough; lowering its strength is not. #2159 shade B/R 1.71 →
  1.15, reflections keep their blue.
- **A sun below the horizon is not a moon.** At −8° the night light came
  from under the world and no field got any of it. A moon 34° up: graveyard
  #3604 under-8 55% → 8.8%, forest 94.5% → 38.6%.
- **An unlit horizon colour still passes through exposure**; far slopes
  with a colour of their own need a radiance per hour or they are four
  times too bright at night.
- **The AO pre-pass override ignores alpha.** Hiding foliage from it is
  worse (a near bough takes the occlusion of what stands behind); give it
  an alpha-cut normal material with `allowOverride = false`. Text injected
  at `#include <common>` in MeshNormalMaterial's fragment shader is silently
  lost — inject after `uniform float opacity;`.
- **Glass on a solid wall must be opaque**, or the masonry shows through
  the "room behind it". A pane's own offset travels in its UVs, which
  survives batching and instancing; the shader recovers pane centre and a
  per-window seed from it. The day-to-lamp crossover must be gradual or
  every pane is a black room at dusk.
- Conifers: whorls of drooping boughs with folded alpha-cut needle cards
  whose normals point out of the crown, so the tree lights as one volume.
  +1.4–2.4 M triangles in forest and town views, +0.2–0.4 ms.

### Life: sitting, leaning, talking (motion.js)

- **Skinned vertices from `getVertexPosition` are wrong unless
  `skeleton.update()` runs first**; otherwise they use the last render's
  bone matrices.
- **A clip's intended seat height is not the dressed mesh's contact
  height.** The hip joint sits 5 cm above the seat but dressed thighs reach
  11 cm below it; measure the thighs. Sampling every other vertex misses
  armour plates (a knight 4.6 cm into the bench).
- **IK targets must start at the real feet** — the frame that sets up the
  transition is already running; otherwise both legs reach a metre towards
  the world origin on the first frame of sitting.
- **A walk weight that fades in behind the speed slides the planted foot by
  the missing share.** Drive walk/run weights directly from the speed.
- **`items.js` rewrites weapon visibility every frame**; anything else that
  hides a weapon needs its own flag (`stowed`).
- Measured: turning-in-place foot slide 0.35 → 0.00 m/s; seat error −1.9 to
  +0.7 cm over 26 body/seat combinations; figures doing something: Boar
  47% → 97%, Market Square 9% → 50%, 116 of 377 Green Dragon samples
  talking.

### Creatures, second pass (worm, troll, drider, fur)

- **Head shape tables must run in ascending height.** `heads._loft_scale`
  feeds them to `np.interp`, and a top-down table silently returns the last
  factor everywhere: the old troll head was 50% wider than intended. The
  female, wererat and mind-flayer tables are still top-down and were left
  alone so their faces don't move — fix them deliberately, not in passing.
- **Joining meshes fills a missing colour attribute with black.**
- **Bone heat on the troll is fragile**: moving its neck joint 1 cm left
  1,348 vertices unweighted; remesh specks break it too
  (`people.drop_islands`).
- **Transparent effect meshes need `layers.set(OVERLAY_LAYER)`** or the AO
  pass draws them as hard squares.
- **Unlit particles in the ground's own colour are dark smudges on sunlit
  sand**; light them with an upward normal.
- **`fbm` and `cellular` take one period for both axes**, so stretched
  noise that tiles needs separate wrapping per axis.
- Fur UVs now follow the lie of the hair; that, not more relief, is what
  stopped the wolves reading as grey clay.

### Draw calls, interiors and the district finished (wave3-polish)

- **Where the calls went:** one InstancedMesh per chunk per model per
  material — 2,784 world-wide, 962 holding a single copy. Regions of 64
  cells now get one multi-draw batch per material; anything repeated 16+
  times in a region stays instanced, because a batched multi-draw is still
  one GPU draw per piece (~0.5 µs each) and every tree batched cost 2.6 ms
  more than instanced. 16- and 32-cell regions were measured and slower.
- **three gives batched meshes no program variant of their own**, so they
  swap programs with plain meshes of the same material; opaque batches go
  first (`renderOrder = -1`).
- **The AO pass re-walked and re-searched the whole scene graph every
  frame** (3.3 + 2.2 ms of script at the barn). Both skipped now.
- **The shader's world-space mottling ignores instance and batch matrices**,
  so props shade in local space — merging props into world-space geometry
  changes their look.
- **Nothing lights shaded faces at dusk but a very weak sky**; a
  per-material ambient multiplier did nothing. Dark albedos take a per-hour
  lift (`materials.setShadeLift`, `lift: true`, `shadeLift` per time).
- **The blue marble indoors was the sky light's blue**, not the texture;
  indoors it keeps its strength and loses most of its blue.
- Measure with `diku.quality.setScale(3)` so the auto-scaler holds still.
- Results: barn 4,217 → 1,379 calls, 23.7 → 13.2 ms; Hector St 4,765 →
  1,511; graveyard 5,097 → 1,205; Market Square 14–18.6 → 9–11.3 ms. The
  rest is ~300 figure draws per pass and ~50 dropped items.

### HUD and melee feedback (game-ui.js, fx.js, main.js vantage)

- **The ways-out panel listed every gate seen all game**, which is how the
  West Gate showed at the East Gate. A gate counts only in its own room or
  its warden's; the old 18 m radius fired the executioner's line from the
  room next door.
- **Collision boxes do not cover everything you can see** — a temple column
  has none — so a camera's line of sight is ray-tested against the built
  world, and a sight line to a prop stops short of it (the fountain's box
  ends 1.7 m from its centre).
- **Headless timing tests can slow the game** by patching
  `performance.now` in the page; the render loop reads it.
- The shop signs were already modelled beside every shop door, blank; they
  carry the shop's own room name now, 21 signs on one texture, +3 calls.

### Faces and one draw per person (heads.py, hair.py, src/dress.js)

- **Blender 5.2's glTF vertex colour survives only in a mesh's first
  primitive.** Colours travel as the custom attribute `_COL` instead.
- **An offset of a loft or superellipse "distance" is not a real offset** —
  it put a wedge off the chin until the loft's outside distance was fixed.
- **Stepping along a tangent drifts off a convex surface**; hair locks are
  pulled back onto the head after every step.
- **`Material.clone` round-trips `userData` through JSON**, so arrays live
  in a closure, not on `userData`.
- **Skin normal strength 0.28 → 0.07, no world grain**: that alone ended the
  "clay head" read. Eyewhite roughness 0.14 so eyes catch a highlight.
- The build now fails if an arm enters the head in any clip
  (`rig.head_clearance`); the attack wind-up and the neck-rub idle were
  re-keyed against it.
- A person is one skinned mesh, one material: surfaces are layers of a
  texture array and colours a small uniform array. Market Square 454 → 380
  calls; 21 people in the barn cost 49 calls. A decimated copy past 15 m.

### Combat and crowds, second pass (motion.js, fx.js, game-ui.js)

- **A stopped animation action still reports its old weight.** Zero the
  weight before stopping it, or every probe sees ghost weights — which is
  how a corpse kept swinging (attack 1.0 beside death 1.0).
- **Space one attacker's blows at the source (`oneHit`)**, so the text,
  the death and the fall move with the blow. A click followed by a pulse
  put two blows 0.11 s apart and the second landed first.
- **Misses at level 1 are Merc's real numbers**: a level-1 warrior hits
  the cityguard 5.2% of the time. The rules stay; a miss now reads as one
  (the foe leans out, the blade follows through, "miss" on screen).
- **The sit pose's rotation signs are measured off each rig at runtime,**
  not assumed.
- **A board with six materials is six draw calls**; one material with the
  edge UVs pointed at a dark corner of the texture is one.
- Measured: barn overlap frames 61/120 → 5/120; standing still between
  blows 68% → 44%; Green Dragon patrons 0% → 34% seated.

### No Man's Land (hood.are, tools/blender/hood.py)

- **Two areas anchored off the same side of town fight over the same cells
  in a breadth-first layout.** Hood and the desert both leave eastward: 38
  of hood's 72 rooms had a desert room within two cells, and the desert's
  river caves ran through the district. Count other-area rooms within two
  cells of each area's rooms; `LAID_WHOLE` in layout.js lays such an area
  on its own and sets it down whole on free ground along its anchor. Wall
  Road becomes a 250 m street, which its prose supports.
- **A dark albedo must be checked after dusk.** Soot at 0.10 went to pure
  black in shade; find what is black by raycasting the pixels that read 0.
- **Distance culling needs an A/B by hiding and diffing pixels.** Hood
  cost 2,116 draw calls in the Market Square with nothing on screen; drawn
  within 180 m in 8×8-cell chunks it changes 0 pixels there.
- Gang territory comes from the prose, not the resets: the prose puts the
  Trolls north of No Man's Land and the resets put the ogres there.

### Monsters (tools/blender/monsters.py)

- **A leg that splays sideways must be rolled so its local X is the normal
  of the leg's own plane**, and the IK must build its frames the same way.
  The quadruped convention (X on world X) twists a spider's leg about
  itself as it swings.
- **A sideways yaw on a steep neck bone is a lean, not a turn** — that
  rotation applies before the pitch. Curl a neck by pitching it.
- **A coat's darkest mask has to stay above about 0x30**, or occlusion
  rounds a black coat to RGB 0: 1% of a morkoth frame was pure black,
  0.04% after.
- A light-pool candidate may carry getters for x/y/z, so a moving creature
  (the Will-O-Wisp) carries a real light; the pool buckets it by its load
  position.
- Vocabulary over all 45 areas: 105 → 158 creature matches, every earlier
  match unchanged. `wererat` came off the reject list because its own
  description says it looks like a rat "except that it is standing".

### The rest of Merc (src/rules/, save.js, console.js, items.js)

- **Anything that creates a mob or object at boot or reset shifts the fight
  rolls** unless it draws on its own generator; `wake(slot, rng)` takes
  one, and resets and the mayor use the wandering generator. Otherwise
  magic-check's sanctuary check broke on an unrelated change.
- **In first person a kick only enters the frame once the foot is above
  waist height.**
- **The library's flat materials carry a colour of their own**, so vertex
  tints multiply down to near black.
- **The right-hand column overflows at 720p**; the log gives way while the
  target panel is up.
- Merc's command table is kept in its original order because the
  abbreviations resolve by order; the 90 socials are generated from
  `interp.c` by `tools/gen-socials.mjs`, not transcribed.
- A dead mob returns in its own body once its corpse is gone — the body is
  the corpse — and walks in from a street.
- 16 dropped items in view: +142 calls, +0.78 ms.

### Spells (src/magic.js, src/spellfx.js)

- **Additive effects over sunlit ground only bleach towards white.** Give
  emissive particles a share of cover — premultiplied colour, blend ONE /
  ONE_MINUS_SRC_ALPHA, alpha = a × occlusion. That is what made fire read
  orange at noon.
- **three's ACES does `color *= exposure / 0.6`.** Author effect colours in
  display units and multiply by `0.6 / exposure`; the bloom threshold in
  those units is about 12 at noon, 23 at dusk and 4 at night.
- **An effect light toggled by `visible` changes the light count and
  recompiles every lit material mid-fight.** Two pooled lights stay in the
  scene at intensity 0; ~0.12 ms each at 720p.
- **Aura shells on every mesh stack rims and turn a figure to glass.** Only
  skinned meshes over 150 vertices, lit on the silhouette.
- **A ribbon has to be capped in angle, not only in metres.** A 1 m glow
  half a metre from the lens covers the frame and reads as a flat pasted
  strip — the second judge's "flat camera-facing ribbon".
- **One broad soft glow sprite over a volumetric shape erases its surface.**
  The fireball read as a peach-coloured egg, and hid its target at night,
  until that sprite went; the point light does the lighting.
- **The runtime fbm noise is mostly mid-grey.** Stretch it around 0.5
  (×2.4–2.6) or every flame edge comes out as cotton wool.
- **A particle stream needs a hold phase, and spawns spread along one
  frame's travel**, or it dies before crossing the room and reads as beads.
- **Measure frame time with base and branch alternated, each against its
  own idle.** With other agents on the GPU idle moved from 7.4 to 12 ms.
- Aim things that fly at the player 0.8 m ahead of the face, burst them at
  2.6 m, or the frame blows out.
- Fireball at night 6.4 → 7.7 ms median; sanctuary on the target costs
  nothing measurable.

### Sewer and desert (tools/blender/sewer.py, desert.py)

- **`visible = false` also hides a group from the shadow pass.** With the
  town hidden, the noon sun lit a lair three levels down (luminance 111
  against 30). The world is split above/below ground and each half drawn
  only when the camera could see it — the sewer cost 985 draw calls in the
  Market Square without a visible pixel — but every half is shown for the
  shadow pass.
- **The night sun is the moon at -8°, a light from below the world.**
  Underground it drew blue lines down every corner; buried surfaces ignore
  any sun below the horizon.
- **Metal underground is RGB 0.** A metal only reflects its surroundings and
  there is nothing bright down there. Rust, not iron.
- **The gap between a room's wall and its cell edge beside every doorway**
  faces a neighbour in town and showed the sky underground; buried rooms
  close it.
- **The area flags lie.** 170 of 177 sewer rooms are DARK, 26 drains are
  sectored FOREST (and were planted with firs), exits to room -1 mean no
  exit, and "Strange Glowing Sand" is INDOORS but open desert.
- **Sand ripples as colour or strong relief read as zebra stripes** under a
  low dusk sun.
- 507 rooms (was 285), MAX_ROOMS 560; world build 146 → 255 ms; Market
  Square 748 → 863 calls before the split's remaining cost (the sewer's
  mobiles, still drawn under the street).

### People (tools/blender/people.py, src/people.js)

- **The exporter writes a key at frame f to time f/fps.** Clips keyed from
  frame 1 hold their first frame and hitch every loop; bake from 0.
- **It bakes a `.scale` track on every bone.** Strip them at load, or a
  child's bigger head is reset to 1 every frame.
- **three drops the dots from bone names** (`grip.R` → `gripR`).
- **`Box3.setFromObject` on an unposed skinned mesh is NaN**; use the
  geometry's bounding box.
- **Decimate's vertex-group weight is violently non-linear**: 0.97 against
  1.0 already keeps 70% of that side. Search for it.
- **Bone heat fails on tiny loose islands**: bind the trunk alone, weld the
  head rigidly.
- One skeleton shared by every mesh of a figure uploads its bone texture
  once; materials cached by surface and colour. Market Square people cost
  0.56 → 0.87 ms for 2.6× the triangles.

## 2026-09-07 — six areas, and the judge's third round

The graveyard joined, the marsh became a bog, the Shire became halfling,
Haon Dor got its cabin and its forest floor — and an independent judge
round found the two systemic faults nobody had measured: noon shade and
a wetness system that had never worked.

### Choosing and joining areas

- **Measure the seam's sector pairs, not just the anchor count.** grave.are
  joins on one horizontal anchor like the book says, but the decisive
  number was different: 18 boundary contact pairs, every one park/field/
  water, zero interiors — the only clean seam in the world (midgaard↔shire
  has 7 indoor contacts, marsh↔trollden 8). And a new area can *improve*
  the town it joins: the layout reshuffle in the park corner turned one
  portal into an alley and lifted Midgaard's own walkable 92.5% → 93.5%.
- **world-check now guards MAX_ROOMS out loud.** The guard was proven by
  lowering the cap in a scratch copy: at 260 it names haon 66/71, marsh
  1/18; at 200, marsh 0/18 and trollden 0/5 — exactly the silent-truncation
  failure it exists to catch, now an exit code instead of a mystery.

### Prose-driven predicates

- **Test the vocabulary over all 45 areas before shipping it.** `pond` and
  `murky` took Midgaard's park pond into the bog set; `chapel` matched a
  street in hood.are; `den` as a substring matches "Gamgee Resi**den**ce".
  The reject-list (`BOG_NOT`, name-only matching) is as load-bearing as
  the match-list, and each word earns its place by a 45-area count.
- **The sector code lies and the prose does not.** Bog rooms sectored
  MOUNTAIN, tombs that miss the `crypt` vocabulary, "A Gravel Road" with
  no gravel — the mud's authors wrote the truth in the name and
  description and mis-set the enum. Every treatment this round keyed on
  words, with the sector as a hint at most.

### Measurement

- **A vertex census lies about surfaces — twice in one day.** A log-cabin
  gable read "open" counted by vertices (a log wall's vertices sit only at
  the ends), and the roof-overhang probe said "0 cells affected" because a
  prism has six vertices and none in the middle. Sample triangle surfaces,
  or raycast; never count corners.
- **The sun's shadow map follows the last rendered camera.** `goto()`
  *after* `applyTime` leaves the new position outside the shadow frustum
  and every shaded face reads lit — one whole set of numbers was wrong
  this way. Camera first, then the hour, then let a frame render, then
  freeze and measure.
- **"Placed" is not "reads".** Wave 3 planted 146 headstones and the judge
  photographed an empty lawn: mown grass under them, street barrels on top,
  and an over-cautious edge clearance that left 7.7 stones per 169 m² cell.
  Density, ground and de-cluttering are one feature; the count alone proves
  nothing a viewer can see.

### Light

- **The missing term at noon was ground bounce, not more sky.** Raising
  `env` to 1.35 does fix the 24:1 shade crush — and flattens cast shadows
  from 8.4:1 to 2.2:1, a sunny day with no shadows in it. A
  `HemisphereLight` with a black sky half and a bright ground half is the
  bounce term by construction: walls get half, undersides all, shadowed
  paving nothing. Measured: shade ratio 24:1 → 5.2:1 with the cast ratio
  held at 6.1:1.
- **A HemisphereLight has no occlusion, and three.js filters lights by the
  *camera's* layers, not the object's.** So the bounce lit the temple's
  inside like the street (81 → 140 mean) and a layers split cannot fix it
  without a second render pass. The zero-cost fix: an `aIndoor` vertex
  flag written by the batcher, `mix(1.0, indoorBounce, vIndoor)` in the
  light loop — temple 139 → 99 with the market untouched.
- **Judge a sky gradient at several altitudes before "fixing" it.** The
  reported too-bright zenith reproduced only at 25–45° — that dip is the
  Rayleigh minimum 90° from the sun, correct physics. Horizon(2°)/zenith
  measured 3.64:1, already right; rayleigh tuning would have washed the
  whole sky to fix a non-fault.

### Fog and wet

- **FogExp2's half-contrast distance is 0.8326/density, and ours was 95 m.**
  What was meant as a BC haze was dense fog 44× past clear air; distant
  firs read as sand dunes through 130 m of tan. And fog colour belongs to
  the hour's *horizon sky* (dusk fog was (184,123,78) under a sky whose
  own horizon read (181,176,177)) — half-distance now 520–694 m by hour.
- **The entire wetness system had never changed a pixel.** Both shader
  gates were calibrated against the macro map's raw histogram; what the
  shader samples is mip/bilinear-filtered and converges to the local mean
  (0.76–0.91, entirely above the 0.58 gate edge). So overcast's `wet: 1.9`,
  the rain coupling, `setWetness` — all dead since the day they shipped,
  and nobody had ever A/B-measured wet against dry. Calibrate a gate on
  what the shader *samples*, and A/B every feature once at birth.
- **Rain must be measured from the preset it falls out of.** The first
  coupling lerped from dry and produced 1.78 under an overcast base of
  1.9 — rain would have dried the street. `target = base + (peak−base)·r`.
  And state the frame loop re-derives cannot be pinned from the console —
  a force hook has to override the derivation itself (`diku.forceRain`).

### The judge's third round

- **The judge found two faults nobody's checklist held** (noon shade
  crush, dead wetness) and mis-diagnosed one: Main Street's "gaps between
  houses" are routed passage mouths — walling them would seal the town.
  The observation was right, the cause was not; the A/B with party walls
  on/off (low-sky 0.81% both ways) is what stopped a wrong fix. 87 real
  gaps elsewhere did get their party walls.
- **The fountain had no visible water at all.** Its coping was modelled as
  a solid lid; the square water plane sat *under* it and only the corners
  overhanging the drum ever rendered. "No glint" was the thread; pulling
  it found geometry nobody had looked at side-on since it shipped.

### The verify round, and the causes it overturned

A fresh judge re-measured all twelve assessable faults at the same
cameras: nine RESOLVED, two IMPROVED (marsh water still slab-edged,
mid-distance street still islands), interior scale still open — and seven
new finds. Fixing those five overturned two of the judge's own root
causes, which is the round's real lesson: **reproduce the mechanism, not
just the symptom, before editing.**

- **A fix that clears the air exposes what the murk was hiding.** Thinning
  noon fog 0.0060 → 0.0012 revealed the horizon ridge as a black cut-out
  at 95:1 against the sky — it had been fogged out of existence since the
  day it shipped. The judged cause ("fog disabled") was wrong: fog was on
  and blending. The real one: **`scene.fog.color` is an LDR display colour
  and the sky is HDR** — at noon the sky's linear radiance is 3.10 against
  the fog colour's 0.644, so a *full* fog blend still reads 4.8× darker
  than the sky behind it. The ridge now writes the fog transmittance into
  its alpha and lets the real sky supply the haze: sky:ridge 31:1 → 1.6:1.
  Every other distant fogged surface still blends toward the too-dim
  colour (invisible at street range) — open item, lives in TIMES.
- **`timber()` builds inside-out when the longest side runs along Y.** The
  chamfer ring is wound in (u,v) and placed by axis permutation; axes 0
  and 2 are cyclic, axis 1 is an odd permutation and reverses handedness.
  The fountain's kerb blocks (0.71 m tangential, 0.62 tall) had all 20
  outer faces pointing inward — backface-culled into a see-through drum —
  and it had shipped that way three rounds earlier; the water rebuild it
  was blamed on was innocent. 28 of 64 assets regenerate with the fix.
- **The "party wall through the swamp hill" was the HILLS filler**: a
  13×13×4 m rock box sheared flat at y+3.2 in every hills cell, so the
  mud's "you stand atop a hill" sat 3.2 m below its own surroundings. A
  grass prism ridge (2.8–4.4 m by hash, quarter turns only — a free angle
  overhangs the cell by 2.7 m) reads as terrain. MOUNTAIN's 11 m box has
  the same shape of fault, one cell taller, still open.
- **The "crates among the graves" were park benches.** Midgaard's park
  cells interleave the graveyard's (the gate opens into the park), and a
  routed park passage laid its bench on cell (−4,21). No object reset, no
  clutter-gate leak — content behaving correctly, left alone. Census the
  instances before blaming the gate.
- **A one-word veto beats a wider guard.** #6142 "…cave…" is a canopy
  room the cave-word wrongly kept enclosed; `\boutside\b` frees exactly
  one room across all 45 areas. `entrance to` and `before` were tried and
  dropped — they take "Entrance to the Crypt" and "Standing before the
  throne" with them.

One long session: the compass step became a walk, the mud's own barometer
took over the sky, rain arrived, and the default world grew from one town
to five areas with Haon Dor's forest walkable through the West Gate.

### The world graph

- **Multi-area layout needed no new code, only measurement.** layout.js
  runs ONE breadth-first placement over whatever areas load; cross-area
  exits resolve to ordinary routed streets the moment both ends exist.
  The predictor for a good neighbour: an area hanging off **one horizontal
  exit pair grows as a clean branch** and raises the walkable percentage
  (five-area set: 96.3% against Midgaard's own 92.5%); two anchors fold
  the area back over the town (midennir: forest rooms one step from the
  Mage's Bar, 88.1%), and a vertical anchor shoves open ground three
  levels up (dream 76.3%). Curation IS the travel feature.
- **`MAX_ROOMS` truncates silently mid-walk.** At the cap, whole areas get
  zero rooms while their exits quietly degrade to gates. Any curated set
  must be counted against it (252 < 400 today) — and the shipping
  configuration was never exercised by any check until world-check grew a
  one-world pass.
- **A sector-driven feature must cover the routed cells too.** Water
  planes were emitted per water *room*; the routed cell between two water
  rooms showed the raw floor recipe as a boiling band mid-river. Same
  shape of bug as the clutter that then stacked barrels on the new water.
- **The mud's INDOORS flag means "no sky", not "a building".** 44 of Haon
  Dor's forest rooms carry ROOM_INDOORS — the deep dark forest — and were
  built as ashlar corridors with torches. They are hollows under knitted
  fir crowns now; rain and outdoor ambience stay correctly off. And six
  of the 44 are genuinely interiors — the NAME (cave, temple, inside,
  underground) wins over the sector code, the same move the park makes.

### Weather and water

- **Port the mud's systems dice-for-dice, on a separate RNG stream.**
  weather_update came over with its exact pressure bounds and messages,
  but rolling it on the game's own stream would have shifted every number
  game-check pins. Its own seeded stream keeps game-check byte-identical.
  And the options guard had to compare the *mode*, not the value — under
  'auto' the two legitimately differ, and the old comparison rebaked the
  environment every options apply.
- **Any material with hardcoded radiance breaks when exposure swings.**
  The water's colours were constants while toneMappingExposure runs 0.165
  to 0.62 — so the river read swimming-pool teal under overcast and, at
  night, a glowing white sheet (lum 185, 86% of pixels over 180; 34.5
  after feeding it the hour's sky). If a shader owns its colour, applyTime
  must own a setter for it.
- **Rain is a line, not a sprite.** ~900 one-pixel falling streaks in a
  camera-riding cylinder cost less than the chimney smoke; lit by the
  hour's haze they are silver by day and gone at night, which is right.
  The sound carries the other half, and *halving* it indoors reads as
  rain on the roof.

### Assets

- **glTF export is not byte-reproducible where UV-spheres meet join()** —
  rebuilding an identical tree shuffles only the index buffer (POSITION,
  NORMAL, UV byte-identical). Two committed .glbs will show as modified
  after any rebuild without anything having changed.
- **Measure before adding a flag: `shade_smooth` changes not one normal
  on an 8-sided hull** (45° facets against the 30° threshold) while it
  genuinely rounds a UV-sphere. A first render also beats counting: the
  fir shipped as a see-through bottlebrush and the moss cap clipped its
  own boulder, both invisible in the tri-count and obvious in one frame.

### The walked step

- **Turn first, then walk — and keep the cut where a walk would lie.**
  The compass glide eases up to a second cell-to-cell with bob and
  footsteps, half a second extra for a half turn, one buffered press so
  reading the map fast still works. Portals, stairs and bent layouts
  keep the fade: a glide through a wall would say something false.

### What the second judge round taught

- **An alias is a place a whole biome can hide in.** `leaves → grass`
  looked like a harmless fallback and put the lawn on every tree crown in
  the world; the judge's raycast pair (crown at 50 m, ground at 3.7 m,
  same material uuid) is the two-line probe that catches any such alias.
- **Check a tween's endpoint against the world, not just its curve.** The
  glide landed on the raw room centre and physics popped the player 2.13 m
  sideways in one frame — off the fountain the never-at-the-centre rule
  exists for. Resolve the destination before travelling to it.
- **A shear that moves both ends of a segment equally tilts nothing.**
  Twelve rain streaks sampled, twelve at 0.0° — the wind offset used the
  same per-streak value for both vertices. Flag one end in the seed
  (+1 on the lower vertex) and the lean is one shader line.
- **Scale errors read as material errors.** The forest's trunks measured
  right (0.81 m median — an old-growth stand at 199 stems/ha) while the
  trees were 12:1 height:diameter against a conifer's 50:1; the stand
  read as topiary. The judge's ruler pair — trunk width by horizon
  raycast sweep, canopy top by downcast — settles tree scale in numbers.

Three rounds in one day: a weather axis toward the Stargate SG-1 / Pacific
Northwest look, an independent judge round, and the repairs it demanded.

### Rendering and light

- **GTAO's prepass cannot see sprite alpha.** The pass re-renders the scene
  with an override material, so a name label — text on a transparent canvas —
  entered the depth/normal buffers as an opaque wall, and the AO shaded the
  sky behind it: measured 34 luma behind one label, 0.6 on a control patch.
  Anything transparent that must not occlude lives on `OVERLAY_LAYER` now,
  disabled on the camera inside `ScaledGTAOPass.render`. The default preset
  going `medium` → `high` is what shipped this to everyone — the second time
  a settings flip turned a latent bug on.
- **`FogExp2` squares its density.** Presence worked out as `exp(-d·x)` is
  wrong by the square: a ridge at +380 m kept 0.6% of itself, not the 10%
  the linear curve promised. Every distance-vs-fog plan has to use
  `exp(-(d·x)²)`.
- **The injected cloud borrows its colour from the sky behind it.** Making
  the overcast deck brighter by lowering rayleigh moved nothing — the deck's
  own base darkened in step. The gain has to put the deck *over* the sky
  (2.0, not 0.92), and a full deck is brightest at the zenith — CIE overcast
  runs ~3× the horizon where ours ran 0.64×; a height term gated on
  `skyCloud.y ≥ 0.97` restored the shape (1.28 after) without touching
  fair-weather cloud.
- **Overcast is not "clear with the sun turned down".** The first cut blew
  more of a dusk frame past sRGB 250 than the clear version of the same shot
  (3.23% vs 1.40%): the Mie glare peak survived under the cloud gain, and a
  raised exposure brought the sun straight back. Overcast owns its Mie
  (0.0016/0.35) and its per-hour exposure now; 0.00% blown after.
- **The sun's share is per-weather, and the metering rig carries over.**
  Zero `sun.intensity`, re-read the composited ground band: clear noon 72%,
  overcast 29% at the first guess, 23% at 0.07 — where no cast edge
  survives, which is what the reference frames show.
- **Azimuth θ=0 is +z, and +z is south.** Noon at azimuth 175 put the sun
  due north; every south frontage sat in permanent shade. Dawn 95 (east)
  and dusk 258 (west) were right, which is exactly why nobody noticed —
  the arc read plausibly until a judge checked a shadow against the compass.
- **Shade sides were 5.9 stops under sun; references hold 2.5–3.5.**
  Lighter mortar alone took it to 3.9 (albedo in the joints was half the
  gap); ambient/env up half a stop on the day hours finished it at 3.5 with
  the sun untouched.

### Actors and assets

- **Present in the buffers is not visible in the frame.** The figures'
  contact shadows were placed, scaled, opacity 0.68 — and metered 1.006×
  the paving beside a pair of feet, because a patch at 0.86× shoulder width
  hides entirely behind its own figure from any eye-level view. 1.32× wide
  reads 0.73×. And the cast-smear formula dimmed *short* shadows
  (`tan·14` → opacity 0.079 at noon) — backwards: the short noon shadow is
  the dark one.
- **Blender's roll operators aim Z, not X** — the full account is the trap
  bullet in CLAUDE.md. The half that generalises: `uprightSwing` conjugated
  whole glTF rotation tracks, and a track holds the bone's *entire* local
  rotation, rest pose included — so the load-time "fix" put an arm 0.16 m
  out of its socket and turned each foot a quarter turn off its leg. The
  judge's "detached foot" was the compensation, not the model. Never patch
  a rest pose through its animation tracks.
- **Clone paths are separate consumers of the same source.** `digest()`
  scaled UVs and negated V on clones for the instanced primitives; the
  skinned path clones the *scene* and shares geometry, so every townsperson
  wore raw metre UVs with the relief running backwards. When a fix lives in
  a copy, list everything that reads the original.
- **A judge photographing a halted loop can catch bind pose.** `play()`
  only arms an action; nothing reaches the skeleton until a mixer update,
  and `state.benchmark` returns before `actors.update`. One `update(0)` at
  build time closes the window.

### Procedural materials

- **Anisotropy in a normal map reads as material identity.** The "wood
  grain" on every tunic was the cloth recipe's slub: a 10×27 mm feature,
  2.7:1 elongated down V — two thirds of the way to bark's ridge ratio.
  Diagnose with mean|nx|/mean|ny| per baked map (cloth was 2.01 against
  1.02 for plaster; 1.02 after). Albedo was never the culprit (4.8% swing).
- **One joint constant, two axes, one reciprocal.** `stonewall`'s bed
  joints came out 16.5 mm and its perpends 66 mm from a single `joint`
  scaled through the aspect ratio the wrong way round. Convert per axis and
  write the mm-per-texel arithmetic in the comment.
- **The mortar was dark twice.** The crevice normal already shades a joint;
  darkening its albedo too is what makes a black net. Lime pointing is
  *lighter* than most stone: joint/face 0.84 → 1.12 and the wall stopped
  reading as loose tiles.

### Lights

- **A candidate that never gets pushed beats any tuning.** Lamp posts had
  light entries — gated on "city cell, north side, coin flip": 34 lamps in
  the world, 3.4% of practicals, and the Temple Square lost the flip.
  Coverage first, intensity second: one per outdoor cell → 105, nearest
  light 28.4 m → 7.4 m.
- **Rank a light pool by delivered light, not distance.** A frontage emits
  a dozen dim window candidates within metres; sorted on bare distance they
  filled every slot and starved the 26-intensity lamp on the kerb.
  `_d / intensity` is crude irradiance and crude is enough.
- **Every outdoor practical needs the daylight flag.** Window lights
  without `outdoor: true` burned a flat 3.4 around the clock — daylight
  included — while the lamp beside them earned its 2.6× night lift.

### UI

- **A wide soft glow is not legibility.** The combat log drowned over both
  sunlit paving and a night street. Same cure as the in-world name labels,
  ported to DOM: a thin dark edge (multi-offset text-shadow) at a fraction
  of the ink, plus a low plate per log line — the description panel's own
  trick. DOM is not tone mapped; a subtle rgba plate is safe here where the
  sprite plate famously was not.

### Process

- **Reproduce with the hide-things method before theorising.** The "dark
  wedge in the sky" took three static-analysis guesses and fell in two
  A/B toggles: actors off → gone; AO blend 0 → gone. Same lesson as the
  black-bar hunts, and it held again.
- **Two screenshots are two moments.** Mobs walk between frames, so a
  pixel-diff carries a motion tail — judge on the p99, not the max.
- **The judge protocol earns its keep.** An independent opus judge with the
  world in its hands returned seventeen ranked, measured faults, four of
  which survived `max` — including two regressions of the same day's work
  (the hidden contact patch, the label occluder). Never soften its prompt;
  re-measure after every fix.

### Storybook architecture in Midgaard (`src/sb/`, `src/sbglass.js`, `src/sbmidgaard.js`)

- **Storybook's `Geo.lean` and flower-box detail dominate triangle budget.**
  Chamfered multi-segment beams (`wood`) and `detail: 1` icosahedron flower
  cushions (`boxFlowers`, 620 tris/box × ~1,500 boxes) pushed Midgaard's
  `paint` batch to 940k tris and Main Street West to 9.2M rendered tris.
  Enabling `world.geo.lean = true` on repetitive house rows, fillers, corner
  houses, and indoor shells plus simplifying `boxFlowers` to `detail: 0`
  cushions and box buds cut `paint` 64% (940k → 341k) and Main Street rendered
  triangles in half (9.2M → 4.59M) with no visible loss at street distance.
  Measured GPU-synced p50 vs `?sb=off` on `high`: Temple 9.0 → 8.3 ms (364 →
  358 calls), Market 8.2 → 8.3 ms (366 → 348 calls), Main St W 8.0 → 8.3 ms
  (297 → 279 calls).
- **Never map outdoor storybook masonry to `DIKU_BURIED` recipes.** Diku3d's
  `brick` and `ashlar` carry `BURIED_MARK` for underground sewers and crush to
  black outdoors; map to `firebrick`, `dressing`, and `sboldstone` instead.
- **Check exact `zfight.js` pairs and dry-land plinth depths.** `sbAltarRoof`'s
  cornice box started at `yBase + 0.00`, creating 1,858 flicker pixels against
  `#3054`'s marble ceiling (`-y`); lifting both `sbTempleCrown` and
  `sbAltarRoof` `+0.06 m` with `skip: ['-y']` dropped `#3054` to 42 px. Keep
  dry-land city walls and towers (`foot <= 0.5 m`, clock tower `-1.6 m`) well
  above the level `-1` sewer ceiling (`-2.4 m`).
- **Verify upstream option types and hash inputs directly.** `oldtowers.js`
  `lanternTower` expects `style: TOWER_STYLES.market` (an object, not the
  string `'market'`), and `dirA * 3 + dirB` hashed `(2,3)` and `(3,0)` identically
  (`9 === 9`), cloning opposite crossroads corners until separated.
- **Preserved colliders buy 100% walkability for free.** Keeping `build.js`'s
  exact wall, doorway, corner-house, gatehouse, and tower colliders gave
  19,774,172 walkable steps across `home` (`none refused`) and 0/640
  third-person camera-inside-geometry poses across `#3001`, `#3006`, `#3014`,
  and `#3049`.
- **Daylight cobble sparkle came from Voronoi cliffs + dry-day wetness.**
  `cobble`'s `wet: 0.5` pulled `roughnessFactor` toward `0.11` even on clear
  days across sharp 18×18 Voronoi edge normals (`normalScale: 1.0, env: 1.15`).
  Storybook-style coursed European setts (`sbcobble`, 18×15 variable-width/
  height courses with rounded shoulders, `wet: 0.18`, `normalScale: 0.62`,
  `env: 0.80`) on Midgaard streets + large staggered sandstone flags
  (`sbflagstone`, 5×4 riven slabs, `wet: 0.14`) on Temple, Market, and Common
  Squares + continuous world-space tonal drift (`sbPaveTone`) removed the
  daylight sparkle while keeping warm lantern reflections at night and damp
  sheen in rain. Don't forget `buildCrossings` (`floor` & `stone`), `buildRiver`,
  `buildTownEdge`, `buildFiller` (`sbGround`), `HARD_GROUND`, `soundmap.js`,
  `audio.js`, and `view.js` (`DUSTY`) so no old cobble cells or missing
  footstep/verge hooks leak into Midgaard.
