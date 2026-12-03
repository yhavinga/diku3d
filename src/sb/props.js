import { RNG, smoothstep } from './rng.js';
import { V, toLinear } from './builder.js';
import { pbr } from './shim.js';
import { TINT, SWEPT, gableRoof } from './arch.js';
import { atlas } from './flora.js';

// What a town keeps in its streets: garden walls with a door in them and what grows over them,
// yard gates, railings, a landing stage, stalls and what is sold from them, crates, baskets,
// sacks and jugs, carts, the wash on a line between two houses, strings of glass lanterns,
// pennants, and what stands on its squares and look-outs and by the road to its bridge.
// Honeywick's own furniture is in furniture.js; this is what the city adds.
//
// Everything takes world coordinates. What a walker cannot pass registers a collider.

const Y = [0, 1, 0], Z = [0, 0, 1];
// Wood left out of doors goes silver-grey (see furniture.js): multipliers on the plank and the timber texture.
const WEATHERED = [0.62, 0.78, 0.98];
const WEATHERED_TIMBER = [1.3, 1.95, 2.7];
const dark = (c, k) => c.map((v) => v * k);
// A number in 0..1 from a place, for what must not draw from anybody's generator.
const hash = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
const unit = (rng) => { const y = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r]; };

// ---------------------------------------------------------------- walls, gates, railings

/**
 * A door in a garden wall: two stone piers a head taller than the wall, a plank door between
 * them under a small tiled hood. Local +z is the side one sees it from; it stands on the ground.
 */
export function wallDoor(world, { x, z, rot = 0, w = 1.05, h = 1.95, tint = 0x6f8a64 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const hw = w / 2, pier = 0.46;
    for (const s of [-1, 1]) {
      geo.box(s * (hw + pier / 2), (h + 0.45) / 2 - 0.3, 0, pier, h + 0.45 + 0.6, 0.54, { mat: 'freestone', color: 0xeadfca, ao: 0.82 });
      geo.box(s * (hw + pier / 2), h + 0.5, 0, pier + 0.12, 0.1, 0.66, { ...SWEPT, mat: 'flagstone', color: 0xe2d8c8, chamfer: 0.02 });
    }
    // The leaf: boards with two ledges, a ring to pull it to, strap hinges on the left.
    geo.box(0, h / 2 + 0.02, -0.05, w - 0.03, h, 0.05, { mat: 'planks', color: tint });
    for (const yy of [0.32, h - 0.3]) geo.box(0, yy, -0.015, w - 0.12, 0.11, 0.03, { mat: 'planks', color: tint });
    const io = { mat: 'iron', color: TINT.iron };
    for (const yy of [0.34, h - 0.28]) geo.box(-hw + 0.26, yy, 0.005, 0.5, 0.045, 0.012, io);
    geo.box(hw - 0.18, h * 0.5, 0.005, 0.06, 0.12, 0.012, io);
    geo.beam([-hw - 0.02, h + 0.1, 0], [hw + 0.02, h + 0.1, 0], 0.24, 0.16, { ...SWEPT, mat: 'timber', color: WEATHERED_TIMBER, up: Y, segs: 1 });
    geo.box(0, -0.05, 0.2, w + 0.3, 0.14, 0.5, { mat: 'flagstone', color: 0xe6dccb });
    gableRoof(world, { L: w + 1.25, d: 0.8, H: h + 0.56, pitch: 40, ov: 0.14, sag: 0.02, mat: 'claytile', tint: 0xf2e2d6 });
    world.collideBox(...toWorld(0, 0), hw + pier, 0.3, rot, 2.4);
  });
}

// The wall itself: small stones, a hand to a forearm long, a little narrower at the top than at
// the foot, under a coping of flat stones of every length.
function wallBody(world, line, { h, t, tint }) {
  const { geo } = world;
  const path = line.map(([x, z]) => [x, world.heightAt(x, z) - 0.3, z]);
  geo.sweep([[-t / 2, 0], [t / 2, 0], [t / 2 * 0.84, h + 0.3], [-t / 2 * 0.84, h + 0.3]], path, {
    ...SWEPT, mat: 'pebble', color: tint, up: Y, caps: true, wobble: 0.03,
    ao: (p) => 0.6 + 0.4 * smoothstep(0, 0.8, p[1] - world.heightAt(p[0], p[2])),
  });
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(1, Math.round(len / 0.7));
    let u = 0;
    for (let k = 0; k < n; k++) {
      // Lengths from where the stone lies, not from the world's generator: a wall must not change what is built after it.
      const j = hash(a[0] + k * 1.7, i * 3.1 + a[2]), u1 = k === n - 1 ? 1 : u + (1 / n) * (0.75 + 0.5 * j);
      const p = (v) => [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v + h + 0.3 + 0.04 + 0.018 * j, a[2] + (b[2] - a[2]) * v];
      geo.beam(p(u + 0.012 / len), p(Math.min(1, u1) - 0.012 / len), t + 0.07 + 0.05 * j, 0.08 + 0.03 * j, { ...SWEPT, mat: 'flagstone', color: j > 0.5 ? 0xd9d3bd : 0xc6c6a6, up: Y, chamfer: 0.02, segs: 1, wobble: 0.02 });
      u = u1;
      if (u >= 1) break;
    }
  }
  for (let i = 0; i < line.length - 1; i++) world.collideWall(line[i][0], line[i][1], line[i + 1][0], line[i + 1][1], t + 0.1, h);
}

// What grows in the garden behind a wall and comes over it: every few metres a plant, its sprays
// thickest over the coping and thinning out downwards and to both sides. A spray lies against
// the stone, or stands out from it like a half-open door, or lies on the coping and tumbles
// over; none is larger than the plant it pictures.
function wallClimber(world, at, s0, s1, { h, side, set, seed }) {
  const a = atlas(world, set);
  if (!a || s1 - s0 < 1.2) return;
  const { geo } = world;
  const rng = new RNG(`climb:${set}:${seed}:${s0.toFixed(1)}:${s1.toFixed(1)}`);
  const ivy = set !== 'rose';
  const blooms = a.sprites.filter((q) => !/foliage/.test(q.name)), leaves = ivy ? a.sprites : a.sprites.filter((q) => /foliage/.test(q.name));
  const size = ivy ? 0.56 : 0.46;
  for (let s = s0 + rng.range(0.5, 2.0); s < s1 - 0.3; s += rng.range(2.4, 4.8)) {
    const reach = rng.range(1.2, 2.2) * (ivy ? 1.4 : 1), drop = rng.range(0.45, 0.9) * h * (ivy ? 1.25 : 1);
    const n = Math.round(reach * drop * (ivy ? 11 : 13));
    for (let i = 0; i < n; i++) {
      const ds = rng.gauss() * reach, sc = s + ds, fall = Math.abs(rng.gauss()), how = rng.next(), turn = rng.range(-1, 1), k = size * rng.range(0.78, 1.12), g = rng.range(0.82, 1.06);
      const pick = rng.next(), ph = rng.next(), tw = rng.range(0, Math.PI * 2), sh = rng.range(-0.25, 0.25);
      if (sc < s0 + 0.15 || sc > s1 - 0.15) continue;
      const { p, t } = at(sc), out = [-t[1] * side, 0, t[0] * side], along = [t[0], 0, t[1]];
      const y0 = world.heightAt(p[0], p[1]), top = y0 + h + 0.06;
      // How far down the face this spray hangs: less of it the farther from the plant.
      const down = Math.min(h - 0.15, fall * drop * (1 - 0.55 * Math.min(1, Math.abs(ds) / reach)));
      let c, nrm;
      if (how < 0.22 && down < 0.5) {
        // On the coping, tumbling over towards the street.
        const lean = rng.range(0.3, 1.15), over = rng.range(-0.12, 0.3);
        c = [p[0] + out[0] * over, top + 0.04 + 0.12 * Math.cos(lean), p[1] + out[2] * over];
        nrm = V.norm([out[0] * Math.sin(lean) + along[0] * sh, Math.cos(lean), out[2] * Math.sin(lean) + along[2] * sh]);
      } else if (how < 0.5) {
        // Standing out from the face: swung on its edge like a door, or leaning out at the top.
        const open = rng.range(0.5, 1.05), off = 0.22 + (k / 2) * Math.sin(open) * 0.85;
        c = [p[0] + out[0] * off, top - down, p[1] + out[2] * off];
        nrm = turn > 0.25
          ? V.norm([out[0] * Math.cos(open), Math.sin(open), out[2] * Math.cos(open)])
          : V.norm([out[0] * Math.cos(open) + along[0] * Math.sin(open) * Math.sign(turn || 1), 0.15, out[2] * Math.cos(open) + along[2] * Math.sin(open) * Math.sign(turn || 1)]);
      } else {
        // Against the stone, a hand's breadth off it and never quite parallel.
        const off = 0.23 + 0.03 + 0.12 * how * how;
        c = [p[0] + out[0] * off, top - down, p[1] + out[2] * off];
        nrm = V.norm([out[0] + along[0] * sh, 0.2 + 0.3 * turn, out[2] + along[2] * sh]);
      }
      let right = V.cross(Y, nrm);
      if (V.len(right) < 0.05) right = along;
      right = V.norm(right);
      const up = V.cross(nrm, right), cr = Math.cos(tw), sr = Math.sin(tw);
      const r2 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
      // Flowers where the light is: high on the plant and on its outer sprays.
      const flower = !ivy && pick < 0.34 + 0.3 * (1 - down / h);
      const sprite = flower ? blooms[Math.floor(ph * blooms.length)] : leaves[Math.floor(ph * leaves.length)];
      geo.card(c, r2, V.cross(nrm, r2), k, k, sprite.uv, {
        mat: set, color: [g * 1.35, g * 1.35, g * 1.25], normal: V.norm([out[0] * 0.7 + nrm[0] * 0.3, 0.55, out[2] * 0.7 + nrm[2] * 0.3]),
        ao: 0.62 + 0.38 * Math.min(1, how + 0.3), sway: [0.2, 0.3], phase: ph,
      });
    }
  }
}

/**
 * A garden wall along [x, z] points, too high to look over, with what grows behind it hanging
 * across its top.
 *
 * @param {object} [o]
 * @param {number} [o.h] its height
 * @param {number|'auto'|null} [o.door] where along its length a door stands (metres from the first
 *   point); 'auto': a wall long enough gets one where its line is straight and the ground level
 * @param {number} [o.doorTint]
 * @param {1|-1|0} [o.street] on which hand the street lies going from the first point to the last (1: right); the
 *   door looks that way and the climber hangs over on that side. 0: no climber.
 * @param {'ivy'|'rose'} [o.climb]
 */
export function gardenWall(world, pts, { h = 2.0, door = 'auto', doorTint = 0x6f8a64, street = 1, climb = 'ivy', tint = 0xfff0d8, seed = 1 } = {}) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  const at = (s) => {
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < s) i++;
    const t = (s - cum[i]) / ((cum[i + 1] - cum[i]) || 1);
    return { p: [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t], t: [(pts[i + 1][0] - pts[i][0]) / (cum[i + 1] - cum[i]), (pts[i + 1][1] - pts[i][1]) / (cum[i + 1] - cum[i])] };
  };
  let doorAt = door;
  if (door === 'auto') {
    doorAt = null;
    // A door's sill cannot slope, nor its lintel bend.
    const fit = (s) => {
      const a = at(s - 1.0), b = at(s + 1.0);
      return a.t[0] * b.t[0] + a.t[1] * b.t[1] > 0.985 && Math.abs(world.heightAt(...a.p) - world.heightAt(...b.p)) < 0.14;
    };
    if (total >= 8.5) doorAt = [0.4, 0.6, 0.5, 0.3, 0.7].map((u) => total * u).find(fit) ?? null;
  }
  // The corners of the line as given: a wall built along a curve comes as many short pieces, and only its real turns are kept.
  const turns = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = at(cum[i] - 1e-3).t, b = at(cum[i] + 1e-3).t;
    if (a[0] * b[0] + a[1] * b[1] < 0.9) turns.push(cum[i]);
  }
  // A stretch of wall from s0 to s1, in steps short enough to follow a curve and sloping ground.
  const run = (s0, s1) => {
    if (s1 - s0 < 0.3) return;
    const stops = [s0, ...turns.filter((c) => c > s0 + 0.3 && c < s1 - 0.3), s1], line = [];
    for (let k = 0; k < stops.length - 1; k++) {
      const n = Math.max(1, Math.round((stops[k + 1] - stops[k]) / 1.1));
      for (let j = k ? 1 : 0; j <= n; j++) line.push(at(stops[k] + ((stops[k + 1] - stops[k]) * j) / n).p);
    }
    wallBody(world, line, { h, t: 0.46, tint });
    if (street && climb) wallClimber(world, at, s0, s1, { h, side: street, set: climb, seed });
  };
  if (doorAt === null) run(0, total);
  else {
    const d = at(doorAt), half = 0.98;
    run(0, doorAt - half);
    run(doorAt + half, total);
    // The door looks to the street: local +z turned to that side.
    const side = street || 1, nx = -d.t[1] * side, nz = d.t[0] * side;
    wallDoor(world, { x: d.p[0], z: d.p[1], rot: Math.atan2(nx, nz), tint: doorTint });
  }
}

/**
 * A boarded yard gate between two points: two leaves of upright boards on stout posts, closed.
 * Fills a gap between two houses that is somebody's own way in.
 */
export function yardGate(world, a, b, { h = 2.15, tint = WEATHERED } = {}) {
  const { geo } = world;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  const y = Math.max(world.heightAt(a[0], a[1]), world.heightAt(b[0], b[1]));
  geo.pushTRS([a[0], y, a[1]], [0, rot, 0]);
  const post = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.8), up: Z, rough: 0.2 };
  for (const x of [0.09, len - 0.09]) geo.beam([x, -0.5, 0], [x, h + 0.22, 0], 0.18, 0.18, post);
  const leaves = len > 2.2 ? 2 : 1, lw = (len - 0.36) / leaves;
  for (let i = 0; i < leaves; i++) {
    const x0 = 0.18 + i * lw + 0.015, x1 = x0 + lw - 0.03, xm = (x0 + x1) / 2;
    // The top of each leaf rises towards the middle of the gate.
    const rise = (x) => h - 0.22 * Math.abs((x - len / 2) / (len / 2));
    geo.mesh([[x0, 0.06, 0], [x1, 0.06, 0], [x1, rise(x1), 0], [xm, rise(xm), 0], [x0, rise(x0), 0]], [[0, 1, 2, 3], [0, 3, 4]], { mat: 'planks', color: tint, uv: (p) => [p[0], p[1]] });
    geo.mesh([[x0, 0.06, -0.04], [x1, 0.06, -0.04], [x1, rise(x1), -0.04], [xm, rise(xm), -0.04], [x0, rise(x0), -0.04]], [[3, 2, 1, 0], [4, 3, 0]], { mat: 'planks', color: tint, uv: (p) => [p[0], p[1]] });
    for (const yy of [0.4, h - 0.55]) geo.box(xm, yy, 0.03, lw - 0.1, 0.1, 0.03, { mat: 'planks', color: dark(tint, 0.85) });
    for (const yy of [0.42, h - 0.53]) geo.box(i === 0 ? x0 + 0.3 : x1 - 0.3, yy, 0.05, 0.6, 0.05, 0.012, { mat: 'iron', color: TINT.iron });
  }
  geo.pop();
  world.collideWall(a[0], a[1], b[0], b[1], 0.3, h);
}

/** An iron railing along [x, z] points: square posts, a top rail and one below it. */
export function railing(world, pts, { h = 1.0 } = {}) {
  const { geo } = world;
  const io = { ...SWEPT, mat: 'iron', color: TINT.iron };
  const at = (p, y) => [p[0], world.heightAt(p[0], p[1]) + y, p[1]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.3));
    for (let k = 0; k <= n; k++) {
      if (k === 0 && i > 0) continue;
      const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      geo.beam(at(p, -0.1), at(p, h + 0.06), 0.035, 0.035, { ...io, up: Z, chamfer: 0, segs: 1 });
      geo.blob(at(p, h + 0.09), 0.03, { mat: 'iron', color: TINT.iron, detail: 0, lump: 0 });
    }
    for (const yy of [h, h * 0.5]) geo.beam(at(a, yy), at(b, yy), 0.03, 0.022, { ...io, up: Y, chamfer: 0, segs: Math.max(1, Math.round(len / 2)) });
    world.collideWall(a[0], a[1], b[0], b[1], 0.2, h);
  }
}

/**
 * A timber landing stage reaching out over the water: a deck of boards on pairs of piles, a bar
 * across its landward end. Local +z points out over the water; (x, z) is where it leaves the land.
 */
export function landingStage(world, { x, z, rot = 0, len = 9, w = 1.9, deck = 0.75, water = 0 }) {
  const { geo } = world;
  const oak = { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.72) };
  world.site(x, z, rot, ({ toWorld }) => {
    // Boards across, in runs: a deck of one piece reads as a table.
    const n = Math.round(len / 0.5);
    for (let i = 0; i < n; i++) {
      const z0 = (i * len) / n, k = 0.82 + 0.3 * (((i * 0.618) % 1));
      geo.box(0, deck - 0.03 + (i % 3) * 0.006, z0 + len / n / 2, w + 0.06 * ((i * 7) % 3), 0.05, len / n - 0.02, { mat: 'planks', color: dark(WEATHERED, k), skip: ['-y'] });
    }
    for (const s of [-1, 1]) {
      geo.beam([s * (w / 2 - 0.12), deck - 0.13, -0.3], [s * (w / 2 - 0.12), deck - 0.13, len], 0.12, 0.16, { ...SWEPT, ...oak, up: Y, segs: 2 });
      for (let k = 0; k * 2.4 <= len + 0.1; k++) {
        const zz = Math.min(len - 0.15, 0.4 + k * 2.4), tall = k % 2 === 1 || zz > len - 0.5;
        geo.cylinder(s * (w / 2 + 0.02), water - 2.4, zz, 0.11, 0.09, deck + 2.4 + (tall ? 0.75 : 0.05), { ...oak, segs: 6 });
      }
    }
    // Nobody but the ferryman goes out on it: a pole across the way, hung on two posts.
    for (const s of [-1, 1]) geo.cylinder(s * (w / 2 + 0.05), deck - 0.6, 0.1, 0.08, 0.07, 1.6, { ...oak, segs: 6 });
    geo.beam([-w / 2 - 0.15, deck + 0.9, 0.1], [w / 2 + 0.15, deck + 0.9, 0.1], 0.07, 0.07, { ...SWEPT, ...oak, up: Y, segs: 1 });
    world.collideBox(...toWorld(0, 0.1), w / 2 + 0.25, 0.25, rot, 1.2);
  }, water);
}

// ---------------------------------------------------------------- goods

/** A packing crate standing at `p` (its foot, in the current transform), `s` metres wide, turned by `turn`. */
export function crateAt(geo, p, s = 0.5, turn = 0, tint = [0.86, 0.8, 0.7]) {
  geo.pushTRS(p, [0, turn, 0]);
  const w = s, h = s * 0.8, d = s * 0.72, y0 = geo.toWorld([0, 0, 0])[1];
  const ao = (q) => 0.7 + 0.3 * Math.min(1, (q[1] - y0) / 0.3);
  // Boards with a finger's gap between them on battens at the corners: what shows through the gaps is the dark inside.
  geo.box(0, h / 2, 0, w - 0.03, h - 0.02, d - 0.03, { mat: 'planks', color: dark(tint, 0.4), skip: ['-y', '+y'], ao });
  for (let i = 0; i < 3; i++) {
    const y = (h * (i + 0.5)) / 3, bh = h / 3 - 0.014;
    for (const z of [-1, 1]) geo.box(0, y, z * (d / 2 - 0.007), w, bh, 0.014, { mat: 'planks', color: dark(tint, 0.9 + 0.07 * ((i * 5 + z + 1) % 3)), skip: ['-x', '+x', z > 0 ? '-z' : '+z'], ao });
    for (const x of [-1, 1]) geo.box(x * (w / 2 - 0.007), y, 0, 0.014, bh, d - 0.02, { mat: 'planks', color: dark(tint, 0.88 + 0.07 * ((i * 3 + x + 1) % 3)), skip: ['-z', '+z', x > 0 ? '-x' : '+x'], ao });
  }
  for (let i = 0; i < 3; i++) geo.box(0, h + 0.004, d * ((i + 0.5) / 3 - 0.5), w + 0.02, 0.016, d / 3 - 0.012, { mat: 'planks', color: dark(tint, 1.0 - 0.08 * (i % 2)), skip: ['-y'] });
  for (const z of [-1, 1]) for (const x of [-1, 1]) geo.box(x * (w / 2 - 0.022), h / 2, z * (d / 2 + 0.006), 0.05, h, 0.016, { mat: 'planks', color: dark(tint, 0.74), skip: ['-y', z > 0 ? '-z' : '+z'], ao });
  geo.pop();
}

/** A round basket at `p`, r across at its rim; `fill` is the colour of what lies heaped in it (null: empty). */
export function basketAt(geo, p, r = 0.24, fill = null, lump = 0.3) {
  // Woven in rounds of darker and paler withies, with a step in its side where the weave changes and a rolled rim.
  // (No more to it than that: a barge carries six of them.)
  const dusk = [0.42, 0.27, 0.11], pale = [0.6, 0.42, 0.19];
  const prof = [[0.7, 0], [0.88, 0.5], [0.84, 0.55], [1.07, 0.98], [0.9, 0.98]].map(([a, y]) => [a * r, y * r]);
  geo.lathe(prof, { at: p, segs: 8, mat: 'paint', crease: 50, colors: (q) => ((q[1] - p[1]) / r < 0.52 ? dusk : pale) });
  geo.lathe([[r * 0.92, r * 0.7], [0.01, r * 0.7]], { at: p, segs: 8, mat: 'paint', color: fill ?? 0x2c2014 });
  if (fill !== null) geo.blob([p[0], p[1] + r * 0.82, p[2]], r * 0.8, { mat: 'paint', color: fill, detail: 1, lump, lumpFreq: 5, scale: [1, 0.55, 1], seed: p[0] * 3.1 + p[2] });
}

/** A full sack standing at `p`: jute, slumped on its own weight, its neck gathered and tied off to one side. */
export function sackAt(geo, p, r = 0.24, tint = 0xcbbd9a) {
  // Jute is the colour of string, darker than the linen the callers think of.
  const jute = dark(Array.from(toLinear(tint)), 0.55), k = hash(p[0] * 3.3, p[2] * 2.1), lean = k * Math.PI * 2;
  geo.blob([p[0], p[1] + r * 0.9, p[2]], r, { mat: 'cloth', color: jute, detail: 1, lump: 0.3, lumpFreq: 2.3, scale: [1.1, 1.1, 0.9], flatBottom: -r * 0.9, seed: p[0] * 1.7 - p[2] });
  const neck = [p[0] + Math.cos(lean) * r * 0.2, p[1] + r * 1.78, p[2] + Math.sin(lean) * r * 0.2];
  geo.lathe([[r * 0.36, 0], [r * 0.15, r * 0.22], [r * 0.3, r * 0.44], [r * 0.2, r * 0.5]], { at: neck, segs: 6, mat: 'cloth', color: dark(jute, 0.9), crease: 40 });
  geo.lathe([[r * 0.18, r * 0.19], [r * 0.18, r * 0.26]], { at: neck, segs: 6, mat: 'paint', color: 0x3c2c1c });
}

/** A coopered barrel at `p`, standing, or lying on its side along local x. */
export function barrelAt(geo, p, r = 0.28, h = 0.8, lying = false) {
  geo.pushTRS(lying ? [p[0], p[1] + r * 1.02, p[2]] : p, lying ? [0, 0, Math.PI / 2] : [0, 0, 0]);
  const y0 = lying ? -h / 2 : 0;
  geo.lathe([[r * 0.84, y0], [r, y0 + h * 0.3], [r * 1.04, y0 + h * 0.5], [r, y0 + h * 0.7], [r * 0.84, y0 + h]], { segs: 10, mat: 'planks', color: 0xc9a880, capTop: true, capBottom: lying });
  for (const t of [0.14, 0.86]) {
    const rr = r * (0.84 + 0.2 * Math.sin(t * Math.PI)) + 0.008;
    geo.lathe([[rr, y0 + h * t - 0.025], [rr, y0 + h * t + 0.025]], { segs: 10, mat: 'iron', color: 0x2a2826 });
  }
  geo.pop();
}

/** An earthenware jug at `p`, `s` tall: glazed from the shoulder up in `glaze`, bare clay below, its handle towards `turn`. */
export function jugAt(geo, p, s = 0.34, glaze = 0x4a6278, turn = 0) {
  const clay = [0.4, 0.19, 0.09], g = Array.from(toLinear(glaze));
  const prof = [[0.2, 0], [0.33, 0.12], [0.4, 0.34], [0.36, 0.56], [0.2, 0.72], [0.16, 0.86], [0.21, 1.0]].map(([r, y]) => [r * s, y * s]);
  geo.lathe(prof, { at: p, segs: 10, mat: 'paint', crease: 60, colors: (q) => ((q[1] - p[1]) / s > 0.3 ? g : clay) });
  geo.lathe([[0.16 * s, 0.9 * s], [0.01, 0.88 * s]], { at: p, segs: 10, mat: 'paint', color: 0x120d0a });
  const hx = Math.cos(turn), hz = Math.sin(turn), at = (o, y) => [p[0] + hx * o * s, p[1] + y * s, p[2] + hz * o * s];
  geo.tube([at(0.19, 0.92), at(0.46, 0.84), at(0.5, 0.6), at(0.38, 0.46)], 0.03 * s, { ...SWEPT, mat: 'paint', color: g, sides: 5, caps: false });
}

/** A wooden pail at `p`: staves and two hoops, with a rope handle. `full`: there is water in it. */
export function pailAt(geo, p, r = 0.15, full = true) {
  geo.lathe([[r * 0.82, 0], [r, r * 1.9], [r * 0.93, r * 1.9], [r * 0.78, r * 0.12]], { at: p, segs: 9, mat: 'planks', color: dark(WEATHERED, 0.95), crease: 50 });
  for (const t of [0.22, 0.8]) geo.lathe([[r * (0.82 + 0.18 * t) + 0.004, r * 1.9 * t - 0.012], [r * (0.82 + 0.18 * t) + 0.004, r * 1.9 * t + 0.012]], { at: p, segs: 9, mat: 'iron', color: 0x2a2826 });
  geo.lathe([[r * 0.9, r * (full ? 1.6 : 0.14)], [0.01, r * (full ? 1.6 : 0.14)]], { at: p, segs: 9, mat: 'paint', color: full ? 0x0d1a1d : 0x40382c });
  const arc = [];
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; arc.push([p[0] + Math.cos(a) * r * 0.95, p[1] + r * 1.86 + Math.sin(a) * r * 0.5, p[2] + (i - 3) * 0.004]); }
  geo.tube(arc, 0.008, { mat: 'paint', color: 0xb8a988, sides: 4, caps: false });
}

// ---------------------------------------------------------------- lit glass

/** The glass a lantern can be of: linear colours that are both the glass by day and its light at night. */
export const GLASS = { amber: [1.0, 0.4, 0.06], rose: [1.0, 0.14, 0.22], green: [0.1, 0.85, 0.3], gold: [1.0, 0.62, 0.15] };

// Glass with a flame behind it that lights nothing but itself: the lanterns of a festoon, a
// candle in a stall's lantern, a lantern on a boat too far out to matter. One material for all of
// them in a world, drawn with everything else. The vertex colour is the glass; aux.w says how
// far the evening must have come before the flame is lit (0 golden hour .. 1 night), so a string
// of them comes on lantern by lantern.
function litGlass(world) {
  if (world.materials.festoon) return;
  const mat = pbr({
    color: 0xffffff, roughness: 0.28, macro: 0, aoGbuffer: 0,
    uniforms: { uFestoon: { value: 1 } },
    hooks: {
      fragmentPars: 'uniform float uFestoon;',
      fragment: /* glsl */ `
      {
        float sbLit = smoothstep( vAux.w, vAux.w + 0.07, uNight );
        float sbFlame = 0.88 + 0.12 * sin( uTime * ( 4.0 + 5.0 * vAux.y ) + vAux.y * 40.0 );
        totalEmissiveRadiance += diffuseColor.rgb * ( sbLit * sbFlame * uFestoon );
        // Unlit it is a piece of coloured glass in the shade of its own cap.
        diffuseColor.rgb *= 0.5;
      }`,
    },
  });
  mat.name = 'festoon';
  mat.userData.castShadow = false;
  world.materials.festoon = mat;
  // About one brightness on the screen all evening, as the windows keep (world.js): following the
  // exposure up, every lantern would burn out to white and the colours of the glass be lost.
  world.onUpdate(() => { mat.userData.uniforms.uFestoon.value = 2.1 / (world.engine.light.cur.exposure || 1); });
}

/**
 * A small lantern that lights itself in the evening and throws no light of its own: a pane box in
 * an iron cage, its top at `p` (in the current transform), hanging from whatever is there.
 * @param {object} [o] from: how far the evening has come when it is lit; glass: its colour (linear)
 * @returns {number[]} the middle of its flame in world coordinates
 */
export function smallLantern(world, p, s = 0.07, { from = 0.22, glass = GLASS.amber } = {}) {
  litGlass(world);
  const { geo } = world;
  const io = { mat: 'iron', color: TINT.iron };
  const hh = s * 1.5;
  geo.box(p[0], p[1] - 0.03 - 2 * hh - 0.01, p[2], 2 * s + 0.02, 0.018, 2 * s + 0.02, io);
  geo.lathe([[s * 1.6, 0], [s * 0.5, 0.07], [0.012, 0.09]], { at: [p[0], p[1] - 0.03, p[2]], segs: 4, crease: 0, ...io });
  geo.box(p[0], p[1] - 0.012, p[2], 0.012, 0.05, 0.012, io);
  geo.box(p[0], p[1] - 0.03 - hh, p[2], 2 * s, 2 * hh, 2 * s, { mat: 'festoon', color: glass, e: [0, from], wobble: 0, ao: 1 });
  return geo.toWorld([p[0], p[1] - 0.03 - hh, p[2]]);
}

/**
 * A string of small glass lanterns between two points ([x, y, z] in the current transform, where
 * it is made fast): a slack line with a lantern every `every` metres, their glass taken in turn
 * from `glass`. They are lit of themselves as the evening comes on, from `from` (0 golden hour ..
 * 1 night), one after another along the string, and throw no light of their own: the colour
 * they bring is their own glow.
 * @returns {number} how many lanterns hang on it
 */
export function festoon(world, a, b, { every = 0.9, glass = [GLASS.amber, GLASS.rose, GLASS.amber, GLASS.green, GLASS.gold], sag = 0.06, from = 0.2, seed = 0 } = {}) {
  litGlass(world);
  const { geo } = world;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(2, Math.round(len / every));
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * len * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  const line = [];
  for (let i = 0; i <= n; i++) line.push(at(i / n));
  geo.tube(line, 0.007, { mat: 'paint', color: 0x2a241c, sides: 3, caps: false });
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.5) / n), k = (i * 7 + seed * 3) % 3, s = 0.055 + 0.011 * k;
    // The glass: a small jar, narrow at the foot; a tin cap over it.
    geo.lathe([[s * 0.5, -s * 3.0], [s * 1.05, -s * 1.7], [s * 0.66, -s * 0.5]], {
      at: p, segs: 6, crease: 40, capBottom: true, mat: 'festoon', color: glass[(i + seed) % glass.length], wobble: 0, ao: 1,
      e: [0, from + 0.1 * ((i * 0.618 + seed * 0.37) % 1)],
    });
    geo.lathe([[s * 0.8, -s * 0.55], [0.008, 0]], { at: p, segs: 6, crease: 0, mat: 'iron', color: TINT.iron, wobble: 0 });
  }
  return n;
}

/**
 * A mast for such strings: a slender pole `h` high in a stone socket, a gilt ball on its top.
 * @returns {number[]} where a string is made fast to it, [x, y, z]
 */
export function festoonMast(world, { x, z, h = 6 }) {
  const { geo } = world, y = world.heightAt(x, z);
  geo.cylinder(x, y - 0.3, z, 0.075, 0.042, h + 0.3, { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.85), segs: 6 });
  geo.lathe([[0.2, -0.1], [0.2, 0.2], [0.12, 0.27], [0.09, 0.27]], { at: [x, y, z], segs: 8, mat: 'freestone', color: 0xe6dccb, crease: 40 });
  geo.blob([x, y + h + 0.05, z], 0.065, { mat: 'paint', color: 0xe2bd62, detail: 0, lump: 0 });
  world.collideCircle(x, z, 0.22, 2);
  return [x, y + h - 0.14, z];
}

const CLOTHS = {
  madder: [0xa8483a, 0xe9dcc0], woad: [0x486a8c, 0xe9dcc0], weld: [0xc9a43c, 0xe9dcc0], moss: [0x5c7a50, 0xe4d9bd], plum: [0x7a4a6a, 0xe6d8c4], plain: [0xd9ccb0, 0xcabd9c],
};
/** The names of the awning cloths a stall may have. */
export const AWNINGS = Object.keys(CLOTHS);
/** What a stall may sell. */
export const WARES = ['bread', 'fruit', 'greens', 'cheese', 'pots', 'cloth', 'fish', 'lamps', 'flowers', 'jugs', 'baskets', 'herbs', 'honey'];

/**
 * A market stall: a board on trestles under a striped awning on four poles, with its wares set out.
 * Local +z is where the customer stands; `w` along the board.
 *
 * @param {object} o x, z, rot; w, d: its size; cloth: one of AWNINGS; wares: one of WARES;
 *   shut: its keeper has gone home, the board is cleared and a sheet tied down over it;
 *   light: a candle lantern hangs from its awning and is lit at dusk
 */
export function stall(world, { x, z, rot = 0, w = 2.7, d = 1.5, cloth = 'madder', wares = 'bread', shut = false, light = false, seed = 0 }) {
  const { geo } = world;
  if (!WARES.includes(wares)) throw new Error(`props: a stall sells no "${wares}"`);
  const rng = new RNG(`stall:${x.toFixed(1)}:${z.toFixed(1)}:${seed}`);
  const [c0, c1] = CLOTHS[cloth] || CLOTHS.plain;
  world.site(x, z, rot, ({ toWorld }) => {
    const hw = w / 2, hd = d / 2, yb = 2.42, yf = 1.98, zf = hd + 0.5, zb = -hd - 0.12;
    const pole = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.9), up: Z, rough: 0.15, chamfer: 0 };
    for (const sx of [-1, 1]) {
      geo.beam([sx * hw, -0.05, -hd], [sx * hw, yb, -hd], 0.07, 0.07, pole);
      geo.beam([sx * hw, -0.05, hd], [sx * hw, yf + 0.11, hd], 0.07, 0.07, pole);
      geo.beam([sx * hw, yb, zb], [sx * hw, yf, zf], 0.05, 0.06, { ...pole, up: Y, segs: 1 });
    }
    for (const [zz, yy] of [[zb, yb], [zf, yf]]) geo.beam([-hw - 0.08, yy - 0.02, zz], [hw + 0.08, yy - 0.02, zz], 0.05, 0.05, { ...pole, up: Y, segs: 1 });
    // The awning: stripes of two cloths, sagging between the poles, with a pointed flap to each stripe.
    const stripes = Math.max(4, Math.round(w / 0.42)), slope = Math.hypot(zf - zb, yb - yf);
    for (let i = 0; i < stripes; i++) {
      const x0 = -hw - 0.1 + ((w + 0.2) * i) / stripes, x1 = -hw - 0.1 + ((w + 0.2) * (i + 1)) / stripes, col = i % 2 ? c1 : c0;
      const sag = (xx, v) => 0.09 * Math.sin(Math.PI * v) * (0.6 + 0.4 * Math.sin(((xx + hw) / w) * Math.PI));
      geo.grid(1, 3, (u, v) => { const xx = x0 + (x1 - x0) * u; return [xx, yb + (yf - yb) * v - sag(xx, v) + 0.035, zb + (zf - zb) * v]; }, {
        mat: 'cloth', color: col, uvFn: (u, v) => [u * (x1 - x0), v * slope], wobble: 0, e: (p) => [0.25 * Math.max(0, Math.sin(Math.PI * ((p[2] - zb) / (zf - zb)))), rng.next()],
      });
      const drop = 0.2 + 0.03 * ((i * 5) % 3), xm = (x0 + x1) / 2;
      geo.mesh([[x0, yf + 0.03, zf], [x1, yf + 0.03, zf], [xm, yf + 0.03 - drop, zf + 0.02]], [[0, 2, 1]], { mat: 'cloth', color: col, wobble: 0, e: (_p, vi) => [vi === 2 ? 0.8 : 0, i * 0.37] });
    }
    // The board, on two trestles, with a cloth hanging before it in the awning's own stripes.
    const top = 0.86, z0 = -hd * 0.25, z1 = hd * 0.95;
    geo.box(0, top - 0.025, (z0 + z1) / 2, w - 0.1, 0.05, z1 - z0, { mat: 'planks', color: dark(WEATHERED, 1.05) });
    for (const sx of [-1, 1]) {
      for (const sz of [z0 + 0.1, z1 - 0.1]) geo.beam([sx * (hw - 0.4) - 0.14 * sx, 0, sz], [sx * (hw - 0.4) + 0.1 * sx, top - 0.05, sz], 0.05, 0.05, { ...pole, up: Z });
      geo.beam([sx * (hw - 0.4), top - 0.09, z0 + 0.08], [sx * (hw - 0.4), top - 0.09, z1 - 0.08], 0.05, 0.07, { ...pole, up: Y, segs: 1 });
    }
    const bands = Math.max(3, Math.round(stripes / 2));
    for (let i = 0; i < bands; i++) {
      const u0 = i / bands, u1 = (i + 1) / bands, hem = 0.6 + 0.05 * ((i * 3 + seed) % 3);
      geo.grid(1, 2, (u, v) => { const uu = u0 + (u1 - u0) * u; return [-hw + 0.08 + (w - 0.16) * uu, top - 0.04 - hem * v, z1 + 0.012 + 0.035 * Math.sin(uu * 13 + seed) * v]; }, {
        mat: 'cloth', color: i % 2 ? c1 : c0, wobble: 0, e: (p) => [p[1] < top - 0.3 ? 0.15 : 0, 0.3],
      });
    }
    if (shut) {
      // Cleared for the night: a sheet thrown over what was left on the board and tied down, a crate pushed under it.
      geo.grid(6, 4, (u, v) => {
        const xx = -hw + 0.12 + (w - 0.24) * u, over = Math.sin(Math.PI * v), lump = 0.1 + 0.09 * Math.sin(u * 9 + seed) * Math.sin(u * 4.1 + 1);
        return [xx, top + 0.01 + over * (0.16 + lump) - (v < 0.5 ? 0 : 0.3 * (v - 0.5) * 2 * (1 - over)), z0 + 0.03 + (z1 - z0 + 0.06) * v];
      }, { mat: 'cloth', color: 0xa39a80, wobble: 0 });
      crateAt(geo, [hw * 0.35, 0, (z0 + z1) / 2], 0.5, 0.15);
    } else setOut(world, rng, wares, { x0: -hw + 0.18, x1: hw - 0.18, z0: z0 + 0.14, z1: z1 - 0.12, y: top, yb, zb, hw });
    if (light) {
      const lx = (seed % 2 ? 1 : -1) * (hw - 0.4);
      geo.tube([[lx, yf - 0.04, zf - 0.02], [lx, yf - 0.24, zf - 0.02]], 0.006, { mat: 'iron', color: TINT.iron, sides: 4, caps: false });
      smallLantern(world, [lx, yf - 0.24, zf - 0.02], 0.065, { from: 0.2 + 0.06 * (seed % 3) });
    }
    world.collideBox(...toWorld(0, 0.1), hw + 0.12, hd + 0.2, rot, 1.4);
  });
}

// One plant of the plants atlas as two crossed cards `tall` metres high, in the current transform: what stands in a pail, a pot or a trough.
function sprig(world, name, p, tall, rng) {
  const set = atlas(world, 'plants');
  if (!set) return;
  const sprite = set.sprites.find((q) => q.name.toLowerCase().includes(name));
  if (!sprite) throw new Error(`props: no plant sprite matching "${name}"`);
  const a = rng.range(0, Math.PI), k = tall / sprite.sizeMeters[1];
  for (let i = 0; i < 2; i++) {
    const ang = a + i * Math.PI * 0.5, right = [Math.cos(ang), 0, Math.sin(ang)];
    world.geo.card(p, right, Y, sprite.sizeMeters[0] * k, sprite.sizeMeters[1] * k, sprite.uv, {
      mat: 'plants', pivot: [0.5, 0], sway: [0, 0.6], phase: rng.next(), normal: [-right[2] * 0.35, 0.9, right[0] * 0.35], ao: 0.95,
    });
  }
}

// What a stall sells, set out on its board between x0..x1 and z0..z1 at height y.
function setOut(world, rng, wares, { x0, x1, z0, z1, y, yb, zb, hw }) {
  const { geo } = world;
  const spot = (i, n, row = 0.5) => [x0 + ((x1 - x0) * (i + 0.5)) / n + rng.range(-0.03, 0.03), y, z0 + (z1 - z0) * row + rng.range(-0.04, 0.04)];
  if (wares === 'bread') {
    for (let i = 0; i < 9; i++) {
      const p = spot(i % 5, 5, i < 5 ? 0.3 : 0.75), long = rng.chance(0.5);
      geo.blob([p[0], p[1] + 0.055, p[2]], 0.1, { mat: 'paint', color: [0xc98a4a, 0xb5763a, 0xd6a05a][i % 3], detail: 1, lump: 0.12, scale: long ? [1.7, 0.6, 0.75] : [1, 0.62, 1], seed: i * 3.3 });
    }
    basketAt(geo, [x1 - 0.2, y, z0 + 0.1], 0.2, 0xcf9a55, 0.4);
  } else if (wares === 'fruit' || wares === 'greens') {
    const kinds = wares === 'fruit' ? [0xb8402e, 0x8fa33a, 0xd0a23a, 0x7a2e3a] : [0x5f8a3a, 0x9bb04a, 0xc9c9a8, 0xb5642e];
    for (let i = 0; i < 4; i++) {
      const p = spot(i, 4, 0.5);
      // A shallow box tipped towards the customer, heaped.
      geo.pushTRS([p[0], y + 0.02, p[2]], [0.22, rng.range(-0.08, 0.08), 0]);
      geo.box(0, 0.06, 0, 0.5, 0.12, 0.42, { mat: 'planks', color: [0.86, 0.8, 0.7], skip: ['+y'] });
      geo.blob([0, 0.1, 0], 0.2, { mat: 'paint', color: kinds[i], detail: 1, lump: 0.4, lumpFreq: 7, scale: [1.12, 0.42, 0.92], seed: i * 5.1 + x0 });
      for (let k = 0; k < 3; k++) geo.blob([rng.range(-0.15, 0.15), 0.17, rng.range(-0.1, 0.12)], 0.045, { mat: 'paint', color: kinds[i], detail: 0, lump: 0.1 });
      geo.pop();
    }
  } else if (wares === 'cheese') {
    // Wheels with a rind: rounded at the shoulder, waxed in three colours, one cut open.
    for (let i = 0; i < 5; i++) {
      const p = spot(i % 3, 3, i < 3 ? 0.35 : 0.75), r = rng.range(0.13, 0.19), h = rng.range(0.08, 0.12), rind = [0xd9a441, 0xb5642e, 0xe6c56e][i % 3];
      geo.lathe([[r * 0.9, 0], [r, h * 0.2], [r, h * 0.8], [r * 0.9, h], [0.01, h * 1.02]], { at: p, segs: 14, mat: 'paint', color: rind, crease: 50 });
      if (i === 1) geo.lathe([[r * 0.66, 0], [r * 0.74, h * 0.16], [r * 0.74, h * 0.7], [r * 0.66, h * 0.84], [0.01, h * 0.86]], { at: [p[0], p[1] + h, p[2]], segs: 14, arc: [0.5, Math.PI * 2 - 0.5], mat: 'paint', color: 0xf0dd9a, crease: 50 });
    }
  } else if (wares === 'pots') {
    for (let i = 0; i < 6; i++) {
      const p = spot(i % 4, 4, i < 4 ? 0.4 : 0.78), s = rng.range(0.75, 1.2), glaze = [TINT.pot, 0x7a8a5a, 0xc9a25a, 0x4a6278][i % 4];
      geo.lathe([[0.07 * s, 0], [0.12 * s, 0.07 * s], [0.13 * s, 0.16 * s], [0.07 * s, 0.25 * s], [0.085 * s, 0.3 * s]], { at: p, segs: 8, mat: 'paint', color: glaze, crease: 60 });
    }
  } else if (wares === 'cloth') {
    for (let i = 0; i < 5; i++) {
      const p = spot(i, 5, 0.35), col = [0xa8483a, 0x486a8c, 0xc9a43c, 0x5c7a50, 0xe4d9bd][i];
      geo.pushTRS([p[0], y + 0.07, p[2]], [0, rng.range(-0.2, 0.2), Math.PI / 2]);
      geo.cylinder(0, -0.32, 0, 0.07, 0.07, 0.64, { mat: 'cloth', color: col, segs: 8, capBottom: true });
      geo.pop();
    }
    for (let i = 0; i < 2; i++) { const p = spot(i, 2, 0.8); for (let k = 0; k < 3; k++) geo.box(p[0], y + 0.025 + k * 0.05, p[2], 0.42 - k * 0.02, 0.05, 0.3, { mat: 'cloth', color: [0xd9ccb0, 0x7a4a6a, 0x486a8c][(i + k) % 3] }); }
  } else if (wares === 'fish') {
    geo.box((x0 + x1) / 2, y + 0.02, (z0 + z1) / 2, x1 - x0, 0.04, z1 - z0, { mat: 'flagstone', color: 0xd9dde0 });
    for (let i = 0; i < 8; i++) {
      const p = spot(i % 4, 4, i < 4 ? 0.35 : 0.72);
      geo.blob([p[0], p[1] + 0.06, p[2]], 0.16, { mat: 'iron', color: [0.75, 0.8, 0.86], detail: 1, lump: 0.08, scale: [1.5, 0.22, 0.42], seed: i * 2.2 });
    }
  } else if (wares === 'lamps') {
    // A lamp-seller: lanterns hanging in a row from the awning's back pole and standing on the board; at dusk he lights them.
    for (let i = 0; i < 5; i++) {
      const xx = -hw + 0.3 + ((2 * hw - 0.6) * i) / 4, drop = 0.28 + 0.12 * ((i * 3) % 3);
      geo.tube([[xx, yb - 0.04, zb + 0.05], [xx, yb - drop, zb + 0.05]], 0.006, { mat: 'iron', color: TINT.iron, sides: 4, caps: false });
      smallLantern(world, [xx, yb - drop, zb + 0.05], 0.06 + 0.01 * (i % 2), { from: 0.2 + 0.03 * i, glass: [GLASS.amber, GLASS.gold, GLASS.rose, GLASS.amber, GLASS.green][i] });
    }
    // (A lantern's foot is 0.26 below the point it hangs from.)
    for (let i = 0; i < 3; i++) { const p = spot(i, 3, 0.5); smallLantern(world, [p[0], y + 0.26, p[2]], 0.07, { from: 0.24 + 0.04 * i }); }
  } else if (wares === 'flowers') {
    // Cut flowers standing in pails, the tall ones at the back.
    const kinds = ['delphinium', 'foxglove', 'coneflower', 'rudbeckia', 'daisy', 'lavender', 'hollyhock'];
    for (let i = 0; i < 7; i++) {
      const back = i < 3, p = spot(back ? i : i - 3, back ? 3 : 4, back ? 0.25 : 0.72);
      pailAt(geo, p, 0.12, false);
      sprig(world, kinds[(i + Math.floor(rng.next() * 3)) % kinds.length], [p[0], p[1] + 0.16, p[2]], back ? 0.6 : 0.42, rng);
    }
  } else if (wares === 'jugs') {
    const glazes = [0x4a6278, 0x7a8a5a, 0xb5623c, 0xc9a25a, 0x5a3d2a];
    for (let i = 0; i < 7; i++) {
      const p = spot(i % 4, 4, i < 4 ? 0.32 : 0.76), s = i < 4 ? rng.range(0.3, 0.38) : rng.range(0.2, 0.26);
      jugAt(geo, p, s, glazes[i % glazes.length], rng.range(0, Math.PI * 2));
    }
  } else if (wares === 'baskets') {
    // Nested in stacks, with the largest at the bottom, and one of each size standing by itself.
    for (let i = 0; i < 2; i++) { const p = spot(i, 3, 0.4); for (let k = 0; k < 2; k++) basketAt(geo, [p[0], p[1] + k * 0.13, p[2]], 0.24 - k * 0.04, null); }
    basketAt(geo, spot(2, 3, 0.45), 0.2, 0xcf9a55, 0.3);
    for (let i = 0; i < 2; i++) {
      const xx = -hw + 0.7 + (2 * hw - 1.4) * i;
      geo.tube([[xx, yb - 0.04, zb + 0.05], [xx, yb - 0.34, zb + 0.05]], 0.006, { mat: 'paint', color: 0xb8a988, sides: 4, caps: false });
      basketAt(geo, [xx, yb - 0.34 - 0.2, zb + 0.05], 0.17 + 0.03 * i, null);
    }
  } else if (wares === 'herbs') {
    // Bunches drying head down from the back pole; pots of the living plant on the board.
    for (let i = 0; i < 7; i++) {
      const xx = -hw + 0.3 + ((2 * hw - 0.6) * i) / 6, len = 0.26 + 0.08 * ((i * 5) % 3);
      geo.blob([xx, yb - 0.1 - len / 2, zb + 0.05], 0.085, { mat: 'paint', color: [0x6d7a44, 0x8a8f5a, 0x7a6a8a, 0x5f7040][i % 4], detail: 0, lump: 0.3, scale: [0.8, len / 0.17, 0.8], seed: i * 1.9 });
    }
    const kinds = ['lavender', 'catmint', 'fern', 'geranium', 'catmint'];
    for (let i = 0; i < 5; i++) {
      const p = spot(i, 5, 0.55);
      geo.lathe([[0.07, 0], [0.11, 0.16], [0.12, 0.17], [0.1, 0.17]], { at: p, segs: 8, mat: 'paint', color: TINT.pot });
      sprig(world, kinds[i], [p[0], p[1] + 0.15, p[2]], 0.22, rng);
    }
  } else if (wares === 'honey') {
    // Jars in rows with a cloth tied over each, the comb in a dish, and a straw skep to say whose it is.
    for (let i = 0; i < 9; i++) {
      const p = spot(i % 5, 5, i < 5 ? 0.3 : 0.7), amber = [0xc9861f, 0xb06a12, 0xdba23a][i % 3];
      geo.lathe([[0.05, 0], [0.06, 0.02], [0.06, 0.1], [0.045, 0.12]], { at: p, segs: 8, mat: 'paint', color: amber, crease: 50 });
      geo.lathe([[0.052, 0.115], [0.056, 0.135], [0.01, 0.145]], { at: p, segs: 8, mat: 'cloth', color: 0xd9ccb0, crease: 60 });
    }
    const sk = [x1 - 0.22, y, z0 + 0.14], coil = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; coil.push([Math.max(0.02, 0.17 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.4))) + (k % 2 ? 0.01 : 0)), t * 0.34]); }
    geo.lathe(coil, { at: sk, segs: 9, mat: 'planks', color: [1.25, 1.2, 0.72], crease: 80, capTop: true });
  }
}

// A spoked cart wheel on its axle along local x, its hub at `c` (in the current transform).
function wheelAt(geo, c, R, oak) {
  geo.pushTRS(c, [0, 0, Math.PI / 2]);
  geo.lathe([[R - 0.07, -0.03], [R, -0.03], [R, 0.03], [R - 0.07, 0.03], [R - 0.07, -0.03]], { segs: 16, crease: 30, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.8) });
  geo.cylinder(0, -0.07, 0, 0.07, 0.07, 0.14, { segs: 8, capBottom: true, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.7) });
  geo.pop();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    geo.beam(c, [c[0], c[1] + Math.cos(a) * (R - 0.06), c[2] + Math.sin(a) * (R - 0.06)], 0.035, 0.05, { ...oak, up: [1, 0, 0], chamfer: 0, caps: false, segs: 1 });
  }
}

/**
 * A two-wheeled hand cart, resting on its legs with the shafts up. Local +z is the way it would be pushed.
 * load: 'sacks' | 'barrels' | 'crates' | null; y: what it stands on, where that is not the ground (a bridge's deck)
 */
export function handcart(world, { x, z, rot = 0, load = 'sacks', y = world.heightAt(x, z) }) {
  const { geo } = world;
  const rng = new RNG(`cart:${x.toFixed(1)}:${z.toFixed(1)}`);
  const oak = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.85), rough: 0.15 };
  world.site(x, z, rot, ({ toWorld }) => {
    const R = 0.48, bed = R + 0.12, bw = 0.95, bl = 1.7;
    for (const s of [-1, 1]) {
      wheelAt(geo, [s * (bw / 2 + 0.09), R, 0], R, oak);
      // Side boards, and the shafts running on behind into handles.
      geo.box(s * (bw / 2), bed + 0.17, 0, 0.03, 0.3, bl, { mat: 'planks', color: WEATHERED });
      geo.beam([s * (bw / 2 - 0.04), bed - 0.03, bl / 2], [s * (bw / 2 - 0.1), bed + 0.16, -bl / 2 - 0.85], 0.06, 0.06, { ...oak, up: Y, segs: 1 });
      geo.beam([s * (bw / 2 - 0.2), 0, -bl / 2 + 0.15], [s * (bw / 2 - 0.12), bed, -bl / 2 + 0.28], 0.05, 0.05, { ...oak, up: Z, segs: 1 });
    }
    geo.box(0, bed, 0, bw, 0.04, bl, { mat: 'planks', color: dark(WEATHERED, 0.9) });
    geo.box(0, bed + 0.17, bl / 2, bw, 0.3, 0.03, { mat: 'planks', color: WEATHERED });
    if (load === 'sacks') for (const [sx, sz] of [[-0.22, 0.45], [0.2, 0.1], [-0.15, -0.35], [0.22, -0.5]]) sackAt(geo, [sx, bed + 0.02, sz], rng.range(0.2, 0.25));
    else if (load === 'barrels') for (const sz of [0.42, -0.28]) barrelAt(geo, [0, bed + 0.02, sz], 0.3, 0.7);
    else if (load === 'crates') { crateAt(geo, [-0.2, bed + 0.02, 0.4], 0.46, 0.1); crateAt(geo, [0.2, bed + 0.02, -0.25], 0.5, -0.2); crateAt(geo, [-0.16, bed + 0.4, 0.36], 0.4, 0.3); }
    world.collideBox(...toWorld(0, -0.2), bw / 2 + 0.16, bl / 2 + 0.5, rot, 1.2);
  }, y);
}

/**
 * A carrier's waggon standing unhitched: four wheels, a long bed between raved sides, its pole
 * resting on the ground before it. Local +z is the way it is drawn. load: 'barrels' | 'sacks' | 'hay' | null
 */
export function waggon(world, { x, z, rot = 0, load = 'barrels' }) {
  const { geo } = world;
  const rng = new RNG(`waggon:${x.toFixed(1)}:${z.toFixed(1)}`);
  const oak = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.82), rough: 0.15 };
  world.site(x, z, rot, ({ toWorld }) => {
    const Rf = 0.44, Rb = 0.56, bed = 0.86, bw = 1.15, bl = 3.1;
    for (const s of [-1, 1]) {
      wheelAt(geo, [s * (bw / 2 + 0.12), Rf, bl / 2 - 0.55], Rf, oak);
      wheelAt(geo, [s * (bw / 2 + 0.12), Rb, -bl / 2 + 0.6], Rb, oak);
      // The side: a top rail on staves that lean outwards, boarded half-way up.
      geo.beam([s * (bw / 2 + 0.14), bed + 0.62, -bl / 2], [s * (bw / 2 + 0.14), bed + 0.62, bl / 2], 0.06, 0.06, { ...oak, up: Y, segs: 2 });
      for (let k = 0; k <= 5; k++) { const zz = -bl / 2 + 0.08 + ((bl - 0.16) * k) / 5; geo.beam([s * (bw / 2), bed, zz], [s * (bw / 2 + 0.14), bed + 0.62, zz], 0.045, 0.045, { ...oak, up: Z, chamfer: 0, segs: 1 }); }
      geo.box(s * (bw / 2 + 0.035), bed + 0.17, 0, 0.025, 0.3, bl, { mat: 'planks', color: WEATHERED });
    }
    geo.box(0, bed, 0, bw, 0.05, bl, { mat: 'planks', color: dark(WEATHERED, 0.9) });
    for (const zz of [bl / 2 - 0.55, -bl / 2 + 0.6]) geo.beam([-bw / 2 - 0.1, zz > 0 ? Rf : Rb, zz], [bw / 2 + 0.1, zz > 0 ? Rf : Rb, zz], 0.09, 0.09, { ...oak, up: Y, segs: 1 });
    for (const zz of [bl / 2 - 0.55, -bl / 2 + 0.6]) geo.box(0, ((zz > 0 ? Rf : Rb) + bed) / 2, zz, 0.5, bed - (zz > 0 ? Rf : Rb), 0.12, { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.75) });
    // The pole, let down, with the bar the horses are hitched to.
    geo.beam([0, Rf, bl / 2 - 0.5], [0, 0.07, bl / 2 + 2.3], 0.07, 0.08, { ...oak, up: Y, segs: 1 });
    geo.beam([-0.55, 0.3, bl / 2 + 1.45], [0.55, 0.3, bl / 2 + 1.45], 0.05, 0.06, { ...oak, up: Y, segs: 1 });
    if (load === 'barrels') {
      for (let i = 0; i < 4; i++) barrelAt(geo, [(i % 2 ? 0.27 : -0.27), bed + 0.03, -bl / 2 + 0.55 + i * 0.6], 0.29, 0.74);
      barrelAt(geo, [0, bed + 0.03, bl / 2 - 0.45], 0.27, 0.9, true);
    } else if (load === 'sacks') {
      for (let i = 0; i < 8; i++) sackAt(geo, [rng.range(-0.3, 0.3), bed + 0.03 + (i > 4 ? 0.36 : 0), -bl / 2 + 0.45 + (i % 5) * 0.55], rng.range(0.22, 0.27), [0xcbbd9a, 0xbfae88, 0xd6c9a8][i % 3]);
    } else if (load === 'hay') {
      geo.blob([0, bed + 0.75, 0], 0.9, { mat: 'shakes', color: [1.5, 1.34, 0.76], detail: 2, lump: 0.25, lumpFreq: 2.2, scale: [0.82, 0.95, 1.85], flatBottom: -0.7, seed: x });
    } else if (load !== null) throw new Error(`props: a waggon carries no "${load}"`);
    world.collideBox(...toWorld(0, 0), bw / 2 + 0.25, bl / 2 + 0.1, rot, 1.6);
    world.collideBox(...toWorld(0, bl / 2 + 1.2), 0.6, 1.15, rot, 0.5);
  });
}

// ---------------------------------------------------------------- cloth in the air

/**
 * The wash on a line from one house wall to another, high over the lane: a rope from `a` to `b`
 * ([x, y, z] where it is made fast) with shirts and sheets pegged along it.
 * hooks: draw the iron ring it is tied to at each end (default true).
 */
export function washingAcross(world, a, b, { seed = 0, hooks = true } = {}) {
  const { geo } = world;
  const rng = new RNG(`wash:${a[0].toFixed(1)}:${a[2].toFixed(1)}:${seed}`);
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const rot = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  geo.pushTRS([a[0], 0, a[2]], [0, rot, 0]);
  const lineY = (lx) => a[1] + (b[1] - a[1]) * (lx / len) - 0.05 * len * 0.35 * (1 - (2 * lx / len - 1) ** 2);
  const rope = [];
  for (let i = 0; i <= 10; i++) { const lx = (i / 10) * len; rope.push([lx, lineY(lx), 0]); }
  geo.tube(rope, 0.008, { mat: 'paint', color: 0xcabd9c, sides: 4, caps: false });
  if (hooks) {
    // Made fast at each end to a ring on a spike driven into the wall.
    for (const [lx, sg] of [[0, 1], [len, -1]]) {
      const y = lx ? b[1] : a[1], ring = [];
      for (let k = 0; k < 6; k++) { const an = (k / 6) * Math.PI * 2; ring.push([lx + sg * (0.04 + Math.cos(an) * 0.035), y + Math.sin(an) * 0.035, 0]); }
      geo.tube(ring, 0.007, { mat: 'iron', color: TINT.iron, sides: 4, closed: true, caps: false });
      geo.box(lx - sg * 0.03, y, 0, 0.14, 0.022, 0.022, { mat: 'iron', color: TINT.iron });
    }
  }
  // Mostly unbleached linen, which takes the light; now and then a blue apron or a red kerchief.
  const linen = [0xd6cdb8, 0xcfc6b0, 0xd9d0bc, 0xc4baa2, 0xd6cdb8, 0xcfc6b0, 0x5f748a, 0xa8584a, 0xc9a24e];
  let lx = 0.3 + rng.range(0, 0.2);
  while (lx < len - 0.55) {
    // Shirts and stockings more than sheets: a line of many small things reads as a household's wash.
    const sheet = rng.chance(0.2), cw = sheet ? rng.range(0.95, 1.3) : rng.range(0.32, 0.7), ch = sheet ? rng.range(0.9, 1.15) : rng.range(0.45, 0.85), col = rng.pick(linen);
    if (lx + cw > len - 0.25) break;
    const x0 = lx, ph = rng.range(0, 6), belly = rng.range(0.07, 0.14), folds = (cw / rng.range(0.2, 0.3)) * Math.PI * 2, skew = rng.range(-0.12, 0.12);
    const nu = Math.max(4, Math.round(cw / 0.12));
    geo.grid(nu, 4, (u, v) => [
      x0 + u * cw + Math.sin(v * 2.2 + ph) * 0.03 * v + skew * v * ch,
      lineY(x0 + u * cw) - 0.035 * Math.sin(u * Math.PI * 2) ** 2 * (1 - v) - v * ch * (1 + 0.1 * Math.sin(u * 5.1 + ph)),
      Math.sin(u * 3.4 + ph) * belly * v + Math.sin(u * folds + ph * 2) * 0.05 * (0.25 + 0.75 * v),
    ], { mat: 'cloth', color: col, wobble: 0, e: (p) => [Math.min(1, Math.max(0, (lineY(p[0]) - p[1]) / ch)) * 0.9, ph / 6] });
    lx += cw + rng.range(0.06, 0.22);
  }
  geo.pop();
}

/**
 * A sail of striped cloth stretched over a corner of a square: made fast along a wall from `a`
 * to `b` ([x, y, z]) and carried out `out` metres to two poles standing on the ground, lower
 * than the wall's end, so the rain runs off. `n` is the way out from the wall, [x, z].
 * @returns {number[][]} the feet of its two poles as [x, z]
 */
export function sailAwning(world, a, b, n, { out = 4, drop = 0.9, cloth = 'weld', seed = 0 } = {}) {
  const { geo } = world;
  const [c0, c1] = CLOTHS[cloth] || CLOTHS.plain;
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), stripes = Math.max(5, Math.round(len / 0.55));
  const pt = (u, v) => {
    const sag = 0.16 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + 0.06 * Math.sin(Math.PI * u) * v;
    return [a[0] + (b[0] - a[0]) * u + n[0] * out * v, a[1] + (b[1] - a[1]) * u - drop * v - sag, a[2] + (b[2] - a[2]) * u + n[1] * out * v];
  };
  for (let i = 0; i < stripes; i++) {
    const u0 = i / stripes, u1 = (i + 1) / stripes;
    geo.grid(1, 5, (u, v) => pt(u0 + (u1 - u0) * u, v), { mat: 'cloth', color: i % 2 ? c1 : c0, wobble: 0, uvFn: (u, v) => [u * (len / stripes), v * out], e: (p, vi) => [0.3 * Math.sin(Math.PI * (Math.floor(vi / 2) / 5)), seed * 0.1 + i * 0.07] });
    const p0 = pt(u0, 1), p1 = pt(u1, 1), pm = pt((u0 + u1) / 2, 1);
    geo.mesh([p0, p1, [pm[0] + n[0] * 0.02, pm[1] - 0.24, pm[2] + n[1] * 0.02]], [[0, 2, 1]], { mat: 'cloth', color: i % 2 ? c1 : c0, wobble: 0, e: (_p, vi) => [vi === 2 ? 0.8 : 0, i * 0.31] });
  }
  const feet = [];
  const pole = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.88), up: Z, rough: 0.15, chamfer: 0 };
  for (const u of [0, 1]) {
    const p = pt(u, 1), gy = world.heightAt(p[0], p[2]);
    geo.beam([p[0], gy - 0.1, p[2]], [p[0], p[1] + 0.12, p[2]], 0.08, 0.08, pole);
    // A guy rope from the pole's head out to a peg.
    const peg = [p[0] + n[0] * 1.1, gy + 0.03, p[2] + n[1] * 1.1];
    geo.tube([[p[0], p[1] + 0.05, p[2]], peg], 0.008, { mat: 'paint', color: 0xcabd9c, sides: 3, caps: false });
    world.collideCircle(p[0], p[2], 0.14, 2);
    feet.push([p[0], p[2]]);
  }
  geo.beam(pt(0, 1).map((v, k) => (k === 1 ? v + 0.02 : v)), pt(1, 1).map((v, k) => (k === 1 ? v + 0.02 : v)), 0.05, 0.05, { ...pole, up: Y, segs: 2 });
  return feet;
}

/**
 * A long forked pennant flying from a spike: its hoist hangs down from `p` ([x, y, z], the top of
 * the staff), its fly streams down the evening's wind and ends in two tails. `staff`: how far
 * its own staff goes on below the cloth, down to whatever it stands on.
 */
export function pennant(world, p, { len = 2.2, w = 0.5, color = 0xa8483a, seed = 0, staff = 0.2 } = {}) {
  const { geo } = world;
  // The wind of the evening blows this way (see globals.js uWind): the cloth lies along it and waves across it.
  const wx = 0.8, wz = 0.6;
  // u: along the fly; t: from the middle of the cloth (0) to its edge (1); side: the upper or the lower half.
  const pt = (u, t, side) => {
    const wave = Math.sin(u * 7.5 + seed) * 0.11 * u, droop = 0.34 * u * u * len;
    const half = (w / 2) * (1 - 0.5 * u), fork = u > 0.6 ? ((u - 0.6) / 0.4) * half * 0.85 : 0;
    return [p[0] + wx * u * len - wz * wave, p[1] - 0.1 - w / 2 + side * (fork + (half - fork) * t) - droop, p[2] + wz * u * len + wx * wave];
  };
  for (const side of [1, -1]) {
    geo.grid(7, 1, (u, v) => pt(u, v, side), {
      mat: 'cloth', color, wobble: 0, flip: side < 0,
      // The farther from the staff, the more the wind has of it.
      e: (q) => [Math.min(1, Math.hypot(q[0] - p[0], q[2] - p[2]) / len) * 1.6, seed * 0.13],
    });
  }
  geo.tube([[p[0], p[1] - w - staff, p[2]], [p[0], p[1] + 0.05, p[2]]], 0.012, { mat: 'iron', color: TINT.iron, sides: 4 });
}

// ---------------------------------------------------------------- on squares and look-outs

/**
 * A clipped tree in a tub: a ball of small leaves on a clean stem, in a painted wooden tub with
 * a knob on each corner. Stands on the ground at (x, z); `s` scales it (1: its top head-high and a half).
 */
export function pottedTree(world, { x, z, rot = 0, s = 1, tub = [0.4, 0.62, 0.5], seed = 0 }) {
  const { geo } = world;
  const rng = new RNG(`potted:${x.toFixed(1)}:${z.toFixed(1)}:${seed}`);
  const set = atlas(world, 'leaves_linden');
  world.site(x, z, rot, () => {
    const w = 0.6 * s, h = 0.54 * s, post = dark(tub, 0.8);
    geo.box(0, h / 2 + 0.03, 0, w, h, w, { mat: 'planks', color: tub, skip: ['-y', '+y'] });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        geo.box((sx * w) / 2, h / 2 + 0.05, (sz * w) / 2, 0.075, h + 0.1, 0.075, { mat: 'planks', color: post, skip: ['-y'] });
        geo.blob([(sx * w) / 2, h + 0.15, (sz * w) / 2], 0.05, { mat: 'planks', color: post, detail: 0, lump: 0 });
      }
    }
    geo.box(0, h - 0.05, 0, w - 0.03, 0.02, w - 0.03, { mat: 'soil', color: 0x6a5a4a, skip: ['-y', '+x', '-x', '+z', '-z'] });
    const top = h + 1.0 * s, r = 0.5 * s, c = [0, top + r * 0.72, 0];
    geo.tube([[0, h - 0.06, 0], [0.025 * s, h + 0.5 * s, 0.012 * s], [0, top + 0.1, 0]], 0.034 * s, { ...SWEPT, mat: 'bark', color: 0xd9d0c0, sides: 5, caps: false });
    // A dark heart, so that no sky shows through the ball; the leaves are sprays half their own size, as on bay or box.
    geo.blob(c, r * 0.76, { mat: 'paint', color: 0x1b2412, detail: 1, lump: 0.1, seed: x + z });
    if (!set) return;
    const tone = [0.56 * rng.range(0.9, 1.08), 0.8, 0.46 * rng.range(0.9, 1.1)];
    const n = Math.round(64 * s);
    for (let i = 0; i < n; i++) {
      const d = unit(rng);
      if (d[1] < -0.55) d[1] = -d[1];
      const p = [c[0] + d[0] * r * 0.82, c[1] + d[1] * r * 0.82, c[2] + d[2] * r * 0.82];
      const wild = unit(rng), nrm = V.norm([d[0] + wild[0] * 0.45, d[1] + wild[1] * 0.45, d[2] + wild[2] * 0.45]);
      let right = V.cross(Y, nrm);
      if (V.len(right) < 0.05) right = [1, 0, 0];
      right = V.norm(right);
      const up = V.cross(nrm, right), roll = rng.range(0, Math.PI * 2), cr = Math.cos(roll), sr = Math.sin(roll);
      const r2 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
      const size = rng.range(0.18, 0.27) * s, g = rng.range(0.85, 1.08), sprite = set.sprites[Math.floor(rng.next() * set.sprites.length)];
      geo.card(p, r2, V.cross(nrm, r2), size, size, sprite.uv, {
        mat: 'crown_linden', color: [g * tone[0], g * tone[1], g * tone[2]], normal: V.norm([d[0] * 0.8, d[1] * 0.8 + 0.3, d[2] * 0.8]),
        ao: 0.55 + 0.45 * (d[1] * 0.5 + 0.5), phase: rng.next(), sway: [0.2, 0.2],
      });
    }
  });
  world.collideCircle(x, z, 0.44 * s, 1.3);
}

/** A stone trough of flowers, `len` long along local x. plants: names of sprites of the plants atlas, set out in turn. */
export function planter(world, { x, z, rot = 0, len = 1.3, plants = ['geranium', 'lavender', 'catmint'], seed = 0 }) {
  const { geo } = world;
  const rng = new RNG(`planter:${x.toFixed(1)}:${z.toFixed(1)}:${seed}`);
  world.site(x, z, rot, ({ toWorld }) => {
    const d = 0.44, h = 0.4, st = { mat: 'freestone', color: 0xe2d8c8 };
    for (const sx of [-1, 1]) geo.box(sx * (len / 2 - 0.18), 0.03, 0, 0.22, 0.08, d - 0.08, { ...st, color: 0xd4cab8, skip: ['-y'] });
    geo.box(0, h / 2 + 0.06, 0, len, h, d, { ...st, skip: ['-y', '+y'], ao: (p) => 0.75 + 0.25 * Math.min(1, (p[1] - geo.toWorld([0, 0, 0])[1]) / 0.3) });
    // Its rim, four stones wide enough to show the trough is hollow, and the earth a finger below it.
    for (const sz of [-1, 1]) geo.box(0, h + 0.05, sz * (d / 2 - 0.035), len, 0.02, 0.07, { ...st, skip: ['-y'] });
    for (const sx of [-1, 1]) geo.box(sx * (len / 2 - 0.035), h + 0.05, 0, 0.07, 0.02, d - 0.14, { ...st, skip: ['-y'] });
    geo.box(0, h + 0.02, 0, len - 0.12, 0.02, d - 0.12, { mat: 'soil', color: 0x6a5a4a, skip: ['-y', '+x', '-x', '+z', '-z'] });
    const n = Math.max(2, Math.round(len / 0.3));
    for (let i = 0; i < n; i++) sprig(world, plants[(i + seed) % plants.length], [-len / 2 + ((i + 0.5) / n) * len + rng.range(-0.04, 0.04), h + 0.02, rng.range(-0.05, 0.05)], rng.range(0.3, 0.42), rng);
    world.collideBox(...toWorld(0, 0), len / 2, d / 2, rot, 0.6);
  });
}

/** A round stone table with stone seats about it, a jug and two cups left standing on it. */
export function stoneTable(world, { x, z, rot = 0, stools = 3 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    // (Greyer than the quarry's honey colour: stone that hands and sleeves have worn for a long time.)
    const st = { mat: 'freestone', color: 0xc9c5ba, crease: 50 };
    geo.lathe([[0.36, -0.05], [0.34, 0.08], [0.17, 0.16], [0.14, 0.62], [0.24, 0.7]], { ...st, segs: 10 });
    geo.lathe([[0.24, 0.7], [0.6, 0.705], [0.64, 0.74], [0.62, 0.8], [0.01, 0.805]], { ...st, segs: 14, color: 0xd6d2c8 });
    for (let i = 0; i < stools; i++) {
      const a = 0.5 + (i / stools) * Math.PI * 2, sx = Math.cos(a) * 1.08, sz = Math.sin(a) * 1.08;
      geo.lathe([[0.2, -0.05], [0.18, 0.4], [0.21, 0.44], [0.2, 0.48], [0.01, 0.485]], { ...st, at: [sx, 0, sz], segs: 8 });
      world.collideCircle(...toWorld(sx, sz), 0.2, 0.5);
    }
    jugAt(geo, [0.18, 0.805, -0.1], 0.21, 0x4a6278, 0.6);
    for (const [cx, cz] of [[-0.22, 0.12], [0.02, 0.3]]) geo.lathe([[0.03, 0], [0.042, 0.07], [0.036, 0.07], [0.028, 0.01]], { at: [cx, 0.805, cz], segs: 7, mat: 'paint', color: 0xb5623c });
    world.collideCircle(...toWorld(0, 0), 0.66, 0.9);
  });
}

/** A spyglass of brass on a stone post, for whoever comes by: it looks out along local +z, a little below the horizon. */
export function spyglass(world, { x, z, rot = 0 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const brass = { mat: 'iron', color: [0.9, 0.62, 0.22] };
    geo.lathe([[0.24, -0.05], [0.22, 0.1], [0.13, 0.16], [0.11, 1.0], [0.16, 1.06], [0.16, 1.12], [0.01, 1.125]], { mat: 'freestone', color: 0xe6dccb, crease: 50, segs: 8 });
    // The fork it turns in, and the glass itself in three draws.
    for (const sx of [-1, 1]) geo.box(sx * 0.07, 1.25, 0, 0.018, 0.26, 0.05, brass);
    geo.box(0, 1.13, 0, 0.16, 0.02, 0.06, brass);
    geo.pushTRS([0, 1.33, 0], [Math.PI / 2 + 0.14, 0, 0]);
    geo.lathe([[0.03, -0.5], [0.03, -0.2], [0.04, -0.2], [0.04, 0.12], [0.052, 0.12], [0.052, 0.52], [0.06, 0.52], [0.06, 0.6]], { ...brass, segs: 9, crease: 40, capBottom: true });
    geo.lathe([[0.056, 0.585], [0.005, 0.585]], { segs: 9, mat: 'paint', color: 0x0b1418 });
    geo.pop();
    world.collideCircle(...toWorld(0, 0), 0.3, 1.5);
  });
}

/** A tavern's table out of doors: a board on trestles `len` long along local x, a bench on either side, jugs and cups, a candle lantern. */
export function tavernTable(world, { x, z, rot = 0, len = 2.6, seed = 0 }) {
  const { geo } = world;
  const oak = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.85), rough: 0.15, chamfer: 0 };
  world.site(x, z, rot, ({ toWorld }) => {
    const top = 0.76, hw = len / 2;
    geo.box(0, top - 0.025, 0, len, 0.05, 0.78, { mat: 'planks', color: WEATHERED });
    for (const sx of [-1, 1]) {
      for (const sz of [-0.3, 0.3]) geo.beam([sx * (hw - 0.35) - 0.12 * sx, 0, sz], [sx * (hw - 0.35) + 0.08 * sx, top - 0.05, sz], 0.05, 0.05, { ...oak, up: Z });
      geo.beam([sx * (hw - 0.35), top - 0.09, -0.3], [sx * (hw - 0.35), top - 0.09, 0.3], 0.05, 0.07, { ...oak, up: Y, segs: 1 });
    }
    for (const sz of [-0.72, 0.72]) {
      geo.box(0, 0.44, sz, len - 0.2, 0.045, 0.28, { mat: 'planks', color: dark(WEATHERED, 0.92) });
      for (const sx of [-1, 1]) geo.box(sx * (hw - 0.4), 0.21, sz, 0.06, 0.42, 0.24, { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.8) });
    }
    jugAt(geo, [-0.35, top, 0.05], 0.3, 0x4a6278, 0.4);
    jugAt(geo, [0.55, top, -0.12], 0.24, 0xb5623c, 2.2);
    for (const [cx, cz] of [[-0.75, 0.18], [-0.05, -0.2], [0.25, 0.2], [0.9, 0.15]]) geo.lathe([[0.035, 0], [0.045, 0.1], [0.038, 0.1], [0.03, 0.012]], { at: [cx, top, cz], segs: 7, mat: 'paint', color: 0x8a6a48 });
    smallLantern(world, [0.1, top + 0.23, 0.02], 0.06, { from: 0.18 + 0.05 * (seed % 3) });
    world.collideBox(...toWorld(0, 0), hw, 0.9, rot, 0.9);
  });
}

/** A board on two posts under a little roof, with the town's bills pinned to it. It is read from local +z. */
export function noticeBoard(world, { x, z, rot = 0, seed = 0 }) {
  const { geo } = world;
  const rng = new RNG(`notices:${x.toFixed(1)}:${z.toFixed(1)}:${seed}`);
  const oak = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.85), rough: 0.15 };
  world.site(x, z, rot, ({ toWorld }) => {
    for (const sx of [-1, 1]) geo.beam([sx * 0.72, -0.3, 0], [sx * 0.72, 2.25, 0], 0.11, 0.11, { ...oak, up: Z });
    geo.box(0, 1.5, 0, 1.36, 1.0, 0.04, { mat: 'planks', color: dark(WEATHERED, 0.85) });
    for (const s of [-1, 1]) geo.at([0, 2.3, s * 0.13], [s * 0.7, 0, 0], () => geo.box(0, 0, 0, 1.74, 0.04, 0.42, { mat: 'shakes', color: TINT.shakeDark }));
    // Bills old and new, one over another: the newest still white, the oldest the colour of tea.
    const face = ['-z', '-x', '+x', '-y', '+y'];
    for (let i = 0; i < 7; i++) {
      const w = rng.range(0.2, 0.34), h = rng.range(0.24, 0.4), age = rng.next(), lines = [0, 1, 2, 3].map(() => [rng.range(-0.02, 0.02), rng.range(0.5, 0.78)]);
      geo.at([rng.range(-0.48, 0.48), 1.5 + rng.range(-0.28, 0.28), 0.022 + i * 0.002], [0, 0, rng.range(-0.12, 0.12)], () => {
        geo.box(0, 0, 0, w, h, 0.002, { mat: 'paint', color: [0.86 - 0.3 * age, 0.82 - 0.34 * age, 0.68 - 0.36 * age], skip: face, wobble: 0 });
        lines.forEach(([dx, lw], k) => geo.box(dx, h * 0.3 - k * h * 0.17, 0.0012, w * lw, 0.012, 0.001, { mat: 'paint', color: 0x2a2420, skip: face, wobble: 0 }));
        if (i % 3 === 0) geo.blob([w * 0.28, -h * 0.34, 0.004], 0.022, { mat: 'paint', color: 0x8a2a22, detail: 0, lump: 0, scale: [1, 1, 0.3] });
      });
    }
    world.collideBox(...toWorld(0, 0), 0.8, 0.14, rot, 2.2);
  });
}

// ---------------------------------------------------------------- by the road and on the bank

/**
 * A fingerpost: an oak post with an arm for each way one can go from here.
 * @param {object} o x, z; arms: [{ to: [dx, dz] (the way it points, world), len, tint }]
 */
export function signpost(world, { x, z, arms, h = 2.6 }) {
  const { geo } = world, y = world.heightAt(x, z);
  geo.pushTRS([x, y, z]);
  geo.beam([0, -0.4, 0], [0, h, 0], 0.13, 0.13, { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.85), up: Z, rough: 0.15 });
  geo.lathe([[0.1, h], [0.012, h + 0.16]], { segs: 4, crease: 0, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.75) });
  arms.forEach((arm, i) => {
    const len = arm.len ?? 0.95, yy = h - 0.22 - i * 0.24, rot = Math.atan2(-arm.to[1], arm.to[0]);
    // Local x is the way it points; a board cut to a point, with a darker band where the name was painted.
    geo.at([0, yy, 0], [0, rot, 0], () => {
      geo.at([0, 0, -0.016], () => geo.extrude([[0.05, -0.085], [len - 0.12, -0.085], [len, 0], [len - 0.12, 0.085], [0.05, 0.085]], 0.032, { mat: 'planks', color: arm.tint ?? [0.95, 1.1, 1.3], back: true }));
      for (const sz of [-1, 1]) geo.box(len * 0.5, 0, sz * 0.018, len * 0.56, 0.05, 0.002, { mat: 'paint', color: 0x2a2622, skip: ['-x', '+x', '-y', '+y', sz > 0 ? '-z' : '+z'], wobble: 0 });
    });
  });
  geo.pop();
  world.collideCircle(x, z, 0.16, 2);
}

/** A milestone: a slab with a rounded head, leaning a little, a lantern cut into its face. It is read from local +z. */
export function milestone(world, { x, z, rot = 0 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const head = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; head.push([Math.cos(a) * 0.21, 0.52 + Math.sin(a) * 0.17]); }
    geo.at([0, 0, -0.1], [-0.06, 0, 0.04], () => {
      geo.extrude([[-0.21, -0.25], [0.21, -0.25], ...head], 0.2, { mat: 'freestone', color: 0xd9cfbc, back: true });
      // The mark of the lamplighters' road: a lantern, cut deep enough to hold a shadow.
      const cut = { mat: 'paint', color: 0x3a342c, skip: ['-z', '-x', '+x', '-y', '+y'], wobble: 0 };
      geo.box(0, 0.36, 0.201, 0.1, 0.14, 0.002, cut);
      geo.box(0, 0.455, 0.201, 0.14, 0.02, 0.002, cut);
      geo.box(0, 0.5, 0.201, 0.03, 0.06, 0.002, cut);
      geo.box(0, 0.27, 0.201, 0.14, 0.02, 0.002, cut);
    });
    world.collideCircle(...toWorld(0, 0), 0.26, 0.8);
  });
}

/** A hayrick: last summer's hay stacked round a pole and thatched to shed the rain. */
export function hayrick(world, { x, z, r = 1.5, h = 3.0, seed = 0 }) {
  const { geo } = world, y = world.heightAt(x, z);
  const rng = new RNG(`rick:${x.toFixed(1)}:${z.toFixed(1)}:${seed}`);
  const straw = [1.5, 1.34, 0.76];
  geo.lathe([[r * 0.9, -0.15], [r, 0.25], [r * 1.05, h * 0.4], [r * 0.93, h * 0.6], [r * 0.55, h * 0.85], [0.1, h]], {
    at: [x, y, z], segs: 12, crease: 70, mat: 'shakes', color: straw, wobble: 0.07, squash: [1, rng.range(0.9, 1.0)],
    ao: (p) => 0.6 + 0.4 * Math.min(1, (p[1] - y) / 1.2),
  });
  geo.cylinder(x, y + h - 0.2, z, 0.045, 0.035, 0.75, { mat: 'timber', color: dark(WEATHERED_TIMBER, 0.8), segs: 5 });
  // Wisps where the hay has been pulled from its foot.
  const set = atlas(world, 'plants'), sprite = set && set.sprites.find((q) => q.name === 'grass');
  if (sprite) {
    for (let i = 0; i < 12; i++) {
      const a = rng.range(0, Math.PI * 2), d = r * rng.range(0.95, 1.2), right = [-Math.sin(a), 0, Math.cos(a)], k = rng.range(0.5, 0.8);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      geo.card([px, world.heightAt(px, pz) - 0.03, pz], right, [Math.cos(a) * 0.35, 0.94, Math.sin(a) * 0.35], sprite.sizeMeters[0] * k, sprite.sizeMeters[1] * k, sprite.uv, {
        mat: 'plants', color: [1.9, 1.5, 0.75], pivot: [0.5, 0], sway: [0, 0.5], phase: rng.next(), normal: [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4], ao: 0.9,
      });
    }
  }
  world.collideCircle(x, z, r * 1.02, 2);
}

/**
 * A wayside shrine of the lamplighters: a stone post with a niche under a tiled roof, and in the
 * niche a lantern that is the first light on the road to burn. Flowers are set before it. It
 * looks along local +z.
 * @returns {number[]} the flame, in world coordinates
 */
export function shrine(world, { x, z, rot = 0 }) {
  const { geo } = world;
  let flame = null;
  world.site(x, z, rot, ({ toWorld }) => {
    const st = { mat: 'freestone', color: 0xe2d8c6 };
    geo.box(0, 0.06, 0.05, 1.0, 0.22, 0.86, { mat: 'flagstone', color: 0xd9d3bd, skip: ['-y'] });
    geo.box(0, 0.8, 0, 0.52, 1.3, 0.44, { mat: 'fieldstone', color: 0xfff4e0, skip: ['-y'], ao: (p) => 0.7 + 0.3 * Math.min(1, (p[1] - geo.toWorld([0, 0, 0])[1]) / 0.8) });
    geo.box(0, 1.5, 0, 0.66, 0.1, 0.56, { ...st, skip: ['-y'] });
    // The niche: a back, two cheeks and a head, open to the road.
    geo.box(0, 1.86, -0.2, 0.6, 0.62, 0.1, st);
    for (const sx of [-1, 1]) geo.box(sx * 0.255, 1.86, 0.03, 0.09, 0.62, 0.36, st);
    geo.box(0, 2.21, 0, 0.66, 0.09, 0.56, st);
    geo.box(0, 1.86, -0.14, 0.42, 0.62, 0.01, { mat: 'paint', color: 0x1c2a3a, skip: ['-z', '-x', '+x', '-y', '+y'] });
    geo.pushTRS([0, 2.25, 0]);
    gableRoof(world, { L: 0.78, d: 0.56, H: 0, pitch: 44, ov: 0.08, sag: 0.015, mat: 'claytile', tint: 0xf2e2d6 });
    geo.pop();
    geo.blob([0, 2.62, 0], 0.045, { mat: 'paint', color: 0xe2bd62, detail: 0, lump: 0 });
    flame = smallLantern(world, [0, 1.86 + 0.02, 0.04], 0.075, { from: 0.1 });
    // What people leave: a jug of flowers, a second burnt-out lantern, a stone to kneel on.
    jugAt(geo, [0.3, 0.17, 0.3], 0.2, 0x4a6278, 1.0);
    geo.box(0, 0.2, 0.62, 0.7, 0.1, 0.3, { mat: 'flagstone', color: 0xcfc8b2, skip: ['-y'] });
    world.collideBox(...toWorld(0, 0.05), 0.52, 0.45, rot, 2.4);
  });
  return flame;
}

/**
 * Nets hung out to dry: a rail on posts, `len` long along local x, with a net thrown over it and
 * pegged out on the side of local +z, its floats along the foot.
 */
export function netRack(world, { x, z, rot = 0, len = 5, h = 1.9, seed = 0 }) {
  const { geo } = world;
  const rng = new RNG(`nets:${x.toFixed(1)}:${z.toFixed(1)}:${seed}`);
  const oak = { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.8), rough: 0.2 };
  world.site(x, z, rot, ({ toWorld }) => {
    const hl = len / 2, posts = Math.max(2, Math.round(len / 2.4));
    for (let i = 0; i <= posts; i++) geo.beam([-hl + (len * i) / posts, -0.3, 0], [-hl + (len * i) / posts, h + 0.06, 0], 0.09, 0.09, { ...oak, up: Z });
    geo.beam([-hl - 0.15, h, 0], [hl + 0.15, h, 0], 0.07, 0.07, { ...oak, up: Y, segs: posts });
    // The net: on the far side it hangs straight, on the near side it is drawn out to pegs.
    const twine = { mat: 'paint', color: 0x3a2e24, sides: 3, caps: false };
    const sagAt = (u) => 0.1 * Math.sin(u * Math.PI * posts) ** 2;
    const near = (u, v) => [-hl + 0.1 + (len - 0.2) * u, h + 0.03 - (h - 0.06) * v - sagAt(u) * (1 - v), 0.03 + 0.95 * v * v + 0.06 * Math.sin(u * 17 + seed) * v];
    const far = (u, v) => [-hl + 0.1 + (len - 0.2) * u, h + 0.03 - (h * 0.62) * v - sagAt(u) * (1 - v), -0.03 - 0.06 * v];
    for (const [fn, rows] of [[near, 6], [far, 4]]) {
      for (let j = 1; j <= rows; j++) { const line = []; for (let i = 0; i <= 8; i++) line.push(fn(i / 8, j / rows)); geo.tube(line, 0.006, twine); }
      const cols = Math.round(len / 0.3);
      for (let i = 0; i <= cols; i++) geo.tube([fn(i / cols, 0), fn(i / cols, 0.5), fn(i / cols, 1)], 0.005, twine);
    }
    for (let i = 0; i < 7; i++) { const p = near((i + 0.5) / 7, 1); geo.blob([p[0], p[1] + 0.03, p[2]], 0.05, { mat: 'paint', color: rng.chance(0.5) ? 0xb8793a : 0x9a6a3a, detail: 0, lump: 0.1 }); }
    world.collideBox(...toWorld(0, 0.45), hl + 0.15, 0.62, rot, 1.9);
  });
}

/**
 * An angler's place at a parapet: two rods leaning out over it, a creel, a stool, a jar of bait.
 * Local +z points out over the water; (x, z) is on the deck `y`, half a stride inside the parapet.
 */
export function anglersPlace(world, { x, z, rot = 0, y, seed = 0 }) {
  const { geo } = world;
  const cane = { mat: 'timber', color: [2.3, 1.9, 1.1], sides: 4, caps: false };
  world.site(x, z, rot, ({ toWorld }) => {
    for (const [sx, lean] of [[-0.32, 0.0], [0.3, 0.12]]) {
      const tip = [sx + lean, 2.25, 2.2 + lean];
      geo.tube([[sx, 0.03, -0.35], [sx + lean * 0.3, 1.04, 0.42], tip], 0.016, { ...cane, scale: (t) => 1 - 0.75 * t });
      geo.tube([tip, [tip[0], tip[1] - 3.0, tip[2] + 0.15]], 0.003, { mat: 'paint', color: 0xd9d4c4, sides: 3, caps: false });
    }
    basketAt(geo, [0.62, 0, -0.2], 0.2, null);
    geo.lathe([[0.2, 0.2], [0.21, 0.24], [0.02, 0.26]], { at: [0.62, 0, -0.2], segs: 9, mat: 'paint', color: [0.5, 0.34, 0.15] });
    // A three-legged stool, and the jar the worms are in.
    geo.lathe([[0.16, 0.36], [0.17, 0.4], [0.01, 0.405]], { at: [-0.05, 0, -0.5], segs: 8, mat: 'planks', color: WEATHERED });
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + seed; geo.beam([-0.05 + Math.cos(a) * 0.17, 0, -0.5 + Math.sin(a) * 0.17], [-0.05 + Math.cos(a) * 0.08, 0.37, -0.5 + Math.sin(a) * 0.08], 0.035, 0.035, { ...SWEPT, mat: 'timber', color: dark(WEATHERED_TIMBER, 0.8), up: Z, chamfer: 0, segs: 1 }); }
    geo.lathe([[0.05, 0], [0.06, 0.09], [0.045, 0.11]], { at: [-0.5, 0, -0.25], segs: 7, mat: 'paint', color: 0x7a8a5a });
    world.collideCircle(...toWorld(0.62, -0.2), 0.24, 0.5);
    world.collideCircle(...toWorld(-0.05, -0.5), 0.2, 0.5);
  }, y);
}
