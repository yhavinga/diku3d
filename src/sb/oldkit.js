import { smoothstep, fbm2, clamp } from './rng.js';
import { toLinear } from './builder.js';
import { SWEPT } from './arch.js';

// What every part of the city's old work shares: its stone, its copper, and a few small pieces.

export const STONE = 0xf6ecd8;
export const STONE_DARK = 0xe4d8c0;
export const VERDIGRIS = 0x86bda8;
export const GILT = 0xe2bd62;

/** Old stone is darker and greener where it stands in water or meets the ground: occlusion for a foot at y0. */
export const footAO = (y0, reach = 2.4) => (p) => 0.58 + 0.42 * smoothstep(0, reach, p[1] - y0);

// A narrow light in a round wall: a pane behind a stone surround. `a` is the angle of the wall's outward normal.
export function slit(world, at, a, w, h) {
  const { geo } = world;
  geo.pushTRS(at, [0, a + Math.PI / 2, 0]);
  // When it lights up and what stands behind it come from where it is, not from the world's run of
  // random numbers: a tower more or less must not change the woods planted after it.
  const hash = (k) => { const v = Math.sin(at[0] * 12.9898 * k + at[1] * 4.1414 + at[2] * 78.233 + a) * 43758.5453; return v - Math.floor(v); };
  const seed = hash(1), phase = 0.25 + 0.7 * hash(2.3);
  geo.quad([-w / 2, 0, 0.0], [w / 2, 0, 0.0], [w / 2, h, 0.0], [-w / 2, h, 0.0], {
    mat: 'window', color: [w, h, 1], uv: [[0, 0], [w, 0], [w, h], [0, h]], e: [phase, seed], wobble: 0,
  });
  for (const s of [-1, 1]) geo.box(s * (w / 2 + 0.05), h / 2, 0.03, 0.1, h + 0.1, 0.1, { mat: 'oldstone', color: STONE_DARK });
  geo.box(0, h + 0.07, 0.03, w + 0.24, 0.14, 0.12, { mat: 'oldstone', color: STONE_DARK });
  geo.box(0, -0.05, 0.05, w + 0.3, 0.1, 0.16, { mat: 'oldstone', color: STONE_DARK });
  geo.pop();
}


/** The colour and occlusion of old stone where water stands against it: weed below, damp above, fading out at `top`. */
export const WET = [0.46, 0.52, 0.36];
export const wetAO = (water, top = 1.2) => (p) => 0.4 + 0.55 * Math.min(1, Math.max(0, (p[1] - water - 0.25) / (top - 0.25)));
export const wetTone = (water, top = 1.2) => (y) => { const k = Math.min(1, Math.max(0, (y - water - 0.2) / (top - 0.2))); return [WET[0] + (1 - WET[0]) * k, WET[1] + (1 - WET[1]) * k, WET[2] + (1 - WET[2]) * k]; };

// What a stain does to the stone's colour: it goes grey rather than brown, and where the mere
// stands against it weed blackens it.
const COOL = [0.78, 0.95, 1.22], WEED = [0.1, 0.16, 0.07];

/**
 * What the weather of more years than anyone has counted has done to a face of the old stone:
 * weed at the waterline, dark as far up as the water splashes, a grey crust that hangs down from
 * under the coping in tongues, and the whole face in broad patches of ivory and ash (the threads
 * of dirt under a drain are runoff()'s). The face is measured `s` metres along and `y` up in its own frame.
 *
 * @param {object} o base: world height of y = 0; top: y of the face's top; water: world height of
 *   the water (null: the face stands on dry ground); seed; tint: the stone's own colour
 * @returns {(s: number, y: number) => number[]} linear rgb for a vertex there
 */
export function oldTone({ base = 0, top, water = 0, seed = 0, tint = STONE }) {
  const stone = toLinear(tint);
  return (s, y) => {
    // How light the stone should look there: 1 clean, 0.5 half as light.
    const patch = fbm2(s * 0.075 + seed, y * 0.14 + seed * 0.7, 3, 5) - 0.5;
    const crust = 1 - smoothstep(0, 0.9 + 3.4 * fbm2(s * 0.17 + seed * 1.3, 9.7, 2, 11), top - y);
    let k = (1 - 0.36 * crust) * (1 + 0.3 * patch), weed = 0;
    if (water !== null) {
      const up = y + base - water;
      weed = 1 - clamp((up - 0.15) / 0.9, 0, 1);
      k *= 1 - 0.28 * (1 - smoothstep(0.6, 2.6 + 3.6 * fbm2(s * 0.12 + seed, 3.1, 2, 7), up));
    }
    k = clamp(k, 0.3, 1.06);
    // Told as it should look, written as what the stone must reflect. This pale stone in the
    // evening sun stands near the top of what a picture can show: to look a tenth darker there it
    // must reflect a third less (measured on the wall north of the gate).
    const lin = Math.pow(k, 3.3), cool = clamp((1 - k) * 1.7, 0, 0.85);
    return [0, 1, 2].map((i) => stone[i] * lin * (1 + (COOL[i] - 1) * cool) * (1 + (WEED[i] - 1) * weed));
  };
}

/**
 * Dirt that rain has washed down a face of the old stone, in threads: a sheet of the stain
 * material (arch.js) lying on the face. `cols` are the places along the face it is told at, as
 * [s, keep]: keep is what is left of the stone's colour at the sheet's top there (1: none taken,
 * never under 0.45), from left to right as one stands before the face. It hangs down `len` metres
 * from `top` and fades out.
 *
 * @param {(s: number, y: number) => number[]} at the face: a point of it, a finger proud, in the current transform
 */
export function runoff(geo, cols, top, len, at, seed = 0) {
  const P = [], C = [], faces = [], n = cols.length, rows = [[0, 1], [0.42, 0.62], [1, 0]];
  for (const [down, k] of rows) for (const [s, keep] of cols) { P.push(at(s, top - len * down)); const v = 1 - (1 - Math.max(0.45, keep)) * k; C.push([v, v, v]); }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; faces.push([a + n, a + n + 1, a + 1, a]); }
  geo.mesh(P, faces, { mat: 'stain', colors: C, uv: (_p, _n, vi) => [cols[vi % n][0] + seed * 7.3, top - len * rows[Math.floor(vi / n)][0]], smooth: true, wobble: 0 });
}

/**
 * A ball of the old stone, truly round (a pier's finial, a newel's head), drawn in the current transform.
 * @param {number[]} c its middle @param {number} r @param {object} [o] mesh options; fine: more faces
 */
export function ball(geo, c, r, o = {}) {
  const rings = o.fine ? 9 : 5, prof = [];
  for (let i = 0; i <= rings; i++) { const a = -Math.PI / 2 + (Math.PI * i) / rings; prof.push([Math.max(1e-4, Math.cos(a) * r), Math.sin(a) * r]); }
  geo.lathe(prof, { mat: 'oldstone', color: STONE, segs: o.fine ? 16 : 8, crease: 80, wobble: 0, ...o, at: c });
}

/**
 * A round arch of the old stone standing proud of a wall: a ring `width` broad and `depth` thick,
 * its feet at (x - r, y) and (x + r, y), in the plane z of the current transform.
 */
export function archRing(geo, x, y, r, z, { width = 0.3, depth = 0.12, segs = 9, color = STONE_DARK, from = 0, to = Math.PI } = {}) {
  const path = [];
  for (let i = 0; i <= segs; i++) { const a = from + ((to - from) * i) / segs; path.push([x + Math.cos(a) * (r + width / 2), y + Math.sin(a) * (r + width / 2), z]); }
  // The ring's section: across the wall's plane its breadth, out of it its depth.
  geo.sweep([[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]], path, { ...SWEPT, mat: 'oldstone', color, up: [0, 0, 1], caps: true, smooth: 0, wobble: 0.004 });
}

/**
 * A tall round-headed light in a face of the old stone: glass behind a stone surround, with a
 * mullion up its middle. `a` is the angle of the face's outward normal, `at` the middle of its
 * sill. It is lit by its own hour, as a window is; with `glow` it throws its light on the ground before it.
 */
export function archLight(world, at, a, w, h, key, { glow = false } = {}) {
  const { geo } = world;
  const hash = (k) => { const v = Math.sin(key * 12.9898 * k + 78.233) * 43758.5453; return v - Math.floor(v); };
  // (A seed in this narrow range is a room the glass shader lights brightly and hangs no curtains in: this is no parlour.)
  const phase = 0.34 + 0.5 * hash(1.3), seed = 0.19 + 0.055 * hash(2.9);
  geo.pushTRS(at, [0, a + Math.PI / 2, 0]);
  const hw = w / 2, sy = h - hw, P = [[-hw, 0, 0], [hw, 0, 0], [hw, sy, 0], [-hw, sy, 0], [0, sy, 0]], F = [[0, 1, 2, 3]];
  for (let i = 0; i <= 8; i++) { const t = (i / 8) * Math.PI; P.push([Math.cos(t) * hw, sy + Math.sin(t) * hw, 0]); if (i) F.push([4, 4 + i, 5 + i]); }
  geo.mesh(P, F, { mat: 'window', color: [w, h, 1], uv: (p) => [p[0] + hw, p[1]], e: [phase, seed], wobble: 0, smooth: 0 });
  const so = { mat: 'oldstone', color: STONE_DARK };
  for (const s of [-1, 1]) geo.box(s * (hw + 0.07), sy / 2, 0.04, 0.14, sy, 0.14, so);
  archRing(geo, 0, sy, hw, 0.04, { width: 0.15, depth: 0.14, segs: 7 });
  geo.box(0, -0.06, 0.06, w + 0.4, 0.12, 0.2, so);
  geo.box(0, sy * 0.52, 0.03, 0.07, sy * 1.04, 0.08, so);
  if (glow) {
    const mid = geo.toWorld([0, h / 2, 0]), ahead = geo.toWorld([0, h / 2, 1]);
    world.glow({ pos: mid, normal: [ahead[0] - mid[0], ahead[2] - mid[2]], w, h, early: false });
  }
  geo.pop();
}
