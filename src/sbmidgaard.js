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
import { pavingFigure } from './sb/oldsteps.js';
import {
  handcart, noticeBoard, tavernTable, washingAcross, pennant,
  barrelAt, crateAt, sackAt, smallLantern, GLASS,
} from './sb/props.js';
import { bench, pump } from './sb/furniture.js';
import { DIR_STEP } from './are.js';

const Y = [0, 1, 0];
const X = [1, 0, 0];
const Z = [0, 0, 1];

const INFILL = [TINT.cream, TINT.butter, TINT.rose, TINT.sage, TINT.sky, TINT.white, 0xf3dcae, 0xeccfb8];
const TIMBERS = [TINT.timber, 0xcdb8a2, 0xc8a48c, 0xd8d0c6];
const DOORS = [0x8a6244, 0x7a9a72, 0x7393ad, 0x94584a, 0xb08a5c];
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
    geo.lathe([[0.12, t0 - 0.9], [0.35, t0 - 0.55], [tr * 0.88, t0 - 0.12], [tr, t0 + 0.02]], { mat: 'planks', color: TINT.timberDark, segs: 8, crease: 50, ao: 0.7 });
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

  // Subtle warm outdoor glow from the corner house after dark.
  if (lights && world.glows.length) {
    const m = at(I - 1.3, I - 1.3);
    lights.push({ x: m.x, y: y0 + 2.7, z: m.z, color: 0xffa65a, intensity: 2.0, radius: 7.0, flicker: false, outdoor: true });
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

  const isShop = /\b(shop|bakery|store|armoury|jeweller|leather|weapon|pet)\b/i.test(room.name);
  const isInn = /\b(inn|boar|reception|bar)\b/i.test(room.name);
  const isGuild = /\b(guild|swordsmen|thieves|cleric|mage|tournament|yard|sanctum)\b/i.test(room.name);
  const isCivic = /\b(mayor|waiting|cityguard|captain|jail)\b/i.test(room.name);
  const isJail = /\bjail\b/i.test(room.name);

  // Dimensions: inner skin ends at INNER = 5.3; outer wall face is SHELL = 5.7 (span W = 11.4).
  const INNER = ROOM / 2 + WALL_IN; // 5.3
  const W = SHELL * 2;              // 11.4
  const T = SHELL - INNER;          // 0.4
  const hw = W / 2;                 // 5.7

  // Ground floor clears DOOR_H (3.1 m) and buildShopSign (mounts below y = 3.6 m).
  const gH = hasBelow ? 3.2 : 3.85;
  const uH = roomsAbove ? (LEVEL_H - gH) : (isGuild || isCivic || isInn ? 3.05 : 2.75);
  const totalH = gH + uH;

  // Palette & material character by building role.
  const tint = isCivic ? TINT.cream : isInn ? 0xf3dcae : INFILL[Math.floor(R(1) * INFILL.length)];
  const timberTint = isInn ? 0xc8a48c : TIMBERS[Math.floor(R(2) * TIMBERS.length)];
  const shutterTint = SHUTTERS[Math.floor(R(3) * SHUTTERS.length)];
  const [roofMat, roofTint] = isCivic || isJail
    ? ['slate', 0xffffff]
    : isGuild ? ['slate', 0xe6edf4] : ROOFS[Math.floor(R(4) * ROOFS.length)];
  const groundMat = isJail ? 'fieldstone'
    : isCivic ? 'oldstone'
      : isGuild ? (R(5) < 0.6 ? 'ashlar' : 'brick')
        : isShop ? (R(5) < 0.5 ? 'brick' : R(5) < 0.85 ? 'ashlar' : 'stucco')
          : (R(5) < 0.55 ? 'ashlar' : 'brick');
  const groundTint = groundMat === 'stucco' ? tint
    : groundMat === 'oldstone' ? STONE : groundMat === 'ashlar' ? 0xf4ead8 : 0xffffff;
  const masonryUpper = isJail || (isCivic && R(6) < 0.65);
  const upperMat = masonryUpper ? (isJail ? 'ashlar' : 'oldstone') : (R(7) < 0.14 ? 'brick' : 'stucco');
  const upperTint = upperMat === 'oldstone' ? STONE : upperMat === 'ashlar' ? 0xf4ead8 : upperMat === 'brick' ? 0xffffff : tint;
  const timbered = !masonryUpper;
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
      }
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
            w: 1.35, h: 1.45, cols: 3, rows: 3, shutters: isJail ? null : shutterTint, phase: phase(),
          });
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
            w: isJail ? 0.85 : 1.25, h: isJail ? 1.0 : 1.45, cols: 2, rows: 3,
            shutters: !isJail && i !== 1 ? shutterTint : null, phase: phase(),
          });
        }
      }
    }
  }

  // --- Upper storey (y0 + gH .. y0 + totalH): jettied on free street faces! ---
  // Keep rooms with another room directly above (#3006 under #3008) plumb so
  // both storeys align seamlessly without a protruding ledge at LEVEL_H.
  const J = (masonryUpper || roomsAbove) ? 0 : (hasBelow ? 0.28 : 0.34);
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
  const boxes = !isJail && R(14) < 0.7;
  const shutters = !isJail && R(15) < 0.55;
  const bandStorey = (isInn || isGuild) && R(16) < 0.45;
  const underFill = R(17) < 0.5 ? 'saltire' : 'studs';
  for (const uf of upperFaces) {
    // Extend walls slightly down/up to meet eaves cleanly.
    wallRect(world, uf, 0, 0, uf.w, uH + (roomsAbove ? 0 : 0.12), { mat: upperMat, tint: upperTint, eaves: !roomsAbove });
    if (enclosed[uf.d] && y0 + gH < y0 + CEIL + 0.5) continue;
    const nb = 8;
    const baseCells = bandStorey ? ['B<', 'W', 'W', 'W', 'W', 'W', 'W', 'B>'] : CELL_PATTERNS[8][Math.floor(R(20 + uf.d) * 2)];
    if (timbered) {
      timberBays(world, uf, { w: uf.w, h: uH, cells: baseCells, rail: 0.78, under: underFill, tint: timberTint, sill: J === 0, plate: true });
    }
    const spans = bayEdges(uf.w, nb);
    const fw = proud(uf, timbered);
    const wh = Math.min(1.32, uH - 1.15);
    baseCells.forEach((c, i) => {
      if (c !== 'W') return;
      const [a, b] = spans[i]; const xc = (a + b) / 2; const ww = Math.min(1.12, b - a - 0.22);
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
  if (!roomsAbove) {
    const ridgeAlongX = (mainDir === 0 || mainDir === 2) ? R(30) < 0.65 : R(30) >= 0.65;
    const pitch = isGuild || isCivic ? 52 : 48 + R(31) * 6;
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
      if (enclosed[dirIdx]) continue;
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
    const chOff = (R(35) > 0.5 ? 1 : -1) * (L * 0.28);
    const chX = uCx + (ridgeAlongX ? chOff : 0.9);
    const chZ = uCz + (ridgeAlongX ? 0.9 : chOff);
    chimney(world, { x: chX, z: chZ, y0: y0 + totalH + pr.rise * 0.4, top: y0 + totalH + pr.rise + 1.05, w: 1.15, d: 0.85, mat: R(36) < 0.7 ? 'brick' : 'pebble' });
    if ((isInn || /bakery/i.test(room.name) || R(37) < 0.22) && world.emitters.length) {
      const e = world.emitters[world.emitters.length - 1];
      decor.push({ kind: 'smoke', x: e.pos[0], y: e.pos[1], z: e.pos[2], thin: true });
    }

    // Grand octagonal copper-spired bell turret on Mayor's Office, Cityguard HQ, and Guild entrances!
    const wantsTurret = /mayor|cityguard|entrance.*guild|entrance hall.*guild/i.test(room.name);
    if (wantsTurret) {
      bellTurret(world, uCx, y0 + totalH + pr.rise - 0.35, uCz, { r: 0.88, timberTint });
    }
  }

  // Warm outdoor spill light on the entrance face after dark.
  if (lights && freeDir[mainDir]) {
    const [nx, , nz] = DIR_STEP[mainDir];
    lights.push({ x: pos.x + nx * (SHELL + 1.8), y: y0 + 2.8, z: pos.z + nz * (SHELL + 1.8), color: 0xffa65a, intensity: 2.5, radius: 8.5, flicker: false, outdoor: true });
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

  // Pennant on the gatehouse's ridge lantern crown + warm beacon light!
  if (res?.lamp?.tip) {
    pennant(world, [res.lamp.tip[0], res.lamp.tip[1] - 0.12, res.lamp.tip[2]], { len: 2.3, w: 0.5, color: 0xa8483a, seed: Math.round(Math.abs(cx + cz)), staff: 0.12 });
  }
  if (lights) {
    lights.push({ x: gx - dx * 0.8, y: y0 + 3.8, z: gz - dz * 0.8, color: 0xffb866, intensity: 14, radius: 14, flicker: true, outdoor: true });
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
    pavingFigure(world, { x: pos.x, z: pos.z, y: y0 + 0.024, r, turn: 0 });
    // Thin chamfered outer kerb ring tying the medallion down to the cobbles.
    geo.lathe([[r + 0.14, 0], [r + 0.14, 0.026], [r - 0.06, 0.028]], { at: [pos.x, y0, pos.z], mat: 'oldstone', color: STONE_DARK, segs: 32, crease: 45 });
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
