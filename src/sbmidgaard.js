/**
 * Midgaard's storybook architecture and city dressing (vendored from ../storybook
 * into src/sb/):
 *
 *  - `sbCornerHouse`: replaces buildCornerHouse's plain 5-gon boxes at Midgaard
 *    junctions and lane bends with half-timbered / dressed-stone corner houses,
 *    leaded interior glass, moulded doors, jettied upper storeys, steep roofs,
 *    and occasional corbelled corner turrets (exact same ground footprint &
 *    colliders as buildCornerHouse).
 *  - `sbIndoorExterior`: replaces the exterior skin and flat/missing roofs of
 *    Midgaard's shops, inns, guilds and civic rooms with 2-3 storey storybook
 *    shopfronts (leaded shop windows + stall boards framing the real 3.2x3.1 m
 *    doorway), jettied half-timbered upper storeys, steep dormered claytile/
 *    slate/shake roofs, chimneys, trade emblem brackets, and octagonal
 *    copper-spired bell turrets on civic/guild halls. Preserves inner walls,
 *    doorways, hinged door clearances, buildShopSign mounting, and colliders.
 *  - `sbTempleCrown` / `sbAltarRoof`: crowns the Temple of Midgaard (#3001) with
 *    storybook's pale-stone 12-lancet drum, ribbed verdigris-copper dome with
 *    gilt ribs, octagonal cupola and glowing lantern crown, and caps #3054
 *    By the Temple Altar to match.
 *  - `sbTownWall` / `sbWallTower` / `sbGatehouse`: replaces Midgaard's perimeter
 *    city_wall curtains, blocky square end towers, and West/East Gatehouses
 *    with pale oldstone arcaded walls (alternating crenellated parapets and
 *    Rothenburg covered timber walks), battered round conical/hoarded wall
 *    towers with pennants, and storybook's corbelled-turret gatehouses with
 *    alternating voussoirs, gilded crest, raised portcullis, upper windows and
 *    ridge lantern crowns — keeping exact gate widths and colliders.
 *  - `sbMarketClockTower`: places Midgaard's tall pale-stone clock/lantern tower
 *    on one Market Square corner filler cell behind its burgage houses.
 *  - `sbStreetLamp` / `sbWashingAcross` / `sbSquareFurniture`: sleek wrought-iron
 *    lantern posts, catenary clotheslines with iron wall rings, inlaid stone
 *    compass roses in Temple & Market Squares, notice boards, handcarts,
 *    benches, tavern tables, and horse-trough pump.
 */

import { SbWorld } from './sb/shim.js';
import { flushToBatcher } from './sb/bridge.js';
import {
  TINT, SWEPT, frameMatrix, wallRect, wallGable, timberBays, timberGable, bayEdges,
  jetty, pitchedRoof, dormer, windowOn, doorOn, lantern, chimney, signBracket, roofSeam,
} from './sb/arch.js';
import { boxFlowers } from './sb/flora.js';
import { STONE, STONE_DARK, VERDIGRIS, GILT, footAO, slit, archLight, ball, archRing } from './sb/oldkit.js';
import { lanternCrown, lanternTower, TOWER_STYLES } from './sb/oldtowers.js';
import { gatehouse as sbOldGatehouse } from './sb/oldwork.js';

/**
 * storybook's paving figure (oldsteps.js pavingFigure), its sixteen rays in two
 * stones that both read as stone on diku3d's flags: the pale old stone, and a
 * weathered grey-brown one where upstream lays dark slate -- on these sandstone
 * flags its slate came out as flat black triangles. A brass boss at the heart.
 */
function compassRose(world, { x, z, y, r = 5.4, turn = 0 }) {
  const { geo } = world;
  const pale = { mat: 'oldstone', color: STONE, normal: [0, 1, 0], wobble: 0 };
  const dark = { mat: 'oldstone', color: 0x9a9284, normal: [0, 1, 0], wobble: 0 };
  geo.pushTRS([x, y, z], [0, turn, 0]);
  const P = (rad, a, up = 0) => [Math.cos(a) * rad, up, -Math.sin(a) * rad];
  const flat = (a, b, c, o) => geo.mesh([a, b, c], [(b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0 ? [0, 2, 1] : [0, 1, 2]], o);
  const r0 = r * 0.27; const da = (Math.PI / 16) * 0.92;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2; const long = i % 2 === 0;
    flat(P(r0, a - da, 0.012), P(r0, a + da, 0.012), P(r * (long ? 0.87 : 0.63), a, 0.012), i % 4 === 0 ? dark : long ? pale : dark);
    if (long && i % 4) flat(P(r0, a - da * 0.5, 0.016), P(r0, a + da * 0.5, 0.016), P(r * 0.6, a, 0.016), dark);
  }
  geo.lathe([[r, 0.016], [r * 0.91, 0.016]], { ...pale, segs: 32 });
  geo.lathe([[r * 0.91, 0.014], [r * 0.885, 0.014]], { ...dark, segs: 32 });
  geo.lathe([[r0, 0.02], [r0 * 0.8, 0.02]], { ...dark, segs: 24 });
  geo.lathe([[r0 * 0.8, 0.02], [0.02, 0.02]], { ...pale, segs: 24 });
  geo.lathe([[0.24, 0.02], [0.18, 0.06], [0.02, 0.085]], { mat: 'paint', color: 0xe2bd62, segs: 12, crease: 60, wobble: 0 });
  geo.pop();
}
import {
  handcart, noticeBoard, tavernTable, washingAcross, pennant,
  barrelAt, crateAt, sackAt, basketAt, jugAt, smallLantern, GLASS,
} from './sb/props.js';
import { bench, pump } from './sb/furniture.js';
import { climber } from './sb/flora.js';
import { DIR_STEP } from './are.js';

const Y = [0, 1, 0];
const X = [1, 0, 0];
const Z = [0, 0, 1];

const INFILL = [TINT.cream, TINT.butter, TINT.rose, TINT.sage, TINT.sky, TINT.white, 0xf3dcae, 0xeccfb8];
const TIMBERS = [TINT.timber, 0xcdb8a2, 0xc8a48c, 0xd8d0c6];
const DOORS = [0xd8a878, 0x5c7e56, 0x507290, 0x8c4236, 0xe0bc82, 0x4c6b64, 0xb8845c];
const SHUTTERS = [TINT.doorGreen, TINT.doorBlue, 0x8a5a40, 0x7a3b2e, 0x6b6f4a];
const ROOFS = [
  ['claytile', 0xffffff], ['claytile', 0xf2e2d6], ['claytile', 0xe8d6c8],
  ['slate', 0xffffff], ['slate', 0xe6edf4], ['shakes', TINT.shake],
];
const CELL_PATTERNS = {
  2: [['B<', 'B>'], ['W', 'W']],
  3: [['B<', 'W', 'B>'], ['W', 'S', 'W']],
  4: [['B<', 'W', 'W', 'B>'], ['W', 'X', 'X', 'W']],
  5: [['B<', 'W', 'X', 'W', 'B>'], ['W', 'S', 'W', 'S', 'W']],
  6: [['B<', 'W', 'X', 'X', 'W', 'B>'], ['W', 'S', 'W', 'W', 'S', 'W']],
  8: [['B<', 'W', 'W', 'X', 'X', 'W', 'W', 'B>'], ['B<', 'W', 'S', 'W', 'W', 'S', 'W', 'B>']],
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Shared SbWorld reset to ground height `y`. */
let sharedWorld = null;
function sbAt(y) {
  if (!sharedWorld) sharedWorld = new SbWorld({ seed: 'midgaard-arch', city: true });
  sharedWorld.clearRecords();
  sharedWorld.heightAt = () => y;
  return sharedWorld;
}

/**
 * Right-handed wall frame for edge A -> B with unit outward normal (nx, nz).
 * Guarantees det(right, Y, normal) = +1 in all four quadrants so triangles
 * always wind outward (right = [nz, 0, -nx], origin at the left-most end).
 */
function edgeFrame(A, B, y0, nx, nz) {
  const rx = nz; const rz = -nx;
  const pA = A.x * rx + A.z * rz;
  const pB = B.x * rx + B.z * rz;
  const O = pA <= pB ? A : B;
  const w = Math.hypot(B.x - A.x, B.z - A.z);
  return { origin: [O.x, y0, O.z], right: [rx, 0, rz], normal: [nx, 0, nz], w };
}

function proud(f, timbered = false) {
  const by = timbered ? 0.065 : 0.02;
  return { ...f, origin: [f.origin[0] + f.normal[0] * by, f.origin[1], f.origin[2] + f.normal[2] * by], proud: by };
}

/** Draw a steep hipped roof over a convex 2D polygon `pts` ([{x,z}...]), outward overhang `ov`. */
function sbHipRoof(geo, pts, yEave, rise, ov, roofMat, roofTint) {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
  // Ensure CCW winding viewed from +Y (for outward normals on slopes).
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]; const b = pts[(i + 1) % pts.length];
    area += a.x * b.z - b.x * a.z;
  }
  const ring = area < 0 ? [...pts] : [...pts].reverse();
  const outer = ring.map((p) => {
    const dx = p.x - cx; const dz = p.z - cz;
    const l = Math.hypot(dx, dz) || 1;
    return [p.x + (dx / l) * ov, yEave - ov * 0.45, p.z + (dz / l) * ov];
  });
  const apex = [cx, yEave + rise, cz];
  const n = outer.length;
  // Sloped roof faces
  for (let i = 0; i < n; i++) {
    const a = outer[i]; const b = outer[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const slope = Math.hypot(apex[0] - mid[0], apex[1] - mid[1], apex[2] - mid[2]);
    geo.mesh([a, b, apex], [[0, 1, 2]], {
      mat: roofMat, color: roofTint, smooth: 0, wobble: 0.015,
      uv: (_p, _n, vi) => (vi === 0 ? [0, 0] : vi === 1 ? [len, 0] : [len / 2, slope]),
    });
  }
  // Dark plank soffit underside so looking up from the lane shows eaves, not air.
  const inner = ring.map((p) => [p.x, yEave - ov * 0.45, p.z]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    geo.quad(outer[j], outer[i], inner[i], inner[j], { mat: 'planks', color: TINT.timberDark, ao: 0.55, wobble: 0 });
  }
}

/** Octagonal open-timber bell turret with bronze bell & verdigris copper spire (from townscape.js guildhall). */
function bellTurret(world, x, yBase, z, { r = 0.85, copperTint = VERDIGRIS, timberTint = TINT.timber } = {}) {
  const { geo } = world;
  const o8 = 1 / Math.cos(Math.PI / 8);
  geo.pushTRS([x, yBase, z]);
  // Octagonal tiled/slate skirt base emerging from the ridge.
  geo.lathe([[r * 1.18 * o8, -0.7], [r * 1.06 * o8, 1.15], [r * 1.16 * o8, 1.25], [r * 0.96 * o8, 1.35]], {
    mat: 'planks', color: TINT.timberDark, segs: 8, crease: 35,
  });
  // Eight corner posts & rails around the open belfry stage.
  const b0 = 1.3; const b1 = 3.05;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(a) * r * 0.96; const pz = Math.sin(a) * r * 0.96;
    geo.beam([px, b0, pz], [px, b1, pz], 0.12, 0.12, { ...SWEPT, mat: 'timber', color: timberTint, up: [Math.cos(a), 0, Math.sin(a)], segs: 1 });
  }
  geo.lathe([[r * 0.9 * o8, b1], [r * 1.28 * o8, b1 - 0.12]], { mat: 'planks', color: TINT.timberDark, segs: 8, ao: 0.55 });
  // A cast bell hanging inside the belfry.
  geo.lathe([[0.36, b0 + 0.35], [0.3, b0 + 0.52], [0.22, b0 + 0.85], [0.16, b0 + 1.02], [0.05, b0 + 1.08]], {
    mat: 'paint', color: 0x8b6c3e, segs: 10, crease: 60,
  });
  // Swept octagonal verdigris-copper spire + gilded ball finial.
  const rh = 3.8;
  geo.lathe([
    [r * 1.34 * o8, b1 - 0.14], [r * 0.92 * o8, b1 + 0.55], [r * 0.44 * o8, b1 + rh * 0.48],
    [r * 0.18 * o8, b1 + rh * 0.84], [0.03, b1 + rh],
  ], { mat: 'copper', color: copperTint, segs: 8, crease: 25, wobble: 0.012 });
  geo.tube([[0, b1 + rh - 0.05, 0], [0, b1 + rh + 0.72, 0]], 0.022, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
  ball(geo, [0, b1 + rh + 0.48, 0], 0.1, { mat: 'paint', color: GILT });
  geo.pop();
}

// =========================================================================
// 1. CORNER HOUSES (replaces buildCornerHouse in Midgaard)
// =========================================================================

/**
 * Storybook corner house on the 5-gon footprint of buildCornerHouse:
 *   pts = [at(I, C), at(I, O), at(O, O), at(O, I), at(C, I)]
 * Keeps ground-floor footprint strictly within [I..O]x[I..O] with the chamfer
 * preserved (identical colliders), then jetties the half-timbered upper storey
 * slightly above 2.95 m on the three street faces (keeping party edges at O
 * flush so adjacent rows never clash).
 */
export function sbCornerHouse({ batcher, chunk, pos, dirA, dirB, cell, lights, cut, I, O, hash3 }) {
  const [ax, , az] = DIR_STEP[dirA];
  const [bx2, , bz2] = DIR_STEP[dirB];
  const ux = ax + bx2; const uz = az + bz2;
  const R = (k) => hash3(cell.x * 17 + dirA * 11, cell.z * 19 + dirB * 7 + k * 5, cell.level + dirA, 187);
  const at = (sx, sz) => ({ x: pos.x + ux * sx, z: pos.z + uz * sz });
  const C = I + cut;
  const pts = [at(I, C), at(I, O), at(O, O), at(O, I), at(C, I)];

  const y0 = pos.y;
  const world = sbAt(y0);
  world.geo.lean = true;
  const { geo } = world;
  const gH = 2.95 + R(0) * 0.25;
  const storeys = R(1) < 0.45 ? 2 : 3;
  const uH = storeys === 2 ? 2.85 + R(2) * 0.45 : 5.15 + R(2) * 0.55;
  const h = gH + uH;
  const rise = 2.0 + R(3) * 0.9;

  const tint = INFILL[Math.floor(R(4) * INFILL.length)];
  const timberTint = TIMBERS[Math.floor(R(5) * TIMBERS.length)];
  const shutterTint = SHUTTERS[Math.floor(R(6) * SHUTTERS.length)];
  const doorTint = DOORS[Math.floor(R(7) * DOORS.length)];
  const [roofMat, roofTint] = ROOFS[Math.floor(R(8) * ROOFS.length)];
  const groundChoice = R(9);
  const groundMat = groundChoice < 0.4 ? 'ashlar' : groundChoice < 0.72 ? 'brick' : 'stucco';
  const groundTint = groundMat === 'stucco' ? tint : groundMat === 'ashlar' ? 0xf4ead8 : 0xffffff;
  const masonry = R(10) < 0.14;
  const timbered = !masonry && R(11) > 0.15;
  const phase = () => 0.15 + R(30 + Math.floor(world.rng.next() * 20)) * 0.8;

  // Outward unit normals for all 5 edges:
  // 0: pts[0]->pts[1] (street side along z, normal [-ux, 0])
  // 1: pts[1]->pts[2] (party edge at z=O, normal [0, uz])
  // 2: pts[2]->pts[3] (party edge at x=O, normal [ux, 0])
  // 3: pts[3]->pts[4] (street side along x, normal [0, -uz])
  // 4: pts[4]->pts[0] (chamfer cut facing junction, normal [-ux/√2, -uz/√2])
  const invS2 = Math.SQRT1_2;
  const normals = [[-ux, 0], [0, uz], [ux, 0], [0, -uz], [-ux * invS2, -uz * invS2]];
  const streetEdges = [0, 3, 4];

  // Ground floor stone plinth + weathered cap along the 3 street faces (stops 2 cm shy of O).
  for (const ei of streetEdges) {
    const A = pts[ei]; const B = pts[(ei + 1) % 5];
    const [nx, nz] = normals[ei];
    const f = edgeFrame(A, B, y0, nx, nz);
    const pad0 = ei === 0 ? 0.0 : ei === 3 ? 0.02 : 0;
    const pad1 = ei === 0 ? 0.02 : ei === 3 ? 0.0 : 0;
    geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
    const pw = Math.max(0.2, f.w - pad0 - pad1);
    geo.box(pad0 + pw / 2, 0.18, 0.025, pw, 0.52, 0.06, { mat: groundMat === 'ashlar' ? 'freestone' : 'fieldstone', color: 0xeee4d2, skip: ['-y'] });
    geo.box(pad0 + pw / 2, 0.46, 0.035, pw + 0.02, 0.05, 0.08, { mat: 'flagstone', color: 0xddd2bf, skip: ['-y'] });
    // Low dressed kerb/gutter strip tying the house plinth down into the street cobbles.
    geo.box(pad0 + pw / 2, 0.016, 0.21, pw, 0.032, 0.32, { mat: 'oldstone', color: 0xaba295, skip: ['-y'] });
    geo.pop();
  }

  // Ground floor walls (all 5 faces).
  for (let ei = 0; ei < 5; ei++) {
    const A = pts[ei]; const B = pts[(ei + 1) % 5];
    const [nx, nz] = normals[ei];
    const f = edgeFrame(A, B, y0, nx, nz);
    wallRect(world, f, 0, 0, f.w, gH, { mat: groundMat, tint: groundTint, ground: true, eaves: streetEdges.includes(ei) });
  }

  // Ground floor door & windows on the 3 street faces.
  const cutEdge = edgeFrame(pts[4], pts[0], y0, normals[4][0], normals[4][1]);
  const hasDoor = R(12) < 0.72;
  if (hasDoor && cutEdge.w >= 1.5) {
    doorOn(world, cutEdge, [cutEdge.w / 2, 0.14], {
      w: Math.min(1.0, cutEdge.w - 0.55), h: 2.0, tint: doorTint, arched: R(13) < 0.45, kind: R(14) < 0.4 ? 'glazed' : 'panel',
    });
  } else if (cutEdge.w >= 1.4) {
    windowOn(world, proud(cutEdge, false), [cutEdge.w / 2, 1.05], { w: Math.min(0.95, cutEdge.w - 0.55), h: 1.25, cols: 2, rows: 3, phase: phase() });
  }
  for (const ei of [0, 3]) {
    const f = edgeFrame(pts[ei], pts[(ei + 1) % 5], y0, normals[ei][0], normals[ei][1]);
    if (f.w >= 1.35) {
      windowOn(world, proud(f, false), [f.w / 2, 1.05], {
        w: Math.min(0.92, f.w - 0.55), h: 1.2, cols: 2, rows: 3, phase: phase(),
      });
    }
  }

  // Upper storey(s): jetty outward by `J` along the 3 street faces while keeping
  // party edges at x=O and z=O flush so neighbours never z-fight!
  const J = masonry ? 0 : 0.24;
  const uI = I - J;
  const uC = C - J * 0.55;
  const uPts = [at(uI, uC), at(uI, O), at(O, O), at(O, uI), at(uC, uI)];
  const floorH = storeys === 2 ? [uH] : [uH * 0.52, uH * 0.48];
  let curY = y0 + gH;

  // Bressummer beams & soffit under the jetty overhang on street faces.
  if (J > 0) {
    for (const ei of streetEdges) {
      const f = edgeFrame(uPts[ei], uPts[(ei + 1) % 5], curY, normals[ei][0], normals[ei][1]);
      geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
      geo.beam([0.02, -0.09, -0.06], [f.w - 0.02, -0.09, -0.06], 0.2, 0.2, { ...SWEPT, mat: 'timber', color: timberTint, up: Y, segs: 1 });
      geo.box(f.w / 2, -0.02, -J / 2 - 0.04, f.w - 0.02, 0.04, J + 0.06, { mat: 'planks', color: TINT.timberDark, ao: 0.55 });
      geo.pop();
    }
  }

  const upperMat = masonry ? (R(15) < 0.5 ? 'ashlar' : 'brick') : 'stucco';
  const upperTint = masonry ? (upperMat === 'ashlar' ? 0xf4ead8 : 0xffffff) : tint;
  const boxes = R(16) < 0.6;
  const shutters = R(17) < 0.55;

  for (let s = 0; s < floorH.length; s++) {
    const sh = floorH[s];
    for (let ei = 0; ei < 5; ei++) {
      const A = uPts[ei]; const B = uPts[(ei + 1) % 5];
      const [nx, nz] = normals[ei];
      const f = edgeFrame(A, B, curY, nx, nz);
      wallRect(world, f, 0, 0, f.w, sh, { mat: upperMat, tint: upperTint, eaves: s === floorH.length - 1 });
      if (!streetEdges.includes(ei)) continue;
      if (timbered) {
        const nb = clamp(Math.round(f.w / 1.15), 2, 3);
        const cells = nb === 2 ? (f.w >= 1.7 ? ['W', 'W'] : ['B<', 'B>']) : ['B<', 'W', 'B>'];
        timberBays(world, f, { w: f.w, h: sh, cells, rail: 0.72, under: s === 0 ? 'saltire' : 'plain', tint: timberTint, sill: s > 0, plate: true });
      }
      if (f.w >= 1.25) {
        const fw = proud(f, timbered);
        const ww = clamp(f.w * 0.46, 0.68, 1.05);
        const wh = clamp(sh - 1.15, 0.85, 1.22);
        windowOn(world, fw, [f.w / 2, 0.88], {
          w: ww, h: wh, cols: 2, rows: wh > 1.05 ? 3 : 2,
          box: boxes && s === 0, shutters: shutters && f.w >= 2.0 ? shutterTint : null, phase: phase(),
        });
        if (boxes && s === 0) boxFlowers(world, fw, [f.w / 2, 0.88], ww);
      }
    }
    curY += sh;
  }

  // Steep hipped storybook roof over the upper 5-gon (party edges keep tiny 0.04 m overhang, street faces 0.34 m).
  sbHipRoof(geo, uPts, y0 + h, rise, 0.28, roofMat, roofTint);

  // Occasional fairy-tale corbelled turret perched on the chamfered corner above the ground floor!
  if (cut >= 1.1 && cut <= 1.5 && R(18) < 0.22) {
    const tm = at(uI + cut * 0.45, uI + cut * 0.45);
    const tr = 0.78;
    const t0 = y0 + gH - 0.15;
    const t1 = y0 + h + 0.65;
    const rh = 2.3;
    const tRoof = R(19) < 0.45 ? 'copper' : roofMat;
    const tTint = tRoof === 'copper' ? VERDIGRIS : roofTint;
    geo.pushTRS([tm.x, 0, tm.z], [0, Math.PI / 8, 0]);
    geo.lathe([
      [0.2, t0 - 0.85], [0.38, t0 - 0.72], [0.38, t0 - 0.58],
      [tr * 0.72, t0 - 0.42], [tr * 0.72, t0 - 0.28],
      [tr + 0.03, t0 - 0.12], [tr + 0.03, t0 + 0.02],
    ], { mat: 'freestone', color: 0xe6decb, segs: 8, crease: 15, ao: 0.82 });
    geo.lathe([[tr, t0], [tr, t1]], { mat: 'stucco', color: tint, segs: 8, crease: 0, ao: 0.95 });
    for (const yy of [t0 + 0.08, y0 + gH + floorH[0], t1 - 0.08]) {
      geo.lathe([[tr, yy - 0.07], [tr + 0.04, yy - 0.05], [tr + 0.04, yy + 0.05], [tr, yy + 0.07]], { mat: 'timber', color: timberTint, segs: 8, crease: 50 });
    }
    geo.lathe([[tr + 0.28, t1 - 0.12], [tr * 0.62, t1 + rh * 0.38], [tr * 0.24, t1 + rh * 0.76], [0.03, t1 + rh]], { mat: tRoof, color: tTint, segs: 8, crease: 25, wobble: 0.015 });
    geo.tube([[0, t1 + rh - 0.05, 0], [0, t1 + rh + 0.42, 0]], 0.015, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    ball(geo, [0, t1 + rh + 0.46, 0], 0.05, { mat: 'paint', color: GILT });
    geo.pop();
    // Little lit window facing the junction on the turret.
    const aNorm = Math.atan2(-uz * invS2, -ux * invS2);
    slit(world, [tm.x - ux * invS2 * (tr + 0.015), y0 + gH + 1.0, tm.z - uz * invS2 * (tr + 0.015)], aNorm, 0.34, 0.72);
  }

  // Chimney stack near the inner corner on 40% of corner houses.
  if (R(20) < 0.4) {
    const ch = at(O - 0.85, O - 0.85);
    chimney(world, { x: ch.x, z: ch.z, y0: y0 + h - 0.5, top: y0 + h + rise + 0.75, w: 0.85, d: 0.68, mat: R(21) < 0.7 ? 'brick' : 'pebble' });
  }

  // Subtle localized warm outdoor window-spill pool from the corner house after dark.
  if (lights && world.glows.length) {
    const m = at(I - 1.1, I - 1.1);
    lights.push({ x: m.x, y: y0 + 2.2, z: m.z, color: 0xffa65a, intensity: 1.7, radius: 5.0, flicker: false, outdoor: true });
  }
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
  return h;
}

// =========================================================================
// 2. INDOOR ROOM EXTERIORS (shops, inns, guilds, civic halls in Midgaard)
// =========================================================================

/** Pick trade emblem for a Midgaard shop / inn / guild from its room name. */
function roomEmblem(name) {
  if (/bakery/i.test(name)) return 'pretzel';
  if (/magic/i.test(name)) return 'book';
  if (/leather|armour/i.test(name)) return 'boot';
  if (/thieves/i.test(name)) return 'key';
  if (/cleric/i.test(name)) return 'bell';
  if (/inn|boar|bar/i.test(name)) return 'candle';
  if (/general|store|jewel/i.test(name)) return 'kettle';
  if (/weapon|swordsmen/i.test(name)) return 'shears';
  return null;
}

/** The Golden Citadel's narrow tall windows (outside and in, `sbWindowPlan`). */
const KEEP_WIN = { w: 0.92, h: 1.72 };
/** Honey-gold dressed stone of the Golden Citadel, and its darker courses. */
const GOLD_STONE = 0xf5dca2;
const GOLD_DARK = 0xd9b979;

/** What a Midgaard room is, by its name: decides its shopfront, palette and windows. */
export function sbRoomRole(room) {
  const name = room.name;
  return {
    isShop: /\b(shop|bakery|store|armoury|jeweller|leather|weapon|pet)\b/i.test(name),
    isInn: /\b(inn|boar|reception|bar)\b/i.test(name),
    isGuild: /\b(guild|swordsmen|thieves|cleric|mage|tournament|yard|sanctum)\b/i.test(name),
    isCivic: /\b(mayor|waiting|cityguard|captain|jail)\b/i.test(name),
    isJail: /\bjail\b/i.test(name),
    // New Ofcol's Golden Citadel: honey-gold ashlar, battlements and turrets, not a cottage.
    isKeep: /\b(citadel|dragon\s?lords?|dragon chamber)\b/i.test(name) || /^(above|in) the .*dragon/i.test(name),
    // Out in New Ofcol's fields: one storey of rubble under a boarded loft and thatch.
    isFarm: /\b(barn|chicken coop|coop|stable|byre|sty|shed|slaughterhouse|still room|granary)\b/i.test(name),
  };
}

/**
 * Where `sbIndoorExterior` puts the ground-floor windows of a room, per side:
 * `s` metres along the side from its middle (along `right` = [nz, 0, -nx] of
 * the side's outward normal), the sill's height, the pane's width and height.
 * The inside of the room puts its panes at the same places (`sbIndoorInterior`).
 */
export function sbWindowPlan({ room, sides, enclosed, hasBelow, SHELL }) {
  const { isShop, isJail, isKeep } = sbRoomRole(room);
  const W = SHELL * 2;
  const plan = [[], [], [], []];
  for (let d = 0; d < 4; d++) {
    const s = sides[d];
    if (enclosed[d] || s?.kind === 'gate') continue;
    const open = !!s && (s.kind === 'alley' || s.kind === 'portal');
    if (open) {
      for (const xc of [2.1, W - 2.1]) {
        plan[d].push(isShop
          ? { s: xc - SHELL, sill: 0.85, w: 2.1, h: 1.45, shop: true }
          : { s: xc - SHELL, sill: 0.98, w: 1.35, h: 1.45 });
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const xc = 2.1 + i * 3.6;
        plan[d].push(isShop && i === 1 && !hasBelow
          ? { s: xc - SHELL, sill: 0.85, w: 2.2, h: 1.45, shop: true }
          : { s: xc - SHELL, sill: 0.98, w: isJail ? 0.85 : isKeep ? KEEP_WIN.w : 1.25, h: isJail ? 1.0 : isKeep ? KEEP_WIN.h : 1.45, jail: isJail });
      }
    }
  }
  return plan;
}

/**
 * The inside of a storybook room's windows: the same panes as outside, at
 * the same places, seen from the room -- daylight in leaded glass
 * (sbglass.js sbDayPane), a timber reveal round each and a deep sill board
 * to sit on. Everything stands within 0.13 m of the inner wall face, which is
 * inside the wall's collider (it reaches 0.14 m into the room), so nobody
 * walks into a reveal and the over-the-shoulder camera cannot end up in one.
 * Returns the along-wall spans the windows take, per side, for the torches.
 */
export function sbIndoorInterior({ batcher, chunk, room, pos, sides, enclosed, hasBelow, ROOM, SHELL, CEIL, tall = null, stairDir = -1 }) {
  const world = sbAt(pos.y);
  world.geo.lean = true;
  const { geo } = world;
  const plan = sbWindowPlan({ room, sides, enclosed, hasBelow, SHELL });
  const { isCivic, isJail } = sbRoomRole(room);
  const stone = isCivic || isJail;
  const trim = stone ? { mat: 'freestone', color: 0xe8dcc6 } : { mat: 'planks', color: TINT.timber };
  const bars = { mat: stone ? 'iron' : 'timber', color: stone ? TINT.iron : TINT.timberDark };
  const IN = ROOM / 2;
  for (let d = 0; d < 4; d++) {
    if (!plan[d].length) continue;
    const [nx, , nz] = DIR_STEP[d];
    const rx = nz; const rz = -nx;
    // Facing into the room: normal -n, right -r, origin at the r = +IN end of the wall.
    const origin = [pos.x + nx * IN + rx * IN, pos.y, pos.z + nz * IN + rz * IN];
    geo.push(frameMatrix(origin, [-rx, 0, -rz], Y, [-nx, 0, -nz]));
    for (const win of plan[d]) {
      // Nothing behind a chimney breast, a gantry of bottles or a run of shelves:
      // `tall` is build.js's floor plan, along each wall (along = -s here).
      const a = -win.s;
      if (tall && tall[d] && tall[d].some(([a0, a1]) => a + win.w / 2 + 0.15 > a0 && a - win.w / 2 - 0.15 < a1)) continue;
      // Also clear corner chimney breasts / brick ovens mounted on an adjacent wall:
      // on wall (d+1)%4, its low end (-IN) touches this wall's high end (+IN), and vice versa for (d+3)%4.
      const adjHi = tall && tall[(d + 1) % 4]?.some(([a0]) => a0 < -IN + 2.1);
      const adjLo = tall && tall[(d + 3) % 4]?.some(([, a1]) => a1 > IN - 2.1);
      if (adjHi && a + win.w / 2 > IN - 1.85) continue;
      if (adjLo && a - win.w / 2 < -IN + 1.85) continue;
      // A flight of stairs climbs away from the middle of its wall (build.js STAIR_START): not through a pane.
      if (d === stairDir && Math.abs(win.s) - win.w / 2 < 2.4) continue;
      const u = IN - win.s;
      const { w, h, sill } = win;
      // Keep clear of the ceiling: a pane's head stays 0.4 m under it.
      const hh = Math.min(h, CEIL - 0.4 - sill);
      const x0 = u - w / 2; const x1 = u + w / 2;
      geo.quad([x0, sill, 0.012], [x1, sill, 0.012], [x1, sill + hh, 0.012], [x0, sill + hh, 0.012], {
        mat: 'daypane', color: [w, hh, 0], uv: [[0, 0], [w, 0], [w, hh], [0, hh]], wobble: 0,
      });
      // The reveal: two jambs and a head standing 0.11 m off the wall, splayed by nothing but shade.
      const jw = 0.15; const dz = 0.11;
      geo.box(x0 - jw / 2, sill + hh / 2, dz / 2, jw, hh + 0.12, dz, { ...trim, skip: ['-z'] });
      geo.box(x1 + jw / 2, sill + hh / 2, dz / 2, jw, hh + 0.12, dz, { ...trim, skip: ['-z'] });
      geo.box(u, sill + hh + 0.06 + 0.07, dz / 2, w + jw * 2 + 0.04, 0.14, dz, { ...trim, skip: ['-z'] });
      // A sill board one can set a cup on, a little proud of the reveal.
      geo.box(u, sill - 0.035, 0.065, w + jw * 2 + 0.12, 0.07, 0.13, { ...trim, skip: ['-z'] });
      // One mullion and one transom; a jail's window is iron bars instead.
      if (win.jail) {
        for (let k = 1; k < 4; k++) geo.box(x0 + (w * k) / 4, sill + hh / 2, 0.035, 0.03, hh, 0.03, bars);
      } else {
        geo.box(u, sill + hh / 2, 0.03, 0.045, hh, 0.035, bars);
        geo.box(u, sill + hh * 0.62, 0.03, w, 0.04, 0.035, bars);
        if (win.shop) for (const k of [0.25, 0.75]) geo.box(x0 + w * k, sill + hh / 2, 0.03, 0.035, hh, 0.03, bars);
      }
    }
    geo.pop();
  }
  flushToBatcher(world, batcher, chunk, { indoor: true });
  world.clearRecords();
  // What the windows take of each wall, along it from its middle in the wall's own `onWall` sense.
  return plan.map((list) => list.map((win) => [win.s - win.w / 2 - 0.2, win.s + win.w / 2 + 0.2]));
}

/** The Golden Citadel's upper storey: a window in every other bay, plain ashlar between. */
const KEEP_CELLS = ['B<', 'S', 'W', 'S', 'S', 'W', 'S', 'B>'];

/**
 * A pointed freestone hood and sill round one of the Golden Citadel's windows
 * on the wall frame `f` (already proud), the opening's foot at (xc, sill).
 */
function keepWindowDress(geo, f, xc, sill, w, h) {
  geo.push(frameMatrix([f.origin[0] + f.right[0] * xc, f.origin[1] + sill, f.origin[2] + f.right[2] * xc], f.right, Y, f.normal));
  const so = { mat: 'freestone', color: 0xf3e2bd };
  for (const sx of [-1, 1]) geo.box(sx * (w / 2 + 0.13), h / 2, 0.012, 0.16, h + 0.04, 0.1, so);
  // A hood-moulded lintel with a gold keystone over the head.
  geo.box(0, h + 0.12, 0.02, w + 0.56, 0.2, 0.12, { ...so, chamfer: 0.02 });
  geo.box(0, h + 0.16, 0.06, 0.24, 0.3, 0.14, { ...so, color: GOLD_DARK });
  geo.box(0, -0.06, 0.04, w + 0.4, 0.12, 0.16, { ...so, color: GOLD_DARK });
  geo.pop();
}

/**
 * The top of a storey of the Golden Citadel, in world coordinates: a corbel
 * table, a crenellated parapet with a flat leaded roof inside it, and a
 * corbelled bartizan with a gilt-tipped slate cone at each corner. `tall`
 * (the citadel's upper floors) gives the bartizans spires and pennants.
 */
function keepBattlements(world, { x0, x1, z0, z1, y, tall = false, seed = 0 }) {
  const { geo } = world;
  const so = { mat: 'ashlar', color: GOLD_STONE };
  const sd = { mat: 'freestone', color: GOLD_DARK };
  const w = x1 - x0; const d = z1 - z0;
  const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
  const PH = 1.05; const T = 0.42;
  // Flat leaded roof just below the parapet's foot.
  geo.box(cx, y + 0.04, cz, w - 0.1, 0.08, d - 0.1, { mat: 'slate', color: 0xc4c7c9, skip: ['-y'] });
  // Corbel table: a proud moulded course on little corbels, all round.
  const faces = [
    // right = [nz, -nx] so that det(right, Y, normal) = +1 (see `edgeFrame`).
    { o: [x1, z0], r: [-1, 0], n: [0, -1], L: w },
    { o: [x1, z1], r: [0, -1], n: [1, 0], L: d },
    { o: [x0, z1], r: [1, 0], n: [0, 1], L: w },
    { o: [x0, z0], r: [0, 1], n: [-1, 0], L: d },
  ];
  for (const f of faces) {
    geo.push(frameMatrix([f.o[0], y, f.o[1]], [f.r[0], 0, f.r[1]], Y, [f.n[0], 0, f.n[1]]));
    // Parapet body, its outer face 0.16 proud of the wall below, on the corbel course.
    geo.box(f.L / 2, -0.14, 0.08, f.L + 0.32, 0.28, 0.34, { ...sd, chamfer: 0.03 });
    const nCorb = Math.max(4, Math.round(f.L / 0.9));
    for (let i = 0; i < nCorb; i++) {
      const u = (i + 0.5) * (f.L / nCorb);
      geo.box(u, -0.42, 0.06, 0.24, 0.3, 0.2, sd);
    }
    geo.box(f.L / 2, PH / 2, 0.16 - T / 2, f.L + 0.32, PH, T, so);
    // Merlons with a weathered cap; the gaps between are the crenels.
    const nm = Math.max(3, Math.round(f.L / 1.55));
    const step = f.L / nm;
    for (let i = 0; i < nm; i++) {
      const u = (i + 0.5) * step;
      geo.box(u, PH + 0.42, 0.16 - T / 2, step * 0.58, 0.84, T, so);
      geo.box(u, PH + 0.88, 0.16 - T / 2, step * 0.58 + 0.08, 0.08, T + 0.08, sd);
    }
    geo.pop();
  }
  // Corbelled bartizans at the four corners.
  const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  corners.forEach(([px, pz], k) => {
    const ox = Math.sign(px - cx) * 0.18; const oz = Math.sign(pz - cz) * 0.18;
    const r = 0.95; const top = PH + (tall ? 1.9 : 1.4);
    geo.pushTRS([px + ox, y, pz + oz], [0, 0, 0]);
    geo.lathe([[0.05, -1.7], [r * 0.55, -1.35], [r * 0.85, -0.7], [r, -0.2], [r, top], [r + 0.12, top + 0.02], [r + 0.12, top + 0.22]],
      { ...so, segs: 12, crease: 50 });
    // Ring of corbels and a slit.
    geo.lathe([[r + 0.02, -0.3], [r + 0.1, -0.22], [r + 0.1, -0.08], [r + 0.02, 0]], { ...sd, segs: 12, crease: 40 });
    const out = Math.atan2(px - cx, pz - cz);
    slit(world, [Math.sin(out) * (r + 0.02), top * 0.45, Math.cos(out) * (r + 0.02)], out - Math.PI / 2, 0.14, 0.7);
    const rh = tall ? r * 3.6 : r * 2.6;
    geo.lathe([[r + 0.28, top + 0.18], [r * 0.82, top + 0.6], [r * 0.4, top + rh * 0.55], [0.03, top + rh]],
      { mat: 'slate', color: 0xdfe6ee, segs: 12, crease: 55, wobble: 0.015 });
    geo.tube([[0, top + rh - 0.05, 0], [0, top + rh + 0.7, 0]], 0.022, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    ball(geo, [0, top + rh + 0.42, 0], 0.11, { mat: 'paint', color: GILT });
    const tip = geo.toWorld([0, top + rh + 0.68, 0]);
    geo.pop();
    if (tall && (k + Math.round(seed * 4)) % 2 === 0) {
      pennant(world, tip, { len: 1.9, w: 0.42, color: k % 2 ? 0xc9a23a : 0x7a2430, seed: k + Math.round(seed * 17), staff: 0.14 });
    }
  });
}

/**
 * Builds the complete storybook exterior shell (walls from ±5.3 to ±5.7,
 * doorway surrounds & reveals, shop windows, jettied upper storey(s), steep
 * pitched roof with dormers & chimneys, trade signs, and civic/guild bell
 * turrets) around a Midgaard indoor room.
 *
 * `buildIndoorWall` has already built the inner wall skin (5.0..5.3, CEIL=5.2),
 * all colliders (4.86..5.84, split around DOOR_W=3.2), and interior torches.
 */
export function sbIndoorExterior({
  batcher, chunk, room, cell, pos, sides, enclosed, roomsAbove, hasBelow,
  ROOM, WALL_IN, SHELL, DOOR_W, DOOR_H, CEIL, LEVEL_H, decor, lights, hash3,
}) {
  const y0 = pos.y;
  const world = sbAt(y0);
  world.geo.lean = true;
  const { geo } = world;
  const R = (k) => hash3(room.vnum * 7 + cell.x, cell.z * 11 + k, cell.level, 411);

  const { isShop, isInn, isGuild, isCivic, isJail, isKeep, isFarm } = sbRoomRole(room);

  // Dimensions: inner skin ends at INNER = 5.3; outer wall face is SHELL = 5.7 (span W = 11.4).
  const INNER = ROOM / 2 + WALL_IN; // 5.3
  const W = SHELL * 2;              // 11.4
  const T = SHELL - INNER;          // 0.4
  const hw = W / 2;                 // 5.7

  // Ground floor clears DOOR_H (3.1 m) and buildShopSign (mounts below y = 3.6 m).
  const gH = hasBelow ? 3.2 : 3.85;
  const uH = roomsAbove ? (LEVEL_H - gH) : (isFarm ? 1.6 : isKeep ? 3.25 : isGuild || isCivic || isInn ? 3.05 : 2.75);
  const totalH = gH + uH;

  // Palette & material character by building role.
  const tint = isCivic ? TINT.cream : isInn ? 0xf3dcae : INFILL[Math.floor(R(1) * INFILL.length)];
  const timberTint = isInn ? 0xc8a48c : TIMBERS[Math.floor(R(2) * TIMBERS.length)];
  const shutterTint = SHUTTERS[Math.floor(R(3) * SHUTTERS.length)];
  const [roofMat, roofTint] = isFarm ? ['thatch', 0xf2e6cc] : isCivic || isJail
    ? ['slate', 0xffffff]
    : isGuild ? ['slate', 0xe6edf4] : ROOFS[Math.floor(R(4) * ROOFS.length)];
  const groundMat = isKeep ? 'ashlar' : isJail || isFarm ? 'fieldstone'
    : isCivic ? 'oldstone'
      : isGuild ? (R(5) < 0.6 ? 'ashlar' : 'brick')
        : isShop ? (R(5) < 0.5 ? 'brick' : R(5) < 0.85 ? 'ashlar' : 'stucco')
          : (R(5) < 0.55 ? 'ashlar' : 'brick');
  const groundTint = isKeep ? GOLD_STONE : groundMat === 'stucco' ? tint
    : groundMat === 'oldstone' ? STONE : groundMat === 'ashlar' ? 0xf4ead8 : 0xffffff;
  const masonryUpper = isJail || isKeep || (isCivic && R(6) < 0.65);
  const upperMat = isFarm ? 'boards' : masonryUpper ? (isJail || isKeep ? 'ashlar' : 'oldstone') : (R(7) < 0.14 ? 'brick' : 'stucco');
  const upperTint = isFarm ? 0xe8dccb : isKeep ? GOLD_STONE : upperMat === 'oldstone' ? STONE : upperMat === 'ashlar' ? 0xf4ead8 : upperMat === 'brick' ? 0xffffff : tint;
  const timbered = !masonryUpper && !isFarm;
  const phase = () => 0.12 + world.rng.next() * 0.82;

  // Which sides are open doorways, and which face enclosed corridors/gates.
  const openDir = [0, 1, 2, 3].map((d) => {
    const s = sides[d];
    return !!s && (s.kind === 'alley' || s.kind === 'portal');
  });
  const gatedDir = [0, 1, 2, 3].map((d) => sides[d]?.kind === 'gate');
  // Sides free to jetty & display windows (not facing an enclosed corridor or zone gate).
  const freeDir = [0, 1, 2, 3].map((d) => !enclosed[d] && !gatedDir[d]);
  // Street-facing entrance side (prefers open non-enclosed alley).
  const mainDir = [0, 1, 2, 3].find((d) => openDir[d] && !enclosed[d])
    ?? [0, 1, 2, 3].find((d) => freeDir[d]) ?? 2;

  // Frame for each cardinal face d (0=N -Z, 1=E +X, 2=S +Z, 3=W -X) at distance `dist` from pos.
  const faceAt = (d, y, dist) => {
    const [nx, , nz] = DIR_STEP[d];
    const rx = nz; const rz = -nx;
    const span = dist * 2;
    return {
      origin: [pos.x + nx * dist - rx * dist, y, pos.z + nz * dist - rz * dist],
      right: [rx, 0, rz],
      normal: [nx, 0, nz],
      w: span,
    };
  };

  // --- Ground floor exterior walls (from INNER=5.3 to SHELL=5.7) ---
  for (let d = 0; d < 4; d++) {
    const f = faceAt(d, y0, SHELL);
    const hasOpen = openDir[d];
    const gap = hasOpen ? (sides[d].kind === 'portal' ? DOOR_W + 0.02 : DOOR_W) : 0;

    // Ground stone plinth (skipped on level > 0 rooms like #3008, and broken across doorways).
    if (!hasBelow && !enclosed[d]) {
      geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
      const plinthMat = groundMat === 'oldstone' || groundMat === 'ashlar' ? 'freestone' : 'fieldstone';
      const spans = gap ? [[0, (W - gap) / 2 - 0.15], [(W + gap) / 2 + 0.15, W]] : [[0, W]];
      for (const [x0, x1] of spans) {
        const sw = x1 - x0;
        if (sw < 0.2) continue;
        geo.box((x0 + x1) / 2, 0.18, 0.025, sw, 0.5, 0.06, { mat: plinthMat, color: 0xeee4d2, skip: ['-y'] });
        geo.box((x0 + x1) / 2, 0.45, 0.035, sw + 0.02, 0.05, 0.08, { mat: 'flagstone', color: 0xddd2bf, skip: ['-y'] });
      }
      geo.pop();
    }

    if (!gap) {
      wallRect(world, f, 0, 0, W, gH, { mat: groundMat, tint: groundTint, ground: !hasBelow, eaves: freeDir[d] });
    } else {
      const sideW = (W - gap) / 2; // 4.1 m each side of the 3.2 m doorway
      wallRect(world, f, 0, 0, sideW, gH, { mat: groundMat, tint: groundTint, ground: !hasBelow, eaves: freeDir[d] });
      wallRect(world, f, W - sideW, 0, sideW, gH, { mat: groundMat, tint: groundTint, ground: !hasBelow, eaves: freeDir[d] });
      if (gH - DOOR_H > 0.04) {
        wallRect(world, f, sideW, DOOR_H, gap, gH - DOOR_H, { mat: groundMat, tint: groundTint, eaves: freeDir[d] });
      }
      // Watertight doorway reveals & lintel soffit spanning INNER (5.3) to SHELL (5.7).
      geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
      const revMat = groundMat === 'oldstone' ? 'oldstone' : 'freestone';
      const revCol = groundMat === 'oldstone' ? STONE_DARK : 0xece2ce;
      // Left & right jamb reveals (inward-facing thickness T = 0.4 m)
      geo.quad([sideW, 0, 0], [sideW, 0, -T], [sideW, DOOR_H, -T], [sideW, DOOR_H, 0], { mat: revMat, color: revCol, ao: 0.72 });
      geo.quad([W - sideW, 0, -T], [W - sideW, 0, 0], [W - sideW, DOOR_H, 0], [W - sideW, DOOR_H, -T], { mat: revMat, color: revCol, ao: 0.72 });
      // Soffit underside at y = DOOR_H
      geo.quad([sideW, DOOR_H, 0], [sideW, DOOR_H, -T], [W - sideW, DOOR_H, -T], [W - sideW, DOOR_H, 0], { mat: revMat, color: revCol, ao: 0.6 });
      // Proud freestone architectural doorway surround on street-facing open entrances.
      if (!enclosed[d]) {
        const so = { mat: revMat, color: revCol };
        geo.box(sideW - 0.14, DOOR_H / 2, 0.06, 0.28, DOOR_H, 0.16, so);
        geo.box(W - sideW + 0.14, DOOR_H / 2, 0.06, 0.28, DOOR_H, 0.16, so);
        geo.box(W / 2, DOOR_H + 0.16, 0.08, gap + 0.64, 0.32, 0.2, { ...so, chamfer: 0.03 });
        // Keystone in the center of the lintel.
        geo.box(W / 2, DOOR_H + 0.18, 0.11, 0.34, 0.4, 0.22, { ...so, color: STONE });
        // Worn flagstone entrance apron bridging SHELL (5.7) out to the cobble alley edge (HALF=6.5).
        geo.box(W / 2, -0.02, 0.42, gap + 0.6, 0.05, 0.86, { mat: 'flagstone', color: 0xeae2d4, skip: ['-y'] });
        // Low stone kerb strips flanking the entrance apron.
        if (!hasBelow) {
          geo.box((sideW - 0.3) / 2, 0.016, 0.21, sideW - 0.3, 0.032, 0.32, { mat: 'oldstone', color: 0xaba295, skip: ['-y'] });
          geo.box(W - (sideW - 0.3) / 2, 0.016, 0.21, sideW - 0.3, 0.032, 0.32, { mat: 'oldstone', color: 0xaba295, skip: ['-y'] });
        }
      }
      geo.pop();
    }

    // Low stone kerb along closed free exterior faces on ground level.
    if (!gap && freeDir[d] && !hasBelow) {
      geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
      geo.box(W / 2, 0.016, 0.21, W, 0.032, 0.32, { mat: 'oldstone', color: 0xaba295, skip: ['-y'] });
      geo.pop();
    }

    // Ground-floor windows on free faces (leaving doorways and buildShopSign clear).
    if (!freeDir[d]) continue;
    const fw = proud(f, false);
    if (gap) {
      // Two side bays: [0.5 .. 3.7] and [7.7 .. 10.9].
      // Note: buildShopSign hangs on ONE side of the main door at along = ±3.0 (x = 2.7 or 8.7),
      // so keep ground windows below y = 2.45 (sill 0.88, h = 1.48 -> top 2.36 m, cleanly below the sign!).
      for (const xc of [2.1, W - 2.1]) {
        if (isShop) {
          const sw = 2.1;
          windowOn(world, fw, [xc, 0.85], { w: sw, h: 1.45, cols: 4, rows: 3, kind: 'shop', phase: 0.25 + R(20 + d) * 0.25 });
          // Oak stall board with diagonal knee brackets under the shop window.
          geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
          geo.box(xc, 0.72, 0.22, sw + 0.24, 0.06, 0.34, { mat: 'planks', color: TINT.timber });
          for (const s of [-1, 1]) {
            geo.beam([xc + s * (sw / 2 - 0.12), 0.36, 0.05], [xc + s * (sw / 2 - 0.12), 0.69, 0.34], 0.06, 0.07, { ...SWEPT, mat: 'timber', color: TINT.timber, up: Y, segs: 1 });
          }
          geo.pop();
        } else {
          windowOn(world, fw, [xc, 0.98], {
            w: 1.35, h: 1.45, cols: 3, rows: 3, shutters: isJail || isKeep ? null : shutterTint, phase: phase(),
          });
          if (isKeep) keepWindowDress(geo, fw, xc, 0.98, 1.35, 1.45);
        }
      }
    } else {
      // Closed exterior wall: 3 generous windows evenly spaced along the 11.4 m face.
      for (let i = 0; i < 3; i++) {
        const xc = 2.1 + i * 3.6;
        if (isShop && i === 1 && !hasBelow) {
          windowOn(world, fw, [xc, 0.85], { w: 2.2, h: 1.45, cols: 4, rows: 3, kind: 'shop', phase: 0.3 });
        } else {
          windowOn(world, fw, [xc, 0.98], {
            w: isJail ? 0.85 : isKeep ? KEEP_WIN.w : 1.25, h: isJail ? 1.0 : isKeep ? KEEP_WIN.h : 1.45, cols: 2, rows: isKeep ? 4 : 3,
            shutters: !isJail && !isKeep && i !== 1 ? shutterTint : null, phase: phase(),
          });
          if (isKeep) keepWindowDress(geo, fw, xc, 0.98, KEEP_WIN.w, KEEP_WIN.h);
        }
      }
    }
  }

  // --- Upper storey (y0 + gH .. y0 + totalH): jettied on free street faces! ---
  // Keep rooms with another room directly above (#3006 under #3008) plumb so
  // both storeys align seamlessly without a protruding ledge at LEVEL_H.
  const J = (masonryUpper || roomsAbove || isFarm) ? 0 : (hasBelow ? 0.28 : 0.34);
  // Per-direction outer radius of the upper floor: SHELL + J on free faces, SHELL on enclosed/gated faces.
  const uDist = [0, 1, 2, 3].map((d) => SHELL + (freeDir[d] ? J : 0));
  // Upper rectangle corners: x in [-uDist[3], +uDist[1]], z in [-uDist[0], +uDist[2]].
  const ux0 = pos.x - uDist[3]; const ux1 = pos.x + uDist[1];
  const uz0 = pos.z - uDist[0]; const uz1 = pos.z + uDist[2];
  const uW = ux1 - ux0; const uD = uz1 - uz0;
  const uCx = (ux0 + ux1) / 2; const uCz = (uz0 + uz1) / 2;

  const upperFaces = [
    { d: 0, origin: [ux1, y0 + gH, uz0], right: [-1, 0, 0], normal: [0, 0, -1], w: uW },
    { d: 1, origin: [ux1, y0 + gH, uz1], right: [0, 0, -1], normal: [1, 0, 0], w: uD },
    { d: 2, origin: [ux0, y0 + gH, uz1], right: [1, 0, 0], normal: [0, 0, 1], w: uW },
    { d: 3, origin: [ux0, y0 + gH, uz0], right: [0, 0, 1], normal: [-1, 0, 0], w: uD },
  ];

  // Jetty bressummers, joists & soffit on free sides.
  // E/W jetties stop 0.26 m shy of corners where an N/S jetty already owns the
  // corner bressummer so two beams never share coplanar top/bottom faces.
  if (J > 0) {
    for (const uf of upperFaces) {
      if (!freeDir[uf.d]) continue;
      const trim = (uf.d === 1 || uf.d === 3) ? 0.26 : 0;
      const trimL = trim && freeDir[uf.d === 1 ? 2 : 0] ? trim : 0;
      const trimR = trim && freeDir[uf.d === 1 ? 0 : 2] ? trim : 0;
      const gf = {
        ...uf,
        origin: [
          uf.origin[0] - uf.normal[0] * J + uf.right[0] * trimL,
          y0,
          uf.origin[2] - uf.normal[2] * J + uf.right[2] * trimL,
        ],
      };
      const jw = uf.w - trimL - trimR;
      const br = openDir[uf.d] ? [0.16, jw / 2 - DOOR_W / 2 - 0.35, jw / 2 + DOOR_W / 2 + 0.35, jw - 0.16]
        : [0.16, jw * 0.34, jw * 0.66, jw - 0.16];
      jetty(world, gf, { y: gH, w: jw, out: J, tint: timberTint, brackets: br, posts: groundMat === 'stucco' });
    }
  }

  // Upper floor walls, 3D half-timbered bays, leaded windows & flower boxes.
  const boxes = !isJail && !isKeep && !isFarm && R(14) < 0.7;
  const shutters = !isJail && !isKeep && R(15) < 0.55;
  const bandStorey = !isKeep && (isInn || isGuild) && R(16) < 0.45;
  const underFill = R(17) < 0.5 ? 'saltire' : 'studs';
  for (const uf of upperFaces) {
    // Extend walls slightly down/up to meet eaves cleanly.
    wallRect(world, uf, 0, 0, uf.w, uH + (roomsAbove ? 0 : 0.12), { mat: upperMat, tint: upperTint, eaves: !roomsAbove });
    if (enclosed[uf.d] && y0 + gH < y0 + CEIL + 0.5) continue;
    const nb = 8;
    const baseCells = isKeep ? KEEP_CELLS
      : bandStorey ? ['B<', 'W', 'W', 'W', 'W', 'W', 'W', 'B>'] : CELL_PATTERNS[8][Math.floor(R(20 + uf.d) * 2)];
    if (timbered) {
      timberBays(world, uf, { w: uf.w, h: uH, cells: baseCells, rail: 0.78, under: underFill, tint: timberTint, sill: J === 0, plate: true });
    }
    const spans = bayEdges(uf.w, nb);
    const fw = proud(uf, timbered);
    const wh = isKeep ? Math.min(KEEP_WIN.h, uH - 1.25) : Math.min(1.32, uH - 1.15);
    baseCells.forEach((c, i) => {
      if (c !== 'W' || isFarm) return;
      const [a, b] = spans[i]; const xc = (a + b) / 2; const ww = isKeep ? 0.82 : Math.min(1.12, b - a - 0.22);
      const lone = baseCells[i - 1] !== 'W' && baseCells[i + 1] !== 'W';
      windowOn(world, fw, [xc, 0.94], {
        w: ww, h: wh, cols: 2, rows: 3,
        box: boxes && !isCivic, shutters: shutters && lone ? shutterTint : null, phase: phase(),
      });
      if (boxes && !isCivic) boxFlowers(world, fw, [xc, 0.94], ww);
      // Stone window surround on masonry civic/jail buildings.
      if (masonryUpper) {
        geo.push(frameMatrix([fw.origin[0] + fw.right[0] * xc, fw.origin[1] + 0.94, fw.origin[2] + fw.right[2] * xc], fw.right, Y, fw.normal));
        const so = { mat: 'freestone', color: 0xf0e4d0 };
        for (const sx of [-1, 1]) geo.box(sx * (ww / 2 + 0.16), wh / 2, 0.01, 0.14, wh + 0.04, 0.09, so);
        geo.box(0, wh + 0.13, 0.015, ww + 0.52, 0.18, 0.1, so);
        geo.pop();
      }
    });
    // Trade emblem sign bracket on non-shop landmarks (inns, guilds, civic halls):
    // shops already receive diku3d's readable gold-lettered hanging_sign from buildShopSign!
    if (uf.d === mainDir && !isShop) {
      const emblem = roomEmblem(room.name);
      if (emblem) {
        const signSide = hash3(room.vnum, 0, 0, 91) > 0.5 ? 0.22 : 0.78;
        signBracket(world, uf, [uf.w * signSide, 0.85], { emblem, board: 0x6a4a34, turn: (signSide < 0.5 ? 1 : -1) * 0.45 });
      }
    }
  }

  // --- Steep storybook pitched roof, gables, dormers, chimneys & guild bell turret ---
  // Skip roof when another room sits directly above (e.g., #3006 under #3008)!
  if (!roomsAbove && isKeep) {
    keepBattlements(world, { x0: ux0, x1: ux1, z0: uz0, z1: uz1, y: y0 + totalH, tall: cell.level >= 2, seed: R(40) });
  } else if (!roomsAbove) {
    const ridgeAlongX = (mainDir === 0 || mainDir === 2) ? R(30) < 0.65 : R(30) >= 0.65;
    const pitch = isFarm ? 54 : isGuild || isCivic ? 52 : 48 + R(31) * 6;
    const sag = 0.06 + R(32) * 0.06;
    const L = ridgeAlongX ? uW : uD;
    const D = ridgeAlongX ? uD : uW;
    const rotRoof = ridgeAlongX ? 0 : Math.PI / 2;

    geo.pushTRS([uCx, y0, uCz], [0, rotRoof, 0]);
    const pr = pitchedRoof(world, {
      x0: -L / 2 - 0.45, x1: L / 2 + 0.45, d: D, H: totalH, pitch, ov: 0.5, sag, mat: roofMat, tint: roofTint,
    });
    // Storybook dormers on both eave slopes (2 per side, facing open sides!).
    const eaveDirs = ridgeAlongX ? [[1, 2], [-1, 0]] : [[1, 1], [-1, 3]];
    for (const [sideSgn, dirIdx] of eaveDirs) {
      if (enclosed[dirIdx] || isFarm) continue;
      for (const u of [-0.24, 0.24]) {
        dormer(world, pr, {
          x: u * L, side: sideSgn, w: 1.35, h: 1.1, tint: upperTint, mat: upperMat,
          roofMat, roofTint, sink: sag * 0.65,
          window: { cols: 2, rows: 2, phase: phase() },
        });
      }
    }
    geo.pop();

    // Two gable walls (timbered or crow-stepped masonry!) with attic windows / hoist beams.
    const gableDirs = ridgeAlongX ? [1, 3] : [0, 2];
    const drop = roofSeam(sag, 0.45, L + 0.9);
    for (const gd of gableDirs) {
      const uf = upperFaces.find((f) => f.d === gd);
      const gf = { ...uf, origin: [uf.origin[0], y0 + totalH, uf.origin[2]] };
      wallGable(world, gf, 0, 0, uf.w, pr.rise, { mat: upperMat, tint: upperTint, drop });
      if (timbered) {
        timberGable(world, gf, { w: uf.w, rise: pr.rise, tint: timberTint, window: { w: 0.9 } });
      }
      if (!enclosed[gd]) {
        windowOn(world, proud(gf, timbered), [uf.w / 2, 0.45], {
          w: 0.92, h: Math.min(1.15, pr.rise * 0.35), cols: 2, rows: 2, phase: phase(),
        });
      }
    }

    // Tapering stone/brick chimney stack (and smoke on inns/bakery/shops).
    const hearth = !isFarm || /still|slaughter/i.test(room.name);
    const chOff = (R(35) > 0.5 ? 1 : -1) * (L * 0.28);
    const chX = uCx + (ridgeAlongX ? chOff : 0.9);
    const chZ = uCz + (ridgeAlongX ? 0.9 : chOff);
    if (hearth) chimney(world, { x: chX, z: chZ, y0: y0 + totalH + pr.rise * 0.4, top: y0 + totalH + pr.rise + 1.05, w: 1.15, d: 0.85, mat: R(36) < 0.7 ? 'brick' : 'pebble' });
    if (hearth && (isInn || /bakery/i.test(room.name) || R(37) < 0.22) && world.emitters.length) {
      const e = world.emitters[world.emitters.length - 1];
      decor.push({ kind: 'smoke', x: e.pos[0], y: e.pos[1], z: e.pos[2], thin: true });
    }

    // Grand octagonal copper-spired bell turret on Mayor's Office, Cityguard HQ, and Guild entrances!
    const wantsTurret = /mayor|cityguard|entrance.*guild|entrance hall.*guild/i.test(room.name);
    if (wantsTurret) {
      bellTurret(world, uCx, y0 + totalH + pr.rise - 0.35, uCz, { r: 0.88, timberTint });
    }
  }

  // Wrought-iron wall lantern beside the main street entrance + localized warm pool after dark.
  if (freeDir[mainDir] && !hasBelow) {
    const [nx, , nz] = DIR_STEP[mainDir];
    const rx = nz; const rz = -nx;
    const lx = pos.x + nx * (SHELL + 0.03) + rx * 2.0;
    const lz = pos.z + nz * (SHELL + 0.03) + rz * 2.0;
    const lamp = lantern(world, {
      id: `door:${room.vnum}`, pos: [lx, y0 + 2.55, lz], normal: [nx, 0, nz], kind: 'wall', lit: true,
    });
    if (lights && lamp?.pos) {
      lights.push({ x: lamp.pos[0], y: lamp.pos[1], z: lamp.pos[2], color: 0xffb366, intensity: 7.0, radius: 9.5, flicker: true, outdoor: true });
    }
  } else if (lights && freeDir[mainDir]) {
    const [nx, , nz] = DIR_STEP[mainDir];
    lights.push({ x: pos.x + nx * (SHELL + 1.2), y: y0 + 2.3, z: pos.z + nz * (SHELL + 1.2), color: 0xffa65a, intensity: 1.8, radius: 5.2, flicker: false, outdoor: true });
  }

  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


// =========================================================================
// 3. THE TEMPLE OF MIDGAARD (#3001) & ALTAR (#3054) CROWN
// =========================================================================

/**
 * Crowns the Temple of Midgaard (#3001, sitting at y = 1.2 + CEIL = 6.4 m) with
 * storybook's monumental pale-stone entablature, balustrade, 12-lancet drum,
 * ribbed verdigris-copper dome with 12 gilt ribs, octagonal cupola, glowing
 * lantern crown & waving white-and-gold pennant (reaching ~23.5 m).
 * Preserves #3001's entire interior, steps, doorways & Mud School gate.
 */
export function sbTempleCrown({ batcher, chunk, pos, yBase, lights }) {
  const world = sbAt(yBase);
  const { geo } = world;
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  const W = 12.2; const hw = W / 2;

  geo.pushTRS([pos.x, yBase, pos.z]);
  // Double moulded stone entablature & parapet wall (starts +0.06 m above ceiling to avoid any coplanar tie).
  geo.box(0, 0.31, 0, W + 0.25, 0.5, W + 0.25, { ...sd, chamfer: 0.05, skip: ['-y'] });
  geo.box(0, 0.9, 0, W, 0.85, W, { ...so, skip: ['-y'] });
  geo.box(0, 1.42, 0, W + 0.36, 0.26, W + 0.36, { ...sd, chamfer: 0.05 });

  // Corner piers with stone ball finials (matching hall() in oldwork.js).
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    geo.box(sx * (hw - 0.1), 1.8, sz * (hw - 0.1), 0.92, 0.72, 0.92, so);
    ball(geo, [sx * (hw - 0.1), 2.48, sz * (hw - 0.1)], 0.32, { fine: true });
  }
  // Low stone parapet rails between the corner piers.
  for (const s of [-1, 1]) {
    geo.box(0, 1.78, s * (hw - 0.15), W - 1.6, 0.52, 0.42, so);
    geo.box(s * (hw - 0.15), 1.78, 0, 0.42, 0.52, W - 1.6, so);
  }

  // Classical gabled front pediment over the south entrance (facing Temple Square +Z)
  // with a gilded round medallion in its tympanum.
  const pedW = 7.4; const pedH = 2.05; const pedZ = hw + 0.08;
  geo.mesh([
    [-pedW / 2, 1.4, pedZ], [pedW / 2, 1.4, pedZ], [0, 1.4 + pedH, pedZ],
    [-pedW / 2, 1.4, pedZ - 0.65], [pedW / 2, 1.4, pedZ - 0.65], [0, 1.4 + pedH, pedZ - 0.65],
  ], [[0, 1, 2], [4, 3, 5], [0, 2, 5, 3], [2, 1, 4, 5]], { ...so, smooth: 0 });
  // Raking cornice verges + apex gilt finial.
  geo.beam([-pedW / 2 - 0.3, 1.38, pedZ + 0.06], [0, 1.4 + pedH + 0.16, pedZ + 0.06], 0.24, 0.36, { ...SWEPT, ...sd, up: Z, segs: 1 });
  geo.beam([pedW / 2 + 0.3, 1.38, pedZ + 0.06], [0, 1.4 + pedH + 0.16, pedZ + 0.06], 0.24, 0.36, { ...SWEPT, ...sd, up: Z, segs: 1 });
  ball(geo, [0, 1.4 + pedH + 0.5, pedZ], 0.22, { mat: 'paint', color: GILT, fine: true });
  // Gilded sun/medallion in the pediment center.
  geo.pushTRS([0, 2.25, pedZ + 0.04], [Math.PI / 2, 0, 0]);
  geo.cylinder(0, 0, 0, 0.48, 0.48, 0.12, { mat: 'paint', color: GILT, segs: 16 });
  geo.pop();

  // Low verdigris copper skirt roof rising behind the parapet to the drum.
  const Rd = 4.35; const ri = hw - 0.25;
  geo.mesh([
    [-ri, 1.4, ri], [ri, 1.4, ri], [ri, 1.4, -ri], [-ri, 1.4, -ri],
    [-Rd * 0.9, 2.1, Rd * 0.9], [Rd * 0.9, 2.1, Rd * 0.9], [Rd * 0.9, 2.1, -Rd * 0.9], [-Rd * 0.9, 2.1, -Rd * 0.9],
  ], [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { mat: 'copper', color: VERDIGRIS, smooth: 0 });

  // Cylindrical stone drum (y = 1.6..5.5 m above yBase) with 12 arched lancets & pilasters.
  const drumTop = 5.5;
  geo.lathe([[Rd + 0.24, 1.6], [Rd + 0.24, 2.05], [Rd, 2.2], [Rd, drumTop - 0.3], [Rd + 0.28, drumTop - 0.18], [Rd + 0.28, drumTop + 0.12], [Rd - 0.15, drumTop + 0.12]], {
    ...so, segs: 24, crease: 50,
  });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    archLight(world, [Math.cos(a) * (Rd + 0.02), 2.55, -Math.sin(a) * (Rd + 0.02)], a, 0.92, 2.4, 3001 + i);
    const ap = a + Math.PI / 12;
    geo.pushTRS([Math.cos(ap) * (Rd + 0.04), 3.7, -Math.sin(ap) * (Rd + 0.04)], [0, ap, 0]);
    geo.box(0, 0, 0, 0.22, 3.1, 0.38, sd);
    geo.pop();
  }

  // Ribbed verdigris copper dome (12 curved profiles + 12 gilt standing ribs).
  const domeH = Rd * 1.18; // 5.13 m
  const dome = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const ang = t * Math.PI * 0.48;
    dome.push([Math.max(1.05, Math.cos(ang) * Rd), drumTop + 0.08 + Math.sin(ang) * domeH]);
  }
  geo.lathe(dome, { mat: 'copper', color: VERDIGRIS, segs: 24, crease: 70, wobble: 0.015 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    geo.tube(dome.map(([rr, yy]) => [Math.cos(a) * (rr + 0.05), yy + 0.02, -Math.sin(a) * (rr + 0.05)]), 0.065, {
      ...SWEPT, mat: 'paint', color: GILT, sides: 4, caps: false,
    });
  }

  // Octagonal stone cupola base + storybook glowing lantern crown + waving temple pennant!
  const cupY = drumTop + domeH + 0.02;
  geo.lathe([[1.42, cupY - 0.5], [1.28, cupY + 0.55], [1.46, cupY + 0.72]], { ...so, segs: 8, crease: 50 });
  geo.pushTRS([0, cupY + 0.72, 0]);
  const lamp = lanternCrown(world, { id: 'temple:crown', r: 1.12, cap: 'bell', finial: 'sun' });
  geo.pop();
  geo.pop();

  if (lamp?.tip) {
    pennant(world, [lamp.tip[0], lamp.tip[1] - 0.15, lamp.tip[2]], { len: 2.8, w: 0.62, color: 0xf6eedc, seed: 3001, staff: 0.12 });
  }
  if (lights) {
    // Beacon glow at the cupola + soft warm light on the drum lancets at night.
    lights.push({ x: pos.x, y: yBase + cupY + 2.2, z: pos.z, color: 0xffc470, intensity: 14, radius: 22, flicker: false, outdoor: true });
  }
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


/** Matching classical oldstone cornice + ribbed verdigris hip roof for #3054 Altar & #3002 Sanctum. */
export function sbAltarRoof({ batcher, chunk, pos, yBase }) {
  const world = sbAt(yBase);
  const { geo } = world;
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  const W = 12.0; const hw = W / 2;
  geo.pushTRS([pos.x, yBase, pos.z]);
  geo.box(0, 0.31, 0, W + 0.2, 0.5, W + 0.2, { ...sd, chamfer: 0.05, skip: ['-y'] });
  geo.box(0, 0.85, 0, W, 0.75, W, { ...so, skip: ['-y'] });
  geo.box(0, 1.32, 0, W + 0.3, 0.22, W + 0.3, { ...sd, chamfer: 0.04 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ball(geo, [sx * (hw - 0.1), 1.72, sz * (hw - 0.1)], 0.26, { fine: true });
  }
  geo.pop();
  // Low stately verdigris copper hip roof with gilded finial.
  const corners = [
    { x: pos.x - hw + 0.2, z: pos.z - hw + 0.2 }, { x: pos.x + hw - 0.2, z: pos.z - hw + 0.2 },
    { x: pos.x + hw - 0.2, z: pos.z + hw - 0.2 }, { x: pos.x - hw + 0.2, z: pos.z + hw - 0.2 },
  ];
  sbHipRoof(geo, corners, yBase + 1.4, 2.8, 0.3, 'copper', VERDIGRIS);
  ball(geo, [pos.x, yBase + 4.35, pos.z], 0.22, { mat: 'paint', color: GILT, fine: true });
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


// =========================================================================
// 4. CITY CURTAIN WALLS, WALL TOWERS, GATEHOUSES & MARKET CLOCK TOWER
// =========================================================================

/**
 * Storybook dry-land curtain wall segment (13.0 m wide x 2.4 m thick, centered
 * at (wx, wz) with country side in `dir`).
 * Pale dressed oldstone with 3 outer blind arches, drip spouts, and alternating
 * crenellated parapet or Rothenburg covered timber wall-walk (`roofed`).
 * Fits strictly inside the existing 2.5 x 13.0 m collider & never dips into sewers.
 */
export function sbTownWall({ batcher, chunk, wx, wz, y0, dir, wallH, len, seed }) {
  const world = sbAt(y0);
  const { geo } = world;
  const [dx, , dz] = DIR_STEP[dir];
  // Local +z faces OUTWARD (country side = dir); local x spans [-len/2, +len/2].
  const rot = Math.atan2(dx, dz);
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  const t = 2.36; const ht = t / 2;
  const walkH = Math.min(wallH - 1.6, 6.7);
  const roofed = seed > 0.45 && wallH >= 8.0;

  geo.pushTRS([wx, y0, wz], [0, rot, 0]);
  // Main stone body (sunk 0.45 m into ground, never near sewer ceiling at -2.4 m).
  geo.box(0, (walkH - 0.45) / 2, 0, len, walkH + 0.45, t, { ...so, ao: footAO(y0, 2.2) });
  // Dry-land base plinth (7 cm proud, stays inside 2.5 m collider) + upper string course.
  geo.box(0, 0.32, 0, len, 0.9, t + 0.14, { ...sd, skip: ['-y'], chamfer: 0.04 });
  geo.box(0, walkH - 0.22, 0, len, 0.22, t + 0.16, { ...sd, chamfer: 0.04 });

  // Outer blind stone arcade (3 bays along the 13 m segment, like storybook's city wall).
  const bays = 3; const bayW = len / bays;
  for (let i = 0; i < bays; i++) {
    const cx = -len / 2 + (i + 0.5) * bayW;
    const ar = bayW * 0.34;
    const ay = walkH - 2.3;
    archRing(geo, cx, ay, ar, ht + 0.04, { width: 0.32, depth: 0.14, segs: 9 });
    // Flanking pilasters between the blind arches.
    const px = -len / 2 + i * bayW;
    if (i > 0) geo.box(px, (ay + 0.7) / 2, ht + 0.05, 0.52, ay - 0.5, 0.16, sd);
  }
  // Town-side arched relieving piers for depth when walking inside the wall!
  for (let i = 0; i < 2; i++) {
    const px = -len / 4 + i * (len / 2);
    geo.box(px, walkH / 2, -ht - 0.08, 0.72, walkH - 0.4, 0.22, sd);
  }

  if (roofed) {
    // Rothenburg-style covered timber wall-walk: outer stone breastwork with loopholes,
    // town-side oak posts & balustrade, steep claytile gallery roof!
    const topH = 2.0;
    geo.box(0, walkH + topH / 2, ht - 0.24, len, topH, 0.48, so);
    geo.box(0, walkH + 0.45, -ht + 0.12, len, 0.9, 0.16, { mat: 'planks', color: TINT.timberDark });
    for (let i = 0; i <= 4; i++) {
      const px = -len / 2 + 0.4 + ((len - 0.8) * i) / 4;
      geo.beam([px, walkH, -ht + 0.14], [px, walkH + topH + 0.05, -ht + 0.14], 0.18, 0.18, { ...SWEPT, mat: 'timber', color: TINT.timber, up: Z, segs: 1 });
    }
    geo.beam([-len / 2, walkH + topH, -ht + 0.14], [len / 2, walkH + topH, -ht + 0.14], 0.18, 0.2, { ...SWEPT, mat: 'timber', color: TINT.timber, up: Y, segs: 1 });
    // Steep gallery saddle roof overhanging both sides.
    const r0 = walkH + topH - 0.12; const rPeak = walkH + topH + 1.45;
    geo.mesh([
      [-len / 2, r0, ht + 0.35], [len / 2, r0, ht + 0.35], [len / 2, rPeak, 0], [-len / 2, rPeak, 0],
      [len / 2, r0, -ht - 0.35], [-len / 2, r0, -ht - 0.35],
    ], [[0, 1, 2, 3], [4, 5, 3, 2]], { mat: 'claytile', color: 0xf4e4d6, uv: (p) => [p[0], p[2] * 1.4], smooth: 0, wobble: 0.015 });
    geo.mesh([
      [-len / 2, r0 - 0.06, ht + 0.35], [len / 2, r0 - 0.06, ht + 0.35], [len / 2, rPeak - 0.08, 0], [-len / 2, rPeak - 0.08, 0],
      [len / 2, r0 - 0.06, -ht - 0.35], [-len / 2, r0 - 0.06, -ht - 0.35],
    ], [[1, 0, 3, 2], [5, 4, 2, 3]], { mat: 'planks', color: TINT.timberDark, smooth: 0, ao: 0.5 });
  } else {
    // Crenellated stone breastwork & merlons with weathered saddle coping.
    geo.box(0, walkH + 0.5, ht - 0.26, len, 1.0, 0.52, so);
    geo.box(0, walkH + 0.42, -ht + 0.2, len, 0.84, 0.4, sd);
    const nm = 5; const step = len / nm;
    for (let i = 0; i < nm; i++) {
      const mx = -len / 2 + (i + 0.5) * step;
      geo.box(mx, walkH + 1.38, ht - 0.26, step * 0.62, 0.82, 0.54, so);
      geo.box(mx, walkH + 1.84, ht - 0.26, step * 0.68, 0.12, 0.62, sd);
    }
  }
  // Cascading 3D ivy draped down select stretches of Midgaard's curtain wall.
  if (seed < 0.55) {
    const c0 = 0.2 + 0.24 * seed;
    const c1 = 0.64 + 0.22 * seed;
    const where = (u, v) => Math.max(
      1.2 - Math.abs(u - c0) / 0.12 - (1 - v) * 0.95,
      1.15 - Math.abs(u - c1) / 0.14 - (1 - v) * 1.15,
    );
    climber(world, {
      origin: [-len / 2, 1.0, ht + 0.02], right: [1, 0, 0], normal: [0, 0, 1],
      w: len, h: walkH - 1.2, set: 'ivy', density: 1.35, size: 1.05, seed: Math.round(seed * 997) + 3, where,
    });
    climber(world, {
      origin: [len / 2, 1.2, -ht - 0.02], right: [-1, 0, 0], normal: [0, 0, -1],
      w: len, h: walkH - 1.4, set: 'ivy', density: 1.1, size: 0.95, seed: Math.round(seed * 997) + 19, where,
    });
  }
  geo.pop();
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


/**
 * Storybook battered round stone drum tower at the ends of Midgaard's city
 * walls, replacing the blocky 4.4 m square towers. Keeps exact 4.4 x 4.4 m
 * footprint/collider, rises to a corbelled machicolated head + steep conical
 * claytile/slate roof (or timber watch hoarding), gilt ball finial & pennant!
 */
export function sbWallTower({ batcher, chunk, cx, cz, y0, dir, TH, seed }) {
  const world = sbAt(y0);
  const { geo } = world;
  const [dx, , dz] = DIR_STEP[dir];
  const rot = Math.atan2(dx, dz);
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  const r = 2.22; // fits cleanly in the 4.4 m collider
  const h = TH;
  const hoard = seed > 0.68 && h >= 9.0;
  const roofMat = seed < 0.35 ? 'slate' : 'claytile';
  const roofTint = roofMat === 'slate' ? 0xffffff : 0xf4e4d6;

  geo.pushTRS([cx, y0, cz], [0, rot, 0]);
  // Battered dry-land plinth -> cylindrical drum -> corbelled machicolated crown.
  const R = r + 0.34;
  geo.lathe([
    [r + 0.22, -0.45], [r + 0.22, 0.35], [r + 0.04, 1.4], [r, h - 1.2],
    [R, h - 0.35], [R, h + 0.15], [R + 0.08, h + 0.22], [R + 0.08, h + 0.38],
  ], { ...so, segs: 16, crease: 50, ao: footAO(y0, 2.2) });
  // Moulded stone band half-way up.
  geo.lathe([[r, h * 0.52 - 0.12], [r + 0.1, h * 0.52 - 0.08], [r + 0.1, h * 0.52 + 0.08], [r, h * 0.52 + 0.12]], { ...sd, segs: 16, crease: 40 });
  // Arrow slits looking outward & flanking (recessed dark embrasure + freestone frame).
  for (const [ang, yy] of [[0, h * 0.36], [Math.PI / 2, h * 0.62], [-Math.PI / 2, h * 0.62], [0.55, h * 0.74], [-0.55, h * 0.74]]) {
    const sx = Math.sin(ang); const sz = Math.cos(ang);
    slit(world, [sx * (r + 0.05), yy, sz * (r + 0.05)], Math.PI / 2 - ang, 0.18, 0.92);
    geo.pushTRS([sx * (r + 0.03), yy + 0.46, sz * (r + 0.03)], [0, ang, 0]);
    geo.box(0, 0, 0.012, 0.14, 0.82, 0.025, { mat: 'iron', color: 0x181512 });
    geo.pop();
  }

  let tipY;
  if (hoard) {
    // 12-sided cantilevered timber hoarding watch gallery + steep roof.
    const R2 = R + 0.45; const hh = 1.95; const rh = 3.8;
    geo.lathe([[R - 0.05, h + 0.3], [R2, h + 0.3], [R2, h + 0.3 + hh]], { mat: 'planks', color: TINT.timber, segs: 12, crease: 25 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      geo.beam([Math.cos(a) * (R - 0.08), h - 0.45, Math.sin(a) * (R - 0.08)], [Math.cos(a) * (R2 - 0.04), h + 0.3, Math.sin(a) * (R2 - 0.04)], 0.14, 0.16, { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: Y, segs: 1 });
    }
    geo.lathe([[R2 + 0.4, h + 0.25 + hh], [R2 * 0.64, h + 0.3 + hh + rh * 0.42], [R2 * 0.24, h + 0.3 + hh + rh * 0.8], [0.03, h + 0.3 + hh + rh]], { mat: roofMat, color: roofTint, segs: 12, crease: 35, wobble: 0.02 });
    tipY = h + 0.3 + hh + rh;
  } else {
    // Sprocketed steep conical storybook tower roof!
    const rh = r * 2.45;
    geo.lathe([[R - 0.05, h + 0.36], [R + 0.42, h + 0.22]], { mat: 'planks', color: TINT.timberDark, segs: 16, ao: 0.5 });
    geo.lathe([[R + 0.46, h + 0.2], [R * 0.92, h + 0.85], [R * 0.56, h + rh * 0.46], [R * 0.22, h + rh * 0.82], [0.03, h + rh]], { mat: roofMat, color: roofTint, segs: 16, crease: 60, wobble: 0.02 });
    tipY = h + rh;
  }
  geo.tube([[0, tipY - 0.06, 0], [0, tipY + 0.9, 0]], 0.024, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
  ball(geo, [0, tipY + 0.62, 0], 0.12, { mat: 'paint', color: GILT });
  const tipWorld = geo.toWorld([0, tipY + 0.88, 0]);
  geo.pop();

  // Waving medieval pennant flying from the tower's finial!
  pennant(world, tipWorld, { len: 2.1, w: 0.46, color: seed < 0.5 ? 0xa8483a : 0x35527a, seed: Math.round(seed * 19), staff: 0.15 });
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


/**
 * Storybook monumental city gatehouse for Midgaard's West & East Gates
 * (replacing gatehouse.glb while keeping its EXACT 6 colliders and 3.2x3.1 m
 * hinged gate leaf clearance!):
 *  - Storybook `oldwork.gatehouse` centered on the pier footprint (byl = [-0.35, +2.75]),
 *    facing the room with gilded crest, alternating voussoirs, raised iron portcullis,
 *    4 corbelled verdigris corner turrets, upper gatekeeper windows, steep claytile
 *    roof & glowing ridge lantern crown.
 *  - Flanked by two round stone drum towers inside the drum-tower colliders
 *    (±4.4 m, byl = -1.1 m) and stone curtain wings out to ±6.5 m joining townWalls.
 */
export function sbGatehouse({ batcher, chunk, pos, dir, lights }) {
  const y0 = pos.y;
  const world = sbAt(y0);
  const { geo } = world;
  const [dx, , dz] = DIR_STEP[dir];
  // Gatehouse door plane is at HALF - 0.3 = 6.2 m along `dir`.
  // Piers occupy byl ∈ [-0.35, +2.75] (centered at +1.20 along `dir`, depth 3.1 m).
  const gx = pos.x + dx * 6.2; const gz = pos.z + dz * 6.2;
  const cx = gx + dx * 1.2; const cz = gz + dz * 1.2;
  // Storybook gatehouse local +z is its crested front -> face back toward the room (-dx, -dz).
  const rot = Math.atan2(-dx, -dz);

  const res = sbOldGatehouse(world, {
    id: `gate:${Math.round(cx)},${Math.round(cz)}`,
    x: cx, z: cz, rot, y: y0,
    w: 8.4, d: 3.1, h: 11.4, foot: 0.5,
    archW: 3.7, archH: 4.3, // cleanly wider & taller than DOOR_W=3.2, DOOR_H=3.1!
  });

  // Add stone curtain wings out to ±6.5 m (byl ∈ [+0.35, +2.75]) + two flanking round
  // watch drums (inside drum colliders ±[1.9, 6.5] x byl [-3.3, +1.3])!
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  geo.pushTRS([gx, y0, gz], [0, rot, 0]);
  // In this frame (local +z points back toward room center, local -z points along `dir`):
  //   byl = -localZ! So byl ∈ [+0.35, +2.75] is local z ∈ [-2.75, -0.35],
  //   and drum center byl = -1.1 is local z = +1.1.
  for (const s of [-1, 1]) {
    // Curtain wing from x = ±4.1 to ±6.5, z = -1.55 (d = 2.4 m), height 7.4 m + merlons.
    geo.box(s * 5.3, 3.6, -1.55, 2.4, 7.6, 2.38, { ...so, ao: footAO(y0, 2.2) });
    geo.box(s * 5.3, 7.75, -1.55, 2.45, 0.24, 2.52, sd);
    geo.box(s * 5.3, 8.2, -0.55, 2.4, 0.85, 0.45, so);
    geo.box(s * 5.3, 8.2, -2.55, 2.4, 0.85, 0.45, so);

    // Flanking round watch drum at x = ±4.55, z = +1.05 (radius 1.75 -> spans x=[2.8,6.3], z=[-0.7,+2.8],
    // strictly inside the drum tower collider x=[1.9,6.5], z=[-1.3,+3.3]!).
    const tx = s * 4.55; const tz = 1.05; const tr = 1.72; const th = 9.8; const rh = 4.2;
    geo.pushTRS([tx, 0, tz]);
    geo.lathe([
      [tr + 0.16, -0.45], [tr + 0.16, 0.4], [tr, 1.3], [tr, th - 0.9],
      [tr + 0.28, th - 0.2], [tr + 0.28, th + 0.22],
    ], { ...so, segs: 14, crease: 50, ao: footAO(y0, 2.2) });
    geo.lathe([[tr + 0.36, th + 0.16], [tr * 0.62, th + rh * 0.48], [tr * 0.22, th + rh * 0.82], [0.03, th + rh]], {
      mat: 'claytile', color: 0xf4e4d6, segs: 14, crease: 60, wobble: 0.015,
    });
    geo.tube([[0, th + rh - 0.05, 0], [0, th + rh + 0.72, 0]], 0.02, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    ball(geo, [0, th + rh + 0.5, 0], 0.1, { mat: 'paint', color: GILT });
    slit(world, [0, th * 0.58, tr + 0.05], Math.PI / 2, 0.18, 0.88);
    geo.box(0, th * 0.58 + 0.44, tr + 0.035, 0.14, 0.78, 0.025, { mat: 'iron', color: 0x181512 });
    geo.pop();
  }
  geo.pop();

  // Flanking wrought-iron wall lanterns on the gatehouse piers beside the arch.
  geo.pushTRS([cx, y0, cz], [0, rot, 0]);
  for (const s of [-1, 1]) {
    lantern(world, {
      id: `gate-wall:${Math.round(cx)},${Math.round(cz)}:${s}`,
      pos: [s * 2.25, 3.15, 1.57], normal: [0, 0, 1], kind: 'wall', lit: true,
    });
  }
  geo.pop();

  // Pennant on the gatehouse's ridge lantern crown + warm archway & beacon lights.
  if (res?.lamp?.tip) {
    pennant(world, [res.lamp.tip[0], res.lamp.tip[1] - 0.12, res.lamp.tip[2]], { len: 2.3, w: 0.5, color: 0xa8483a, seed: Math.round(Math.abs(cx + cz)), staff: 0.12 });
  }
  if (lights) {
    lights.push({ x: gx - dx * 1.15, y: y0 + 3.45, z: gz - dz * 1.15, color: 0xffb866, intensity: 9.5, radius: 12, flicker: true, outdoor: true });
    if (res?.lamp?.pos) {
      lights.push({ x: res.lamp.pos[0], y: res.lamp.pos[1], z: res.lamp.pos[2], color: 0xffc068, intensity: 10, radius: 18, flicker: false, outdoor: true });
    }
  }
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


/**
 * Midgaard's Market Clock Tower (storybook oldtowers.js `lanternTower`, 'market'
 * style): pale stone shaft with gilded blue clock faces on two sides, corbelled
 * gallery, verdigris bell cap, golden sun finial & glowing lantern beacon,
 * standing in a low stone-walled forecourt on filler cell (1, 3) beside Market Square.
 */
export function sbMarketClockTower({ batcher, chunk, x, y, z, w, d, faceDir, addCollider, lights }) {
  const world = sbAt(y);
  const { geo } = world;
  const h = 15.5; const r = 2.05;
  // Face West ([-1, 0]) straight into Market Square; TOWER_STYLES.market puts
  // gilded blue clock dials on West & East, and we add matching South & North
  // dials below so every central square and Main Street reads the clock!
  const fx = -1; const fz = 0;
  const res = lanternTower(world, {
    id: 'lantern:market', x, z, y,
    h, r, face: [fx, fz], style: TOWER_STYLES.market,
  });
  void faceDir;
  // Matching gilded blue clock dials on South (Common Square / Main Street) & North (Temple Square).
  const hTop = h - 1.2;
  const yb = 2.3 + r * 0.22;
  const yy = yb + (hTop - yb) * TOWER_STYLES.market.clock;
  const rr = r * (0.985 - 0.045 * TOWER_STYLES.market.clock);
  const rc = Math.min(1.3, r * 0.66);
  geo.pushTRS([x, y, z], [0, Math.atan2(-fz, fx), 0]);
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    geo.pushTRS([Math.cos(a) * (rr - 0.02), yy, -Math.sin(a) * (rr - 0.02)], [Math.PI / 2, a + Math.PI / 2, 0]);
    geo.lathe([[rc + 0.16, 0], [rc + 0.16, 0.2], [rc, 0.24], [rc, 0.14]], { mat: 'paint', color: GILT, segs: 20, crease: 50 });
    geo.lathe([[rc, 0.14], [0.02, 0.14]], { mat: 'paint', color: 0x22304e, segs: 20 });
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2;
      geo.box(Math.cos(t) * rc * 0.84, 0.16, Math.sin(t) * rc * 0.84, 0.05, 0.02, 0.05, { mat: 'paint', color: GILT });
    }
    geo.beam([0, 0.17, 0], [-Math.sin(3.8) * rc * 0.5, 0.17, Math.cos(3.8) * rc * 0.5], 0.07, 0.02, { ...SWEPT, mat: 'paint', color: GILT, up: Y, segs: 1, chamfer: 0 });
    geo.beam([0, 0.18, 0], [rc * 0.74, 0.18, 0], 0.05, 0.02, { ...SWEPT, mat: 'paint', color: GILT, up: Y, segs: 1, chamfer: 0 });
    geo.pop();
  }
  geo.pop();
  // Low stone courtyard terrace & corner ball piers framing the tower base.
  const hw = w / 2 - 0.2; const hd = d / 2 - 0.2;
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  geo.pushTRS([x, y, z]);
  geo.box(0, 0.14, 0, hw * 2, 0.28, hd * 2, { mat: 'flagstone', color: 0xe6dfd2, skip: ['-y'] });
  for (const s of [-1, 1]) {
    geo.box(0, 0.62, s * (hd - 0.24), hw * 2 - 0.4, 0.96, 0.44, so);
    geo.box(0, 1.15, s * (hd - 0.24), hw * 2 - 0.3, 0.12, 0.54, sd);
    geo.box(s * (hw - 0.24), 0.62, 0, 0.44, 0.96, hd * 2 - 0.4, so);
    geo.box(s * (hw - 0.24), 1.15, 0, 0.54, 0.12, hd * 2 - 0.3, sd);
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    geo.box(sx * (hw - 0.24), 0.72, sz * (hd - 0.24), 0.68, 1.44, 0.68, so);
    ball(geo, [sx * (hw - 0.24), 1.68, sz * (hd - 0.24)], 0.24, { fine: true });
  }
  geo.pop();
  if (res?.lamp?.tip) {
    pennant(world, [res.lamp.tip[0], res.lamp.tip[1] - 0.15, res.lamp.tip[2]], { len: 2.4, w: 0.52, color: 0x35527a, seed: 3014, staff: 0.12 });
  }
  if (lights && res?.lamp?.pos) {
    lights.push({ x: res.lamp.pos[0], y: res.lamp.pos[1], z: res.lamp.pos[2], color: 0xffc470, intensity: 14, radius: 22, flicker: false, outdoor: true });
  }
  addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + 18);
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


// =========================================================================
// 5. STREET LAMPS, WASHING LINES & SQUARE DRESSING
// =========================================================================

/** Sleek wrought-iron storybook street lantern post (replaces striped lamp_post in Midgaard). */
export function sbStreetLamp({ batcher, chunk, x, y, z, turn = 0 }) {
  const world = sbAt(y);
  world.geo.pushTRS([x, y, z], [0, turn, 0]);
  // Stone kerb socket + iron post + graceful arm + 4-posted cage + glowing amber glass.
  world.geo.lathe([[0.22, -0.05], [0.22, 0.24], [0.14, 0.34], [0.1, 0.34]], { mat: 'freestone', color: 0xe6dccb, segs: 8, crease: 40 });
  lantern(world, { id: `lamp:${Math.round(x)},${Math.round(z)}`, pos: [0, 0.28, 0], kind: 'post', height: 3.55, lit: true });
  world.geo.pop();
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


/** Catenary washing line with iron wall rings & swaying linen shirts (replaces box washingLine in Midgaard). */
export function sbWashingAcross({ batcher, chunk, y0, p0, p1, seed }) {
  const world = sbAt(y0);
  washingAcross(world, p0, p1, { seed: Math.floor(seed * 997), hooks: true });
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


/**
 * Extra square life & craftsmanship for Midgaard's three central squares
 * (#3005 Temple Square, #3014 Market Square, #3025 Common Square):
 *  - Inlaid pale-stone compass rose medallion around the statue / fountain;
 *  - Roofed timber notice board with wax-sealed bills;
 *  - Two-wheeled loaded handcart, benches, outdoor tavern table, horse trough & pump.
 * Every prop checks `free()` against existing colliders AND avoids the room center & exit lanes!
 */
export function sbSquareExtras({ room, cell, pos, batcher, chunk, colliders, addCollider, hash3 }) {
  const y0 = pos.y;
  const world = sbAt(y0);
  const { geo } = world;
  const R = (k) => hash3(cell.x * 19 + room.vnum, cell.z * 19 + k, cell.level, 840);
  const free = (x0, x1, z0, z1) => !colliders.some((c) => c.x1 > x0 && c.x0 < x1 && c.z1 > z0 && c.z0 < z1
    && c.y1 > y0 + 0.05 && c.y0 < y0 + 2.4);

  const isTempleSq = room.vnum === 3005;
  const isMarketSq = room.vnum === 3014;
  const isCommonSq = room.vnum === 3025;

  // 1. Inlaid stone compass rose medallion around Market Square statue & Temple Square fountain!
  // Raised +0.024 m with a chamfered stone border ring so it sits crisp on cobbles with zero z-fighting.
  if (isMarketSq || isTempleSq) {
    const r = isMarketSq ? 5.1 : 4.7;
    compassRose(world, { x: pos.x, z: pos.z, y: y0 + 0.024, r, turn: 0 });
    // Thin chamfered outer kerb ring tying the medallion down to the cobbles.
    geo.lathe([[r + 0.14, 0], [r + 0.14, 0.026], [r - 0.06, 0.028]], { at: [pos.x, y0, pos.z], mat: 'oldstone', color: STONE_DARK, segs: 32, crease: 45 });
  }

  // 1b. Dressed stone threshold border course where flagged squares meet cobbled lanes.
  const FLAGGED_ADJ = new Set([3001, 3005, 3014, 3025]);
  for (let d = 0; d < 4; d++) {
    const ex = room.exits?.[d];
    if (!ex || FLAGGED_ADJ.has(ex.to)) continue;
    const [nx, , nz] = DIR_STEP[d];
    const alongX = d === 0 || d === 2;
    const bx = pos.x + nx * 6.32;
    const bz = pos.z + nz * 6.32;
    geo.box(bx, y0 + 0.008, bz, alongX ? 8.8 : 0.44, 0.016, alongX ? 0.44 : 8.8, { mat: 'oldstone', color: 0xbab1a2, skip: ['-y'] });
  }

  // 2. Notice board on a free corner of Market Square or Temple Square.
  if (isMarketSq || isTempleSq) {
    for (const [sx, sz, rot] of [[1, -1, -Math.PI * 0.75], [-1, -1, Math.PI * 0.75], [1, 1, -Math.PI * 0.25]]) {
      const bx = pos.x + sx * 4.9; const bz = pos.z + sz * 4.9;
      if (!free(bx - 1.0, bx + 1.0, bz - 0.6, bz + 0.6)) continue;
      noticeBoard(world, { x: bx, z: bz, rot, seed: room.vnum });
      addCollider(bx - 0.9, bx + 0.9, bz - 0.45, bz + 0.45, y0, y0 + 2.3);
      break;
    }
  }

  // 3. Handcart loaded with sacks/barrels on a quiet corner of Market Square or Common Square.
  if (isMarketSq || isCommonSq) {
    for (const [sx, sz, rot] of [[-1, 1, 0.6], [1, 1, -0.7], [-1, -1, 2.3]]) {
      const cx = pos.x + sx * 4.8; const cz = pos.z + sz * 4.4;
      if (!free(cx - 1.1, cx + 1.1, cz - 1.1, cz + 1.1)) continue;
      handcart(world, { x: cx, z: cz, rot, load: isMarketSq ? 'barrels' : 'sacks', y: y0 });
      addCollider(cx - 0.85, cx + 0.85, cz - 0.85, cz + 0.85, y0, y0 + 1.4);
      break;
    }
  }

  // 4. Horse trough & cast-iron pump + tavern table in Common Square (#3025) & benches in Temple Square!
  if (isCommonSq) {
    for (const [sx, sz, rot] of [[1, -1, 0], [-1, -1, 0]]) {
      const px = pos.x + sx * 4.4; const pz = pos.z + sz * 4.9;
      if (!free(px - 1.2, px + 1.2, pz - 0.6, pz + 0.6)) continue;
      pump(world, { x: px, z: pz, rot });
      addCollider(px - 1.0, px + 1.0, pz - 0.45, pz + 0.45, y0, y0 + 1.4);
      break;
    }
    for (const [sx, sz, rot] of [[-1, -1, 0.2], [1, 1, -0.15]]) {
      const tx = pos.x + sx * 4.2; const tz = pos.z + sz * 4.6;
      if (!free(tx - 1.6, tx + 1.6, tz - 1.0, tz + 1.0)) continue;
      tavernTable(world, { x: tx, z: tz, rot, len: 2.3, seed: 3025 });
      addCollider(tx - 1.3, tx + 1.3, tz - 0.8, tz + 0.8, y0, y0 + 1.0);
      break;
    }
  }

  // 5. Storybook timber benches along clear edges of Temple Square & Market Square.
  if (isTempleSq || isCommonSq) {
    let benches = 0;
    for (const [sx, sz, rot] of [[-1, 1, Math.PI * 0.25], [1, 1, -Math.PI * 0.25], [-1, -1, Math.PI * 0.75]]) {
      if (benches >= 2) break;
      const bx = pos.x + sx * 4.6; const bz = pos.z + sz * 4.8;
      if (!free(bx - 1.0, bx + 1.0, bz - 0.6, bz + 0.6)) continue;
      bench(world, { x: bx, z: bz, rot, w: 1.7 });
      addCollider(bx - 0.85, bx + 0.85, bz - 0.45, bz + 0.45, y0, y0 + 0.9);
      benches++;
    }
  }

  // 6. Small cluster of barrels/crates/sacks tucked by a corner mast for lived-in warmth.
  for (const [sx, sz] of [[1, 1], [-1, -1]]) {
    const px = pos.x + sx * 5.2; const pz = pos.z + sz * 4.1;
    if (!free(px - 0.7, px + 0.7, pz - 0.7, pz + 0.7)) continue;
    barrelAt(geo, [px, y0, pz], 0.28, 0.82, false);
    crateAt(geo, [px - sx * 0.55, y0, pz + sz * 0.15], 0.48, R(5) * 0.4);
    sackAt(geo, [px - sx * 0.12, y0, pz - sz * 0.42], 0.24);
    addCollider(px - 0.65, px + 0.65, pz - 0.65, pz + 0.65, y0, y0 + 0.9);
    break;
  }

  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}

// =========================================================================
// 7. MIDGAARD INTERIOR DRESSING (shops, inns, guilds, civic halls, jail)
// =========================================================================

const WALL_FACE = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

/** Woven medieval floor carpet with outer border, gilt trim & center medallion (0.016 m proud). */
function wovenRug(geo, cx, cz, y0, w, d, baseCol, borderCol, accentCol) {
  geo.box(cx, y0 + 0.008, cz, w, 0.016, d, { mat: 'cloth', color: borderCol, skip: ['-y'] });
  geo.box(cx, y0 + 0.012, cz, w - 0.32, 0.01, d - 0.32, { mat: 'cloth', color: accentCol, skip: ['-y'] });
  geo.box(cx, y0 + 0.015, cz, w - 0.46, 0.008, d - 0.46, { mat: 'cloth', color: baseCol, skip: ['-y'] });
  geo.box(cx, y0 + 0.017, cz, Math.min(w, d) * 0.34, 0.006, Math.min(w, d) * 0.34, { mat: 'cloth', color: accentCol, skip: ['-y'] });
}

/** Stocked oak wall shelving unit in local wall frame (+x along wall, +z into room, z >= 0.08 clears wainscot). */
function wallShelfUnit(world, x, w, h, kind, seed) {
  const { geo } = world;
  const d = 0.38; const z0 = 0.08; const zc = z0 + d / 2;
  const oak = { mat: 'planks', color: 0x9c724c };
  const darkOak = { mat: 'timber', color: TINT.timberDark };
  // Back board, side uprights, top cornice, plinth.
  geo.box(x, h / 2, z0 + 0.015, w - 0.04, h - 0.06, 0.03, { mat: 'planks', color: 0x705036 });
  for (const s of [-1, 1]) geo.box(x + s * (w / 2 - 0.03), h / 2, zc, 0.06, h, d, oak);
  geo.box(x, h + 0.03, zc + 0.02, w + 0.08, 0.07, d + 0.06, darkOak);
  geo.box(x, 0.06, zc, w, 0.12, d, darkOak);

  const levels = [0.46, 0.92, 1.38, 1.84].filter((y) => y < h - 0.22);
  let r = (seed * 7919 + 13) | 0;
  const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };

  for (let li = 0; li < levels.length; li++) {
    const sy = levels[li];
    geo.box(x, sy, zc, w - 0.08, 0.04, d - 0.02, oak);
    const yTop = sy + 0.02;
    const xMin = x - w / 2 + 0.14; const xMax = x + w / 2 - 0.14;
    if (kind === 'bakery') {
      // Golden crusty bread loaves, braided Danish pastries & earthenware flour crocks!
      for (let gx = xMin + 0.08; gx < xMax - 0.06; gx += 0.28) {
        if (li === 0 && rnd() < 0.35) {
          jugAt(geo, [gx, yTop, zc], 0.26, 0x8a6444, rnd() * 6);
        } else {
          const loafCol = rnd() < 0.5 ? 0xd49442 : rnd() < 0.7 ? 0xc67c2e : 0xe4b45c;
          geo.blob([gx, yTop + 0.06, zc + (rnd() - 0.5) * 0.06], 0.095, {
            mat: 'paint', color: loafCol, detail: 1, lump: 0.16, scale: [1.25, 0.65, 0.85], seed: gx * 13 + li,
          });
        }
      }
    } else if (kind === 'magic') {
      // Colored glass apothecary bottles, glowing vials & leather-bound grimoires.
      const vialCols = [0x3c84c8, 0x4ca858, 0xc83e4e, 0xdca834, 0x8a52b8];
      const bookCols = [0x6e2428, 0x264266, 0x2f5a38, 0x7c5c26, 0x4a2c5a];
      if (li % 2 === 0) {
        for (let gx = xMin + 0.04; gx < xMax - 0.04; gx += 0.16) {
          if (rnd() < 0.15) continue;
          const col = vialCols[Math.floor(rnd() * vialCols.length)];
          const vh = 0.16 + rnd() * 0.12;
          geo.cylinder(gx, yTop, zc + (rnd() - 0.5) * 0.08, 0.042, 0.032, vh, { mat: 'paint', color: col, segs: 7 });
          geo.cylinder(gx, yTop + vh, zc, 0.018, 0.022, 0.04, { mat: 'paint', color: 0xc8b288, segs: 6 });
        }
      } else {
        for (let gx = xMin; gx < xMax - 0.04; gx += 0.075) {
          if (rnd() < 0.12) { gx += 0.06; continue; }
          const bh = 0.22 + rnd() * 0.11;
          geo.box(gx, yTop + bh / 2, zc, 0.055, bh, 0.22, { mat: 'paint', color: bookCols[Math.floor(rnd() * bookCols.length)] });
        }
      }
    } else if (kind === 'books') {
      const bookCols = [0x6e2824, 0x284464, 0x355c3c, 0x886a30, 0x523c2c, 0x7a4830];
      for (let gx = xMin; gx < xMax - 0.04; gx += 0.072) {
        if (rnd() < 0.12) { gx += 0.05; continue; }
        const bh = 0.24 + rnd() * 0.1;
        geo.box(gx, yTop + bh / 2, zc, 0.054, bh, 0.23, { mat: 'paint', color: bookCols[Math.floor(rnd() * bookCols.length)] });
      }
    } else if (kind === 'leather') {
      // Rolled tanned hides stacked in warm brown/tan/ochre cylinders.
      const hideCols = [0x8c5c36, 0xb88652, 0x6b4428, 0xd0ac78, 0x9c6e46];
      for (let gx = xMin + 0.12; gx < xMax - 0.1; gx += 0.34) {
        const col = hideCols[Math.floor(rnd() * hideCols.length)];
        geo.pushTRS([gx, yTop + 0.075, zc], [0, 0, Math.PI / 2]);
        geo.cylinder(0, -0.14, 0, 0.072, 0.072, 0.28, { mat: 'cloth', color: col, segs: 8, capBottom: true });
        geo.pop();
      }
    } else if (kind === 'jeweller') {
      // Crimson velvet shelf lining with gilded goblets & silver bowls.
      geo.box(x, yTop + 0.008, zc, w - 0.1, 0.016, d - 0.04, { mat: 'cloth', color: 0x6c1d26, skip: ['-y'] });
      for (let gx = xMin + 0.1; gx < xMax - 0.08; gx += 0.34) {
        if (rnd() < 0.5) {
          geo.lathe([[0.045, 0], [0.014, 0.07], [0.055, 0.16], [0.05, 0.21]], { at: [gx, yTop + 0.015, zc], mat: 'paint', color: GILT, segs: 8, crease: 50 });
        } else {
          geo.box(gx, yTop + 0.06, zc, 0.16, 0.09, 0.12, { mat: 'paint', color: 0x8a5228 });
          geo.box(gx, yTop + 0.11, zc, 0.17, 0.02, 0.13, { mat: 'paint', color: GILT });
        }
      }
    } else {
      // General store / cafe: glazed jugs, folded cloth bolts, wooden canisters.
      const clothCols = [0x8c3a32, 0x3b644e, 0x3c587a, 0xc8a464];
      for (let gx = xMin + 0.1; gx < xMax - 0.08; gx += 0.32) {
        if (rnd() < 0.45) {
          jugAt(geo, [gx, yTop, zc], 0.28, rnd() < 0.5 ? 0x4a6278 : 0x5c724c, rnd() * 6);
        } else {
          geo.box(gx, yTop + 0.08, zc, 0.22, 0.16, 0.22, { mat: 'cloth', color: clothCols[Math.floor(rnd() * clothCols.length)] });
        }
      }
    }
  }
}

/** Oak weapon rack standing against a wall, stocked with steel swords & halberds. */
function weaponRack(geo, x, w) {
  const z0 = 0.09; const d = 0.42; const h = 1.65;
  const oak = { mat: 'timber', color: 0x8a6442 };
  const steel = { mat: 'iron', color: 0x8b929a };
  for (const s of [-1, 1]) {
    geo.box(x + s * (w / 2 - 0.05), h / 2, z0 + d / 2, 0.08, h, 0.08, oak);
    geo.box(x + s * (w / 2 - 0.05), 0.05, z0 + d / 2, 0.1, 0.1, d, oak);
  }
  geo.box(x, 0.16, z0 + d / 2, w, 0.07, 0.16, oak);
  geo.box(x, 1.15, z0 + d * 0.45, w, 0.07, 0.09, oak);
  const n = Math.max(3, Math.floor(w / 0.28));
  for (let i = 0; i < n; i++) {
    const sx = x - w / 2 + 0.18 + ((w - 0.36) * i) / Math.max(1, n - 1);
    if (i % 2 === 0) {
      // Broadsword: pommel, grip, brass crossguard, steel blade.
      geo.box(sx, 0.84, z0 + d * 0.5, 0.045, 1.02, 0.016, steel);
      geo.box(sx, 1.35, z0 + d * 0.5, 0.2, 0.032, 0.032, { mat: 'paint', color: GILT });
      geo.cylinder(sx, 1.36, z0 + d * 0.5, 0.018, 0.018, 0.2, { mat: 'planks', color: 0x5c3c24, segs: 6 });
    } else {
      // Halberd / spear.
      geo.cylinder(sx, 0.18, z0 + d * 0.48, 0.018, 0.016, 1.75, { mat: 'timber', color: 0x7c5838, segs: 6 });
      geo.box(sx, 1.98, z0 + d * 0.48, 0.14, 0.24, 0.016, steel);
    }
  }
}

/** Stacked wooden & iron-barred animal cages for the Pet Shop (#3031). */
function petCageStack(geo, x, w) {
  const z0 = 0.09; const d = 0.54;
  const oak = { mat: 'planks', color: 0x9c744e };
  const iron = { mat: 'iron', color: TINT.iron };
  for (let tier = 0; tier < 2; tier++) {
    const y0 = tier * 0.88;
    const ch = 0.82;
    geo.box(x, y0 + 0.04, z0 + d / 2, w, 0.08, d, oak);
    geo.box(x, y0 + ch, z0 + d / 2, w, 0.06, d, oak);
    geo.box(x, y0 + ch / 2, z0 + 0.02, w, ch, 0.04, oak);
    for (const s of [-1, 1]) geo.box(x + s * (w / 2 - 0.03), y0 + ch / 2, z0 + d / 2, 0.06, ch, d, oak);
    // Golden straw bedding inside the cage.
    geo.box(x, y0 + 0.1, z0 + d / 2, w - 0.14, 0.06, d - 0.12, { mat: 'cloth', color: 0xc8a856, skip: ['-y'] });
    // Front iron bars.
    const nb = Math.max(5, Math.round(w / 0.14));
    for (let i = 0; i <= nb; i++) {
      const bx = x - w / 2 + 0.07 + ((w - 0.14) * i) / nb;
      geo.box(bx, y0 + ch / 2, z0 + d - 0.02, 0.016, ch - 0.08, 0.016, iron);
    }
  }
}

/** Iron-banded oak strongbox / travel chest against a wall. */
function oakChest(geo, x, w = 0.96, h = 0.56) {
  const d = 0.52; const zc = 0.09 + d / 2;
  geo.box(x, h * 0.42, zc, w, h * 0.78, d, { mat: 'planks', color: 0x8e6440 });
  geo.box(x, h * 0.86, zc, w + 0.04, h * 0.16, d + 0.04, { mat: 'planks', color: 0x7c5434, chamfer: 0.02 });
  for (const s of [-0.34, 0.34]) geo.box(x + s * w, h * 0.46, zc, 0.055, h * 0.88, d + 0.05, { mat: 'iron', color: TINT.iron });
  geo.box(x, h * 0.74, zc + d / 2 + 0.025, 0.12, 0.12, 0.03, { mat: 'paint', color: GILT });
}

/** Wall-mounted heraldic Coat of Arms or crossed shields (depth <= 0.11 m, zero floor footprint). */
/**
 * A tapestry hung from an iron rod, wall-local (x along, y up, z out): a
 * gold-bordered field of `color` with a gilt lozenge and a fringe, kept under
 * the 2.9 m wall torches.
 */
function tapestry(geo, x, y, color) {
  const z = 0.03; const w = 0.92; const h = 1.24;
  geo.tube([[x - w / 2 - 0.08, y + h / 2 + 0.06, z + 0.03], [x + w / 2 + 0.08, y + h / 2 + 0.06, z + 0.03]], 0.014, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 6 });
  for (const s of [-1, 1]) ball(geo, [x + s * (w / 2 + 0.09), y + h / 2 + 0.06, z + 0.03], 0.03, { mat: 'paint', color: GILT });
  geo.box(x, y, z, w, h, 0.016, { mat: 'cloth', color });
  // Gold border, proud of the field.
  geo.box(x, y + h / 2 - 0.05, z + 0.01, w, 0.07, 0.01, { mat: 'paint', color: GILT });
  geo.box(x, y - h / 2 + 0.08, z + 0.01, w, 0.07, 0.01, { mat: 'paint', color: GILT });
  for (const s of [-1, 1]) geo.box(x + s * (w / 2 - 0.05), y, z + 0.01, 0.06, h - 0.1, 0.01, { mat: 'paint', color: GILT });
  // A gilt lozenge and a little crown over it.
  geo.pushTRS([x, y + 0.02, z + 0.014], [0, 0, Math.PI / 4]);
  geo.box(0, 0, 0, 0.3, 0.3, 0.01, { mat: 'paint', color: GILT });
  geo.box(0, 0, 0.004, 0.18, 0.18, 0.01, { mat: 'cloth', color });
  geo.pop();
  geo.box(x, y + 0.34, z + 0.014, 0.22, 0.08, 0.01, { mat: 'paint', color: GILT });
  // A fringe of tabs along the foot.
  for (let i = 0; i < 7; i++) geo.box(x - w / 2 + 0.08 + i * ((w - 0.16) / 6), y - h / 2 - 0.05, z, 0.07, 0.1, 0.012, { mat: 'paint', color: GILT });
}

function wallHeraldry(geo, x, y, kind) {
  const z = 0.04;
  if (kind === 'crest') {
    // Crossed halberds behind the Midgaard Coat of Arms (compact height so it clears 2.9 m wall torches!).
    for (const s of [-1, 1]) {
      geo.beam([x - s * 0.44, y - 0.52, z], [x + s * 0.44, y + 0.54, z], 0.025, 0.025, { ...SWEPT, mat: 'timber', color: 0x6e4c30, up: Z, segs: 1 });
      geo.box(x + s * 0.44, y + 0.54, z + 0.01, 0.12, 0.18, 0.016, { mat: 'iron', color: 0x8a929c });
    }
    // Heraldic shield: deep royal blue & crimson quarters, gold border & gilded town lantern emblem!
    geo.box(x, y + 0.04, z + 0.03, 0.64, 0.70, 0.05, { mat: 'paint', color: GILT });
    geo.box(x - 0.135, y + 0.19, z + 0.055, 0.26, 0.30, 0.02, { mat: 'paint', color: 0x264470 });
    geo.box(x + 0.135, y + 0.19, z + 0.055, 0.26, 0.30, 0.02, { mat: 'paint', color: 0x8a282c });
    geo.box(x - 0.135, y - 0.11, z + 0.055, 0.26, 0.28, 0.02, { mat: 'paint', color: 0x8a282c });
    geo.box(x + 0.135, y - 0.11, z + 0.055, 0.26, 0.28, 0.02, { mat: 'paint', color: 0x264470 });
    // Center gilded town lantern device.
    geo.box(x, y + 0.04, z + 0.075, 0.15, 0.24, 0.025, { mat: 'paint', color: GILT });
  } else {
    // Pair of painted heater shields mounted in the Armoury / Weapon Shop / Guild.
    const cols = [0x8c302c, 0x2c4e74];
    for (let i = 0; i < 2; i++) {
      const sx = x + (i === 0 ? -0.42 : 0.42);
      geo.box(sx, y, z + 0.03, 0.52, 0.66, 0.04, { mat: 'paint', color: cols[i] });
      geo.box(sx, y, z + 0.055, 0.54, 0.06, 0.02, { mat: 'iron', color: 0x8c949c });
      geo.box(sx, y, z + 0.055, 0.06, 0.68, 0.02, { mat: 'iron', color: 0x8c949c });
      ball(geo, [sx, y, z + 0.07], 0.07, { mat: 'paint', color: GILT });
    }
  }
}

/**
 * Handcrafted, prose-faithful, collider-safe interior dressing for Midgaard's
 * storybook rooms (shops, inns, guilds, Mayor's Office, Cityguard HQ, Captain's
 * Office, Warehouse, Park Cafe, Jail). Strictly respects `plan.clear`,
 * doorways, staircases, interior daylight windows (`winSpans`), and leaves the
 * central walk & third-person camera corridor wide open.
 */
export function sbDressInterior({
  batcher, chunk, room, pos, sides, plan, winSpans, ROOM, stairDir = -1, addCollider,
}) {
  if (!plan) return;
  const v = room.vnum;
  // Skip the marble Temple hall & altar (dressed by diku3d's temple shell) and airborne rooms.
  if (v === 3001 || v === 3054 || v === 3057) return;
  const y0 = pos.y;
  const IN = ROOM / 2;
  const world = sbAt(y0);
  world.geo.lean = true;
  const { geo } = world;
  let placed = 0;

  // Check if [along - w/2, along + w/2] on wall `d` overlaps any interior window in `winSpans[d]`.
  const hitsWindow = (d, along, w) => {
    const list = winSpans?.[d];
    if (!list?.length) return false;
    // winSpans[d] stores [s0, s1] in win.s coords; floorPlan's `along` = -s.
    return list.some(([s0, s1]) => along + w / 2 > -s1 - 0.1 && along - w / 2 < -s0 + 0.1);
  };

  // Helper to claim a clear wall slot (optionally avoiding tall windows) and push wall-local frame.
  const wallDirs = [0, 1, 2, 3].sort((a, b) => (sides[a] ? 1 : 0) - (sides[b] ? 1 : 0));
  const tryWall = (w, depth, colH, tallProp, drawFn, preferDirs = wallDirs) => {
    const candidates = [0, -2.6, 2.6, -1.6, 1.6, -3.4, 3.4, -3.8, 3.8];
    for (const d of preferDirs) {
      if (d === stairDir) continue;
      const c = Math.round(Math.cos(WALL_FACE[d]));
      const s = Math.round(Math.sin(WALL_FACE[d]));
      for (const along of candidates) {
        if (along - w / 2 < -IN + 0.25 || along + w / 2 > IN - 0.25) continue;
        if (sides[d] && Math.abs(along) < 1.9 + w / 2) continue;
        if (tallProp && hitsWindow(d, along, w)) continue;
        const r = plan.rect(d, along - w / 2, along + w / 2, -IN, -IN + depth);
        if (!plan.clear(r, 0.16)) continue;
        plan.take(r);
        if (addCollider && colH > 0.15) {
          addCollider(pos.x + r.x0, pos.x + r.x1, pos.z + r.z0, pos.z + r.z1, y0, y0 + colH);
        }
        const origin = [pos.x + s * (-IN), y0, pos.z + c * (-IN)];
        geo.push(frameMatrix(origin, [c, 0, -s], Y, [s, 0, c]));
        drawFn(along, d);
        geo.pop();
        placed++;
        return true;
      }
    }
    return false;
  };

  // Wall-mounted decoration (depth <= 0.11 m, zero floor footprint, avoids windows & centered torches).
  const tryWallMount = (w, yMid, drawFn, preferDirs = wallDirs) => {
    const candidates = [0, -2.7, 2.7, -1.7, 1.7];
    for (const d of preferDirs) {
      if (d === stairDir) continue;
      const c = Math.round(Math.cos(WALL_FACE[d]));
      const s = Math.round(Math.sin(WALL_FACE[d]));
      for (const along of candidates) {
        if (along - w / 2 < -IN + 0.5 || along + w / 2 > IN - 0.5) continue;
        if (sides[d] && Math.abs(along) < 1.9 + w / 2) continue;
        if (hitsWindow(d, along, w)) continue;
        // Skip over tall fittings already reaching 2.5 m on this wall.
        if (plan.tall?.[d]?.some(([a0, a1]) => along + w / 2 > a0 && along - w / 2 < a1)) continue;
        const origin = [pos.x + s * (-IN), y0, pos.z + c * (-IN)];
        geo.push(frameMatrix(origin, [c, 0, -s], Y, [s, 0, c]));
        drawFn(along, yMid);
        geo.pop();
        placed++;
        return true;
      }
    }
    return false;
  };

  // Corner prop cluster (barrels / crates / sacks) in wall-local coords, staying tightly under 0.85 m window sills!
  const tryGoodsCluster = (kind) => tryWall(1.35, 0.82, 0.85, false, (along) => {
    if (kind === 'bakery') {
      sackAt(geo, [along - 0.34, 0, 0.36], 0.25, 0xd8ccb0);
      sackAt(geo, [along + 0.04, 0, 0.42], 0.23, 0xcbbd9a);
      basketAt(geo, [along + 0.42, 0, 0.38], 0.22, 0xd49442);
    } else if (kind === 'barrels') {
      barrelAt(geo, [along - 0.32, 0, 0.42], 0.27, 0.82, false);
      barrelAt(geo, [along + 0.28, 0, 0.42], 0.27, 0.82, false);
    } else if (kind === 'crates') {
      crateAt(geo, [along - 0.32, 0, 0.42], 0.56, 0.08);
      crateAt(geo, [along + 0.30, 0, 0.44], 0.50, -0.14);
      crateAt(geo, [along - 0.24, 0.45, 0.40], 0.42, 0.22);
    } else {
      crateAt(geo, [along - 0.32, 0, 0.42], 0.52, 0.05);
      barrelAt(geo, [along + 0.32, 0, 0.42], 0.25, 0.76, false);
      sackAt(geo, [along + 0.02, 0, 0.62], 0.21);
    }
  });

  // --- Role & room-specific interior craftsmanship ---
  const name = room.name;
  const rugSafe = stairDir < 0;

  if (room.areaFile === 'school.are') {
    // The Mud School: a rug of the school's blue and gold, and what a school
    // keeps against its walls -- benches to sit the lessons on, a rack of
    // practice weapons in the training room, books in the guild room, the
    // store's shelves. Floor things only: its windows are actors.js's, and
    // where they fall on a wall is not known here.
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 4.6, 3.4, 0x24406e, 0x172a48, 0xd8b04c); placed++; }
    const benchAt = () => tryWall(1.65, 0.62, 0.85, false, (ax) => {
      geo.pushTRS([ax, 0, 0.36]);
      bench(world, { x: 0, z: 0, rot: 0, w: 1.55 });
      geo.pop();
    });
    if (/training/i.test(name)) {
      tryWall(1.6, 0.54, 1.85, true, (ax) => weaponRack(geo, ax, 1.55));
      tryWall(1.6, 0.54, 1.85, true, (ax) => weaponRack(geo, ax, 1.55));
      tryGoodsCluster('barrels');
    } else if (/guild/i.test(name)) {
      tryWall(1.7, 0.48, 1.92, true, (ax) => wallShelfUnit(world, ax, 1.65, 1.92, 'books', v));
      tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.98, 0.56));
      benchAt();
    } else if (/store/i.test(name)) {
      tryWall(1.75, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.7, 1.9, 'general', v));
      tryGoodsCluster('crates');
    } else {
      benchAt();
      benchAt();
    }
  } else if (sbRoomRole(room).isKeep) {
    // "Rich golden tapestries drape the walls"; in the Hall of the DragonLords
    // "weapons of all types are mounted on the walls".
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 5.0, 3.6, 0x7a1e26, 0x4c1218, 0xd8b04c); placed++; }
    // 1.7 m either side of the middle of a wall with no way through (clear of
    // a middle torch or a flanking pair), 3.85 m out on one with a doorway
    // (past the torches either side of it at 2.4 m), never over a window; the
    // strip of floor before each is taken so no rack or chest stands there.
    let hung = 0;
    for (const d of [0, 2, 1, 3]) {
      if (hung >= 2 || d === stairDir) continue;
      const c = Math.round(Math.cos(WALL_FACE[d]));
      const sn = Math.round(Math.sin(WALL_FACE[d]));
      for (const along of sides[d] ? [-3.85, 3.85] : [-1.7, 1.7]) {
        if (hung >= 2 || hitsWindow(d, along, 1.1)) continue;
        if (plan.tall?.[d]?.some(([a0, a1]) => along + 0.55 > a0 && along - 0.55 < a1)) continue;
        const r = plan.rect(d, along - 0.55, along + 0.55, -IN, -IN + 0.4);
        if (!plan.clear(r, 0.05)) continue;
        plan.take(r);
        geo.push(frameMatrix([pos.x + sn * (-IN), y0, pos.z + c * (-IN)], [c, 0, -sn], Y, [sn, 0, c]));
        tapestry(geo, along, 1.5, hung ? 0x24406e : 0x7a1e26);
        geo.pop();
        hung++; placed++;
      }
    }
    if (/dragonlords|hall|chamber/i.test(name)) {
      tryWall(1.6, 0.54, 1.85, true, (ax) => weaponRack(geo, ax, 1.55));
      tryWallMount(1.5, 1.56, (ax, ym) => wallHeraldry(geo, ax, ym, 'shields'), [3, 1, 0, 2]);
    } else {
      tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.98, 0.58));
    }
  } else if (v === 3009 || /bakery/i.test(name)) {
    // The Bakery: bread & pastry shelves + flour sacks & bread baskets.
    tryWall(1.65, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.6, 1.9, 'bakery', v));
    tryGoodsCluster('bakery');
    tryGoodsCluster('bakery');
  } else if (v === 3010 || /general store/i.test(name)) {
    tryWall(1.75, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.7, 1.9, 'general', v));
    tryWall(1.5, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.45, 1.9, 'general', v + 7));
    tryGoodsCluster('mixed');
    tryGoodsCluster('barrels');
  } else if (v === 3011 || v === 3020 || /weapon|armour/i.test(name)) {
    tryWall(1.65, 0.54, 1.85, true, (ax) => weaponRack(geo, ax, 1.6));
    tryWall(1.5, 0.54, 1.85, true, (ax) => weaponRack(geo, ax, 1.45));
    tryWallMount(1.5, 1.56, (ax, ym) => wallHeraldry(geo, ax, ym, 'shields'));
    tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.98, 0.58));
    tryGoodsCluster('crates');
  } else if (v === 3033 || /magic shop/i.test(name)) {
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 4.8, 3.8, 0x2a3b64, 0x1d2642, 0xc49c42); placed++; }
    tryWall(1.75, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.7, 1.9, 'magic', v));
    tryWall(1.55, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.5, 1.9, 'books', v + 3));
    tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.96, 0.56));
  } else if (v === 3034 || /jewel/i.test(name)) {
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 5.2, 4.2, 0x74222a, 0x4c161c, 0xd4ac4c); placed++; }
    tryWall(1.65, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.6, 1.9, 'jeweller', v));
    tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.96, 0.56));
  } else if (v === 3035 || /leather/i.test(name)) {
    tryWall(1.75, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.7, 1.9, 'leather', v));
    tryWall(1.55, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.5, 1.9, 'leather', v + 5));
    tryGoodsCluster('mixed');
  } else if (v === 3031 || /pet shop/i.test(name)) {
    tryWall(1.7, 0.66, 1.8, true, (ax) => petCageStack(geo, ax, 1.64));
    tryWall(1.5, 0.66, 1.8, true, (ax) => petCageStack(geo, ax, 1.44));
    tryGoodsCluster('bakery'); // straw/feed sacks & baskets
  } else if (v === 3006) {
    // Grunting Boar Inn Entrance: warm woven runner, oak hall bench, travel trunk & lantern.
    wovenRug(geo, pos.x, pos.z + 0.6, y0, 5.0, 2.4, 0x762e26, 0x4e1e18, 0xc69e4a); placed++;
    tryWall(1.65, 0.62, 0.85, false, (ax) => {
      geo.pushTRS([ax, 0, 0.36]);
      bench(world, { x: 0, z: 0, rot: 0, w: 1.55 });
      geo.pop();
    });
    tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.98, 0.56));
    tryGoodsCluster('barrels');
  } else if (v === 3007 || v === 3048 || /grunting boar|grubby inn|bar/i.test(name)) {
    // Taverns & Guild Bars: extra coopered ale kegs & storage shelves.
    tryGoodsCluster('barrels');
    tryGoodsCluster(v === 3048 ? 'crates' : 'barrels');
    tryWall(1.55, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.5, 1.9, 'general', v));
  } else if (v === 3008 || v === 3050 || /defunct|warehouse/i.test(name)) {
    // Defunct Reception & Abandoned Warehouse: stacked dusty crates, trunks & barrels.
    tryGoodsCluster('crates');
    tryGoodsCluster('crates');
    tryGoodsCluster('barrels');
    tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.98, 0.56));
    if (v === 3050) tryGoodsCluster('mixed');
  } else if (v === 3138 || /mayor/i.test(name)) {
    // Mayor's Office: grand burgundy-gold rug, tall ledger bookcases & Midgaard Coat of Arms!
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 5.4, 4.2, 0x762228, 0x481418, 0xd4ae4a); placed++; }
    tryWall(1.75, 0.48, 1.92, true, (ax) => wallShelfUnit(world, ax, 1.7, 1.92, 'books', v));
    tryWall(1.55, 0.48, 1.92, true, (ax) => wallShelfUnit(world, ax, 1.5, 1.92, 'books', v + 11));
    tryWallMount(1.1, 1.54, (ax, ym) => wallHeraldry(geo, ax, ym, 'crest'), [0, 2, 1, 3]);
    tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.96, 0.56));
  } else if (v === 3110 || v === 3142 || /cityguard|captain/i.test(name)) {
    // Cityguard HQ & Captain's Office ("Midgaard Coat of Arms hanging on the north wall")!
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 5.2, 4.0, 0x263e64, 0x1a2842, 0xc8a446); placed++; }
    tryWallMount(1.1, 1.54, (ax, ym) => wallHeraldry(geo, ax, ym, 'crest'), [0, 1, 3, 2]);
    tryWall(1.6, 0.54, 1.85, true, (ax) => weaponRack(geo, ax, 1.55));
    tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.98, 0.58));
    tryWall(1.5, 0.48, 1.92, true, (ax) => wallShelfUnit(world, ax, 1.45, 1.92, 'books', v));
  } else if (v === 3137 || /waiting room/i.test(name)) {
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 5.4, 3.2, 0x5c342c, 0x3c201a, 0xc49c48); placed++; }
    tryWall(1.6, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.55, 1.9, 'books', v));
    tryWall(1.65, 0.62, 0.85, false, (ax) => {
      geo.pushTRS([ax, 0, 0.36]);
      bench(world, { x: 0, z: 0, rot: 0, w: 1.55 });
      geo.pop();
    });
  } else if (v === 3106 || /cafe/i.test(name)) {
    if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 4.8, 3.8, 0x3b5c42, 0x263e2c, 0xc8a85c); placed++; }
    tryWall(1.6, 0.48, 1.9, true, (ax) => wallShelfUnit(world, ax, 1.55, 1.9, 'bakery', v));
    tryGoodsCluster('barrels');
  } else if (v === 3143 || /jail/i.test(name)) {
    // The Jail: wooden prisoner cot/bench & bucket.
    tryWall(1.75, 0.72, 0.7, false, (ax) => {
      geo.pushTRS([ax, 0, 0.4]);
      bench(world, { x: 0, z: 0, rot: 0, w: 1.65 });
      geo.pop();
    });
    tryGoodsCluster('barrels');
  } else if (/cleric|mage|swordsmen|thieves|guild|sanctum|lab|yard/i.test(name)) {
    if (/cleric/i.test(name)) {
      if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 5.0, 3.8, 0x2c4870, 0x1e304c, 0xd4b252); placed++; }
      tryWall(1.65, 0.48, 1.92, true, (ax) => wallShelfUnit(world, ax, 1.6, 1.92, 'books', v));
      tryWall(1.65, 0.62, 0.85, false, (ax) => {
        geo.pushTRS([ax, 0, 0.36]);
        bench(world, { x: 0, z: 0, rot: 0, w: 1.55 });
        geo.pop();
      });
    } else if (/mage|lab/i.test(name)) {
      if (rugSafe) { wovenRug(geo, pos.x, pos.z, y0, 4.8, 3.8, 0x3c2c58, 0x261c3a, 0xc6a248); placed++; }
      tryWall(1.7, 0.48, 1.92, true, (ax) => wallShelfUnit(world, ax, 1.65, 1.92, 'magic', v));
      tryWall(1.55, 0.48, 1.92, true, (ax) => wallShelfUnit(world, ax, 1.5, 1.92, 'books', v + 9));
    } else if (/swordsmen/i.test(name)) {
      tryWall(1.6, 0.54, 1.85, true, (ax) => weaponRack(geo, ax, 1.55));
      tryWallMount(1.5, 1.56, (ax, ym) => wallHeraldry(geo, ax, ym, 'shields'));
      tryGoodsCluster('barrels');
    } else {
      // Thieves' Guild: shadowy crates, barrels & locked strongbox.
      tryGoodsCluster('crates');
      tryWall(1.05, 0.64, 0.6, false, (ax) => oakChest(geo, ax, 0.98, 0.56));
      tryGoodsCluster('barrels');
    }
  }

  if (placed > 0) {
    flushToBatcher(world, batcher, chunk, { indoor: true });
  }
  world.clearRecords();
}

/**
 * Gritty medieval street life for Midgaard's narrow alleys & wall roads
 * (Poor Alley #3044/#3024, Dark Alley #3026, Wall Road #3042/#3043/#3047):
 *  - Weathered barrels, wooden crates & burlap sacks tucked tightly against
 *    closed frontage walls (never narrowing the central 3.8 m walk lane);
 *  - Overhead catenary washing lines strung between upper stories on alleys.
 */
export function sbAlleyExtras({ room, cell, pos, sides, batcher, chunk, colliders, addCollider, hash3 }) {
  const y0 = pos.y;
  const world = sbAt(y0);
  world.geo.lean = true;
  const { geo } = world;
  const R = (k) => hash3(cell.x * 23 + room.vnum, cell.z * 29 + k, cell.level, 731);
  const free = (x0, x1, z0, z1) => !colliders.some((c) => c.x1 > x0 && c.x0 < x1 && c.z1 > z0 && c.z0 < z1
    && c.y1 > y0 + 0.05 && c.y0 < y0 + 2.4);

  const isAlley = /\balley\b/i.test(room.name);
  let placed = 0;

  // 1. Tucked barrel / crate / sack clusters against non-exit house walls (2.48 m from center clears 3.3 m frontage colliders).
  for (let d = 0; d < 4; d++) {
    if (sides[d]) continue;
    const [nx, , nz] = DIR_STEP[d];
    const tx = nz; const tz = -nx;
    let onWall = 0;
    for (const shift of [2.6, -2.6, 0.6]) {
      if (onWall >= 2) break;
      const cx = pos.x + nx * 2.48 + tx * shift;
      const cz = pos.z + nz * 2.48 + tz * shift;
      if (!free(cx - 0.56, cx + 0.56, cz - 0.56, cz + 0.56)) continue;
      if (R(d * 5 + onWall) < 0.5) {
        barrelAt(geo, [cx - tx * 0.24, y0, cz - tz * 0.24], 0.26, 0.78, false);
        crateAt(geo, [cx + tx * 0.26, y0, cz + tz * 0.26], 0.48, R(d * 5 + 2 + onWall) * 0.4);
        sackAt(geo, [cx - nx * 0.22, y0, cz - nz * 0.22], 0.21);
      } else {
        crateAt(geo, [cx - tx * 0.22, y0, cz - tz * 0.22], 0.52, R(d * 5 + 3 + onWall) * 0.3);
        sackAt(geo, [cx + tx * 0.28, y0, cz + tz * 0.28], 0.23);
        barrelAt(geo, [cx + tx * 0.16, y0 + 0.42, cz + tz * 0.16], 0.22, 0.62, true);
      }
      addCollider(cx - 0.54, cx + 0.54, cz - 0.54, cz + 0.54, y0, y0 + 0.9);
      placed++;
      onWall++;
    }
  }

  // 2. Overhead catenary washing lines strung between opposite upper stories on Poor Alley & Dark Alley!
  if (isAlley) {
    const ewAlley = sides[1] || sides[3];
    for (let li = 0; li < 2; li++) {
      const wy = y0 + 4.35 + li * 0.45 + R(11 + li) * 0.25;
      const shift = li === 0 ? -2.4 : 2.6;
      if (ewAlley) {
        washingAcross(world, [pos.x + shift, wy, pos.z - 3.35], [pos.x + shift + 0.6, wy + 0.1, pos.z + 3.35], { seed: room.vnum * 7 + 1 + li * 13, hooks: true });
      } else {
        washingAcross(world, [pos.x - 3.35, wy, pos.z + shift], [pos.x + 3.35, wy + 0.1, pos.z + shift + 0.6], { seed: room.vnum * 7 + 2 + li * 13, hooks: true });
      }
      placed++;
    }
  }

  if (placed > 0) {
    flushToBatcher(world, batcher, chunk);
  }
  world.clearRecords();
}


// =========================================================================
// 8. ENCLOSED CORRIDORS SEEN FROM OUTSIDE (storybook towns)
// =========================================================================

/**
 * The outside of an enclosed corridor cell between two indoor rooms, which
 * diku3d draws as a 13 m box of the rooms' inner plaster with a flat slab on
 * top. `closed` are the cell's walled sides; the skin stands 0.02 m inside
 * the cell's edge, in front of the plaster box (build.js pulls that 0.06 m
 * in), so it needs no collider of its own. A `keep`'s corridor is a curtain
 * wall of the Golden Citadel: gold ashlar, arrow slits and battlements. Any
 * other is a timber-framed link block under a low claytile roof, gabled along
 * a straight run and hipped where the corridor turns. `open` are its ways
 * through; `roofed` is false where a room or corridor stands on top.
 */
export function sbCorridorSkin({ batcher, chunk, pos, y, closed, open, ext = [0, 0, 0, 0], keep, roofed, seed, CELL, CEIL, SLAB, drop = 0 }) {
  const world = sbAt(y);
  world.geo.lean = true;
  const { geo } = world;
  const hc = CELL / 2;
  const D = hc - 0.02;
  const H = CEIL + SLAB;
  const R = (k) => ((Math.sin(seed * 9301 + k * 49297) * 233280) % 1 + 1) % 1;
  const infill = INFILL[Math.floor(R(1) * INFILL.length)];
  const timberTint = TIMBERS[Math.floor(R(2) * TIMBERS.length)];
  // The way a direction [x, z] points, as a DIR_STEP index.
  const dirOf = (x, z) => [0, 1, 2, 3].find((k) => DIR_STEP[k][0] === Math.round(x) && DIR_STEP[k][2] === Math.round(z));
  // Where a corridor opens into a room, the 0.8 m between the cell's edge and
  // the room's wall is a plaster stub: carried on over it, 0.03 m proud of it.
  const stubs = (d) => {
    const [nx, , nz] = DIR_STEP[d];
    const rx = nz; const rz = -nx;
    const out = [];
    for (const [sgn, k] of [[-1, dirOf(-rx, -rz)], [1, dirOf(rx, rz)]]) {
      const e = ext[k] || 0;
      if (e <= 0) continue;
      const a0 = sgn < 0 ? -hc - e : hc;
      out.push({
        origin: [pos.x + nx * (hc + 0.03) + rx * a0, y, pos.z + nz * (hc + 0.03) + rz * a0],
        right: [rx, 0, rz], normal: [nx, 0, nz], w: e,
      });
    }
    return out;
  };
  for (const d of closed) {
    for (const sf of stubs(d)) {
      wallRect(world, { ...sf, origin: [sf.origin[0], y - drop, sf.origin[2]] }, 0, 0, sf.w, H + drop, keep ? { mat: 'ashlar', tint: GOLD_STONE, ground: true } : { mat: 'stucco', tint: infill, ground: true });
      if (keep && roofed) {
        geo.push(frameMatrix([sf.origin[0], y + H, sf.origin[2]], sf.right, Y, sf.normal));
        geo.box(sf.w / 2, -0.1, 0.06, sf.w, 0.2, 0.22, { mat: 'freestone', color: GOLD_DARK });
        geo.box(sf.w / 2, 0.95 / 2, 0.08 - 0.21, sf.w, 0.95, 0.42, { mat: 'ashlar', color: GOLD_STONE });
        geo.pop();
      }
    }
  }
  for (const d of closed) {
    const [nx, , nz] = DIR_STEP[d];
    const rx = nz; const rz = -nx;
    const f = {
      origin: [pos.x + nx * D - rx * D, y, pos.z + nz * D - rz * D],
      right: [rx, 0, rz], normal: [nx, 0, nz], w: D * 2,
    };
    if (drop > 0) {
      // Down from the corridor's floor to what stands under it.
      wallRect(world, { ...f, origin: [f.origin[0], y - drop, f.origin[2]] }, 0, 0, f.w, drop + 0.02,
        keep ? { mat: 'ashlar', tint: GOLD_STONE, ground: true } : { mat: 'stucco', tint: infill, ground: true });
      if (keep) {
        geo.push(frameMatrix([f.origin[0], y, f.origin[2]], f.right, Y, f.normal));
        geo.box(f.w / 2, 0, 0.04, f.w, 0.18, 0.08, { mat: 'freestone', color: GOLD_DARK });
        geo.pop();
      }
    }
    if (keep) {
      wallRect(world, f, 0, 0, f.w, H, { mat: 'ashlar', tint: GOLD_STONE, ground: true });
      geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
      // Battered plinth and a string course.
      geo.box(f.w / 2, 0.3, 0.05, f.w, 0.6, 0.1, { mat: 'freestone', color: GOLD_DARK, skip: ['-y'], chamfer: 0.03 });
      geo.box(f.w / 2, H * 0.62, 0.03, f.w, 0.16, 0.06, { mat: 'freestone', color: GOLD_DARK });
      geo.pop();
      for (const u of [0.25, 0.75]) {
        const sx = f.origin[0] + rx * f.w * u + nx * 0.01;
        const sz = f.origin[2] + rz * f.w * u + nz * 0.01;
        slit(world, [sx, y + H * 0.38, sz], Math.atan2(nx, nz) - Math.PI / 2, 0.16, 0.95);
      }
    } else {
      // Dressed stone ground course, timber-framed plaster over it.
      const base = 1.0;
      wallRect(world, f, 0, 0, f.w, base, { mat: 'ashlar', tint: 0xf4ead8, ground: true });
      wallRect(world, f, 0, base, f.w, H - base, { mat: 'stucco', tint: infill, eaves: roofed });
      geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
      geo.box(f.w / 2, base, 0.04, f.w, 0.1, 0.1, { mat: 'freestone', color: 0xe6dccb });
      geo.pop();
      const pf = proud({ ...f, origin: [f.origin[0], y + base, f.origin[2]] }, true);
      timberBays(world, pf, { w: f.w, h: H - base, cells: CORRIDOR_CELLS[Math.floor(R(3 + d) * CORRIDOR_CELLS.length)], rail: 1.6, under: 'studs', tint: timberTint, sill: true, plate: true });
    }
  }
  if (!roofed) { flushToBatcher(world, batcher, chunk); world.clearRecords(); return; }
  if (keep) {
    // Parapet and merlons along the closed sides only: the open ends run into the towers.
    for (const d of closed) {
      const [nx, , nz] = DIR_STEP[d];
      const rx = nz; const rz = -nx;
      geo.push(frameMatrix([pos.x + nx * D - rx * D, y + H, pos.z + nz * D - rz * D], [rx, 0, rz], Y, [nx, 0, nz]));
      const L = D * 2; const T = 0.42; const PH = 0.95;
      geo.box(L / 2, -0.1, 0.06, L, 0.2, 0.22, { mat: 'freestone', color: GOLD_DARK });
      geo.box(L / 2, PH / 2, 0.08 - T / 2, L, PH, T, { mat: 'ashlar', color: GOLD_STONE });
      const nm = Math.round(L / 1.55); const step = L / nm;
      for (let i = 0; i < nm; i++) {
        const u = (i + 0.5) * step;
        geo.box(u, PH + 0.4, 0.08 - T / 2, step * 0.58, 0.8, T, { mat: 'ashlar', color: GOLD_STONE });
        geo.box(u, PH + 0.84, 0.08 - T / 2, step * 0.58 + 0.08, 0.08, T + 0.08, { mat: 'freestone', color: GOLD_DARK });
      }
      geo.pop();
    }
    geo.box(pos.x, y + H + 0.04, pos.z, CELL - 0.1, 0.08, CELL - 0.1, { mat: 'slate', color: 0xc4c7c9, skip: ['-y'] });
  } else {
    const [roofMat, roofTint] = ROOFS[Math.floor(R(9) * ROOFS.length)];
    const straight = open.length === 2 && (open[0] + 2) % 4 === open[1];
    if (straight) {
      // Ridge along the run, carried 0.8 m on into the rooms' cells to meet their walls.
      const alongX = open.includes(1);
      const L = CELL + 1.6;
      geo.pushTRS([pos.x, y, pos.z], [0, alongX ? 0 : Math.PI / 2, 0]);
      const pr = pitchedRoof(world, { x0: -L / 2, x1: L / 2, d: CELL - 0.04, H, pitch: 30, ov: 0.45, sag: 0.05, mat: roofMat, tint: roofTint });
      geo.pop();
      for (const s of [-1, 1]) {
        // Gable ends where the roof meets the rooms: plaster, in case a room's eaves are lower.
        const gx = alongX ? pos.x + s * L / 2 : pos.x;
        const gz = alongX ? pos.z : pos.z + s * L / 2;
        const n = alongX ? [s, 0, 0] : [0, 0, s];
        const r = [n[2], 0, -n[0]];
        const half = (CELL - 0.04) / 2;
        wallGable(world, { origin: [gx - r[0] * half, y + H, gz - r[2] * half], right: r, normal: n, w: half * 2 }, 0, 0, half * 2, pr.rise, { mat: 'stucco', tint: infill });
      }
    } else {
      const c = hc - 0.02;
      sbHipRoof(geo, [{ x: pos.x - c, z: pos.z - c }, { x: pos.x + c, z: pos.z - c }, { x: pos.x + c, z: pos.z + c }, { x: pos.x - c, z: pos.z + c }],
        y + H, CELL * 0.29, 0.45, roofMat, roofTint);
    }
  }
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}

/** Timber patterns for a 13 m corridor face (no windows: the corridor has none inside). */
const CORRIDOR_CELLS = [
  ['B<', 'S', 'X', 'S', 'S', 'X', 'S', 'B>'],
  ['B<', 'C', 'S', 'X', 'X', 'S', 'C', 'B>'],
  ['K<', 'S', 'S', 'X', 'X', 'S', 'S', 'K>'],
];


// =========================================================================
// 9. ARCHES UNDER THE STREETS CARRIED OVER OTHERS (build.js buildCrossings)
// =========================================================================

/**
 * A segmental stone arch on the face of a crossing's deck where a street
 * passes under it: the opening `w` either side of the middle, between the
 * stair walls, springing at `spring` above the street (`y`) and rising to the
 * deck's soffit (`soffit`). Voussoirs, a keystone, springer blocks, the
 * spandrels filled flush to the soffit 0.08 m proud of the deck's face, and
 * the arch's underside carried 0.4 m back under the deck. All of it above
 * `spring`, which build.js keeps over head height; no collider.
 * `origin` is the middle of the opening at street level on the deck's face,
 * `normal` out of it.
 */
export function sbUnderArch({ batcher, chunk, origin, normal, w, y, spring, soffit }) {
  const world = sbAt(y);
  world.geo.lean = true;
  const { geo } = world;
  const [nx, , nz] = normal;
  geo.push(frameMatrix(origin, [nz, 0, -nx], Y, normal));
  const crown = soffit - origin[1] - 0.04;
  const sp = spring - origin[1];
  const rise = Math.max(0.3, crown - sp);
  const R = (w * w + rise * rise) / (2 * rise);
  const yc = crown - R;
  const th = Math.asin(Math.min(1, w / R));
  const N = 10;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const a = Math.PI / 2 + th - (2 * th * i) / N;
    pts.push([Math.cos(a) * R, yc + Math.sin(a) * R]);
  }
  const zf = 0.08; const zb = -0.4;
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  const top = soffit - origin[1];
  for (let i = 0; i < N; i++) {
    const [u0, y0] = pts[i]; const [u1, y1] = pts[i + 1];
    // Spandrel, flush with the soffit.
    geo.quad([u0, y0, zf], [u1, y1, zf], [u1, top, zf], [u0, top, zf], { ...so, ao: 0.9 });
    // The underside of the arch, back under the deck.
    geo.quad([u0, y0, zf], [u0, y0, zb], [u1, y1, zb], [u1, y1, zf], { ...sd, ao: 0.55 });
  }
  archRing(geo, 0, yc, R - 0.01, zf + 0.05, { width: 0.42, depth: 0.12, segs: N, color: STONE_DARK, from: Math.PI / 2 - th, to: Math.PI / 2 + th });
  // Keystone, and springer blocks where the arch meets the stair walls.
  geo.box(0, crown - 0.12, zf + 0.09, 0.42, 0.5, 0.16, { ...sd, chamfer: 0.02 });
  for (const s of [-1, 1]) geo.box(s * (w - 0.22), sp - 0.12, zf - 0.02, 0.56, 0.26, 0.24, { ...sd, chamfer: 0.02 });
  geo.pop();
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
}


// =========================================================================
// 10. THE SHIRE'S WATERMILL: LEAT, BEARINGS AND SLUICE (after storybook mill.js)
// =========================================================================

/** The leat beside a watermill's wall, in metres out from the wall face: its two edges, and how deep. */
export const MILL_RACE = { z0: 0.95, z1: 2.75, len: 12.0, depth: 1.1, water: 0.45 };
/** The wheel (storybook mill.js): radius, breadth, and its hub out from the wall. */
export const MILL_WHEEL = { r: 2.2, wide: 1.0, out: 1.85 };

/**
 * The stonework round an undershot wheel on a mill's wall (storybook mill.js
 * `mill`): a stone-lined leat along the wall `MILL_RACE.len` long, its coping
 * a hand above the grass, a timber bearing block on the wall, a stone pier
 * across the leat for the axle's far end, and a sluice gate upstream in its
 * frame. `origin` is the foot of the wall face at the middle of the leat,
 * `normal` out of the wall. The wheel itself turns (actors.js `millwheel`).
 */
export function sbMillRace({ batcher, chunk, origin, normal, y }) {
  const world = sbAt(y);
  world.geo.lean = true;
  const { geo } = world;
  const [nx, , nz] = normal;
  geo.push(frameMatrix(origin, [nz, 0, -nx], Y, normal));
  const { z0, z1, len, depth, water } = MILL_RACE;
  const so = { mat: 'oldstone', color: STONE };
  const sd = { mat: 'oldstone', color: STONE_DARK };
  const hl = len / 2; const T = 0.3; const zc = (z0 + z1) / 2; const wd = z1 - z0;
  // Bed, then the four walls, their tops a little proud of the grass.
  geo.box(0, -depth - 0.1, zc, len + 2 * T, 0.2, wd + 2 * T, { ...sd, skip: ['-y'] });
  for (const zz of [z0 - T / 2, z1 + T / 2]) geo.box(0, (-depth + 0.12) / 2, zz, len + 2 * T, depth + 0.12, T, so);
  for (const xx of [-hl - T / 2, hl + T / 2]) geo.box(xx, (-depth + 0.12) / 2, zc, T, depth + 0.12, wd, so);
  // Coping along the long sides.
  for (const zz of [z0 - T / 2, z1 + T / 2]) geo.box(0, 0.15, zz, len + 2 * T + 0.1, 0.06, T + 0.1, { mat: 'flagstone', color: 0xd9cfbf, chamfer: 0.02 });
  // Bearing block on the wall and the pier across the leat for the axle.
  const hubY = -water + MILL_WHEEL.r - 0.36;
  geo.box(0, hubY - 0.02, 0.17, 0.6, 0.5, 0.34, { mat: 'timber', color: TINT.timberDark });
  const pz = z1 + 0.45;
  geo.box(0, (hubY - 0.2 - depth) / 2, pz, 1.0, hubY - 0.2 + depth, 0.62, { mat: 'fieldstone', color: 0xf0e8dc, ao: 0.75 });
  geo.box(0, hubY - 0.1, pz, 0.7, 0.26, 0.5, { mat: 'timber', color: TINT.timberDark });
  // The sluice upstream of the wheel: two posts, a beam, the gate board and its rod.
  const sx = -(MILL_WHEEL.r + 0.9);
  const post = { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: Z, segs: 1 };
  for (const zz of [z0 - 0.05, z1 + 0.05]) geo.beam([sx, -depth, zz], [sx, 1.9, zz], 0.18, 0.18, post);
  geo.beam([sx, 1.85, z0 - 0.2], [sx, 1.85, z1 + 0.2], 0.16, 0.18, { ...post, up: Y });
  geo.box(sx, -water + 0.15, zc, 0.05, 0.8, wd - 0.04, { mat: 'planks', color: 0x86725e });
  geo.tube([[sx, -water + 0.5, zc], [sx, 1.85, zc]], 0.025, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 6 });
  geo.pop();
  flushToBatcher(world, batcher, chunk);
  world.clearRecords();
  return { hubY: y + hubY, waterY: y - water };
}


// =========================================================================
// 11. BUNTING: PENNANTS ON A LINE, IN THE DYES OF THE TIME
// =========================================================================

/**
 * The dyes a town had (storybook props.js CLOTHS): madder red, woad blue,
 * weld yellow, and undyed linen between them -- so a line reads as cloth
 * and colour, not a fairground. Muted on purpose.
 */
const BUNTING = [0xa8483a, 0xe2d6bc, 0x486a8c, 0xe2d6bc, 0xc9a43c, 0xe2d6bc];

/**
 * A line of cloth pennants from `a` to `b` ([x, y, z] in the world), sagging
 * `sag` of its length at the middle: a hemp line with a triangle every
 * `every` metres, hanging from it, seen from either side. Replaces the
 * storybook festoon of coloured glass jars, which is a later century's.
 */
export function sbBunting(world, a, b, { every = 0.62, sag = 0.04, seed = 0 } = {}) {
  const { geo } = world;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(2, Math.round(len / every));
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * len * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  const line = [];
  for (let i = 0; i <= n; i++) line.push(at(i / n));
  geo.tube(line, 0.011, { mat: 'paint', color: 0x5a4a36, sides: 3, caps: false });
  const half = Math.min(0.17, (len / n) * 0.36);
  for (let i = 0; i < n; i++) {
    const t0 = (i + 0.5) / n - half / len; const t1 = (i + 0.5) / n + half / len;
    const p = at(t0); const q = at(t1); const m = at((i + 0.5) / n);
    const tip = [m[0], m[1] - 0.36 - 0.04 * ((i + seed) % 2), m[2]];
    const color = BUNTING[(i + seed) % BUNTING.length];
    geo.mesh([p, q, tip], [[0, 1, 2], [0, 2, 1]], { mat: 'cloth', color, smooth: 0, wobble: 0 });
  }
  return n;
}
