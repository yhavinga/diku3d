import { smoothstep, fbm2 } from './rng.js';
import { SWEPT, TINT, ensureMaterials, lantern, pitchedRoof, wallGable, wallRect, windowOn, doorOn } from './arch.js';
import { climber } from './flora.js';
import { LEVEL, E, c2w, w2c, facing, polyDist } from './shim.js';
import { STONE, STONE_DARK, VERDIGRIS, GILT, footAO, slit, archLight, wetAO, wetTone, oldTone, runoff, ball, archRing } from './oldkit.js';
import { lanternCrown, lanternTower } from './oldtowers.js';
import { streetSteps, terraceEdges, marketEdge, pavingFigure, wallFountain } from './oldsteps.js';

// The old work of the city: what stood there before anyone now living, all of one pale stone.
// The town wall and its towers, the gatehouse, the Long Bridge, the quays of the canal, the hall
// on the crown; the lantern towers are in oldtowers.js, steps and terraces in oldsteps.js. The
// townspeople's own building (timber, plaster, tile) is in house.js and townscape.js.
//
// Everything here takes world coordinates and heights; the plan (cityplan.js) says where.

export { STONE, STONE_DARK, VERDIGRIS } from './oldkit.js';
export { lanternCrown, lanternTower } from './oldtowers.js';

const Y = [0, 1, 0];

// ---------------------------------------------------------------- the town wall

// A number that belongs to a place on the wall: the same tower always gets the same quirks.
const quirk = (i, k = 1) => { const v = Math.sin(i * 127.1 * k + 311.7) * 43758.5453; return v - Math.floor(v); };

// A small pane in a wall of the townsfolk's own building on the old work: glass in a plain timber
// frame, on the wall frame { origin, right, normal } at [x, y]. Drawn without the pool of light a
// house's window throws on the street: no street lies under these.
function pane(world, f, at, w, h, key) {
  const { geo } = world;
  const P = (x, yy, out) => [f.origin[0] + f.right[0] * x + f.normal[0] * out, f.origin[1] + yy, f.origin[2] + f.right[2] * x + f.normal[2] * out];
  geo.quad(P(at[0] - w / 2, at[1], 0.02), P(at[0] + w / 2, at[1], 0.02), P(at[0] + w / 2, at[1] + h, 0.02), P(at[0] - w / 2, at[1] + h, 0.02), {
    mat: 'window', color: [w, h, 1], uv: [[0, 0], [w, 0], [w, h], [0, h]], e: [0.3 + 0.6 * quirk(key, 1.7), quirk(key, 2.9) * 0.79], wobble: 0,
  });
  const fo = { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: f.normal, segs: 1, chamfer: 0 };
  for (const s of [-1, 1]) geo.beam(P(at[0] + s * (w / 2 + 0.04), at[1] - 0.04, 0.04), P(at[0] + s * (w / 2 + 0.04), at[1] + h + 0.04, 0.04), 0.08, 0.07, fo);
  for (const yy of [at[1] - 0.04, at[1] + h + 0.04]) geo.beam(P(at[0] - w / 2 - 0.08, yy, 0.04), P(at[0] + w / 2 + 0.08, yy, 0.04), 0.08, 0.07, fo);
  geo.beam(P(at[0], at[1], 0.035), P(at[0], at[1] + h, 0.035), 0.035, 0.035, { ...fo, caps: false });
}

/**
 * A tower of the town wall, standing in the water at one of its corners. Local +z looks out.
 *
 * kind 'round': a drum of the old stone; what it carries is `top`: a pointed roof ('cone'), nothing
 * but its battlements ('open'), or a timber hoarding the townsfolk built round its head ('hoard').
 * kind 'square': a square tower on which they set a timbered room under a hipped roof.
 * kind 'half': a low half-round bastion, open behind and flat on top, hardly higher than the wall;
 *   with `hut` somebody has built a shed on it.
 *
 * @param {object} o x, z: its axis; rot: the way +z looks; y: the ground inside the wall; foot: how
 *   far below that it stands in the water; r: radius (half its breadth, if square); h: height of
 *   its stone above y; roof: 'claytile' | 'shakes' | 'slate', tint of the roof; steep: the roof's
 *   height in radii; seed: what its stains and quirks are drawn from
 * @returns {number[]|null} the top of the spike on its roof as world [x, y, z], where a pennant may fly; null if it has no roof
 */
export function wallTower(world, { x, z, y, rot = 0, kind = 'round', top = 'cone', foot = 5, r = 3.4, h = 11, roof = 'claytile', tint = 0xffffff, steep = 2.5, hut = false, water = 0, seed = 0 }) {
  const { geo } = world;
  ensureMaterials(world);
  const so = { mat: 'oldstone', color: STONE };
  const tone = oldTone({ base: y, top: h, water, seed: seed * 3.7 + 1 });
  // The stains follow the stone round the tower: metres along its girth, and up.
  const stained = (rad) => (p) => tone(Math.atan2(-p[2], p[0]) * rad, p[1]);
  const lv = water - y;
  // Heights at which the drum's colour is told: under water, through the weed, up the batter, and on.
  const levels = (to) => [-foot, lv - 0.6, lv + 0.15, lv + 0.6, lv + 1.3, lv + 2.6, 1.8, ...(to > 7.4 ? [(1.8 + to - 2.2) / 2] : []), ...(to > 4.6 ? [to - 2.2] : []), to - 0.9, to];
  geo.pushTRS([x, y, z], [0, rot, 0]);
  if (kind === 'half') {
    // The bastion: its curve a little more than half a circle, so that its two ends stand in the wall.
    const arc = [Math.PI - 0.32, 2 * Math.PI + 0.32], segs = 14, hp = h - 1.0;
    const ra = (yy) => r * (yy < -1.2 ? 1.3 - 0.1 * ((yy + foot) / (foot - 1.2)) : yy < 1.8 ? 1.2 - 0.2 * ((yy + 1.2) / 3) : 1);
    geo.lathe([...levels(hp - 0.5).map((yy) => [ra(yy), yy]), [r + 0.13, hp - 0.42], [r + 0.13, hp - 0.2], [r, hp - 0.12], [r, h - 0.1], [r + 0.07, h - 0.08], [r + 0.07, h + 0.03], [r - 0.2, h + 0.11], [r - 0.47, h + 0.03], [r - 0.47, hp], [0.02, hp]], {
      ...so, segs, arc, crease: 50, ao: footAO(y - foot + 3.2, 3), colors: stained(r),
    });
    if (hut) {
      // Somebody keeps his nets up here: a shed of boards under a tiled roof, a door, a small light.
      const hx = 1.45, hz = 1.05, hh = 2.0, bo = { mat: 'planks', color: TINT.timber };
      geo.pushTRS([-0.5, hp, 0.15], [0, 0.3, 0]);
      geo.box(0, hh / 2, 0, 2 * hx, hh, 2 * hz, { ...bo, skip: ['-y', '+y'], ao: (p) => 0.7 + 0.3 * smoothstep(0, 0.8, p[1] - y - hp) });
      geo.mesh([[-hx, hh, -hz], [hx, hh, -hz], [hx, hh, hz], [-hx, hh, hz], [-hx, hh + 0.85, 0], [hx, hh + 0.85, 0]], [[3, 0, 4], [1, 2, 5]], { ...bo, smooth: 0 });
      const ex = hx + 0.22, ez = hz + 0.26;
      geo.mesh([[-ex, hh - 0.14, ez], [ex, hh - 0.14, ez], [ex, hh + 0.9, 0], [-ex, hh + 0.9, 0], [ex, hh - 0.14, -ez], [-ex, hh - 0.14, -ez]], [[0, 1, 2, 3], [4, 5, 3, 2]], { mat: roof, color: tint, uv: (p) => [p[0], p[2] * 1.3], smooth: 0, wobble: 0.02 });
      geo.mesh([[-ex, hh - 0.2, ez], [ex, hh - 0.2, ez], [ex, hh + 0.84, 0], [-ex, hh + 0.84, 0], [ex, hh - 0.2, -ez], [-ex, hh - 0.2, -ez]], [[1, 0, 3, 2], [5, 4, 2, 3]], { mat: 'planks', color: TINT.timberDark, smooth: 0, ao: 0.55 });
      geo.box(0.55, 0.95, hz + 0.02, 0.8, 1.9, 0.05, { mat: 'planks', color: 0x5a4a3a });
      pane(world, { origin: [-hx, 0, hz], right: [1, 0, 0], normal: [0, 0, 1] }, [0.75, 1.05], 0.6, 0.55, seed * 5 + 9);
      geo.pop();
    }
    geo.pop();
    world.collideCircle(x, z, r * 1.08);
    return null;
  }
  if (kind === 'square') {
    // Its stone: four faces, battered at the foot, a string course under the head.
    const q = Math.SQRT2, ra = (yy) => r * (yy < -1.2 ? 1.28 - 0.1 * ((yy + foot) / (foot - 1.2)) : yy < 1.8 ? 1.18 - 0.18 * ((yy + 1.2) / 3) : 1);
    geo.pushTRS([0, 0, 0], [0, Math.PI / 4, 0]);
    geo.lathe([...levels(h - 0.6).map((yy) => [ra(yy) * q, yy]), [(r + 0.12) * q, h - 0.52], [(r + 0.12) * q, h - 0.3], [r * q, h - 0.22], [r * q, h]], {
      ...so, segs: 4, crease: 40, ao: footAO(y - foot + 3.2, 3), colors: stained(r * 1.2),
    });
    geo.pop();
    for (let i = 0; i < 2; i++) slit(world, [0, 2.6 + i * 2.6, r + 0.012], -Math.PI / 2, 0.24, 1.1);
    // The townsfolk's room on it: jettied out on every side, timbered, a window to each quarter.
    const b = r + 0.42, hr = 2.7, he = h + hr, plaster = [0xf3e7d3, 0xe8c27a, 0xe9b6a2][Math.floor(quirk(seed, 3.3) * 3)];
    const to = { ...SWEPT, mat: 'timber', color: TINT.timberDark, segs: 1, chamfer: 0 };
    geo.box(0, h + 0.06, 0, 2 * b + 0.1, 0.24, 2 * b + 0.1, { mat: 'timber', color: TINT.timberDark });
    [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]].forEach((n, k) => {
      const right = [n[2], 0, -n[0]], f = { origin: [n[0] * b - right[0] * b, 0, n[2] * b - right[2] * b], right, normal: n, w: 2 * b };
      wallRect(world, f, 0, h + 0.18, 2 * b, hr - 0.18, { mat: 'stucco', tint: plaster, eaves: true });
      const P = (u, yy) => [f.origin[0] + right[0] * u + n[0] * 0.03, yy, f.origin[2] + right[2] * u + n[2] * 0.03];
      // Posts at the corners and beside the window, a rail under it, braces to the corners.
      for (const u of [0.1, b - 0.75, b + 0.75, 2 * b - 0.1]) geo.beam(P(u, h + 0.18), P(u, he), 0.19, 0.1, { ...to, up: n });
      geo.beam(P(0, he - 0.1), P(2 * b, he - 0.1), 0.2, 0.1, { ...to, up: n });
      geo.beam(P(0.2, h + 1.05), P(2 * b - 0.2, h + 1.05), 0.15, 0.09, { ...to, up: n });
      for (const s of [-1, 1]) geo.beam(P(b + s * (b - 0.2), h + 1.1), P(b + s * 0.85, he - 0.2), 0.15, 0.09, { ...to, up: n });
      pane(world, f, [b, h + 1.2], 1.1, 1.05, seed * 4 + k);
    });
    // A hipped roof, its foot kicked out over the jetty.
    geo.pushTRS([0, 0, 0], [0, Math.PI / 4, 0]);
    geo.lathe([[b * q, he], [(b + 0.5) * q, he - 0.16]], { mat: 'planks', color: TINT.timberDark, segs: 4, ao: 0.5 });
    const rh = b * steep * 0.56;
    geo.lathe([[(b + 0.52) * q, he - 0.18], [(b + 0.14) * q, he + 0.34], [b * 0.5 * q, he + rh * 0.6], [0.05, he + rh]], { mat: roof, color: tint, segs: 4, crease: 40, wobble: 0.03 });
    geo.pop();
    geo.tube([[0, he + rh - 0.05, 0], [0, he + rh + 0.75, 0]], 0.024, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    ball(geo, [0, he + rh + 0.78, 0], 0.1, { mat: 'paint', color: GILT });
    const tip = geo.toWorld([0, he + rh + 0.88, 0]);
    geo.pop();
    world.collideCircle(x, z, r * 1.08);
    return tip;
  }
  // A round tower: the drum, damp and green where the mere stands against it.
  const ra = (yy) => r * (yy < -1.2 ? 1.32 - 0.1 * ((yy + foot) / (foot - 1.2)) : yy < 1.8 ? 1.22 - 0.2 * ((yy + 1.2) / 3) : 1.02 - 0.02 * Math.min(1, (yy - 1.8) / Math.max(1, h - 3.4)));
  geo.lathe([...levels(h - 1.6).map((yy) => [ra(yy), yy]), [r * 1.03, h - 1.25], [r * 1.16, h - 0.8], [r * 1.18, h + 0.1]], {
    ...so, segs: 20, crease: 60, ao: footAO(y - foot + 3.2, 3), colors: stained(r),
  });
  for (let i = 0; i < 3; i++) {
    const a = 0.4 + i * 2.1 + quirk(seed, 5.1), yy = 3.4 + i * 2.4;
    if (yy < h - 2.4) slit(world, [Math.cos(a) * (r + 0.012), yy, -Math.sin(a) * (r + 0.012)], a, 0.26, 1.15);
  }
  {
    // Under its head the rain has streaked the drum all round, here more and there less.
    const ring = [], n = 16;
    for (let i = 0; i <= n; i++) { const s = (2 * Math.PI * r * i) / n; ring.push([s, 0.5 + 0.5 * smoothstep(0.3, 0.75, fbm2(Math.cos(s / r) * 1.7 + seed * 2.1, Math.sin(s / r) * 1.7, 2, 13))]); }
    runoff(geo, ring, h - 1.62, Math.min(4.4, h - 3.2), (s, yy) => [Math.cos(s / r) * (ra(yy) + 0.008), yy, -Math.sin(s / r) * (ra(yy) + 0.008)], seed);
  }
  const R = r * 1.18;
  let tip = null;
  if (top === 'open') {
    // No roof: a walk behind battlements, as it was built.
    geo.lathe([[R, h + 0.08], [R, h + 1.1], [R - 0.42, h + 1.1], [R - 0.42, h + 0.16], [0.02, h + 0.16]], { ...so, segs: 20, crease: 50, colors: stained(r) });
    const n = Math.max(6, Math.round((2 * Math.PI * R) / 1.9));
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      geo.at([Math.cos(a) * (R - 0.21), h + 1.48, -Math.sin(a) * (R - 0.21)], [0, a + Math.PI / 2, 0], () => geo.box(0, 0, 0, ((2 * Math.PI * R) / n) * 0.54, 0.78, 0.42, { ...so, skip: ['-y'] }));
    }
  } else if (top === 'hoard') {
    // A gallery of timber round its head, on struts from the stone, under a low roof with wide eaves.
    const n = 12, R2 = R + 0.62, hw = 1.95, tw = { ...SWEPT, mat: 'timber', color: TINT.timberDark, segs: 1, chamfer: 0 };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      geo.beam([c * (r + 0.02), h - 1.5, s * (r + 0.02)], [c * (R2 - 0.1), h + 0.02, s * (R2 - 0.1)], 0.17, 0.17, tw);
      geo.beam([c * R2, h + 0.1, s * R2], [c * R2, h + hw, s * R2], 0.16, 0.16, tw);
    }
    geo.lathe([[R - 0.3, h - 0.04], [R2 + 0.07, h - 0.04], [R2 + 0.07, h + 0.12], [R2 - 0.02, h + 0.12], [R2 - 0.02, h + hw]], { mat: 'planks', color: TINT.timber, segs: n, crease: 30, ao: (p) => 0.62 + 0.38 * smoothstep(0, 1.2, h + hw + y - p[1]) });
    // Shuttered openings all round; behind three of them somebody has a light.
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, rr = (R2 - 0.02) * Math.cos(Math.PI / n) + 0.012, wide = 2 * R2 * Math.sin(Math.PI / n) - 0.5;
      const lit = (i + Math.floor(quirk(seed, 2.1) * 4)) % 4 === 0;
      geo.at([Math.cos(a) * rr, h + 0.95, -Math.sin(a) * rr], [0, a + Math.PI / 2, 0], () => geo.quad([-wide / 2, 0, 0], [wide / 2, 0, 0], [wide / 2, 0.5, 0], [-wide / 2, 0.5, 0], lit
        ? { mat: 'window', color: [wide, 0.5, 1], uv: [[0, 0], [wide, 0], [wide, 0.5], [0, 0.5]], e: [0.3 + 0.6 * quirk(seed + i, 1.3), quirk(seed + i, 2.7) * 0.79], wobble: 0 }
        : { mat: 'planks', color: 0x4a3a2c, wobble: 0 }));
    }
    geo.lathe([[R2 - 0.1, h + hw], [R2 + 0.62, h + hw - 0.2]], { mat: 'planks', color: TINT.timberDark, segs: 20, ao: 0.5 });
    const rh = R2 * steep * 0.5;
    geo.lathe([[R2 + 0.64, h + hw - 0.22], [R2 + 0.28, h + hw + 0.2], [R2 * 0.5, h + hw + rh * 0.56], [0.04, h + hw + rh]], { mat: roof, color: tint, segs: 20, crease: 60, wobble: 0.03 });
    geo.tube([[0, h + hw + rh - 0.05, 0], [0, h + hw + rh + 0.7, 0]], 0.022, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    ball(geo, [0, h + hw + rh + 0.72, 0], 0.09, { mat: 'paint', color: GILT });
    tip = geo.toWorld([0, h + hw + rh + 0.81, 0]);
  } else {
    // Under the eaves, and the roof: steep, with a sprocketed foot.
    geo.lathe([[r * 1.1, h + 0.05], [r * 1.42, h - 0.12]], { mat: 'planks', color: TINT.timberDark, segs: 20, ao: 0.5 });
    const rh = r * steep;
    geo.lathe([[r * 1.44, h - 0.14], [r * 1.2, h + 0.3], [r * 0.6, h + rh * 0.5], [r * 0.24, h + rh * 0.84], [0.04, h + rh]], {
      mat: roof, color: tint, segs: 20, crease: 60, wobble: 0.03,
    });
    geo.tube([[0, h + rh - 0.05, 0], [0, h + rh + 0.7, 0]], 0.022, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    ball(geo, [0, h + rh + 0.72, 0], 0.09, { mat: 'paint', color: GILT });
    tip = geo.toWorld([0, h + rh + 0.81, 0]);
  }
  geo.pop();
  world.collideCircle(x, z, r * 1.08);
  return tip;
}

/**
 * Where two stretches of the wall meet without a tower: a pier of eight sides clasps the turn,
 * as high as the higher of the two and a little over, so that neither ends in the air. Local +z looks out.
 */
export function wallPier(world, { x, z, y, rot = 0, foot = 5, h, r = 1.8, water = 0, seed = 0 }) {
  const { geo } = world;
  const tone = oldTone({ base: y, top: h + 0.5, water, seed: seed * 2.3 + 5 }), lv = water - y;
  const ra = (yy) => r + (yy < 1.2 ? 1.9 * (1 - (yy + foot) / (1.2 + foot)) : 0);
  geo.pushTRS([x, y, z], [0, rot + Math.PI / 8, 0]);
  // A string course where the wall's own runs, a head that stands out a little, a low stone cap.
  geo.lathe([...[-foot, lv - 0.6, lv + 0.15, lv + 0.6, lv + 1.3, 1.2, (1.2 + h) / 2, h - 2.5].map((yy) => [ra(yy), yy]), [r + 0.1, h - 2.44], [r + 0.1, h - 2.28], [r, h - 2.2], [r, h - 0.3],
    [r + 0.13, h - 0.12], [r + 0.13, h + 0.42], [r * 0.5, h + 0.86], [0.03, h + 1.0]], {
    mat: 'oldstone', color: STONE, segs: 8, crease: 40, ao: footAO(y - foot + 3.2, 3), colors: (p) => tone(Math.atan2(-p[2], p[0]) * r, p[1]),
  });
  geo.pop();
}

// The line a breach was mended along: how far below the wall's top (as a share of its depth), by the share of its length.
const BREACH = [[0, 0], [0.03, 0.34], [0.09, 0.4], [0.12, 0.78], [0.2, 0.84], [0.24, 1], [0.52, 0.9], [0.66, 0.97], [0.8, 0.7], [0.88, 0.62], [0.91, 0.3], [0.97, 0.24], [1, 0]];

/**
 * The town wall between two of its corners: from a to b ([x, z]; the town is on the right hand going
 * from a to b). It stands `foot` below `y` in the water outside and rises h above the ground inside.
 *
 * @param {object} o
 *   top: what it carries. 'battled': a parapet with merlons; 'coping': a parapet under a saddle
 *     of stone; 'roofed': a covered walk (a tiled roof on posts); 'plain': only a coping, where
 *     houses are built on it
 *   arch: { at: 0..1 along the wall, w, top } leaves a water gate through it
 *   fine: its face is seen from near (more of the stains' detail, and mooring rings in its foot)
 *   arcade: a blind arcade low on its face; holes: the holes its builders' scaffold left
 *   postern: 0..1 along it, a small door with a landing and steps down to the water
 *   breach: { span: [from, to] along it (0..1), depth: metres at its deepest }, a stretch that fell and was mended in brick
 *   ivy: ivy hangs over it; seed: what its stains are drawn from
 */
export function wallRun(world, a, b, { y, foot = 5, h = 6.6, t = 2.4, top = 'battled', arch = null, water = 0, fine = false, arcade = false, holes = false, postern = null, breach = null, ivy = false, seed = 0 }) {
  if (breach && arch) throw new Error('oldwork.js: a stretch of the wall with a water gate cannot also have a breach');
  const { geo } = world;
  ensureMaterials(world);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  geo.pushTRS([a[0], y, a[1]], [0, rot, 0]);
  // Local x runs along the wall, -z is outside (the left hand).
  const ht = t / 2, so = { mat: 'oldstone', color: STONE };
  const br = breach ? [breach.span[0] * len, breach.span[1] * len] : null;
  const knots = br ? BREACH.map(([u, d]) => [br[0] + (br[1] - br[0]) * u, h - d * (breach.depth ?? 1)]) : [];
  // The height of the stone at x: the wall's own top, but for the breach.
  const topAt = (x) => {
    if (!br || x <= br[0] || x >= br[1]) return h;
    let i = 0;
    while (i < knots.length - 2 && knots[i + 1][0] < x) i++;
    return knots[i][1] + ((knots[i + 1][1] - knots[i][1]) * (x - knots[i][0])) / (knots[i + 1][0] - knots[i][0]);
  };
  const opening = arch ? (() => {
    const c = arch.at * len, hw = arch.w / 2, sy = arch.top - hw - y, out = [[c + hw, -foot - 0.01]];
    for (let i = 0; i <= 10; i++) { const p = (i / 10) * Math.PI; out.push([c + Math.cos(p) * hw, sy + Math.sin(p) * hw]); }
    out.push([c - hw, -foot - 0.01]);
    return out;
  })() : null;
  // With a water gate the wall is the outline round the opening: along the foot to it, over it, on along the foot.
  const crest = [[len, h], ...knots.slice(1, -1).reverse(), [0, h]];
  const outline = opening ? [[0, -foot], opening[opening.length - 1], ...opening.slice(1, -1).reverse(), opening[0], [len, -foot], ...crest] : [[0, -foot], [len, -foot], ...crest];
  geo.pushTRS([0, 0, -ht]);
  // Its outer face is drawn by itself below, stains and all, unless a water gate is cut through it.
  geo.extrude(outline, t, { ...so, back: !!opening, ao: footAO(y - foot + 3.4, 2.6), wobble: 0.02 });
  geo.pop();
  // The batter at the foot, outside: the wall spreads as it goes down into the water, far enough to
  // stand before the bank it was built on.
  const BAT = 2.0, zb = (yy) => -ht - BAT - 0.02 + BAT * ((yy + foot) / (1.2 + foot));
  const lv = water - y;
  // Where the wall walk sheds its water: a spout every few metres, and under each the stone has gone dark.
  const nd = top === 'plain' ? Math.round(len / 9) : Math.max(1, Math.round(len / 6.5));
  const drains = Array.from({ length: nd }, (_, i) => ({ s: (len * (i + 0.3 + 0.4 * quirk(seed * 9 + i, 1.9))) / nd, y: h - 0.14 })).filter((d) => !br || d.s < br[0] - 0.6 || d.s > br[1] + 0.6);
  const tone = oldTone({ base: y, top: h, water, seed: seed * 5.3 + 2 });
  if (!opening) {
    // Columns close enough to carry the stains, with one at every turn of the breach.
    const step = fine ? 1.2 : 2.4, xs = new Set([0, len]);
    for (let i = 1, n = Math.ceil(len / step); i < n; i++) xs.add((len * i) / n);
    for (const k of knots) xs.add(k[0]);
    const X = [...xs].sort((p, q) => p - q).filter((x, i, arr) => i === 0 || x - arr[i - 1] > 0.04 || knots.some((k) => k[0] === x));
    const Yl = [-foot, lv - 0.6, lv + 0.15, lv + 0.6, lv + 1.3, lv + 2.4, 1.2, 1.2 + (h - 1.2) * 0.33, 1.2 + (h - 1.2) * 0.62, 1.2 + (h - 1.2) * 0.82, h];
    const P = [], C = [], faces = [], nc = X.length;
    for (const yy of Yl) for (const x of X) {
      const yv = Math.min(yy, topAt(x));
      P.push([x, yv, yv < 1.2 ? zb(yv) : -ht]);
      C.push(tone(x, yv));
    }
    for (let j = 0; j < Yl.length - 1; j++) for (let i = 0; i < nc - 1; i++) faces.push([j * nc + i + 1, j * nc + i, (j + 1) * nc + i, (j + 1) * nc + i + 1]);
    geo.mesh(P, faces, { mat: 'oldstone', colors: C, uv: (q) => [q[0], q[1]], smooth: 30, ao: footAO(y - foot + 3.4, 2.6), wobble: 0.012 });
  } else {
    const runs = [[0, opening[opening.length - 1][0] - 0.3], [opening[0][0] + 0.3, len]];
    for (const [x0, x1] of runs) {
      geo.mesh([[x0, -foot, zb(-foot)], [x1, -foot, zb(-foot)], [x1, 1.2, zb(1.2)], [x0, 1.2, zb(1.2)]], [[1, 0, 3, 2]], { ...so, color: STONE_DARK, ao: footAO(y - foot + 3.4, 2.6) });
      // Its two ends, where it stops short of the water gate.
      geo.mesh([[x0, -foot, -ht], [x0, -foot, zb(-foot)], [x0, 1.2, zb(1.2)], [x1, -foot, -ht], [x1, -foot, zb(-foot)], [x1, 1.2, zb(1.2)]], [[0, 2, 1], [3, 4, 5]], { ...so, color: STONE_DARK, smooth: 0 });
      // Where the mere stands against it: weed at the waterline, damp a little way up.
      const wet = wetTone(water, 1.3), ys = [lv - 0.6, lv + 0.15, lv + 0.6, lv + 1.3], Pw = [], fw = [];
      ys.forEach((yy) => Pw.push([x0, yy, zb(yy) - 0.02], [x1, yy, zb(yy) - 0.02]));
      for (let i = 0; i < ys.length - 1; i++) fw.push([i * 2 + 1, i * 2, i * 2 + 2, i * 2 + 3]);
      geo.mesh(Pw, fw, { mat: 'oldstone', uv: (q) => [q[0], q[1]], ao: wetAO(water, 1.3), colors: (q) => wet(q[1] + y), smooth: true, wobble: 0.01 });
    }
    // The water gate's grille: iron bars from the arch down into the water, let down for the night.
    const c = arch.at * len, hw = arch.w / 2, sy = arch.top - hw - y, io = { mat: 'iron', color: 0x1a1a1e };
    for (let x = c - hw + 0.28; x < c + hw - 0.1; x += 0.46) {
      const up = sy + Math.sqrt(Math.max(0, hw * hw - (x - c) * (x - c)));
      geo.tube([[x, water - y - 0.5, 0], [x, up + 0.02, 0]], 0.035, { ...SWEPT, ...io, sides: 4, caps: false });
    }
    for (const yy of [water - y + 0.5, sy + 0.2]) geo.box(c, yy, 0, 2 * hw, 0.09, 0.05, io);
    // The ring of its arch on the outer face.
    archRing(geo, c, sy, hw, -ht - 0.07, { width: 0.5, depth: 0.16, segs: 12 });
  }
  // The stone spouts themselves; under each the dirt runs down in threads, and all along under the
  // coping the face is streaked, here more and there less.
  for (const d of drains) geo.box(d.s, d.y, -ht - 0.3, 0.24, 0.17, 0.62, { ...so, color: STONE_DARK });
  if (!opening) {
    const on = (x, yy) => [x, yy, (yy < 1.2 ? zb(yy) : -ht) - 0.008];
    for (const d of drains) runoff(geo, [-0.5, -0.22, 0, 0.22, 0.5].map((dx, i) => [d.s - dx, [1, 0.62, 0.45, 0.62, 1][i]]), d.y - 0.1, Math.min(4.2, d.y - 1.3), on, seed + d.s);
    const nb = Math.max(2, Math.round(len / 1.3)), band = [];
    for (let i = 0; i <= nb; i++) { const x = len - (len * i) / nb; band.push([x, br && x > br[0] - 0.4 && x < br[1] + 0.4 ? 1 : 0.5 + 0.5 * smoothstep(0.3, 0.75, fbm2(x * 0.22 + seed * 3.1, 4.4, 2, 13))]); }
    runoff(geo, band, h - 0.03, Math.min(2.6, h - 1.4), on, seed);
  }
  // A string course under the parapet, broken where the wall was.
  for (const [x0, x1] of br ? [[0, br[0] + 0.1], [br[1] - 0.1, len]] : [[0, len]]) geo.box((x0 + x1) / 2, h - 0.5, -ht - 0.05, x1 - x0, 0.2, 0.14, { ...so, color: STONE_DARK });
  if (br) {
    // The mending: brick up to the old height, set a finger back from the face, under a plain parapet of its own.
    geo.at([0, 0, -ht + 0.03], () => geo.extrude([[br[0], h], ...knots.slice(1, -1), [br[1], h]], t - 0.03, { mat: 'brick', color: 0xb9a596, back: true, ao: 0.8 }));
    if (top !== 'plain') {
      geo.box((br[0] + br[1]) / 2, h + 0.48, -ht + 0.22, br[1] - br[0] + 0.3, 0.96, 0.38, { mat: 'brick', color: 0xb9a596, skip: ['-y'] });
      geo.box((br[0] + br[1]) / 2, h + 0.99, -ht + 0.22, br[1] - br[0] + 0.4, 0.07, 0.46, { ...so, color: STONE_DARK });
    }
  }
  // What stands on it, on either side of the breach if it has one.
  const parts = br ? [[0, br[0] - 0.15], [br[1] + 0.15, len]] : [[0, len]];
  if (top === 'roofed') {
    // The outer wall of the walk with its lights, the posts on the town side, and the roof over both.
    geo.box(len / 2, h + 1.0, -ht + 0.2, len, 2.0, 0.4, { ...so, skip: ['-y'] });
    const bays = Math.max(1, Math.round(len / 3.1));
    for (let i = 0; i <= bays; i++) {
      const x = 0.15 + ((len - 0.3) * i) / bays;
      geo.beam([x, h, ht - 0.14], [x, h + 1.95, ht - 0.14], 0.16, 0.16, { ...SWEPT, mat: 'timber', color: TINT.timber, up: [1, 0, 0], rough: 0.14 });
      if (i < bays) {
        const xm = x + (len - 0.3) / bays / 2;
        geo.box(xm, h + 1.25, -ht - 0.01, 0.16, 0.5, 0.04, { mat: 'iron', color: 0x0c0c10 });
      }
    }
    geo.beam([0, h + 1.98, ht - 0.14], [len, h + 1.98, ht - 0.14], 0.18, 0.16, { ...SWEPT, mat: 'timber', color: TINT.timber, up: Y, segs: bays });
    geo.box(len / 2, h + 0.5, ht - 0.14, len, 0.08, 0.1, { mat: 'timber', color: TINT.timber });
    const ridge = h + 3.05, eave = h + 2.02, zo = -ht - 0.45, zi = ht + 0.4, zr = -0.1;
    const slope = (z0, z1) => geo.grid(Math.max(2, Math.round(len / 1.6)), 2, (u, v) => [u * len, eave + (ridge - eave) * v - 0.05 * Math.sin(Math.PI * u), z0 + (z1 - z0) * v], {
      mat: 'claytile', color: 0xffffff, uvFn: (u, v) => [u * len, v * Math.hypot(ridge - eave, z1 - z0)], wobble: 0.03,
    });
    slope(zi, zr);
    geo.grid(Math.max(2, Math.round(len / 1.6)), 2, (u, v) => [(1 - u) * len, eave + (ridge - eave) * v - 0.05 * Math.sin(Math.PI * u), zo + (zr - zo) * v], {
      mat: 'claytile', color: 0xffffff, uvFn: (u, v) => [u * len, v * Math.hypot(ridge - eave, zr - zo)], wobble: 0.03,
    });
    // The underside, seen from the town's streets and from the walk.
    geo.mesh([[0, eave - 0.06, zi], [len, eave - 0.06, zi], [len, ridge - 0.08, zr], [0, ridge - 0.08, zr], [0, eave - 0.06, zo], [len, eave - 0.06, zo]],
      [[1, 0, 3, 2], [4, 5, 2, 3]], { mat: 'planks', color: TINT.timberDark, ao: 0.5 });
  } else if (top === 'plain') {
    // Houses are built on it here: no more than a coping, for their galleries to stand on.
    geo.box(len / 2, h + 0.08, 0, len, 0.16, t + 0.16, { ...so, color: STONE_DARK });
  } else if (top === 'coping') {
    // A parapet without battlements, under a saddle of stone that sheds the rain both ways.
    geo.box(len / 2, h + 0.52, -ht + 0.22, len, 1.04, 0.44, { ...so, skip: ['-y'] });
    geo.sweep([[-0.3, 0], [0.3, 0], [0.3, 0.07], [0, 0.2], [-0.3, 0.07]], [[0, h + 1.03, -ht + 0.22], [len, h + 1.03, -ht + 0.22]], { ...SWEPT, ...so, color: STONE_DARK, up: Y, caps: true });
  } else {
    // Open battlements: a parapet with merlons, none two quite alike in breadth; here and there one has gone.
    for (const [x0, x1] of parts) {
      if (x1 - x0 < 0.6) continue;
      geo.box((x0 + x1) / 2, h + 0.5, -ht + 0.2, x1 - x0, 1.0, 0.4, { ...so, skip: ['-y'] });
      const n = Math.max(1, Math.round((x1 - x0) / (2.0 + 0.5 * quirk(seed, 4.4))));
      for (let i = 0; i < n; i++) {
        if (quirk(seed * 31 + i + x0, 7.7) < 0.09) continue;
        const x = x0 + ((i + 0.5) / n) * (x1 - x0), w = ((x1 - x0) / n) * (0.5 + 0.12 * quirk(seed * 17 + i, 3.1));
        geo.box(x, h + 1.4, -ht + 0.2, w, 0.8, 0.4, { ...so, skip: ['-y'] });
      }
    }
  }
  if (arcade) {
    // A blind arcade low on the face: what it was for nobody knows.
    const spring = h - 2.2, y0 = 1.3, n = Math.max(2, Math.round((len - 1.2) / 2.8)), bay = (len - 1.2) / n, zf = -ht - 0.06;
    const gone = (x0, x1) => (br && x1 > br[0] && x0 < br[1] && Math.min(topAt(x0), topAt(x1), topAt((x0 + x1) / 2)) < h - 0.55)
      || (postern !== null && x1 > postern * len - 1.0 && x0 < postern * len + 1.0);
    for (let i = 0; i <= n; i++) {
      const x = 0.6 + i * bay;
      if (!gone(x - 0.3, x + 0.3)) {
        geo.box(x, (y0 + spring) / 2, zf, 0.44, spring - y0, 0.12, { ...so, color: STONE_DARK });
        geo.box(x, spring + 0.06, zf - 0.02, 0.56, 0.13, 0.17, { ...so, color: STONE_DARK });
      }
      if (i < n && !gone(x + 0.3, x + bay - 0.3)) archRing(geo, x + bay / 2, spring + 0.12, bay / 2 - 0.3, zf, { width: 0.3, depth: 0.12, segs: fine ? 8 : 6 });
    }
  }
  if (fine && !opening) {
    // Iron rings in its foot, a little above the water, for whoever ties a boat up under the wall.
    for (const u of [0.16, 0.47, 0.84]) {
      const xr = u * len, yr = lv + 1.15, zr = zb(yr) - 0.04;
      if (postern !== null && Math.abs(xr - postern * len + 2.6) < 3.4) continue;
      geo.box(xr, yr + 0.12, zr + 0.02, 0.1, 0.1, 0.06, { mat: 'iron', color: TINT.iron });
      geo.tube([[xr, yr + 0.12, zr], [xr + 0.1, yr + 0.02, zr - 0.03], [xr, yr - 0.08, zr - 0.06], [xr - 0.1, yr + 0.02, zr - 0.03]], 0.02, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5, closed: true, caps: false });
    }
  }
  if (holes) {
    // Two rows of the holes its builders' scaffold stood in.
    const n = Math.max(2, Math.round(len / 2.7));
    for (const yy of [2.15, h - 1.5]) for (let i = 0; i < n; i++) {
      const x = ((i + 0.3 + 0.4 * quirk(seed * 7 + i, yy)) / n) * len;
      if (yy > topAt(x) - 0.5) continue;
      geo.quad([x + 0.09, yy, -ht - 0.012], [x - 0.09, yy, -ht - 0.012], [x - 0.09, yy + 0.19, -ht - 0.012], [x + 0.09, yy + 0.19, -ht - 0.012], { mat: 'paint', color: 0x0c0b0a, wobble: 0 });
    }
  }
  if (postern !== null) {
    // A door a fisherman's wife goes out by: its stone case stands out from the wall, a landing before
    // it, and steps down along the wall's foot to the water, with a ring to tie a boat to.
    const xc = postern * len, zo = -ht - 0.95, dw = 0.95;
    geo.box(xc, 1.2, (zo - ht) / 2, dw + 0.9, 2.9, 0.95, { ...so, skip: ['-y'], chamfer: 0.04 });
    geo.box(xc, 2.72, (zo - ht) / 2 - 0.04, dw + 1.1, 0.16, 1.06, { ...so, color: STONE_DARK });
    doorOn(world, { origin: [xc + (dw + 0.9) / 2, 0, zo], right: [-1, 0, 0], normal: [0, 0, -1], w: dw + 0.9 }, [(dw + 0.9) / 2, 0.02], { w: dw, h: 1.95, tint: 0x5a6a4e, arched: true });
    // The landing and the steps are solid down into the water, and stand back into the wall's own foot.
    const z0 = zo - 1.5, lz = (z0 - ht) / 2, ld = -ht - z0, yt = -0.08, wet = (p) => 0.5 + 0.5 * smoothstep(0, 1.6, p[1] - water);
    geo.box(xc, (yt - foot) / 2, lz, dw + 1.5, yt + foot, ld, { ...so, skip: ['-y'], ao: wet });
    const n = Math.round((yt - (lv + 0.3)) / 0.19), rise = (yt - (lv + 0.3)) / n, tread = 0.36;
    for (let k = 0; k < n; k++) {
      const yk = yt - (k + 1) * rise, xk = xc - (dw + 1.5) / 2 - (k + 0.5) * tread;
      geo.box(xk, (yk - foot) / 2, lz, tread + 0.02, yk + foot, ld, { ...so, color: k % 2 ? STONE : STONE_DARK, skip: ['-y'], ao: wet });
    }
    const xr = xc - (dw + 1.5) / 2 - n * tread - 0.55;
    geo.box(xr, (lv + 0.3 - foot) / 2, lz, 1.1, lv + 0.3 + foot, ld, { ...so, skip: ['-y'], ao: wet });
    const rz = zb(lv + 1.25) - 0.04;
    geo.tube([[xr, lv + 1.37, rz], [xr + 0.1, lv + 1.27, rz - 0.03], [xr, lv + 1.17, rz - 0.06], [xr - 0.1, lv + 1.27, rz - 0.03]], 0.02, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5, closed: true, caps: false });
    geo.cylinder(xr - 0.2, lv - 2.2, z0 - 0.3, 0.13, 0.11, 3.5, { mat: 'timber', color: 0x8a7a66, segs: 8 });
  }
  if (ivy) {
    // Ivy has come over the top from the gardens behind and hangs down the face in two or three great falls.
    const falls = [0.2 + 0.2 * quirk(seed, 6.1), 0.62 + 0.2 * quirk(seed, 8.3)];
    climber(world, {
      origin: [len, 1.2, -ht], right: [-1, 0, 0], normal: [0, 0, -1], w: len, h, set: 'ivy', density: 2.2, size: 1.15, seed: seed * 3 + 1, tint: 1.25,
      where: (u, v) => Math.max(...falls.map((c, k) => 1.25 - Math.abs(u - c) / (0.1 + 0.05 * k) - (1 - v) * (0.9 + 0.5 * k))) + 0.35 * (fbm2(u * len * 0.5 + seed, v * 3, 2, 3) - 0.5),
    });
  }
  geo.pop();
  // The walker cannot pass, except that nobody walks in a water gate either: the canal's own banks keep him out.
  if (!arch) world.collideWall(a[0], a[1], b[0], b[1], t);
  else {
    const p = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], hu = arch.w / 2 / len;
    world.collideWall(...a, ...p(arch.at - hu), t);
    world.collideWall(...p(arch.at + hu), ...b, t);
  }
}

/**
 * The gatehouse: a square tower astride the road with a round-arched way through it, under a steep
 * roof with a lantern on its ridge. Local +z is the side the traveller arrives at.
 *
 * @param {object} o x, z, rot; y: the level of the road through it; w across the road, d along it;
 *   h: height of the eaves above the road; id: the name of the lantern's lamp
 * @returns {{ lamp: object }}
 */
export function gatehouse(world, { id, x, z, rot = 0, y, w = 9, d = 8, h = 13.5, foot = 6, archW = 3.9, archH = 5.0, story = false }) {
  const { geo } = world;
  let lamp = null;
  world.site(x, z, rot, ({ toWorld }) => {
    const so = { mat: 'oldstone', color: STONE };
    const r = archW / 2, sy = archH - r;
    const arc = [];
    for (let i = 1; i < 12; i++) { const a = (i / 12) * Math.PI; arc.push([Math.cos(a) * r, sy + Math.sin(a) * r]); }
    const poly = [[-w / 2, -foot], [-r, -foot], [-r, sy], ...arc.reverse(), [r, sy], [r, -foot], [w / 2, -foot], [w / 2, h], [-w / 2, h]];
    geo.at([0, 0, -d / 2], () => geo.extrude(poly, d, { ...so, back: true, ao: footAO(y - 0.2, 2.2), wobble: 0.02 }));
    // The ring of the arch on both faces, a string course, and a moulding under the eaves.
    // Tight 3 mm radial joints + dressed freestone relief (0.075 m) so voussoirs read cleanly without black radial slits.
    for (const [zf, back] of [[d / 2, false], [-d / 2 - 0.075, true]]) {
      for (let i = 0; i < 15; i++) {
        const a0 = (i / 15) * Math.PI + 0.0012, a1 = ((i + 1) / 15) * Math.PI - 0.0012, ro = r + (i === 7 ? 0.56 : 0.44);
        const ring = (a, rad) => [Math.cos(a) * rad, sy + Math.sin(a) * rad];
        geo.at([0, 0, zf], () => geo.extrude([ring(a0, r - 0.02), ring(a0, ro), ring(a1, ro), ring(a1, r - 0.02)], 0.075, { mat: 'freestone', color: i % 2 ? 0xefe6d6 : 0xd6cab6, back, front: !back }));
      }
    }
    for (const yy of [archH + 1.5, h - 0.3]) geo.box(0, yy, 0, w + 0.24, 0.26, d + 0.24, { ...so, color: STONE_DARK, skip: ['-y'], chamfer: 0.05 });
    // Over the arch a shield with the town's lantern on it, gilded.
    geo.at([0, archH + 0.2, d / 2 + 0.02], () => {
      geo.extrude([[-0.52, 1.15], [-0.52, 0.45], [-0.3, 0.14], [0, 0], [0.3, 0.14], [0.52, 0.45], [0.52, 1.15]], 0.12, { ...so, color: STONE_DARK });
      geo.box(0, 0.62, 0.14, 0.22, 0.34, 0.04, { mat: 'paint', color: GILT });
      geo.box(0, 0.86, 0.14, 0.3, 0.06, 0.04, { mat: 'paint', color: GILT });
      geo.box(0, 0.4, 0.14, 0.3, 0.06, 0.04, { mat: 'paint', color: GILT });
      geo.box(0, 0.98, 0.14, 0.05, 0.14, 0.04, { mat: 'paint', color: GILT });
    });
    // The portcullis, drawn up: its teeth show under the arch.
    const io = { mat: 'iron', color: 0x1a1a1e };
    for (let px = -r + 0.3; px < r - 0.1; px += 0.42) {
      const top = sy + Math.sqrt(Math.max(0, r * r - px * px));
      geo.tube([[px, top - 0.75, d / 2 - 0.7], [px, top + 0.02, d / 2 - 0.7]], 0.04, { ...SWEPT, ...io, sides: 4, caps: false });
      geo.lathe([[0.055, 0], [0.01, -0.16]], { ...io, at: [px, top - 0.75, d / 2 - 0.7], segs: 4 });
    }
    geo.box(0, sy + r - 0.62, d / 2 - 0.7, 2 * r - 0.5, 0.08, 0.05, io);
    // The oak doors stand open, folded back against the walls of the way through.
    for (const s of [-1, 1]) {
      geo.box(s * (r - 0.08), archH / 2 - 0.3, d / 2 - 1.75, 0.1, archH - 0.7, 1.9, { mat: 'planks', color: 0x6a4a34 });
      for (const yy of [0.7, 2.0, 3.3]) geo.box(s * (r - 0.14), yy, d / 2 - 1.75, 0.02, 0.08, 1.7, io);
    }
    // A corbel table under the eaves, and a round turret corbelled out at each corner.
    for (const zf of [d / 2, -d / 2]) for (let i = 0; i < 11; i++) geo.box(-w / 2 + 0.5 + ((w - 1) * i) / 10, h - 0.62, zf + Math.sign(zf) * 0.16, 0.3, 0.34, 0.32, { ...so, color: STONE_DARK });
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const tx = sx * (w / 2 - 0.05), tz = sz * (d / 2 - 0.05), tr = 0.92;
      geo.lathe([[0.05, h - 4.3], [0.42, h - 3.7], [tr * 0.86, h - 3.0], [tr, h - 2.6], [tr, h + 0.95], [tr + 0.14, h + 1.05], [tr + 0.14, h + 1.2]], { ...so, at: [tx, 0, tz], segs: 12, crease: 60 });
      geo.lathe([[tr + 0.2, h + 1.16], [tr * 0.62, h + 2.0], [tr * 0.24, h + 3.1], [0.03, h + 3.9]], { mat: 'copper', color: VERDIGRIS, at: [tx, 0, tz], segs: 12, crease: 60 });
      ball(geo, [tx, h + 4.0, tz], 0.09, { mat: 'paint', color: GILT });
      slit(world, [tx + sx * (tr + 0.012) * 0.707, h - 1.2, tz + sz * (tr + 0.012) * 0.707], Math.atan2(-sz, sx), 0.16, 0.8);
    }
    // Windows of the gatekeeper's rooms over the arch.
    const front = { origin: [-w / 2, 0, d / 2], right: [1, 0, 0], normal: [0, 0, 1], w };
    const back = { origin: [w / 2, 0, -d / 2], right: [-1, 0, 0], normal: [0, 0, -1], w };
    for (const f of [front, back]) {
      for (const u of [0.3, 0.7]) windowOn(world, f, [w * u, archH + 2.6], { w: 0.8, h: 1.5, cols: 2, rows: 3, frameTint: 0x8a7a66, stain: false });
      windowOn(world, f, [w * 0.5, archH + 5.6], { w: 0.9, round: true, frameTint: 0x8a7a66 });
    }
    // The roof: a steep saddle with its ridge across the road, and stone gables.
    const pr = pitchedRoof(world, { x0: -w / 2 - 0.35, x1: w / 2 + 0.35, d, H: h, pitch: 60, ov: 0.45, sag: 0.05, mat: 'claytile', tint: 0xfff2e2 });
    const left = { origin: [-w / 2, 0, -d / 2], right: [0, 0, 1], normal: [-1, 0, 0], w: d };
    const right = { origin: [w / 2, 0, d / 2], right: [0, 0, -1], normal: [1, 0, 0], w: d };
    for (const f of [left, right]) wallGable(world, f, 0, h, d, pr.rise, { mat: 'oldstone', tint: STONE, drop: 0.1 });
    // The lantern rides the ridge on a short round turret.
    geo.pushTRS([0, h + pr.rise - 0.9, 0]);
    geo.lathe([[1.0, -0.4], [0.95, 1.2], [1.12, 1.55], [1.22, 1.7]], { ...so, segs: 16, crease: 60 });
    geo.pushTRS([0, 1.7, 0]);
    lamp = lanternCrown(world, { id, r: 0.92, story, reach: [...toWorld(0, d / 2 + 2.5).slice(0, 1), 0, toWorld(0, d / 2 + 2.5)[1]] });
    geo.pop();
    geo.pop();
    const side = (w - archW) / 2;
    for (const s of [-1, 1]) world.collideBox(...toWorld(s * (archW / 2 + side / 2), 0), side / 2, d / 2, rot);
  }, y);
  return { lamp };
}

// ---------------------------------------------------------------- the Long Bridge

/**
 * A long bridge of many arches from `from` to `to` ([x, z]), level with the land at both ends and a
 * little higher in the middle. Over every pier, on both hands, its parapet opens on a refuge: a
 * pointed bay standing on the pier's cutwater, a stone seat across its mouth. Two pylons stand at
 * its landward end, each with a lantern. Registers the deck as a floor and the parapets as colliders.
 *
 * @param {object} o y0, y1: height of the deck at its ends; w: clear width; arches: how many;
 *   water: level of the water; bed: how far below it the piers stand;
 *   gap: { pier, side, w } leaves the parapet on one side (-1 left, +1 right) open over a pier, for
 *     the door of a tower that stands there instead of a refuge;
 *   shrine: { pier, side } the refuge there has a shrine at its head
 * @returns {{ length: number, rot: number, deck: (s: number) => number, pier: (i: number, side: number) => number[],
 *   head: (i: number, side: number) => { x: number, z: number, y: number }, lamps: object[] }}
 *   deck(s): height of the deck s metres from `from`; pier(i, side): world [x, z] at the point of
 *   the cutwater of pier i on the left (-1) or right (+1) hand; head(i, side): the head of the
 *   refuge there, where a lamp may stand (y: the top of its parapet); lamps: the pylons' lanterns
 */
export function longBridge(world, { from, to, y0, y1, w = 5.2, arches = 6, water = 0, bed = 4.5, hump = 0.9, gap = null, shrine = null }) {
  const { geo } = world;
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const rot = Math.atan2(-(to[1] - from[1]), to[0] - from[0]);
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const toWorld = (lx, lz) => [from[0] + lx * cs + lz * sn, from[1] - lx * sn + lz * cs];
  const T = 0.42, PARAPET = 0.95, pw = 2.3, SEAT = 0.46, MOUTH = 0.8, cut = 2.1;
  const span = (L - (arches - 1) * pw - 4.2) / arches, ab = 2.1;
  const deck = (lx) => { const u = Math.max(0, Math.min(1, lx / L)); return y0 + (y1 - y0) * u + hump * Math.sin(Math.PI * u); };
  const top = (lx) => deck(lx) + PARAPET;
  const yb = water - bed;
  const a = span / 2, spring = water + 0.5, rise = Math.min(a * 0.56, deck(L / 2) - 0.75 - spring);
  const R = (a * a + rise * rise) / (2 * rise), cy = spring + rise - R, phi0 = Math.asin(a / R);
  const starts = Array.from({ length: arches }, (_, k) => ab + k * (span + pw));
  const arcOf = (xs, n = 12) => { const out = []; for (let k = 0; k <= n; k++) { const p = -phi0 + (2 * phi0 * k) / n; out.push([xs + a + R * Math.sin(p), cy + R * Math.cos(p)]); } return out; };
  const so = { mat: 'oldstone', color: STONE }, sd = { mat: 'oldstone', color: STONE_DARK };
  const wet = footAO(water - 0.4, 2.2);
  const piers = starts.slice(1).map((xs) => xs - pw / 2), zw = w / 2 + T;
  const door = (i, side) => !!gap && gap.pier === i && gap.side === side;
  // Where a side's parapet is not its full height: [from, to, height above the deck there].
  const lows = (side) => piers.map((px, i) => (door(i, side) ? [px - gap.w / 2, px + gap.w / 2, 0.02] : [px - MOUTH, px + MOUTH, SEAT]));
  const lamps = [];

  geo.pushTRS([from[0], 0, from[1]], [0, rot, 0]);
  // The two faces: one outline each, with the arches cut out of its foot and the parapet let down
  // to a seat at every refuge (and to the deck where a tower's door opens on to the bridge).
  const outline = (side) => {
    const poly = [[0, yb]], low = lows(side);
    for (const xs of starts) poly.push([xs, yb], ...arcOf(xs), [xs + span, yb]);
    poly.push([L, yb]);
    const xsTop = [];
    for (let k = 0; k <= 40; k++) xsTop.push(L - (L * k) / 40);
    for (const [x0, x1] of low) xsTop.push(x0 - 1e-3, x0 + 1e-3, x1 - 1e-3, x1 + 1e-3);
    for (const lx of xsTop.sort((p, q) => q - p)) { const l = low.find(([x0, x1]) => lx > x0 && lx < x1); poly.push([lx, l ? deck(lx) + l[2] : top(lx)]); }
    return poly;
  };
  for (const [z0, side] of [[w / 2, 1], [-w / 2 - T, -1]]) geo.at([0, 0, z0], () => geo.extrude(outline(side), T, { ...so, back: true, ao: wet, wobble: 0.02 }));
  for (const xs of starts) {
    // The barrel of each arch with the faces of its piers: dark under there, as seen from the bank.
    const prof = [[xs, yb], ...arcOf(xs), [xs + span, yb]];
    geo.mesh(prof.flatMap((p) => [[p[0], p[1], -zw], [p[0], p[1], zw]]), prof.slice(1).map((_, i) => [i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1]), {
      mat: 'oldstone', color: 0xb9ad98, smooth: 30, ao: (p) => 0.36 + 0.3 * smoothstep(0, 1.6, p[1] - water), wobble: 0.02,
    });
    // Ring stones on both faces.
    for (const zf of [zw + 0.02, -zw - 0.02]) {
      const NV = 17;
      for (let k = 0; k <= NV; k++) {
        const p = -phi0 + (2 * phi0 * k) / NV;
        geo.pushTRS([xs + a + (R + 0.22) * Math.sin(p), cy + (R + 0.22) * Math.cos(p), zf], [0, 0, -p]);
        geo.box(0, 0, 0, (2 * phi0 * R) / NV - 0.02, 0.46, 0.14, { ...so, color: k % 2 ? STONE : STONE_DARK });
        geo.pop();
      }
    }
  }
  // Every pier meets the stream with a point on both sides, and the point goes up to the deck as a
  // refuge: its two walls breast-high, its floor of flags. Where the tower stands the pier keeps its plain cutwater.
  const bw = pw / 2, ll = Math.hypot(bw, cut), e = (0.3 * ll) / cut, e2 = (0.3 * ll) / bw;
  piers.forEach((px, i) => {
    for (const s of [-1, 1]) {
      const Z = (zz) => s * zz, yd = deck(px), yt = yd + PARAPET;
      if (door(i, s)) {
        const y1c = spring + rise * 0.55, cap = Math.min(yd - 0.1, y1c + 1.5);
        geo.mesh([[px - bw, yb, Z(zw)], [px + bw, yb, Z(zw)], [px, yb, Z(zw + cut)], [px - bw, y1c, Z(zw)], [px + bw, y1c, Z(zw)], [px, y1c, Z(zw + cut)], [px, cap, Z(zw)]],
          [[2, 1, 4, 5], [0, 2, 5, 3], [5, 4, 6], [3, 5, 6]], { ...so, ao: wet, smooth: 0, flip: s < 0 });
        continue;
      }
      // Outside: from the bed to the parapet's top. Inside: the parapet's top and its inner faces, and the floor.
      geo.mesh([[px - bw, yb, Z(zw)], [px + bw, yb, Z(zw)], [px, yb, Z(zw + cut)], [px - bw, yt, Z(zw)], [px + bw, yt, Z(zw)], [px, yt, Z(zw + cut)]],
        [[2, 1, 4, 5], [0, 2, 5, 3]], { ...so, ao: wet, smooth: 0, flip: s < 0 });
      const A = [px - bw, Z(zw)], B = [px + bw, Z(zw)], C = [px, Z(zw + cut)], A1 = [px - bw + e, Z(zw)], B1 = [px + bw - e, Z(zw)], C1 = [px, Z(zw + cut - e2)];
      const at = (p, yy) => [p[0], yy, p[1]];
      geo.mesh([at(A, yt), at(C, yt), at(C1, yt), at(A1, yt), at(B, yt), at(B1, yt), at(A1, yd), at(C1, yd), at(B1, yd)],
        [[0, 1, 2, 3], [1, 4, 5, 2], [3, 2, 7, 6], [2, 5, 8, 7]], { ...sd, smooth: 0, flip: s < 0 });
      geo.mesh([at(A1, yd + 0.02), at(C1, yd + 0.02), at(B1, yd + 0.02)], [[0, 1, 2]],
        { mat: 'flagstone', color: 0xe9e0cf, uv: (p) => [p[0], p[2]], normal: [0, 1, 0], wobble: 0.004, flip: s < 0 });
      // The seat across its mouth, and a block on either hand where the parapet stops for it.
      geo.box(px, yd + SEAT + 0.045, Z(w / 2 + T / 2 + 0.04), 2 * MOUTH - 0.04, 0.09, T + 0.22, sd);
      for (const dx of [-1, 1]) {
        const lx = px + dx * (MOUTH + 0.24);
        geo.box(lx, deck(lx) + 0.5, Z(w / 2 + T / 2), 0.5, 1.3, T + 0.2, { ...so, chamfer: 0.04 });
        geo.box(lx, deck(lx) + 1.2, Z(w / 2 + T / 2), 0.62, 0.1, T + 0.32, { ...sd, chamfer: 0.03 });
      }
      if (shrine && shrine.pier === i && shrine.side === s) {
        // At its head a shrine instead of a lamp: a gabled stone with a niche, and in the niche the town's lantern, gilded.
        geo.pushTRS([px, yd, Z(zw + cut - 0.95)], [0, s > 0 ? Math.PI : 0, 0]);
        geo.box(0, 1.15, 0, 1.25, 2.3, 0.56, { ...so, skip: ['-y'], chamfer: 0.04 });
        geo.at([0, 0, -0.33], () => geo.extrude([[-0.76, 2.3], [0.76, 2.3], [0, 3.05]], 0.66, { ...sd, back: true }));
        geo.box(0, 1.42, 0.25, 0.64, 1.16, 0.08, { mat: 'paint', color: 0x14110e });
        archRing(geo, 0, 1.68, 0.32, 0.3, { width: 0.14, depth: 0.1, segs: 7 });
        for (const dx of [-1, 1]) geo.box(dx * 0.39, 1.26, 0.3, 0.14, 0.84, 0.1, sd);
        geo.box(0, 0.8, 0.34, 0.95, 0.09, 0.2, sd);
        const gilt = { mat: 'paint', color: GILT };
        geo.box(0, 1.32, 0.31, 0.2, 0.3, 0.04, gilt);
        for (const yy of [1.13, 1.51]) geo.box(0, yy, 0.31, 0.27, 0.05, 0.04, gilt);
        geo.box(0, 1.6, 0.31, 0.05, 0.12, 0.04, gilt);
        ball(geo, [0, 3.2, 0], 0.13, gilt);
        geo.pop();
      }
    }
  });
  // The cobbled way, and the coping of its parapets.
  const nd = Math.max(8, Math.round(L / 2.2));
  geo.grid(nd, 2, (u, v) => [u * L, deck(u * L) + 0.02, (0.5 - v) * w], {
    mat: 'cobble', color: 0xffffff, uvFn: (u, v) => [u * L, v * w], wobble: 0.01,
    colors: (p) => (Math.abs(p[2]) > w / 2 - 0.25 ? [0.6, 0.64, 0.48] : [1, 1, 1]),
  });
  for (const zc of [w / 2 + T / 2, -w / 2 - T / 2]) {
    const side = Math.sign(zc), low = lows(side);
    // The coping, in as many lengths as the refuges leave.
    const ends = [0, ...low.flatMap(([x0, x1, hh]) => (hh > 0.1 ? [x0 - 0.5, x1 + 0.5] : [x0, x1])), L];
    for (let k = 0; k < ends.length; k += 2) {
      const x0 = ends[k], x1 = ends[k + 1], path = [], n = Math.max(2, Math.round((x1 - x0) / 1.8));
      for (let j = 0; j <= n; j++) { const lx = x0 + ((x1 - x0) * j) / n; path.push([lx, top(lx), zc]); }
      geo.sweep([[-0.28, 0], [0.28, 0], [0.22, 0.11], [-0.22, 0.11]], path, { ...SWEPT, ...sd, up: Y, caps: true, wobble: 0.02 });
    }
    // Beside the tower's door a block on either hand, as at a refuge.
    if (gap && gap.side === side) for (const lx of [piers[gap.pier] - gap.w / 2, piers[gap.pier] + gap.w / 2]) geo.box(lx, deck(lx) + 0.62, zc, 0.5, 1.5, T + 0.2, { ...so, chamfer: 0.04 });
    // The town's end: a pier with a ball. The land's end: a pylon twice a man's height, and on it a lantern for whoever arrives late.
    geo.box(L, deck(L) + 0.75, zc, 0.66, 1.9, 0.66, { ...so, chamfer: 0.05 });
    ball(geo, [L, deck(L) + 1.95, zc], 0.3, { color: STONE_DARK, fine: true });
    const q = Math.SQRT2, yp = deck(0);
    geo.at([0, yp, zc], [0, Math.PI / 4, 0], () => geo.lathe([[0.7 * q, -1.4], [0.7 * q, 0.34], [0.56 * q, 0.62], [0.53 * q, 3.2], [0.62 * q, 3.3], [0.62 * q, 3.52], [0.3 * q, 4.0], [0.03, 4.12]], { ...so, segs: 4, crease: 40, ao: footAO(yp - 0.2, 1.8) }));
    ball(geo, [0, yp + 4.36, zc], 0.26, { color: STONE_DARK, fine: true });
    lamps.push(lantern(world, { id: `lamp:bridgehead-${side > 0 ? 'r' : 'l'}`, pos: [0, yp + 2.75, zc - side * 0.54], normal: [0, 0, -side], kind: 'wall' }));
  }
  geo.pop();

  for (const sgn of [-1, 1]) {
    world.collideWall(...toWorld(-0.3, sgn * (w / 2 + T / 2)), ...toWorld(L + 0.3, sgn * (w / 2 + T / 2)), T + 0.1, 1.2);
    world.collideCircle(...toWorld(0, sgn * (w / 2 + T / 2)), 0.72);
  }
  world.floor((wx, wz) => {
    const dx = wx - from[0], dz = wz - from[1];
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    return lx >= -0.2 && lx <= L + 0.2 && Math.abs(lz) <= w / 2 + T ? deck(lx) + 0.03 : null;
  });
  return {
    length: L, rot, deck, top, toWorld, piers, half: zw, lamps,
    pier: (i, side) => toWorld(piers[i], side * (zw + cut * 0.45)),
    head: (i, side) => { const [x, z] = toWorld(piers[i], side * (zw + cut - 0.72)); return { x, z, y: deck(piers[i]) + PARAPET }; },
  };
}

// ---------------------------------------------------------------- the canal's bridges

/**
 * A bridge over the canal, of the old work: one arch high enough for a laden boat, the way over
 * it level in the middle and reached by a flight of steps at each end. Only the first steps
 * stand on the quays, and nothing beside them: whoever walks along the canal passes before the
 * bridge's foot. The parapets stand over the water only. Local +x is across the canal.
 * Registers the way over as a floor and the parapets as colliders.
 *
 * @param {object} o x, z: the middle of the canal there; rot; canal: its width; width: clear width of the way;
 *   yA, yB: height of the quay at the -x and the +x end; water: level of the water;
 *   foot: how far the steps reach on to a quay; kind: 'grand' (a balustrade with piers and two lamps), 'plain', 'railed'
 * @returns {{ lamps: object[], length: number, half: number }}
 */
export function canalBridge(world, { id, x, z, rot = 0, canal, width = 3.2, yA, yB, water = 0, foot = 1.8, kind = 'plain' }) {
  const { geo } = world;
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const toWorld = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
  const half = canal / 2, T = 0.36, PARAPET = 0.96, zw = width / 2 + T;
  const riser = 0.19, tread = 0.42;
  const crown = Math.max(yA, yB) + 1.36, end = half + foot;
  // The flights: as many steps at each end as its quay lies below the crown; the level way between them.
  const nA = Math.max(2, Math.round((crown - yA) / riser)), nB = Math.max(2, Math.round((crown - yB) / riser));
  const flatA = -end + nA * tread, flatB = end - nB * tread;
  // What the walker stands on: a ramp over each flight.
  const deck = (lx) => (lx < flatA ? yA + ((crown - yA) * (lx + end)) / (flatA + end) : lx > flatB ? yB + ((crown - yB) * (end - lx)) / (end - flatB) : crown);
  const yb = water - 1.7, so = { mat: 'oldstone', color: STONE };
  // The arch: a segment of a circle from quay wall to quay wall, its crown half a metre under the way.
  const a = half - 0.3, spring = water + 0.25, rise = crown - 0.5 - spring;
  const R = (a * a + rise * rise) / (2 * rise), cy = spring + rise - R, phi0 = Math.asin(a / R);
  const arc = [];
  for (let k = 0; k <= 14; k++) { const p = -phi0 + (2 * phi0 * k) / 14; arc.push([R * Math.sin(p), cy + R * Math.cos(p)]); }
  const wet = footAO(water - 0.4, 1.8);

  geo.pushTRS([x, 0, z], [0, rot, 0]);
  // The two faces: over the water each carries its parapet, on the quays it ends flush with the steps.
  const stepTop = (lx) => { const d = lx < 0 ? lx + end : end - lx, n = lx < 0 ? nA : nB, y0 = lx < 0 ? yA : yB, h = (crown - y0) / n; return y0 + h * Math.min(n, Math.floor(d / tread + 1e-6) + 1); };
  const topAt = (lx) => (Math.abs(lx) <= half ? Math.max(deck(lx), lx < flatA || lx > flatB ? stepTop(lx) : crown) + PARAPET : stepTop(lx));
  const poly = [[-end, yb], [-a, yb], ...arc, [a, yb], [end, yb]];
  const xs = [];
  for (let k = 0; k <= 60; k++) xs.push(end - (2 * end * k) / 60);
  for (const lx of [...xs, half + 1e-3, half - 1e-3, -half + 1e-3, -half - 1e-3].sort((p, q) => q - p)) poly.push([lx, topAt(lx)]);
  for (const z0 of [width / 2, -zw]) geo.at([0, 0, z0], () => geo.extrude(poly, T, { ...so, back: true, ao: wet, wobble: 0.015 }));
  // The barrel of the arch, and the ring of its stones on both faces.
  const prof = [[-a, yb], ...arc, [a, yb]];
  geo.mesh(prof.flatMap((p) => [[p[0], p[1], -zw], [p[0], p[1], zw]]), prof.slice(1).map((_, i) => [i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1]), {
    ...so, color: STONE_DARK, smooth: 30, ao: (p) => 0.45 + 0.3 * smoothstep(0, 1.5, p[1] - water), wobble: 0.015,
  });
  for (const zf of [zw + 0.02, -zw - 0.02]) {
    const NV = 17;
    for (let k = 0; k <= NV; k++) {
      const p = -phi0 + (2 * phi0 * k) / NV, key = k === 8 || k === 9 ? 0.08 : 0;
      geo.pushTRS([(R + 0.2) * Math.sin(p), cy + (R + 0.2) * Math.cos(p), zf], [0, 0, -p]);
      geo.box(0, key / 2, 0, (2 * phi0 * R) / NV - 0.02, 0.42 + key, 0.13, { ...so, color: k % 2 ? STONE : STONE_DARK });
      geo.pop();
    }
  }
  // The level way: flags; and the steps, each one stone.
  geo.grid(6, 2, (u, v) => [flatA + (flatB - flatA) * u, crown + 0.02, (0.5 - v) * width], { mat: 'flagstone', color: 0xe9e0cf, uvFn: (u, v) => [u * (flatB - flatA), v * width], wobble: 0.006 });
  for (const [sgn, n, y0] of [[-1, nA, yA], [1, nB, yB]]) {
    const h = (crown - y0) / n;
    for (let k = 0; k < n; k++) {
      // From the quay upwards: step k lies between k and k + 1 treads from the foot.
      const x0 = sgn * (end - (k + 0.5) * tread), top = y0 + h * (k + 1);
      geo.box(x0, top - (h + 0.25) / 2, 0, tread + 0.03, h + 0.25, width - 0.02, { ...so, color: k % 2 ? STONE : STONE_DARK, skip: ['-y'], wobble: 0.004 });
    }
  }
  // Copings on the parapets, and a pier with a ball at each end of them, at the canal's edge.
  for (const zc of [width / 2 + T / 2, -width / 2 - T / 2]) {
    const path = [];
    for (let k = 0; k <= 24; k++) { const lx = -half + (2 * half * k) / 24; path.push([lx, Math.max(deck(lx), crown - 5) + PARAPET + (Math.abs(lx) > Math.min(-flatA, flatB) ? 0.06 : 0), zc]); }
    geo.sweep([[-0.25, 0], [0.25, 0], [0.2, 0.1], [-0.2, 0.1]], path, { ...SWEPT, ...so, color: STONE_DARK, up: Y, caps: true, wobble: 0.01 });
    for (const lx of [-half, half]) {
      const base = lx < 0 ? yA : yB;
      geo.box(lx, base + 0.85, zc, 0.5, 2.3, 0.5, { ...so, chamfer: 0.04 });
      geo.box(lx, base + 2.04, zc, 0.62, 0.1, 0.62, { ...so, color: STONE_DARK, chamfer: 0.03 });
      ball(geo, [lx, base + 2.27, zc], 0.19);
    }
  }
  const lamps = [];
  if (kind === 'grand') {
    // Piers at both ends of the level way on each side, and a lamp on a standard over two of them.
    for (const zc of [width / 2 + T / 2, -width / 2 - T / 2]) {
      for (const lx of [flatA + 0.3, flatB - 0.3]) {
        geo.box(lx, crown + 0.62, zc, 0.52, 1.5, 0.52, { ...so, chamfer: 0.04 });
        geo.box(lx, crown + 1.4, zc, 0.64, 0.1, 0.64, { ...so, color: STONE_DARK, chamfer: 0.03 });
      }
    }
    for (const [lx, zc, tag] of [[flatA + 0.3, width / 2 + T / 2, 'a'], [flatB - 0.3, -width / 2 - T / 2, 'b']]) {
      const [wx, wz] = toWorld(lx, zc);
      geo.pop();
      lamps.push(streetLamp(world, { id: `lamp:${id}-${tag}`, x: wx, z: wz, y: crown + 1.45, height: 1.9, radius: 9 }));
      geo.pushTRS([x, 0, z], [0, rot, 0]);
    }
  } else if (kind === 'railed') {
    // A lighter look: the parapet's panels are pierced by a row of round lights (dark recesses in the stone).
    for (const zf of [zw + 0.012, -zw - 0.012]) for (let lx = flatA + 0.5; lx < flatB - 0.3; lx += 0.9) geo.box(lx, crown + 0.52, zf, 0.34, 0.34, 0.02, { mat: 'iron', color: 0x16161a });
  }
  geo.pop();

  for (const sgn of [-1, 1]) {
    world.collideWall(...toWorld(-half - 0.2, sgn * (width / 2 + T / 2)), ...toWorld(half + 0.2, sgn * (width / 2 + T / 2)), T + 0.1, 1.2);
    // On the quays the stair is entered from its foot, not from its side: above its first step
    // its own stone stands knee-high and higher beside the treads.
    for (const e of [-1, 1]) world.collideWall(...toWorld(e * (end - tread * 1.2), sgn * (width / 2 + 0.06)), ...toWorld(e * (half + 0.2), sgn * (width / 2 + 0.06)), 0.16, 0.8);
  }
  world.floor((wx, wz) => {
    const dx = wx - x, dz = wz - z;
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    return Math.abs(lx) <= end && Math.abs(lz) <= width / 2 + (Math.abs(lx) <= half ? T : 0) ? deck(lx) + 0.03 : null;
  });
  return { lamps, length: 2 * end, half: zw };
}

// ---------------------------------------------------------------- quays

/**
 * One bank of a canal: the wall rising from the water, its coping, and a band of flags behind it.
 * `edge` is the waterline as [x, z] points with the water on the left hand; the land lies at
 * `y(x, z)`. Where `open(x, z)` holds nothing keeps the walker from the edge (a bridge lands there,
 * or a house stands in the water); elsewhere the coping is a kerb he does not step over.
 */
export function quay(world, edge, { y, water = 0, bed = 1.6, apron = 2.4, open = null, kerb = true }) {
  const { geo } = world;
  const so = { mat: 'oldstone', color: STONE };
  const n = edge.length;
  const P = [], uvs = [];
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const a = edge[Math.max(0, i - 1)], b = edge[Math.min(n - 1, i + 1)];
    const tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    // Away from the water: the right hand.
    const nx = -tz / tl, nz = tx / tl;
    if (i > 0) dist += Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1]);
    const [x, z] = edge[i], top = y(x + nx * 0.6, z + nz * 0.6);
    // The flags lie a finger above the paving they are set in, and tuck under it along their landward edge.
    P.push([x, water - bed, z], [x, top + 0.035, z], [x + nx * apron, y(x + nx * apron, z + nz * apron) + 0.008, z + nz * apron]);
    uvs.push([dist, 0], [dist, top - water + bed], [dist, top - water + bed + apron]);
  }
  const PIECE = 16;
  for (let i0 = 0; i0 < n - 1; i0 += PIECE) {
    const i1 = Math.min(n - 1, i0 + PIECE), off = i0 * 3;
    const wall = [], flags = [];
    for (let i = 0; i < i1 - i0; i++) { wall.push([i * 3, i * 3 + 1, i * 3 + 4, i * 3 + 3]); flags.push([i * 3 + 1, i * 3 + 2, i * 3 + 5, i * 3 + 4]); }
    const pts = P.slice(off, (i1 + 1) * 3);
    // Green and dark where the water stands against it.
    geo.mesh(pts, wall, { ...so, uv: (_p, _n, vi) => uvs[off + vi], smooth: 20, ao: footAO(water - 0.5, 1.6), wobble: 0.01 });
    geo.mesh(pts, flags, { mat: 'flagstone', color: 0xe9e0cf, uv: (_p, _n, vi) => [uvs[off + vi][0], vi % 3 === 2 ? apron : 0], smooth: true, wobble: 0.01, normal: [0, 1, 0] });
  }
  // The coping: long stones, each its own length, standing a hand above the flags.
  let run = 0, k = 0;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1]));
  const at = (s) => {
    while (k < n - 2 && cum[k + 1] < s) k++;
    const t = (s - cum[k]) / ((cum[k + 1] - cum[k]) || 1);
    return [edge[k][0] + (edge[k + 1][0] - edge[k][0]) * t, edge[k][1] + (edge[k + 1][1] - edge[k][1]) * t];
  };
  const total = cum[n - 1];
  let i = 0;
  while (run < total - 0.4) {
    const len = Math.min(total - run, 1.1 + 0.9 * (((i * 0.618) % 1)));
    k = 0;
    const p0 = at(run + 0.015), p1 = at(run + len - 0.015), mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
    const tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, nx = -(p1[1] - p0[1]) / tl, nz = (p1[0] - p0[0]) / tl;
    const isOpen = open && open(mx, mz);
    const up = kerb && !isOpen ? 0.2 : 0.03, yy = y(mx + nx * 0.6, mz + nz * 0.6);
    geo.beam([p0[0] + nx * 0.2, yy + up / 2 - 0.05, p0[1] + nz * 0.2], [p1[0] + nx * 0.2, yy + up / 2 - 0.05, p1[1] + nz * 0.2], 0.5, up + 0.1, { ...SWEPT, ...so, color: i % 2 ? STONE : STONE_DARK, up: Y, segs: 1, chamfer: 0.03 });
    if (!isOpen) world.colliders.push({ type: 'box', kind: 'water', x: mx - nx * 0.05, z: mz - nz * 0.05, hw: len / 2 + 0.02, hd: 0.25, rot: -Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), h: 1 });
    run += len;
    i++;
  }
}

/** A lantern on a post standing on the ground (or on whatever `y` says), registered as one of the street's lamps. */
export function streetLamp(world, { id, x, z, y = null, height = 3.1, radius = 11, story = false }) {
  const yy = y ?? world.floorAt(x, z);
  const lamp = lantern(world, { id, pos: [x, yy, z], kind: 'post', story, height, radius });
  world.collideCircle(x, z, 0.2);
  return lamp;
}

// ---------------------------------------------------------------- the great hall

/**
 * The hall on the crown, of the old work: a body of pale stone on a dark plinth, buttressed at
 * its corners, with tall round-headed lights between flat piers under a deep cornice; before its
 * great doors a porch one climbs to by a flight of steps; over all a drum of lights under a dome
 * of green copper with the lantern on it. Local +z is its front. The porch and its steps are
 * registered as a floor and what stands on them as colliders; the body's own collider is the caller's.
 * @returns the lamp of the lantern on its dome
 */
export function hall(world, { x, z, rot, y, w, d }) {
  const { geo } = world;
  ensureMaterials(world);
  let lamp = null;
  world.site(x, z, rot, ({ toWorld }) => {
    const so = { mat: 'oldstone', color: STONE }, sd = { mat: 'oldstone', color: STONE_DARK };
    const H = 10.5, F = 0.9, hw = w / 2, hd = d / 2;
    const ground = (p) => 0.62 + 0.38 * smoothstep(0, 2.4, p[1] - y);
    // The porch: how wide and deep, its arch, its eaves and the rise of its gable.
    const pw = 6.4, pd = 3.2, ar = 1.8, sy = F + 3.4, ph = 7.3, gb = 1.9, zs = hd + pd + 0.3, tread = 0.36, steps = 4;

    // The body on its plinth, a buttress clasping every corner.
    geo.box(0, H / 2 - 0.6, 0, w, H + 1.2, d, { ...so, skip: ['-y', '+y'], ao: ground });
    geo.box(0, 0.3, 0, w + 0.36, 1.8, d + 0.36, { ...sd, skip: ['-y'], ao: ground, chamfer: 0.06 });
    const q = Math.SQRT2;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      geo.at([sx * (hw + 0.08), 0, sz * (hd + 0.08)], [0, Math.PI / 4, 0], () => geo.lathe([[0.7 * q, -0.6], [0.7 * q, 1.3], [0.6 * q, 1.5], [0.6 * q, 5.2], [0.5 * q, 5.6], [0.5 * q, H - 1.6], [0.05, H - 0.7]], { ...so, segs: 4, crease: 40, ao: ground }));
    }
    // Its four faces: flat piers, tall lights between them, the rain's threads under the cornice.
    const faces = [{ n: [0, 0, 1], a: -Math.PI / 2, len: w, off: hd }, { n: [1, 0, 0], a: 0, len: d, off: hw }, { n: [0, 0, -1], a: Math.PI / 2, len: w, off: hd }, { n: [-1, 0, 0], a: Math.PI, len: d, off: hw }];
    faces.forEach((f, k) => {
      // To the right of someone who stands before the face.
      const t = [f.n[2], 0, -f.n[0]], P = (u, yy, out = 0) => [f.n[0] * (f.off + out) + t[0] * u, yy, f.n[2] * (f.off + out) + t[2] * u];
      const piers = k === 0 ? [-f.len / 2 + 0.75, -pw / 2 - 0.55, pw / 2 + 0.55, f.len / 2 - 0.75] : [-f.len / 2 + 0.75, -f.len / 6, f.len / 6, f.len / 2 - 0.75];
      const lights = k === 0 ? [-(pw / 2 + f.len / 2) / 2, (pw / 2 + f.len / 2) / 2] : [-f.len / 3, 0, f.len / 3];
      for (const u of piers) {
        geo.at(P(u, 0, 0.08), [0, f.a, 0], () => {
          geo.box(0, (1.2 + H - 0.5) / 2, 0, 0.16, H - 1.7, 0.7, sd);
          geo.box(0.03, H - 0.72, 0, 0.24, 0.26, 0.9, sd);
        });
      }
      for (const u of lights) archLight(world, P(u, 3.0, 0.012), f.a, 1.5, 5.4, x * 0.7 + k * 5.1 + u, { glow: k === 0 });
      const n = Math.max(3, Math.round(f.len / 1.4)), cols = [];
      for (let i = 0; i <= n; i++) { const u = -f.len / 2 + (f.len * i) / n; cols.push([u, 0.5 + 0.5 * smoothstep(0.3, 0.75, fbm2(u * 0.24 + k * 7.7, 2.2, 2, 13))]); }
      runoff(geo, cols, H - 0.5, 3.4, (u, yy) => P(u, yy, 0.008), k + 20);
    });
    // The cornice in two courses, a parapet on it, a pier with a ball at every corner.
    geo.box(0, H - 0.38, 0, w + 0.5, 0.26, d + 0.5, sd);
    geo.box(0, H - 0.12, 0, w + 0.95, 0.26, d + 0.95, { ...so, chamfer: 0.05 });
    for (const s of [-1, 1]) {
      geo.box(0, H + 0.45, s * (hd + 0.22), w + 0.1, 0.9, 0.34, { ...so, skip: ['-y'] });
      geo.box(0, H + 0.94, s * (hd + 0.22), w + 0.2, 0.1, 0.46, sd);
      geo.box(s * (hw + 0.22), H + 0.45, 0, 0.34, 0.9, d + 0.1, { ...so, skip: ['-y'] });
      geo.box(s * (hw + 0.22), H + 0.94, 0, 0.46, 0.1, d + 0.2, sd);
    }
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      geo.box(sx * (hw + 0.2), H + 0.65, sz * (hd + 0.2), 0.86, 1.3, 0.86, { ...so, skip: ['-y'], chamfer: 0.04 });
      geo.box(sx * (hw + 0.2), H + 1.35, sz * (hd + 0.2), 1.0, 0.12, 1.0, sd);
      ball(geo, [sx * (hw + 0.2), H + 1.72, sz * (hd + 0.2)], 0.34, { color: STONE_DARK, fine: true });
    }
    // A low roof of copper behind the parapet, up to the drum.
    const Rd = Math.min(hw, hd) * 0.76, ri = Rd * 0.76;
    geo.mesh([[-hw + 0.05, H + 0.3, hd - 0.05], [hw - 0.05, H + 0.3, hd - 0.05], [hw - 0.05, H + 0.3, -hd + 0.05], [-hw + 0.05, H + 0.3, -hd + 0.05],
      [-ri, H + 1.3, ri], [ri, H + 1.3, ri], [ri, H + 1.3, -ri], [-ri, H + 1.3, -ri]], [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { mat: 'copper', color: 0x7fb09c, smooth: 0 });
    // The drum: twelve lights between flat piers, under a cornice of its own.
    geo.lathe([[Rd + 0.35, H + 0.7], [Rd + 0.35, H + 1.55], [Rd, H + 1.8], [Rd, H + 5.2], [Rd + 0.3, H + 5.42], [Rd + 0.3, H + 5.78]], { ...so, segs: 24, crease: 50 });
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2, b = (i / 12) * Math.PI * 2;
      archLight(world, [Math.cos(a) * (Rd + 0.012), H + 2.25, -Math.sin(a) * (Rd + 0.012)], a, 0.95, 2.6, x * 0.3 + i * 2.3);
      geo.at([Math.cos(b) * (Rd + 0.07), H + 3.5, -Math.sin(b) * (Rd + 0.07)], [0, b, 0], () => geo.box(0, 0, 0, 0.16, 3.4, 0.42, sd));
    }
    // The dome, a little higher than round, with twelve ribs that were gilded once and are still bright along their backs.
    const Ro = Rd + 0.22, y1 = H + 5.78, dome = [];
    for (let i = 0; i <= 10; i++) { const u = (i / 10) * (Math.PI / 2) * 0.94; dome.push([Ro * Math.cos(u), y1 + Ro * 1.16 * Math.sin(u)]); }
    geo.lathe(dome, { mat: 'copper', color: VERDIGRIS, segs: 24, crease: 70, wobble: 0.02 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      geo.tube(dome.filter((_, j) => j % 2 === 0).map(([rr, yy]) => [Math.cos(a) * (rr + 0.03), yy + 0.02, Math.sin(a) * (rr + 0.03)]), 0.09, { ...SWEPT, mat: 'paint', color: GILT, sides: 4, caps: false });
    }
    // The lantern on it: lit from before the hall's steps.
    const before = toWorld(0, zs + steps * tread + 0.9);
    geo.pushTRS([0, dome[dome.length - 1][1] - 0.15, 0]);
    geo.lathe([[1.62, -0.5], [1.4, 0.3], [1.34, 1.3]].map(([rr, yy]) => [rr / Math.cos(Math.PI / 8), yy]), { ...so, segs: 8, crease: 40 });
    geo.pushTRS([0, 2.4, 0]);
    lamp = lanternCrown(world, { id: 'lantern:hall', r: 1.3, reach: [before[0], 0, before[1]] });
    geo.pop();
    geo.pop();

    // The porch: a deep arch in a gabled block of the old stone, a round column on either hand, a
    // round light in the gable.
    const arc = [];
    for (let i = 1; i < 12; i++) { const u = (i / 12) * Math.PI; arc.push([Math.cos(u) * ar, sy + Math.sin(u) * ar]); }
    geo.at([0, 0, hd], () => geo.extrude([[-pw / 2, F - 0.02], [-ar, F - 0.02], [-ar, sy], ...arc.reverse(), [ar, sy], [ar, F - 0.02], [pw / 2, F - 0.02], [pw / 2, ph], [0, ph + gb], [-pw / 2, ph]], pd, { ...so, ao: ground }));
    const zf = hd + pd;
    archRing(geo, 0, sy, ar, zf + 0.07, { width: 0.42, depth: 0.14, segs: 12 });
    archRing(geo, 0, sy, ar + 0.5, zf + 0.05, { width: 0.2, depth: 0.1, segs: 12, color: STONE });
    for (const s of [-1, 1]) {
      geo.box(s * (ar + 0.36), sy - 0.1, zf + 0.06, 0.78, 0.22, 0.3, sd);
      geo.lathe([[0.36, F], [0.34, F + 0.3], [0.26, F + 0.42], [0.25, sy - 0.52], [0.33, sy - 0.32], [0.37, sy - 0.21]], { ...sd, at: [s * (ar + 0.36), 0, zf + 0.22], segs: 12, crease: 50 });
      // The gable's coping.
      const l = Math.hypot(pw / 2 + 0.2, gb + 0.08), up = [(-s * (gb + 0.08)) / l, (pw / 2 + 0.2) / l, 0];
      geo.beam([s * (pw / 2 + 0.2), ph - 0.02, hd + pd / 2 + 0.1], [0, ph + gb + 0.06, hd + pd / 2 + 0.1], pd + 0.4, 0.2, { ...SWEPT, ...sd, up, segs: 1, chamfer: 0.03 });
    }
    {
      const rc = 0.55, cy = ph + 0.3, ring = [];
      for (let i = 0; i < 14; i++) { const u = (i / 14) * Math.PI * 2; ring.push([Math.cos(u) * rc, cy + Math.sin(u) * rc, zf + 0.012]); }
      geo.mesh([[0, cy, zf + 0.012], ...ring], ring.map((_, i) => [0, 1 + i, 1 + ((i + 1) % 14)]), { mat: 'window', color: [2 * rc, 2 * rc, 1], uv: (p) => [p[0] + rc, p[1] - cy + rc], e: [0.42, 0.31], wobble: 0, smooth: 0 });
      archRing(geo, 0, cy, rc, zf + 0.05, { width: 0.18, depth: 0.12, segs: 14, from: 0, to: Math.PI * 2 });
    }
    ball(geo, [0, ph + gb + 0.42, hd + pd / 2 + 0.1], 0.24, { mat: 'paint', color: GILT, fine: true });
    // What it stands on, the flight up to it, and a cheek of stone on either hand with a ball at its foot.
    geo.box(0, (F - 0.6) / 2, hd + (pd + 0.3) / 2, pw + 0.7, F + 0.6, pd + 0.3, { ...sd, skip: ['-y'], ao: ground });
    for (let k = 1; k <= steps; k++) {
      const top = F - (k * F) / (steps + 1);
      geo.box(0, (top - 0.4) / 2, zs + (k - 0.5) * tread, pw + 0.7, top + 0.4, tread + 0.02, { ...so, color: k % 2 ? STONE : STONE_DARK, skip: ['-y'] });
    }
    const zc = zs + (steps * tread) / 2 - 0.2, cl = steps * tread + 1.0;
    for (const s of [-1, 1]) {
      geo.box(s * (pw / 2 + 0.63), (F + 0.3 - 0.4) / 2, zc, 0.56, F + 0.7, cl, { ...so, skip: ['-y'], ao: ground });
      geo.box(s * (pw / 2 + 0.63), F + 0.35, zc, 0.68, 0.1, cl + 0.12, sd);
      ball(geo, [s * (pw / 2 + 0.63), F + 0.72, zc + cl / 2 - 0.34], 0.3, { color: STONE_DARK, fine: true });
      world.collideBox(...toWorld(s * (ar + (pw / 2 - ar) / 2), hd + pd / 2), (pw / 2 - ar) / 2, pd / 2, rot);
      world.collideBox(...toWorld(s * (pw / 2 + 0.63), zc), 0.28, cl / 2, rot, 1.3);
    }
    // The great doors, two leaves under the arch at the back of the porch.
    doorOn(world, { origin: [-1.9, F, hd], right: [1, 0, 0], normal: [0, 0, 1], w: 3.8 }, [1.9, 0.02], { w: 2.7, h: 4.4, tint: 0x5c4630, arched: true });
    // One walks up the steps and in under the arch.
    const cs = Math.cos(rot), sn = Math.sin(rot);
    world.floor((wx, wz) => {
      const dx = wx - x, dz = wz - z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      if (Math.abs(lx) > pw / 2 + 0.35 || lz < hd - 0.3 || lz > zs + steps * tread) return null;
      return y + (lz <= zs ? F + 0.02 : F * (1 - (lz - zs) / (steps * tread)));
    });
  }, y);
  return lamp;
}


// ---------------------------------------------------------------- all of it, where the plan has it

// What the plan does not say of the wall: which of its stretches carry a parapet without
// battlements, which are seen from near (the bridge passes them), where ivy hangs over it, where it
// was breached and mended and where its postern is (by the corner a stretch begins at, as in the
// plan), and what each of its round towers is like. up: how far its stone rises above the wall's
// usual height.
const WALL = {
  coping: [3, 6, 8, 10, 14, 16],
  near: [0, 1, 22, 23],
  ivy: [3, 8, 16, 20],
  breach: { stretch: 22, span: [0.36, 0.7], depth: 1.9 },
  postern: { stretch: 1, at: 0.6 },
  // The bastions (by their corner) on which somebody has built a shed.
  huts: [1, 14],
  round: {
    4: { top: 'cone', r: 3.5, up: 6.3, tint: 0xfff2e2 },
    5: { top: 'open', r: 3.0, up: 2.7 },
    9: { top: 'cone', r: 3.3, up: 4.8, roof: 'shakes', tint: 0xcbbfb2, steep: 3.0 },
    12: { top: 'hoard', r: 3.7, up: 3.2, tint: 0xf2e2d6 },
    15: { top: 'open', r: 3.4, up: 2.3 },
    19: { top: 'cone', r: 3.9, up: 3.7, steep: 1.9 },
    20: { top: 'cone', r: 2.9, up: 6.8, roof: 'slate', steep: 3.3 },
    23: { top: 'hoard', r: 3.5, up: 4.0, roof: 'shakes', tint: 0xcbbfb2 },
  },
};

/**
 * Draws the old work of the city from its plan: the quays and bridges of the canal, the wall with
 * its towers and the gatehouse, the Long Bridge, the lantern towers, the hall on the crown and the
 * fountain on the market. `ctx` is what city.js hands every part of the town (see there); the
 * lanterns' lamps are filed in ctx.lanterns by name, and ctx.spikes lists where a pennant may fly:
 * [{ id, pos }] with pos the top of a spike as world [x, y, z] (a lantern's by its name, a wall
 * tower's as "wall-<corner>").
 * @returns {{ span: object, spikes: object[] }} the Long Bridge, as longBridge() returns it, and the same list
 */
export function buildOldWork(world, ctx) {
  const { geo } = world;
  const { layout, terrain, plan, plots, W, lanterns } = ctx;
  const ring = plan.wall.ring;
  // Quays: both banks of the canal, cut where it leaves the town under the wall.
  const half = plan.canal.w / 2;
  const offsetLine = (pts, off) => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * off, p[1] + ((b[0] - a[0]) / l) * off];
  });
  const inside = terrain.canalPts.filter((p) => polyDist(ring, p[0], p[1]) < -2.2).map(W);
  const crossings = plan.canalBridges.map((br) => ({ ...br, at: c2w(terrain.canalPts.reduce((best, p) => (Math.abs(p[1] - br.b) < Math.abs(best[1] - br.b) ? p : best))[0], br.b) }));
  const waterPlots = plots.filter((p) => p.water);
  const edgeOpen = (x, z) => {
    if (crossings.some((c) => Math.hypot(x - c.at[0], z - c.at[1]) < half + 1.2 && Math.abs(w2c(x, z)[1] - c.b) < c.w / 2 + 0.8)) return true;
    const [a, b] = w2c(x, z);
    return waterPlots.some((p) => Math.abs((a - p.a) * p.fb - (b - p.b) * p.fa) < p.w / 2 + 0.1 && Math.abs((a - p.a) * p.fa + (b - p.b) * p.fb) < p.d / 2 + 0.6);
  };
  // quay() wants the water on the left hand: the west bank going south, the east bank going north.
  quay(world, offsetLine(inside, -half).reverse(), { y: world.heightAt, apron: plan.canal.band, open: edgeOpen });
  quay(world, offsetLine(inside, half), { y: world.heightAt, apron: plan.canal.band, open: edgeOpen });
  const acrossRot = Math.atan2(-E[1], E[0]);
  // Its three bridges: steps up from the canal's edge at both ends, so the quays stay free before them.
  const KINDS = { main: 'grand', north: 'plain', south: 'railed' };
  for (const c of crossings) {
    const ends = [-1, 1].map((sg) => world.heightAt(c.at[0] + Math.cos(acrossRot) * sg * (half + 1.2), c.at[1] - Math.sin(acrossRot) * sg * (half + 1.2)));
    const br = canalBridge(world, { id: `bridge-${c.id}`, x: c.at[0], z: c.at[1], rot: acrossRot, canal: plan.canal.w, width: c.w, yA: ends[0] + 0.03, yB: ends[1] + 0.03, water: LEVEL.water, kind: KINDS[c.id] || 'plain' });
    br.lamps.forEach((l, i) => { lanterns[`canal-${c.id}-${i}`] = l; });
  }

  // The wall, corner by corner, with the gatehouse where the bridge arrives.
  const n = ring.length, tops = plan.wall.tops, spikes = [];
  const outward = (i) => {
    const p = ring[(i + n - 1) % n], q = ring[i], r = ring[(i + 1) % n];
    const d0 = [q[0] - p[0], q[1] - p[1]], d1 = [r[0] - q[0], r[1] - q[1]];
    const l0 = Math.hypot(...d0), l1 = Math.hypot(...d1);
    // Going round by the north the town is on the right hand; outside is (db, -da) on the map.
    const o = [d0[1] / l0 + d1[1] / l1, -d0[0] / l0 - d1[0] / l1], l = Math.hypot(...o) || 1;
    return [o[0] / l, o[1] / l];
  };
  const topOf = (i) => (plan.wall.roofed.includes(i) ? 'roofed' : plan.wall.built.includes(i) ? 'plain' : WALL.coping.includes(i) ? 'coping' : 'battled');
  // How high a stretch's own stone stands, parapet and all.
  const crest = (i) => tops[i] + { roofed: 2.0, plain: 0.16, coping: 1.25, battled: 1.8 }[topOf(i)];
  const gateHalf = 4.6;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    let a = ring[i], b = ring[j];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    if (i === plan.wall.gate) a = [a[0] + t[0] * gateHalf, a[1] + t[1] * gateHalf];
    if (j === plan.wall.gate) b = [b[0] - t[0] * gateHalf, b[1] - t[1] * gateHalf];
    let arch = null;
    if (plan.wall.waterGates.includes(i)) {
      // The water gate stands where the canal's middle crosses this stretch.
      const end = terrain.canalPts[i < n / 2 ? 0 : terrain.canalPts.length - 1];
      arch = { at: ((end[0] - a[0]) * t[0] + (end[1] - a[1]) * t[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]), w: plan.canal.w - 1.6, top: 3.6 };
    }
    const built = plan.wall.built.includes(i);
    wallRun(world, W(a), W(b), {
      y: LEVEL.quay, h: tops[i], t: plan.wall.t, foot: 6.5, top: topOf(i), arch, seed: i + 1,
      fine: WALL.near.includes(i), arcade: built, holes: !built && !arch, ivy: WALL.ivy.includes(i),
      postern: i === WALL.postern.stretch ? WALL.postern.at : null, breach: i === WALL.breach.stretch ? WALL.breach : null,
    });
    // What stands at this corner: a pier where the wall only turns, a low half-round bastion, or a tower.
    const kind = plan.wall.towers[i];
    if (kind === 'gate') continue;
    const o = outward(i), ow = c2w(o[0], o[1]), rot = Math.atan2(ow[0], ow[1]), before = (i + n - 1) % n;
    if (kind === 'none') {
      const [x, z] = c2w(ring[i][0] + o[0] * 0.45, ring[i][1] + o[1] * 0.45);
      wallPier(world, { x, z, y: LEVEL.quay, rot, foot: 6.5, h: Math.max(crest(i), crest(before)) + 0.15, seed: i });
      continue;
    }
    const [x, z] = c2w(ring[i][0] + o[0] * 1.1, ring[i][1] + o[1] * 1.1);
    const shape = kind === 'half' ? { r: 4.3, h: Math.max(tops[i], tops[before]) + 1.05, hut: WALL.huts.includes(i), tint: 0xf2e2d6 }
      : kind === 'square' ? { r: 3.1, h: plan.wall.h + 3.2, roof: i % 2 ? 'claytile' : 'slate', tint: i % 2 ? 0xf2e2d6 : 0xffffff, steep: 2.3 + 0.5 * (i % 3) }
        : { ...WALL.round[i], h: plan.wall.h + WALL.round[i].up };
    const tip = wallTower(world, { x, z, y: LEVEL.quay, rot, foot: 6.5, kind, seed: i, ...shape });
    if (tip) spikes.push({ id: `wall-${i}`, pos: tip });
  }
  const gate = plan.specials.find((s) => s.kind === 'gatehouse');
  lanterns.gate = gatehouse(world, { id: 'lantern:gate', x: c2w(...gate.at)[0], z: c2w(...gate.at)[1], rot: facing(...gate.face), y: LEVEL.gate, w: gate.w, d: gate.d }).lamp;

  // The Long Bridge: a lamp at the head of a refuge over every pier, now on one hand and now on the
  // other; on its middle pier a lantern tower, and across the way from the tower's door a shrine.
  const lb = plan.longBridge;
  const span = longBridge(world, { from: W(lb.from), to: W(lb.to), y0: 3.0, y1: LEVEL.gate, w: lb.w, arches: lb.arches, gap: { pier: 2, side: 1, w: 1.5 }, shrine: { pier: 2, side: -1 } });
  span.piers.forEach((_px, i) => {
    if (i === 2) return;
    const q = span.head(i, i % 2 ? 1 : -1);
    lanterns[`bridge-${i}`] = streetLamp(world, { id: `lamp:bridge-${i}`, x: q.x, z: q.z, y: q.y, height: 1.9, radius: 9 });
  });
  span.lamps.forEach((l, i) => { lanterns[`bridgehead-${i}`] = l; });
  {
    // Its middle pier is a round bastion on the downstream side, and the tower stands on that.
    const px = span.piers[2], [x, z] = span.toWorld(px, span.half + 1.5), y = span.deck(px);
    geo.pushTRS([x, 0, z]);
    geo.lathe([[2.5, -4.5], [2.35, -0.5], [2.1, y - 0.4], [2.15, y + 0.02]], { mat: 'oldstone', color: STONE, segs: 18, crease: 60, ao: (p) => 0.58 + 0.42 * smoothstep(-0.4, 2, p[1]) });
    geo.lathe([[2.15, y], [0.02, y]], { mat: 'oldstone', color: STONE_DARK, segs: 18 });
    geo.pop();
    lanterns.bridge = lanternTower(world, { id: 'lantern:bridge', x, z, y, h: 12.5, r: 1.35, face: [-span.toWorld(0, 1)[0] + span.toWorld(0, 0)[0], -span.toWorld(0, 1)[1] + span.toWorld(0, 0)[1]] }).lamp;
  }
  for (const l of layout.lanterns) {
    if (l.gatehouse || l.onBridge) continue;
    const [x, z] = c2w(...l.at), f = l.face ? c2w(...l.face) : null, fl = f ? Math.hypot(...f) : 1;
    lanterns[l.id] = lanternTower(world, { id: `lantern:${l.id}`, x, z, h: l.h, r: l.r, ...(f ? { face: [f[0] / fl, f[1] / fl] } : {}) }).lamp;
    if (l.id === 'steps') {
      // On the place half-way up the Hundred Steps the tower has a fountain at its foot, on the
      // flat that looks at the stair: a quarter turn from its door, to the south.
      const d = [f[0] / fl, f[1] / fl], south = c2w(0, 1), side = -d[1] * south[0] + d[0] * south[1] > 0 ? 1 : -1, n = [-d[1] * side, d[0] * side];
      wallFountain(world, { x: x + n[0] * l.r * 1.22, z: z + n[1] * l.r * 1.22, y: world.heightAt(x, z), rot: Math.atan2(n[0], n[1]) });
    }
  }


  // The hall on the crown, and the fountain on the market.
  for (const s of plan.specials.filter((q) => q.kind === 'hall')) {
    const [x, z] = c2w(...s.at), rot = facing(...s.face);
    const y = world.heightAt(...c2w(s.at[0] + s.face[0] * (s.d / 2 + 0.8), s.at[1] + s.face[1] * (s.d / 2 + 0.8)));
    lanterns.hall = hall(world, { x, z, rot, y, w: s.w, d: s.d });
    world.collideBox(x, z, s.w / 2, s.d / 2, rot);
  }
  {
    // The fountain on the market: a round basin of the old stone with a pillar in it.
    const [x, z] = c2w(...plan.market.fountain), y = world.heightAt(x, z);
    geo.pushTRS([x, y, z]);
    // Two steps round it, then the basin with its moulded rim.
    geo.lathe([[3.5, -0.3], [3.5, 0.14], [3.05, 0.16], [3.05, 0.3], [2.6, 0.32]], { mat: 'oldstone', color: STONE_DARK, segs: 24, crease: 50 });
    geo.lathe([[2.62, 0.3], [2.66, 0.42], [2.5, 0.5], [2.5, 0.8], [2.6, 0.9], [2.52, 1.0], [2.3, 1.0], [2.18, 0.9], [2.18, 0.4]], { mat: 'oldstone', color: STONE, segs: 24, crease: 50 });
    geo.lathe([[2.18, 0.84], [0.02, 0.84]], { mat: 'water_still', color: [0.03, 0.05, 0.055], segs: 24, e: [0.7, 0], ao: 0.6, wobble: 0, normal: [0, 1, 0] });
    // The stem: a wide bowl half-way up, a smaller one above it, a gilded ball on top.
    geo.lathe([[0.5, 0.3], [0.4, 1.1], [0.27, 2.0], [0.3, 2.14], [0.5, 2.3], [1.2, 2.56], [1.26, 2.72], [1.12, 2.74], [1.1, 2.64], [0.24, 2.6], [0.19, 3.3], [0.3, 3.42], [0.66, 3.56], [0.7, 3.68], [0.6, 3.7], [0.58, 3.62], [0.14, 3.6], [0.12, 4.05], [0.02, 4.1]], { mat: 'oldstone', color: STONE_DARK, segs: 16, crease: 50 });
    geo.lathe([[1.1, 2.7], [0.02, 2.7]], { mat: 'water_still', color: [0.03, 0.05, 0.055], segs: 16, e: [0.7, 0], ao: 0.6, wobble: 0, normal: [0, 1, 0] });
    ball(geo, [0, 4.22, 0], 0.13, { mat: 'paint', color: GILT });
    geo.pop();
    world.collideCircle(x, z, 3.5);
  }

  // In the flags of the crown's square, before the hall's steps, a sun of slate and the old stone.
  for (const s of plan.specials.filter((q) => q.kind === 'hall')) {
    const [x, z] = c2w(s.at[0] + s.face[0] * (s.d / 2 + 11.8), s.at[1] + s.face[1] * (s.d / 2 + 11.8));
    pavingFigure(world, { x, z, y: LEVEL.crown + 0.045, r: 5.2, turn: facing(...s.face) });
  }
  // Steps on the streets that climb, and what the walker meets at the edge of a terrace.
  const stairs = streetSteps(world, ctx);
  terraceEdges(world, ctx);
  const water = marketEdge(world, ctx);

  // Where a pennant may fly: the spike on every lantern's cap and on every roofed tower of the wall.
  for (const [id, lamp] of Object.entries(lanterns)) if (lamp?.tip) spikes.push({ id, pos: lamp.tip });
  ctx.spikes = spikes;
  return { span, stairs, landing: water.landing, spikes };
}
