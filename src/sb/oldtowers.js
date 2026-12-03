import * as THREE from 'three';
import { pbr, withAux } from './shim.js';
import { SWEPT, TINT, ensureMaterials, doorOn } from './arch.js';
import { STONE, STONE_DARK, VERDIGRIS, GILT, footAO, slit, archLight, oldTone, runoff, ball } from './oldkit.js';

// The lantern towers: the city's signature, and of the old work. One family: a heavy shaft of four
// or eight sides on a broad battered foot, tapering little; near its top one gallery on a deep
// table of corbels; on that a great lamp behind glass, as wide as the shaft nearly, which is what
// the tower is for; over it a low cap of green copper with wide eaves and a gilded finial. They
// differ in their sides, their caps and what they carry: the market's has a clock, the great one
// on the crown stands square between four buttresses and is broached to eight sides half-way up.

/**
 * What makes each tower its own. sides: 4 | 8, of its shaft and gallery; cap: 'hat' (a hollow
 * sweep to wide eaves) | 'bell' (rounded shoulders) | 'tent' (straight); finial: 'ball' | 'vane' | 'sun';
 * bands: string courses at these shares of the height; clock: a dial at that share of the height;
 * broach: the square shaft becomes eight-sided at that share of the height, between pinnacles
 * that stand on corner buttresses; lights: tall round-headed lights in its upper stage.
 */
export const TOWER_STYLES = {
  wayfarer: { sides: 4, cap: 'hat', finial: 'ball', bands: [0.5] },
  bridge: { sides: 8, cap: 'tent', finial: 'vane', bands: [0.42, 0.76] },
  gate: { sides: 8, cap: 'tent', finial: 'vane' },
  market: { sides: 4, cap: 'bell', finial: 'sun', bands: [0.24, 0.52, 0.86], clock: 0.7 },
  steps: { sides: 8, cap: 'hat', finial: 'ball', bands: [0.45, 0.8] },
  lookout: { sides: 4, cap: 'tent', finial: 'vane', bands: [0.38, 0.74] },
  great: { sides: 4, cap: 'hat', finial: 'sun', bands: [0.2, 0.41], broach: 0.6, lights: true },
  hall: { sides: 8, cap: 'bell', finial: 'sun' },
};

// The radius to hand geo.lathe() for a shaft of n sides whose flats lie 1 from its axis.
const across = (n) => 1 / Math.cos(Math.PI / n);

// The outline of a cap from its eaves (radius R at height 0) to its point: low, never more than its own radius high.
function capProfile(kind, R) {
  if (kind === 'bell') { const c = R * 0.66; return [[R, -0.12], [R * 1.01, 0.03], [R * 0.93, c * 0.3], [R * 0.76, c * 0.62], [R * 0.48, c * 0.85], [R * 0.2, c * 0.97], [0.05, c]]; }
  if (kind === 'tent') { const c = R * 0.86; return [[R, -0.12], [R * 1.01, 0.03], [R * 0.64, c * 0.38], [R * 0.3, c * 0.72], [0.05, c]]; }
  const c = R * 0.78;
  return [[R, -0.12], [R * 1.01, 0.03], [R * 0.76, c * 0.17], [R * 0.5, c * 0.4], [R * 0.28, c * 0.66], [R * 0.13, c * 0.88], [0.05, c]];
}

// What stands on the point of a cap: a gilded ball on a spike, with a pennant or a sun over it.
// Returns the height of the spike's tip.
function finial(world, kind, y, r) {
  const { geo } = world;
  const gilt = { mat: 'paint', color: GILT }, k = 0.6 + r * 0.4;
  geo.tube([[0, y - 0.1, 0], [0, y + 1.0 * k, 0]], 0.018 + r * 0.012, { ...SWEPT, ...gilt, sides: 5 });
  ball(geo, [0, y + 0.3 * k, 0], 0.08 + r * 0.06, gilt);
  if (kind === 'vane') {
    // A pennant of beaten copper, stiff in the wind.
    const y0 = y + 0.62 * k, l = 0.5 * k;
    geo.mesh([[0.02, y0, 0], [l, y0 + 0.07 * k, 0.03], [l * 0.72, y0 + 0.16 * k, 0.02], [l, y0 + 0.25 * k, 0.03], [0.02, y0 + 0.32 * k, 0]], [[0, 1, 2], [0, 2, 4], [2, 3, 4], [2, 1, 0], [4, 2, 0], [4, 3, 2]], { ...gilt, smooth: 0 });
  } else if (kind === 'sun') {
    // A sun: a disc with rays, set across the wind.
    const y0 = y + 0.82 * k, rs = 0.13 * k;
    geo.blob([0, y0, 0], rs, { ...gilt, detail: 1, lump: 0, scale: [1, 1, 0.35], wobble: 0 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r0 = rs * 1.15, r1 = rs * (i % 2 ? 1.9 : 2.5);
      geo.beam([c * r0, y0 + s * r0, 0], [c * r1, y0 + s * r1, 0], 0.03 * k, 0.014, { ...SWEPT, ...gilt, up: [0, 0, 1], segs: 1, chamfer: 0, taper: 0.2 });
    }
  }
  return y + 1.0 * k;
}

/**
 * The head of a lantern tower: a gallery on a table of corbels with its parapet, a great lamp
 * behind eight panes of glass between slender stone posts, a low cap of green copper with wide
 * eaves and a gilded finial. Drawn in the current transform with the gallery floor at y = 0 and
 * the shaft under it; a shaft of four or eight sides has a corner on +x. Registers the lamp; its
 * glass is a mesh of its own, so it can be lit by itself.
 *
 * @param {object} o
 * @param {string} o.id the lamp's name
 * @param {number} o.r how far the shaft's flats under it lie from its axis (its radius, if round)
 * @param {boolean} [o.story] one of the lamps the lamplighter lights
 * @param {number[]} [o.reach] where the walker stands to light it (world [x, 0, z]; default under it)
 * @param {number} [o.sides] of the gallery: 4, 8, or more for a round one (default: by the id, else 8)
 * @param {string} [o.cap] @param {string} [o.finial] see TOWER_STYLES (default: by the id)
 * @returns the lamp record; its `tip` is the top of the finial's spike in the world, where a pennant may fly
 */
export function lanternCrown(world, { id, r, story = false, reach = null, cap = null, finial: fin = null, sides = null }) {
  const { geo } = world;
  const style = TOWER_STYLES[id.replace(/^lantern:/, '')] || {};
  const n = sides || style.sides || 8, q = across(n);
  const G = r * 1.36 + 0.22, rl = r * 0.84, lh = 1.4 + r * 1.45, sill = 0.42 + r * 0.05;
  const so = { mat: 'oldstone', color: STONE }, sd = { mat: 'oldstone', color: STONE_DARK };
  // The table of corbels: three courses, each standing out over the one below, and blocks under the last.
  const step = (G - r) / 3;
  geo.lathe([[r, -1.2], [r + step * 0.9, -0.98], [r + step * 0.9, -0.76], [r + step * 1.9, -0.56], [r + step * 1.9, -0.36], [G + 0.04, -0.17], [G + 0.04, 0], [0.02, 0]].map(([rr, yy]) => [rr * q, yy]), { ...sd, segs: n, crease: 40 });
  const side = 2 * G * Math.tan(Math.PI / n), nb = n > 8 ? 0 : Math.max(2, Math.round(side / 0.7));
  for (let k = 0; k < n && nb; k++) {
    // Along the flat that looks at the angle a.
    const a = ((k + 0.5) / n) * Math.PI * 2;
    geo.pushTRS([0, 0, 0], [0, a, 0]);
    for (let i = 0; i < nb; i++) geo.box(r + step * 2.35, -0.36, ((i + 0.5) / nb - 0.5) * (side - 0.5), step * 1.1, 0.34, 0.26, so);
    geo.pop();
  }
  // The parapet: breast-high, of stone, under a coping; a post with a ball on it at every corner of a square one.
  geo.lathe([[G, 0], [G, 0.9], [G + 0.05, 0.92], [G + 0.05, 1.0], [G - 0.15, 1.07], [G - 0.34, 1.0], [G - 0.34, 0.92], [G - 0.29, 0.9], [G - 0.29, 0.03]].map(([rr, yy]) => [rr * q, yy]), { ...so, segs: n, crease: 40 });
  if (n === 4) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2, c = (G - 0.12) * q;
      geo.at([Math.cos(a) * c, 0, -Math.sin(a) * c], [0, Math.PI / 4, 0], () => {
        geo.box(0, 0.68, 0, 0.42, 1.36, 0.42, { ...so, skip: ['-y'] });
        geo.box(0, 1.4, 0, 0.52, 0.09, 0.52, sd);
      });
      ball(geo, [Math.cos(a) * c, 1.6, -Math.sin(a) * c], 0.17, { color: STONE_DARK });
    }
  }
  // The lantern: eight panes, a flat of it to every flat of a square shaft. A sill, a post at every
  // corner, two bars across every pane, a head.
  const turn = n === 4 ? Math.PI / 8 : 0, pr = 0.07 + r * 0.035, big = r >= 2;
  geo.pushTRS([0, 0, 0], [0, turn, 0]);
  const o8 = across(8);
  geo.lathe([[rl + 0.1, 0], [rl + 0.1, sill - 0.08], [rl - 0.02, sill]].map(([rr, yy]) => [rr * o8, yy]), { ...sd, segs: 8, crease: 30 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, c = (rl - pr * 0.5) * o8;
    geo.at([Math.cos(a) * c, sill - 0.05, -Math.sin(a) * c], [0, a, 0], () => geo.box(0, (lh - sill + 0.05) / 2, 0, pr * 2, lh - sill + 0.05, pr * 2, { ...so, skip: ['-y', '+y'] }));
    if (big) {
      // A great lantern's panes are too wide for one sheet: an iron bar up the middle of each.
      const am = ((i + 0.5) / 8) * Math.PI * 2, cm = rl - 0.02;
      geo.tube([[Math.cos(am) * cm, sill, -Math.sin(am) * cm], [Math.cos(am) * cm, lh, -Math.sin(am) * cm]], 0.035, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 4, caps: false });
    }
  }
  for (const u of [0.46, 0.76]) {
    const yy = sill + (lh - sill) * u;
    geo.lathe([[rl - 0.03, yy - 0.035], [rl + 0.012, yy], [rl - 0.03, yy + 0.035]].map(([rr, y2]) => [rr * o8, y2]), { mat: 'iron', color: TINT.iron, segs: 8, crease: 30 });
  }
  geo.lathe([[rl - 0.08, lh - 0.04], [rl + 0.1, lh - 0.04], [rl + 0.18, lh + 0.24], [rl - 0.06, lh + 0.3]].map(([rr, yy]) => [rr * o8, yy]), { ...so, segs: 8, crease: 40 });
  // The cap: copper gone green, low, its eaves out over most of the gallery; a gilded finial.
  const c0 = lh + 0.26, Re = Math.max(G * 0.92, rl + 0.5 + r * 0.3), kind = cap || style.cap || 'hat';
  geo.lathe([[rl - 0.05, c0 + 0.02], [Re * o8, c0 - 0.1]], { mat: 'planks', color: TINT.timberDark, segs: 8, ao: 0.5 });
  const prof = capProfile(kind, Re * o8).map(([pr0, py]) => [pr0, c0 + py]);
  geo.lathe(prof, { mat: 'copper', color: VERDIGRIS, segs: 8, crease: 30, wobble: 0.015 });
  if (big) {
    // Standing seams down its eight hips.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      geo.tube(prof.slice(1).map(([rr, yy]) => [Math.cos(a) * (rr + 0.02), yy + 0.03, -Math.sin(a) * (rr + 0.02)]), 0.06, { ...SWEPT, mat: 'copper', color: 0x6fa893, sides: 4, caps: false });
    }
  }
  const top = prof[prof.length - 1][1];
  geo.lathe([[0.1 + r * 0.06, top - 0.12], [0.16 + r * 0.09, top + 0.02], [0.05, top + 0.2 + r * 0.08]], { mat: 'copper', color: VERDIGRIS, segs: 8, crease: 50 });
  const tipY = finial(world, fin || style.finial || 'ball', top + 0.16 + r * 0.08, r);
  const tip = geo.toWorld([0, tipY, 0]);

  // The lamp itself: eight panes round a flame taller than a man.
  const c = geo.toWorld([0, (sill + lh) / 2, 0]);
  const mat = pbr({
    color: 0x3a3226, roughness: 0.22, macro: 0, vertexColors: false, aoGbuffer: 0,
    emissive: new THREE.Color(30, 15.5, 5), emissiveIntensity: 0,
  });
  // Three's cylinder has a corner where the lathe has one: on +x, turned as this frame is.
  const glass = new THREE.CylinderGeometry((rl - 0.05) * o8, (rl - 0.05) * o8, lh - sill, 8, 1, true, Math.PI / 2).toNonIndexed();
  glass.computeVertexNormals();
  const flame = new THREE.Mesh(withAux(glass), mat);
  flame.position.set(c[0], c[1], c[2]);
  flame.rotation.y = Math.atan2(geo.matrix.elements[8], geo.matrix.elements[0]);
  world.add(flame);
  geo.pop();
  const k = Math.min(3, 0.8 + r * 0.55);
  const lamp = world.lamp({ id, pos: c, radius: 10 + r * 6.5, color: [30 * k, 16 * k, 6 * k], story, flame, reach: reach || [c[0], 0, c[2]] });
  lamp.tip = tip;
  return lamp;
}

/**
 * A lantern tower: a heavy shaft of the old stone on a broad battered foot, with one corbelled
 * gallery and the lantern on it.
 *
 * @param {object} o
 * @param {string} o.id @param {number} o.x @param {number} o.z world position of its axis
 * @param {number} [o.y] height of the ground it stands on (default: the ground there)
 * @param {number} o.h height of the gallery above that @param {number} o.r half the breadth of the shaft at its foot
 * @param {number[]} [o.face] world [x, z] direction its door looks to
 * @param {object} [o.style] see TOWER_STYLES (default: by the id)
 * @returns {{ lamp: object, top: number }} `top`: world height of the gallery
 */
export function lanternTower(world, { id, x, z, y = null, h, r, story = false, reach = null, face = [-0.906, 0.423], style = null }) {
  const { geo } = world;
  ensureMaterials(world);
  const st = style || TOWER_STYLES[id.replace(/^lantern:/, '')] || {};
  const n = st.sides || 4, q = across(n);
  const y0 = y ?? world.heightAt(x, z);
  const so = { mat: 'oldstone', color: STONE }, sd = { mat: 'oldstone', color: STONE_DARK };
  const da = Math.atan2(-face[1], face[0]);
  // In the tower's own frame the door looks along +x; the shaft is turned so that a flat does too.
  geo.pushTRS([x, y0, z], [0, da, 0]);
  const hTop = h - 1.2;                                   // where the gallery's corbels begin
  const first = st.broach ? h * st.broach : hTop;         // the top of the shaft's lower stage
  const yb = 2.3 + r * 0.22;                              // the top of the battered foot
  // How far the flats lie from the axis at a height: the foot, then a shaft that tapers a little.
  const foot = (yy) => r * (1.22 - 0.19 * Math.min(1, Math.max(0, (yy - 0.3) / (yb - 0.3))));
  const taper = (yy) => r * (0.985 - 0.045 * Math.min(1, Math.max(0, (yy - yb) / (hTop - yb))));
  const tone = oldTone({ base: y0, top: hTop, water: null, seed: (x * 0.37 + z * 0.61) % 17 });
  const stained = (rad) => (p) => tone(Math.atan2(-p[2], p[0]) * rad, p[1]);
  const ao = footAO(y0 - 0.2, 2.6);

  geo.pushTRS([0, 0, 0], [0, Math.PI / n, 0]);
  // The foot: a step one can sit on (two, under a great tower), the batter, a moulding where the shaft begins.
  const steps = r > 3 ? [[r * 1.5, -1.6], [r * 1.5, 0.13], [r * 1.36, 0.15]] : [[r * 1.36, -1.6]];
  geo.lathe([...steps, [r * 1.36, 0.26], [r * 1.25, 0.28], [foot(0.3), 0.3], [foot((0.3 + yb) / 2), (0.3 + yb) / 2], [foot(yb), yb], [r * 1.06, yb + 0.07], [r * 1.06, yb + 0.2], [taper(yb), yb + 0.3]].map(([rr, yy]) => [rr * q, yy]), {
    ...sd, segs: n, crease: 40, ao, colors: stained(r * 1.2),
  });
  if (n === 4) {
    // The corners of a square foot stand out beyond what keeps the walker from the tower: he steps up on them.
    const cs = Math.cos(da), sn = Math.sin(da);
    world.floor((wx, wz) => {
      const dx = wx - x, dz = wz - z, m = Math.max(Math.abs(dx * cs - dz * sn), Math.abs(dx * sn + dz * cs));
      return m <= r * 1.36 ? y0 + 0.27 : r > 3 && m <= r * 1.5 ? y0 + 0.14 : null;
    });
  }
  // The lower stage, as high as the gallery unless the tower is broached.
  const rows = (from, to) => { const k = Math.max(2, Math.round((to - from) / 5)); return Array.from({ length: k + 1 }, (_, i) => from + ((to - from) * i) / k); };
  geo.lathe([...rows(yb + 0.3, first - (st.broach ? 0 : 2.4)), ...(st.broach ? [] : [first - 0.9, first])].map((yy) => [taper(yy) * q, yy]), { ...so, segs: n, crease: 40, ao, colors: stained(r) });
  let rt = taper(hTop), topSides = n;
  if (st.broach) {
    // Square below, eight-sided above: the corners are cut back in four sloping faces, and beside
    // each a pinnacle stands on the buttress that clasps the corner below.
    const a0 = taper(first), hb = r * 0.85, o8 = across(8), a1 = a0 * 0.9, P = [], F = [];
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; P.push([Math.cos(a) * a0 * q, first, -Math.sin(a) * a0 * q]); }
    for (let j = 0; j < 8; j++) { const a = ((j - 0.5) / 8) * Math.PI * 2; P.push([Math.cos(a) * a1 * o8, first + hb, -Math.sin(a) * a1 * o8]); }
    for (let k = 0; k < 4; k++) {
      // The corner on the angle k, its sloping face, and the flat between it and the next corner.
      F.push([k, 4 + ((2 * k + 1) % 8), 4 + ((2 * k) % 8)]);
      F.push([k, (k + 1) % 4, 4 + ((2 * k + 2) % 8), 4 + ((2 * k + 1) % 8)]);
    }
    geo.mesh(P, F, { ...so, smooth: 0, colors: (p) => tone(Math.atan2(-p[2], p[0]) * r, p[1]) });
    geo.lathe([[a1 * 1.05, first + hb - 0.1], [a1 * 1.05, first + hb + 0.14], [a1, first + hb + 0.22]].map(([rr, yy]) => [rr * o8, yy]), { ...sd, segs: 8, crease: 40 });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2, c = (a0 - r * 0.02) * q, b0 = r * 0.25, hA = first * 0.4, hB = first * 0.76, hC = first + hb * 1.35;
      geo.lathe([[b0 * 1.25, -1.4], [b0 * 1.25, 0.5], [b0, 1.6], [b0, hA], [b0 * 0.82, hA + r * 0.2], [b0 * 0.82, hB], [b0 * 0.62, hB + r * 0.2], [b0 * 0.62, hC], [b0 * 0.74, hC + 0.08], [b0 * 0.74, hC + 0.3], [0.03, hC + r * 0.62]].map(([rr, yy]) => [rr * q, yy]), {
        ...so, at: [Math.cos(a) * c, 0, -Math.sin(a) * c], segs: 4, crease: 40, ao, colors: (p) => tone(Math.atan2(-p[2], p[0]) * r, p[1]),
      });
    }
    // The upper stage: eight sides, turned so that four of them carry on the four below.
    geo.pop();
    geo.pushTRS([0, 0, 0], [0, Math.PI / 8, 0]);
    const up = (yy) => a1 - (a1 - a0 * 0.84) * Math.min(1, Math.max(0, (yy - first - hb) / (hTop - first - hb)));
    geo.lathe([...rows(first + hb + 0.22, hTop - 2.4), hTop - 0.9, hTop].map((yy) => [up(yy) * o8, yy]), { ...so, segs: 8, crease: 40, colors: stained(r) });
    rt = up(hTop); topSides = 8;
    if (st.lights) {
      // A tall light in every flat of the upper stage, high up: somebody keeps the lamp.
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2 + Math.PI / 8, yy = hTop - 3.4 - r * 1.1;
        archLight(world, [Math.cos(a) * (up(yy) + 0.012), yy, -Math.sin(a) * (up(yy) + 0.012)], a, r * 0.26, r * 0.95, x + j * 3.1);
      }
    }
  }
  // The head: corbels, gallery, lantern, cap.
  geo.pushTRS([0, h, 0]);
  const lamp = lanternCrown(world, { id, r: rt, sides: topSides, story, reach: reach || [x + face[0] * (r * 1.9 + 1.0), 0, z + face[1] * (r * 1.9 + 1.0)], cap: st.cap, finial: st.finial });
  geo.pop();
  // String courses.
  const sides = (yy) => (st.broach && yy > first ? 8 : n);
  for (const u of st.bands || []) {
    const yy = yb + (hTop - yb) * u;
    if (st.broach && Math.abs(yy - first) < r) continue;
    const rr = (yy > first ? rt + (taper(first) * 0.9 - rt) * ((hTop - yy) / (hTop - first)) : taper(yy)) + 0.01;
    if (sides(yy) !== topSides) { geo.pop(); geo.pushTRS([0, 0, 0], [0, Math.PI / n, 0]); }
    geo.lathe([[rr, yy - 0.15], [rr + 0.11, yy - 0.09], [rr + 0.11, yy + 0.08], [rr, yy + 0.15]].map(([r2, y2]) => [r2 * across(sides(yy)), y2]), { ...sd, segs: sides(yy), crease: 40 });
    if (sides(yy) !== topSides) { geo.pop(); geo.pushTRS([0, 0, 0], [0, Math.PI / 8, 0]); }
  }
  geo.pop();

  // Under the gallery the rain has streaked every flat of the shaft.
  const flats = topSides, wide = 2 * rt * Math.tan(Math.PI / flats);
  for (let k = 0; k < flats; k++) {
    const a = (k / flats) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
    const seed = Math.abs(x * 0.13 + k * 1.9), keep = [0.9, 0.55 + 0.4 * ((seed * 7.3) % 1), 0.5 + 0.45 * ((seed * 3.7) % 1), 0.92];
    // Told from left to right as one stands before the flat.
    runoff(geo, keep.map((kk, i) => [wide * (i / 3 - 0.5) * 0.96, kk]), hTop - 0.02, Math.min(7, (hTop - (st.broach ? first + r : yb)) * 0.45),
      (u, yy) => { const rr = rt + (hTop - yy) * 0.006 * r + 0.012; return [c * rr + s * u, yy, s * rr - c * u]; }, seed);
  }
  // Narrow lights up the stair inside, on the flats away from the door.
  const lights = Math.max(2, Math.round(first / 4.6));
  for (let i = 0; i < lights; i++) {
    const a = ((1 + (i % (n - 1))) / n) * Math.PI * 2, yy = yb + 1.4 + ((first * 0.84 - yb - 2.4) * i) / Math.max(1, lights - 1);
    slit(world, [Math.cos(a) * (taper(yy) + 0.012), yy, -Math.sin(a) * (taper(yy) + 0.012)], a, 0.22 + r * 0.05, 1.0 + r * 0.16);
  }
  if (st.clock) {
    // A clock on the flat over the door and on the one behind it: a blue dial in a gilded ring, its
    // hands at a quarter past seven.
    const yy = yb + (hTop - yb) * st.clock, rr = taper(yy), rc = Math.min(1.3, r * 0.66);
    for (const a of [0, Math.PI]) {
      geo.pushTRS([Math.cos(a) * (rr - 0.05), yy, -Math.sin(a) * (rr - 0.05)], [Math.PI / 2, a + Math.PI / 2, 0]);
      geo.lathe([[rc + 0.16, 0], [rc + 0.16, 0.2], [rc, 0.24], [rc, 0.14]], { mat: 'paint', color: GILT, segs: 20, crease: 50 });
      geo.lathe([[rc, 0.14], [0.02, 0.14]], { mat: 'paint', color: 0x22304e, segs: 20 });
      for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; geo.box(Math.cos(t) * rc * 0.84, 0.16, Math.sin(t) * rc * 0.84, 0.05, 0.02, 0.05, { mat: 'paint', color: GILT }); }
      // In the dial's own plane x and z; the hour hand towards seven, the minute hand at three.
      geo.beam([0, 0.17, 0], [-Math.sin(3.8) * rc * 0.5, 0.17, Math.cos(3.8) * rc * 0.5], 0.07, 0.02, { ...SWEPT, mat: 'paint', color: GILT, up: [0, 1, 0], segs: 1, chamfer: 0 });
      geo.beam([0, 0.18, 0], [rc * 0.74, 0.18, 0], 0.05, 0.02, { ...SWEPT, mat: 'paint', color: GILT, up: [0, 1, 0], segs: 1, chamfer: 0 });
      geo.pop();
    }
  }
  // The door, in the flat `face` looks to: its stone case stands out from the batter, up two steps.
  const big = r > 3, dw = big ? 1.7 : Math.min(1.05, r * 0.62), dh = big ? 3.0 : Math.min(2.1, 1.5 + r * 0.3), cw = dw + (big ? 1.3 : 0.5), ch = 0.44 + dh + (big ? 0.9 : 0.42);
  const out = r * 1.25 + (big ? 0.5 : 0.1);
  geo.box((r * 0.9 + out) / 2, ch / 2 - 0.2, 0, out - r * 0.9, ch + 0.4, cw, { ...so, skip: ['-y'], chamfer: 0.05 });
  geo.box((r * 0.9 + out) / 2 + 0.04, ch + 0.08, 0, out - r * 0.9 + 0.12, 0.2, cw + 0.24, { ...sd, chamfer: 0.04 });
  for (let i = 0; i < 2; i++) geo.box(out + 0.2 + i * 0.3, 0.33 - i * 0.17, 0, 0.42 + i * 0.6, 0.18, cw + 0.3 + i * 0.5, sd);
  // Seen from before the door its right hand is the tower's -z.
  doorOn(world, { origin: [out, 0, cw / 2], right: [0, 0, -1], normal: [1, 0, 0], w: cw }, [cw / 2, 0.44], { w: dw, h: dh, tint: 0x6a4a34, arched: true });
  geo.pop();
  world.collideCircle(x, z, r * 1.7);
  return { lamp, top: y0 + h };
}
