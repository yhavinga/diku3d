import { RNG } from './rng.js';
import { toLinear } from './builder.js';
import { TINT, SWEPT, lantern } from './arch.js';
import { crateAt, basketAt, sackAt, barrelAt, smallLantern, pennant } from './props.js';

// Boats: what lies moored along the city's quays, at the landing on the bank and off its port.
// A boat is drawn where it floats and does not move; the water's own ripples carry the eye.

const Y = [0, 1, 0], Z = [0, 0, 1];
const WEATHERED_TIMBER = [1.3, 1.95, 2.7];
const dark = (c, k) => c.map((v) => v * k);
const lin = (hex) => toLinear(hex).slice();

// How each kind is shaped, from stern (u = 0) to bow (u = 1): half its beam, the height of its
// bottom and of its gunwale above the water.
const KINDS = {
  // Flat-bottomed and square at both ends, which slope up out of the water: poled along a canal.
  punt: {
    len: 5.6, beam: 1.35,
    half: (u) => 0.86 + 0.14 * Math.sin(Math.PI * u),
    bottom: (u) => -0.11 + 0.36 * Math.pow(Math.max(0, Math.abs(2 * u - 1) - 0.6) / 0.4, 1.6),
    sheer: () => 0.29,
  },
  // A rowing boat: a pointed bow under a stem post, a small flat stern.
  skiff: {
    len: 4.6, beam: 1.5,
    half: (u) => Math.max(0.03, (1 - Math.pow(Math.max(0, (u - 0.42) / 0.58), 2.1)) * (0.74 + 0.26 * Math.min(1, u / 0.3))),
    bottom: (u) => -0.16 + 0.44 * Math.pow(Math.max(0, (u - 0.5) / 0.5), 2.2) + 0.1 * Math.max(0, 0.16 - u) / 0.16,
    sheer: (u) => 0.33 + 0.2 * u * u * u + 0.05 * (1 - u) * (1 - u),
  },
  // Broad and bluff, for carrying: a hold amidships, a little deck at each end.
  barge: {
    len: 8.6, beam: 2.5,
    half: (u) => Math.max(0.05, (1 - 0.8 * Math.pow(Math.max(0, (u - 0.72) / 0.28), 2.4)) * (1 - 0.32 * Math.pow(Math.max(0, (0.16 - u) / 0.16), 2))),
    bottom: (u) => -0.3 + 0.62 * Math.pow(Math.max(0, (u - 0.72) / 0.28), 2) + 0.3 * Math.max(0, 0.14 - u) / 0.14,
    sheer: (u) => 0.5 + 0.26 * u * u * u + 0.12 * (1 - u) * (1 - u) * (1 - u),
  },
};
export const BOAT_KINDS = Object.keys(KINDS);

// The hull's skin in the current transform: outside, inside, the caps of its gunwales and its two ends.
function hull(geo, k, { len, beam, hullColor, stripe, inside, thick = 0.035, nu = 9 }) {
  const hb = (u) => (beam / 2) * k.half(u);
  // One section, from the port gunwale down round the keel and up to starboard; `inset` draws the inner skin.
  const section = (u, inset) => {
    const w = Math.max(0.02, hb(u) - inset), g = k.sheer(u), b = k.bottom(u) + (inset ? 0.05 : 0), z = (u - 0.5) * len;
    const side = (s) => [[s * w, g], [s * w * 0.995, g - 0.075], [s * w * 0.99, g - 0.08], [s * w * 0.8, b + (g - b) * 0.22]];
    return [...side(-1), [0, b], ...side(1).reverse()].map(([x, y]) => [x, y, z]);
  };
  const rows = 8;
  const skin = (inset, o) => geo.grid(nu, rows, (u, v) => section(u, inset)[Math.round(v * rows)], { mat: 'planks', wobble: 0, smooth: 40, uvFn: (u, v) => [u * len, v * (beam + 0.8)], ...o });
  // Outside: the top strake painted, the rest tarred; darker where it stands in the water.
  skin(0, { flip: true, colors: (_p, vi) => { const r = Math.floor(vi / (nu + 1)); return r <= 1 || r >= rows - 1 ? stripe : hullColor; }, ao: (p) => 0.55 + 0.45 * Math.min(1, Math.max(0, (p[1] - geo.toWorld([0, 0, 0])[1] + 0.05) / 0.3)) });
  skin(thick, { color: inside, ao: (p) => 0.6 + 0.4 * Math.min(1, Math.max(0, (p[1] - geo.toWorld([0, 0, 0])[1]) / 0.3)) });
  for (const s of [-1, 1]) {
    geo.grid(nu, 1, (u, v) => { const w = hb(u), g = k.sheer(u) + 0.012, z = (u - 0.5) * len, a = s < 0 ? -w + thick * v : w - thick * (1 - v); return [Math.abs(a) < 0.02 ? 0.02 * s : a, g, z]; }, { mat: 'planks', color: stripe, wobble: 0 });
  }
  // Square ends are boarded up: outside and in.
  for (const [u, out] of [[0, -1], [1, 1]]) {
    if (hb(u) < 0.1) continue;
    for (const inner of [false, true]) {
      const pts = section(u, inner ? thick : 0).map((p) => [p[0], p[1], p[2] - (inner ? out * thick : 0)]);
      const c = [0, k.sheer(u), pts[0][2]];
      const faces = pts.slice(1).map((_, i) => ((out > 0) !== inner ? [0, 1 + i, 2 + i] : [0, 2 + i, 1 + i]));
      geo.mesh([c, ...pts], faces, { mat: 'planks', color: inner ? inside : hullColor, wobble: 0, uv: (p) => [p[0], p[1]], ao: 0.85 });
    }
  }
  return { hb };
}

/**
 * A boat lying in still water at (x, z), its bow (local +z) turned by `rot`.
 *
 * @param {object} o
 * @param {'punt'|'skiff'|'barge'} [o.kind]
 * @param {number} [o.water] the level it floats at @param {number} [o.scale] of its kind's size
 * @param {number} [o.tint] what it is tarred or painted with @param {number} [o.stripe] the colour of its top strake
 * @param {'barrels'|'sacks'|'crates'|'baskets'|'nets'|null} [o.cargo]
 * @param {{ id: string, reach: number[] }|'self'|null} [o.lamp] a lantern on a staff at its bow: a lamp of the world's
 *   with that id (lit from `reach`, a spot on the quay), or one that lights itself and nothing else
 * @param {number} [o.trim] how far it lies down by the stern or the bow, and `list` to one side (radians)
 * @returns {{ lamp: object|null, bow: number[], stern: number[] }} world points [x, y, z] where a line is made fast
 */
export function boat(world, { x, z, rot = 0, kind = 'skiff', water = 0, scale = 1, tint = 0x4a3b2e, stripe = 0x7a9a72, cargo = null, lamp = null, trim = 0, list = 0, seed = 0 }) {
  const { geo } = world;
  const k = KINDS[kind];
  if (!k) throw new Error(`boats: no boat of kind "${kind}"; there are ${BOAT_KINDS.join(', ')}`);
  const rng = new RNG(`boat:${x.toFixed(1)}:${z.toFixed(1)}:${seed}`);
  const len = k.len * scale * rng.range(0.94, 1.06), beam = k.beam * scale;
  const out = { lamp: null, bow: null, stern: null };
  world.site(x, z, rot, () => {
    geo.pushTRS([0, 0, 0], [trim, 0, list]);
    const inside = lin(0xb39a78);
    const { hb } = hull(geo, k, { len, beam, hullColor: lin(tint), stripe: lin(stripe), inside });
    const oak = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.8) };
    const zAt = (u) => (u - 0.5) * len;
    // Thwarts, and at a pointed bow the stem post.
    const seats = kind === 'barge' ? [0.1, 0.9] : kind === 'punt' ? [0.16, 0.5, 0.84] : [0.14, 0.44, 0.72];
    for (const u of seats) geo.box(0, k.sheer(u) - 0.13, zAt(u), 2 * hb(u) - 0.04, 0.035, kind === 'barge' ? 0.5 : 0.22, { mat: 'planks', color: [0.72, 0.68, 0.6] });
    if (hb(1) < 0.1) geo.beam([0, k.bottom(0.97) - 0.03, zAt(0.985)], [0, k.sheer(1) + 0.2, zAt(1) + 0.05], 0.06, 0.1, { ...oak, up: Z, segs: 1 });
    if (kind === 'barge') {
      // Its little decks fore and aft, and the coaming round the hold.
      for (const [u0, u1] of [[0.02, 0.2], [0.8, 0.98]]) {
        geo.grid(3, 1, (u, v) => { const uu = u0 + (u1 - u0) * u, w = hb(uu) - 0.03; return [(v - 0.5) * 2 * w, k.sheer(uu) - 0.05, zAt(uu)]; }, { mat: 'planks', color: [0.7, 0.66, 0.58], wobble: 0 });
      }
    }
    // What it carries.
    const hold = { z0: zAt(kind === 'barge' ? 0.24 : 0.24), z1: zAt(kind === 'barge' ? 0.76 : 0.62), w: hb(0.5) * 1.3, y: k.bottom(0.5) + 0.07 };
    if (cargo === 'barrels') {
      const n = kind === 'barge' ? 5 : 2;
      for (let i = 0; i < n; i++) barrelAt(geo, [(i % 2 ? 0.3 : -0.3) * hold.w * (kind === 'barge' ? 1 : 0), hold.y, hold.z0 + ((hold.z1 - hold.z0) * (i + 0.5)) / n], 0.27, 0.72, i % 3 === 2);
    } else if (cargo === 'sacks') {
      const n = kind === 'barge' ? 7 : 3;
      for (let i = 0; i < n; i++) sackAt(geo, [rng.range(-0.32, 0.32) * hold.w, hold.y, hold.z0 + ((hold.z1 - hold.z0) * (i + 0.5)) / n], rng.range(0.19, 0.24), [0xcbbd9a, 0xbfae88, 0xd6c9a8][i % 3]);
    } else if (cargo === 'crates') {
      const n = kind === 'barge' ? 5 : 2;
      for (let i = 0; i < n; i++) crateAt(geo, [rng.range(-0.2, 0.2) * hold.w, hold.y, hold.z0 + ((hold.z1 - hold.z0) * (i + 0.5)) / n], rng.range(0.42, 0.55), rng.range(-0.3, 0.3));
      if (kind === 'barge') crateAt(geo, [0.05, hold.y + 0.4, (hold.z0 + hold.z1) / 2 - 0.3], 0.42, 0.4);
    } else if (cargo === 'baskets') {
      const fills = [0xb8402e, 0x8fa33a, 0xcf9a55, 0xc9c9a8, null];
      const n = kind === 'barge' ? 6 : 3;
      for (let i = 0; i < n; i++) basketAt(geo, [(i % 2 ? 0.28 : -0.28) * hold.w * (kind === 'skiff' ? 0.5 : 1), hold.y, hold.z0 + ((hold.z1 - hold.z0) * (i + 0.5)) / n], rng.range(0.2, 0.26), fills[(i + seed) % fills.length]);
    } else if (cargo === 'nets') {
      geo.blob([0, hold.y + 0.14, (hold.z0 + hold.z1) / 2], 0.42, { mat: 'paint', color: 0x4a4a3a, detail: 1, lump: 0.35, lumpFreq: 4, scale: [1, 0.4, 1.5], seed: x });
      for (let i = 0; i < 4; i++) geo.blob([rng.range(-0.3, 0.3), hold.y + 0.3, (hold.z0 + hold.z1) / 2 + rng.range(-0.5, 0.5)], 0.05, { mat: 'paint', color: 0xb8793a, detail: 0, lump: 0 });
      basketAt(geo, [0.1, hold.y, hold.z1 + 0.15], 0.2, 0xb9c0c6, 0.3);
    } else if (cargo !== null) throw new Error(`boats: no cargo "${cargo}"`);
    // Oars shipped along one side, or the punt's pole laid along it and out over the stern.
    if (kind === 'punt') geo.beam([hb(0.3) * 0.55, k.sheer(0.3) - 0.08, zAt(-0.14)], [hb(0.8) * 0.5, k.sheer(0.8) - 0.09, zAt(0.82)], 0.045, 0.045, { ...oak, up: Y, chamfer: 0, segs: 1 });
    else if (kind === 'skiff') {
      for (const s of [-1, 1]) {
        const x0 = s * hb(0.5) * 0.5;
        geo.beam([x0, k.sheer(0.2) - 0.1, zAt(0.1)], [x0 * 0.7, k.sheer(0.72) - 0.1, zAt(0.76)], 0.04, 0.04, { ...oak, up: Y, chamfer: 0, segs: 1 });
        geo.box(x0, k.sheer(0.2) - 0.1, zAt(0.1) - 0.24, 0.13, 0.02, 0.5, { mat: 'planks', color: [0.72, 0.68, 0.6] });
      }
    }
    // A coil of line in the bow.
    const coil = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; coil.push([Math.cos(a) * 0.14, k.bottom(0.86) + 0.1 + 0.012 * i, zAt(0.86) + Math.sin(a) * 0.14]); }
    geo.tube(coil, 0.016, { mat: 'paint', color: 0xcabd9c, sides: 4, closed: true, caps: false });
    // The lantern on its staff at the bow.
    const foot = [0, k.sheer(0.9) - (kind === 'barge' ? 0.05 : 0.14), zAt(kind === 'barge' ? 0.93 : 0.9)];
    if (lamp && lamp !== 'self') {
      out.lamp = lantern(world, { id: lamp.id, pos: foot, kind: 'post', height: 1.2, radius: 6.5 });
      out.lamp.color = [13, 7.2, 2.7];
      out.lamp.reach = lamp.reach;
    } else if (lamp === 'self') {
      geo.cylinder(foot[0], foot[1] - 0.1, foot[2], 0.022, 0.016, 1.3, { mat: 'iron', color: TINT.iron, segs: 5 });
      geo.tube([[foot[0], foot[1] + 1.18, foot[2]], [foot[0] + 0.1, foot[1] + 1.32, foot[2]], [foot[0] + 0.24, foot[1] + 1.28, foot[2]]], 0.012, { mat: 'iron', color: TINT.iron, sides: 4 });
      smallLantern(world, [foot[0] + 0.24, foot[1] + 1.27, foot[2]], 0.065);
    }
    out.bow = geo.toWorld([0, k.sheer(0.96) + 0.01, zAt(0.96)]);
    out.stern = geo.toWorld([0, k.sheer(0.04) + 0.01, zAt(0.04)]);
    geo.pop();
  }, water);
  return out;
}

/**
 * A mooring pole standing in the water at (x, z): oak, with a band of the household's colour
 * under its cap, and a line from it to each point of `to` ([x, y, z], a boat's bow or stern).
 */
export function mooringPole(world, { x, z, water = 0, h = 1.9, band = 0xa8483a, to = [] }) {
  const { geo } = world;
  const lean = [Math.sin(x * 1.7) * 0.05, Math.cos(z * 1.3) * 0.05];
  geo.pushTRS([x, water, z], [lean[0], 0, lean[1]]);
  geo.cylinder(0, -2.6, 0, 0.1, 0.085, h + 2.6, { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.7), segs: 7, ao: (p) => 0.55 + 0.45 * Math.min(1, Math.max(0, (p[1] - water) / 0.5)) });
  geo.cylinder(0, h - 0.34, 0, 0.092, 0.09, 0.2, { mat: 'paint', color: band, segs: 7, capTop: false });
  geo.lathe([[0.1, h - 0.02], [0.06, h + 0.07], [0.01, h + 0.1]], { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.6), segs: 7 });
  geo.pop();
  for (const p of to) {
    // The line hangs slack, lowest in the middle.
    const from = [x, water + h * 0.55, z], rope = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; rope.push([from[0] + (p[0] - from[0]) * t, from[1] + (p[1] - from[1]) * t - 0.22 * Math.sin(Math.PI * t), from[2] + (p[2] - from[2]) * t]); }
    geo.tube(rope, 0.014, { mat: 'paint', color: 0xcabd9c, sides: 4, caps: false });
  }
}

/**
 * A trading vessel lying at its moorings: a broad hull with a deck, a stern cabin, one mast with
 * its sail furled on the yard, or set (`sail: true`) for one seen far out on the mere.
 * Local +z is the bow.
 */
export function ship(world, { x, z, rot = 0, water = 0, len = 15, tint = 0x4a3b2e, stripe = 0xc9a43c, sail = false, flag = 0xa8483a, lamp = true, seed = 0 }) {
  const { geo } = world;
  const k = KINDS.barge, s = len / k.len, beam = k.beam * s * 0.82;
  const kk = { half: k.half, bottom: (u) => k.bottom(u) * s, sheer: (u) => k.sheer(u) * s * 1.25 };
  let mastTop = null;
  world.site(x, z, rot, () => {
    const { hb } = hull(geo, kk, { len, beam, hullColor: lin(tint), stripe: lin(stripe), inside: lin(0x8a7458), thick: 0.12, nu: 10 });
    const zAt = (u) => (u - 0.5) * len;
    const oak = { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.75) };
    // The deck, a hand below the rail, and the cabin aft with its own little roof.
    geo.grid(8, 1, (u, v) => { const uu = 0.02 + 0.96 * u, w = hb(uu) - 0.1; return [(v - 0.5) * 2 * w, kk.sheer(uu) - 0.32, zAt(uu)]; }, { mat: 'planks', color: [0.66, 0.62, 0.54], wobble: 0, uvFn: (u, v) => [v * beam, u * len] });
    const cw = hb(0.1) * 1.5, cz = zAt(0.13), ch = 1.5, cy = kk.sheer(0.1) - 0.3;
    geo.box(0, cy + ch / 2, cz, cw, ch, len * 0.16, { mat: 'planks', color: lin(stripe).map((v) => v * 0.8 + 0.1), skip: ['-y'] });
    geo.box(0, cy + ch + 0.05, cz, cw + 0.3, 0.1, len * 0.16 + 0.3, { mat: 'planks', color: [0.5, 0.46, 0.4] });
    // The mast, stayed fore and aft and to both sides.
    const mh = len * 1.02, mz = zAt(0.56), my = kk.sheer(0.56) - 0.3;
    geo.cylinder(0, my - 0.4, mz, 0.17, 0.09, mh + 0.4, { ...oak, segs: 7 });
    const top = [0, my + mh - 0.3, mz];
    for (const end of [[0, kk.sheer(0.98), zAt(0.98)], [0, kk.sheer(0.03), zAt(0.03)], [hb(0.5), kk.sheer(0.5), zAt(0.5)], [-hb(0.5), kk.sheer(0.5), zAt(0.5)]]) geo.tube([top, end], 0.014, { mat: 'paint', color: 0x3a342c, sides: 3, caps: false });
    const yard = my + mh * 0.74, yl = beam * 1.5;
    geo.beam([-yl / 2, yard, mz + 0.16], [yl / 2, yard + 0.2, mz + 0.16], 0.1, 0.1, { ...SWEPT, ...oak, up: Y, chamfer: 0, segs: 1 });
    if (sail) {
      // Set and drawing: it bellies before the wind and takes the last light.
      geo.grid(5, 5, (u, v) => { const belly = Math.sin(Math.PI * u) * Math.sin(Math.PI * (0.15 + 0.85 * v)) * yl * 0.16; return [(u - 0.5) * yl * (0.82 + 0.18 * v), yard + 0.1 * u - (1 - v) * mh * 0.56, mz + 0.2 + belly]; }, {
        mat: 'cloth', color: 0xe6dcc4, wobble: 0, e: (p) => [0.6 * Math.max(0, 1 - Math.abs(p[0]) / (yl / 2)), seed * 0.2],
      });
    } else {
      // Furled: gathered up under the yard in a long roll, tied in five places.
      const roll = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; roll.push([(t - 0.5) * yl * 0.9, yard + 0.2 * t - 0.16 - 0.05 * Math.sin(t * Math.PI * 5), mz + 0.2]); }
      geo.tube(roll, 0.16, { mat: 'cloth', color: 0xddd2b8, sides: 6, scale: (t) => 0.75 + 0.3 * Math.sin(Math.PI * t) });
    }
    mastTop = geo.toWorld([0, my + mh + 0.25, mz]);
    // A lantern over the stern, lit by the watch.
    if (lamp) {
      geo.tube([[0, cy + ch, cz - len * 0.07], [0, cy + ch + 0.7, cz - len * 0.09], [0, cy + ch + 0.78, cz - len * 0.1 - 0.16]], 0.016, { mat: 'iron', color: TINT.iron, sides: 4 });
      smallLantern(world, [0, cy + ch + 0.77, cz - len * 0.1 - 0.16], 0.1);
    }
  }, water);
  // The pennant flies down the wind whichever way the ship lies, so it is drawn in the world's own frame.
  pennant(world, mastTop, { len: 1.9, w: 0.42, color: flag, seed });
}
