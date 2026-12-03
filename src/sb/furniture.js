import { V } from './builder.js';
import { RNG, fbm2, noise2, smoothstep } from './rng.js';
import { TINT, gableRoof } from './arch.js';
import { atlas } from './flora.js';

// What stands between the houses: hedges, field gates, the old town gate, the
// bench round the linden. Each also closes the way where it stands (colliders).

const Y = [0, 1, 0];
// Wood that has stood out of doors for years has gone silver-grey. These multiply the plank and
// the timber texture, which are both the brown of wood under a roof, so they take the red out
// (and lift the dark timber: a vertex colour may exceed one).
const WEATHERED = [0.62, 0.78, 0.98];
const WEATHERED_TIMBER = [1.3, 1.95, 2.7];

// Points every `step` metres along a polyline of [x, z] points.
function resample(pts, step) {
  const out = [pts[0].slice()];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/**
 * A hedge along [x, z] points, clipped some years ago and grown out since.
 *
 * Its body carries the baked hedge texture (small leaves in layers, tools/bake/hedge_bake.py);
 * leaf cards of that same leaf size stand only where a silhouette shows: along the top, whose
 * line rises and dips, and here and there proud of the faces. Cards laid all over a plain core
 * read as cards.
 */
export function hedge(world, pts, { h = 1.75, t = 1.05 } = {}) {
  const { geo } = world;
  const seed = pts[0][0] * 7.3 + pts[0][1] * 3.1;
  const rng = world.rng.fork(`hedge:${pts[0][0].toFixed(1)}:${pts[0][1].toFixed(1)}`);
  const line = resample(pts, 1.1);
  const SUNK = 0.25, H = h + SUNK;
  const path = line.map(([x, z]) => [x, world.heightAt(x, z) - SUNK, z]);
  const dist = [0];
  for (let i = 1; i < line.length; i++) dist.push(dist[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = dist[dist.length - 1];
  // Never clipped to a line: taller and fuller in some stretches, with the odd dip where a plant died back.
  const tall = (d) => 1 + (fbm2(d * 0.16 + seed, seed * 0.37, 3, 21) - 0.5) * 0.34 - 0.16 * smoothstep(0.72, 0.9, noise2(d * 0.09 + seed * 1.3, 4.5, 23));
  const wide = (d) => 1 + (fbm2(d * 0.22 + seed * 0.71, 9.1, 2, 22) - 0.5) * 0.3;
  // Rounded off at both ends, so no flat end shows.
  const end = (d) => Math.min(1, Math.min(d, total - d) / 1.3);
  const hw = t / 2;
  const section = [
    [-hw * 0.84, 0], [hw * 0.84, 0], [hw, H * 0.26], [hw * 0.98, H * 0.7], [hw * 0.74, H * 0.94], [hw * 0.3, H],
    [-hw * 0.3, H], [-hw * 0.74, H * 0.94], [-hw * 0.98, H * 0.7], [-hw, H * 0.26],
  ];
  const tone = [rng.range(0.86, 1.06), rng.range(0.9, 1.04), rng.range(0.78, 1.0)];
  geo.sweep(section, path, {
    mat: 'hedge', color: tone, up: Y, caps: true, wobble: 0.07, smooth: 70,
    // Darker towards the ground, where the hedge shades itself.
    ao: (p) => 0.5 + 0.5 * Math.min(1, Math.max(0, (p[1] - world.heightAt(p[0], p[2])) / (h * 0.8))),
    scale: (_t, i) => { const e = end(dist[i]); return [wide(dist[i]) * (0.3 + 0.7 * e), tall(dist[i]) * (0.55 + 0.45 * e)]; },
  });
  const set = atlas(world, 'leaves_linden');
  if (set) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const along = [dx / l, 0, dz / l], out = [-dz / l, 0, dx / l];
      const n = Math.round(l * 11);
      for (let k = 0; k < n; k++) {
        const u = rng.next(), d = dist[i] + l * u;
        const x = a[0] + dx * u, z = a[1] + dz * u;
        const e = end(d), top = (H * tall(d) * (0.55 + 0.45 * e)) - SUNK, half = hw * wide(d) * (0.3 + 0.7 * e);
        const y0 = world.heightAt(x, z);
        const pick = rng.next();
        let pos, nrm, size, g = rng.range(0.74, 1.0), sway = 0.15, face = null;
        if (pick < 0.62) {
          // Along the top: sprays standing up out of it, across the hedge and along it, to break its line.
          const across = rng.range(-0.8, 0.8);
          size = rng.range(0.3, 0.5);
          pos = [x + out[0] * half * across, y0 + top + size * rng.range(-0.12, 0.2) - 0.05 * Math.abs(across), z + out[2] * half * across];
          const yaw = rng.range(0, Math.PI * 2);
          nrm = V.norm([Math.cos(yaw), rng.range(0.15, 0.7), Math.sin(yaw)]);
        } else if (pick < 0.73) {
          // A long shoot of this year's growth, lighter than the rest.
          size = rng.range(0.42, 0.62);
          pos = [x + out[0] * half * rng.range(-0.5, 0.5), y0 + top + size * rng.range(0.18, 0.34), z + out[2] * half * rng.range(-0.5, 0.5)];
          const yaw = rng.range(0, Math.PI * 2);
          nrm = V.norm([Math.cos(yaw), rng.range(0, 0.3), Math.sin(yaw)]);
          g *= 1.22; sway = 0.4;
        } else {
          // Proud of a face, leaning out from it.
          const s = rng.next() < 0.5 ? -1 : 1, up = rng.range(0.25, 0.92);
          size = rng.range(0.28, 0.44);
          const bulge = up < 0.7 ? 1 : 1 - (up - 0.7) * 1.1;
          pos = [x + out[0] * s * (half * bulge + 0.03), y0 + top * up, z + out[2] * s * (half * bulge + 0.03)];
          nrm = V.norm([out[0] * s + along[0] * rng.range(-0.7, 0.7), rng.range(0.1, 0.9), out[2] * s + along[2] * rng.range(-0.7, 0.7)]);
          face = [out[0] * s, 0.4, out[2] * s];
        }
        let right = V.cross(Y, nrm);
        if (V.len(right) < 0.05) right = along;
        right = V.norm(right);
        const cu = V.cross(nrm, right);
        const roll = rng.range(0, Math.PI * 2), cr = Math.cos(roll), sr = Math.sin(roll);
        const r2 = [right[0] * cr + cu[0] * sr, right[1] * cr + cu[1] * sr, right[2] * cr + cu[2] * sr];
        const sprite = set.sprites[Math.floor(rng.next() * set.sprites.length)];
        // Shaded with the hedge they grow from, not as flat cards: on top the normal leans up, and on a
        // face it is the face's, or the sprays on the side away from the sun would stand out lit.
        const shade = V.norm(face || [nrm[0] * 0.5, 0.75, nrm[2] * 0.5]);
        geo.card(pos, r2, V.cross(nrm, r2), size, size, sprite.uv, {
          mat: 'leaves_linden', color: [g * 0.8 * tone[0], g * 0.92 * tone[1], g * 0.64 * tone[2]], normal: shade,
          ao: 0.6 + 0.4 * Math.min(1, (pos[1] - y0) / h), phase: rng.next(), sway: [sway, sway],
        });
      }
    }
  }
  for (let i = 0; i < pts.length - 1; i++) world.collideWall(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], t, h);
}

/** A post-and-rail fence along [x, z] points: split posts and two rails, the kind that keeps cows out of a garden. */
export function fence(world, pts, { h = 1.15 } = {}) {
  const { geo } = world;
  const line = resample(pts, 2.3);
  const o = { mat: 'timber', color: WEATHERED_TIMBER, up: Y, rough: 0.3 };
  const at = (p, y) => [p[0], world.heightAt(p[0], p[1]) + y, p[1]];
  line.forEach((p, i) => {
    geo.beam(at(p, -0.3), at(p, h + (i % 2) * 0.06), 0.13, 0.11, { ...o, up: [0, 0, 1], taper: 0.85 });
    if (i === 0) return;
    const a = line[i - 1];
    // Rails are nailed on a little out of true.
    for (const [y, dy] of [[h * 0.86, 0.03], [h * 0.46, -0.03]]) geo.beam(at(a, y + ((i * 7) % 3) * 0.02), at(p, y + dy), 0.05, 0.11, { ...o, segs: 2 });
  });
  for (let i = 0; i < pts.length - 1; i++) world.collideWall(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0.3, h);
}

/** A closed five-bar field gate between stone posts, `width` metres across along local x. */
export function fieldGate(world, { x, z, rot = 0, width = 3.4 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const hw = width / 2;
    for (const s of [-1, 1]) {
      geo.box(s * (hw + 0.28), 0.5, 0, 0.56, 1.9, 0.56, { mat: 'fieldstone', color: 0xfff8ec, ao: 0.8 });
      geo.box(s * (hw + 0.28), 1.5, 0, 0.7, 0.12, 0.7, { mat: 'flagstone', color: 0xe2d8c8, chamfer: 0.02 });
    }
    const o = { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.9), up: Y, rough: 0.2 };
    const leaves = width > 4.4 ? 2 : 1, lw = width / leaves;
    for (let i = 0; i < leaves; i++) {
      const x0 = -hw + i * lw + 0.04, x1 = x0 + lw - 0.08;
      for (let b = 0; b < 5; b++) { const y = 0.24 + b * 0.25 + (b > 2 ? (b - 2) * 0.04 : 0); geo.beam([x0, y, 0], [x1, y, 0], 0.045, 0.09, o); }
      for (const xs of [x0, x1]) geo.beam([xs, 0.1, 0], [xs, 1.42, 0], 0.09, 0.1, { ...o, up: [0, 0, 1] });
      geo.beam([x0 + 0.05, 0.26, 0.04], [x1 - 0.05, 1.3, 0.04], 0.07, 0.045, { ...o, up: [0, 0, 1] });
    }
    world.collideBox(...toWorld(0, 0), hw + 0.56, 0.3, rot, 1.5);
  });
}

/**
 * The old town gate: a stone wall across the street with a round archway, its oak doors
 * shut for the night, under a little tiled roof. `width` across along local x, front local +z.
 */
export function townGate(world, { x, z, rot = 0, width = 6, h = 5.2, archW = 3.0, archH = 3.7 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const t = 0.95, r = archW / 2, sy = archH - r, w = width;
    const arcPts = (rad, n = 12) => { const out = []; for (let i = 1; i < n; i++) { const a = (i / n) * Math.PI; out.push([Math.cos(a) * rad, sy + Math.sin(a) * rad]); } return out; };
    const poly = [[-w / 2, -0.6], [-r, -0.6], [-r, sy], ...arcPts(r).reverse(), [r, sy], [r, -0.6], [w / 2, -0.6], [w / 2, h], [-w / 2, h]];
    geo.at([0, 0, -t / 2], () => {
      // The town's own honey-coloured stone, dressed: a gate was built to be looked at.
      geo.extrude(poly, t, { mat: 'ashlar', color: 0xffe2b2, back: true, ao: (p) => 0.62 + 0.38 * Math.min(1, Math.max(0, p[1] - world.heightAt(p[0], p[2])) / 1.6) });
      // Arch stones, proud of the wall on both faces: wedges that close up against one another.
      const ring = (a, rad) => [Math.cos(a) * rad, sy + Math.sin(a) * rad];
      for (const [z0, depth, back] of [[t, 0.1, false], [-0.1, 0.1, true]]) {
        for (let i = 0; i < 13; i++) {
          const a0 = (i / 13) * Math.PI + 0.008, a1 = ((i + 1) / 13) * Math.PI - 0.008, ro = r + (i === 6 ? 0.46 : 0.36 - (i % 2) * 0.04);
          geo.at([0, 0, z0], () => geo.extrude([ring(a0, r - 0.02), ring(a0, ro), ring(a1, ro), ring(a1, r - 0.02)], depth, { mat: 'freestone', color: i % 2 ? 0xf2e6d2 : 0xe7d9c2, back, front: !back }));
        }
      }
      // The doors: two leaves of oak planks with iron straps.
      const door = [[-r, -0.3], [r, -0.3], [r, sy], ...arcPts(r), [-r, sy]];
      geo.at([0, 0, t / 2 - 0.08], () => {
        geo.extrude(door, 0.12, { mat: 'planks', color: 0x6a4a34, back: true });
        const io = { mat: 'iron', color: TINT.iron };
        geo.box(0, archH / 2 - 0.2, 0.125, 0.035, archH - 0.3, 0.02, io);
        for (const y of [0.5, 1.7, 2.9]) for (const s of [-1, 1]) geo.box(s * r * 0.52, y, 0.13, r * 0.9, 0.07, 0.016, io);
        for (const s of [-1, 1]) geo.tube([[s * 0.22, 1.35, 0.14], [s * 0.3, 1.25, 0.2], [s * 0.22, 1.15, 0.14]], 0.02, { ...io, sides: 6 });
      });
    });
    geo.box(0, h + 0.06, 0, w + 0.2, 0.14, t + 0.24, { mat: 'flagstone', color: 0xe6dccb, chamfer: 0.02 });
    gableRoof(world, { L: w + 0.5, d: t + 0.9, H: h + 0.1, pitch: 50, ov: 0.3, gov: 0, sag: 0.06, mat: 'claytile', tint: 0xffffff });
    world.collideBox(...toWorld(0, 0), w / 2, t / 2 + 0.1, rot);
  });
}

/** A round bench about a tree trunk at (x, z); r is its inner radius. */
export function treeBench(world, { x, z, r = 1.6 }) {
  const { geo } = world;
  world.site(x, z, 0, () => {
    const o = { mat: 'planks', color: WEATHERED };
    geo.lathe([[r, 0.4], [r + 0.48, 0.4], [r + 0.48, 0.46], [r, 0.46], [r, 0.4]], { segs: 10, crease: 0, ...o });
    geo.lathe([[r + 0.02, 0.46], [r + 0.06, 0.95], [r + 0.0, 0.95], [r - 0.04, 0.46]], { segs: 10, crease: 0, ...o });
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) / 10) * Math.PI * 2;
      for (const rr of [r + 0.06, r + 0.42]) geo.box(Math.cos(a) * rr, 0.1, -Math.sin(a) * rr, 0.07, 0.62, 0.07, { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.8) });
    }
  });
  world.collideCircle(x, z, r + 0.5, 1);
}

/** A terracotta pot with something growing in it; `name` is a sprite of the plants atlas. */
export function pot(world, x, z, name = 'geranium', { r = 0.21, scale = 1 } = {}) {
  const { geo, rng } = world;
  const y = world.heightAt(x, z);
  geo.lathe([[r * 0.62, 0], [r, r * 1.5], [r * 1.1, r * 1.62], [r * 0.92, r * 1.62]], { at: [x, y, z], segs: 10, mat: 'paint', color: TINT.pot });
  // A profile that runs outwards faces down as the lathe draws it; the soil must face up.
  geo.lathe([[0, r * 1.5], [r * 0.92, r * 1.5]], { at: [x, y, z], segs: 10, mat: 'soil', color: 0x6a5a4a, flip: true });
  const set = atlas(world, 'plants');
  if (set) {
    const sprite = set.sprites.find((q) => q.name.toLowerCase().includes(name));
    if (!sprite) throw new Error(`furniture: no plant sprite matching "${name}"`);
    const k = scale * rng.range(0.8, 1.05), a = rng.range(0, Math.PI);
    for (let i = 0; i < 2; i++) {
      const ang = a + i * Math.PI * 0.5, right = [Math.cos(ang), 0, Math.sin(ang)];
      geo.card([x, y + r * 1.45, z], right, Y, sprite.sizeMeters[0] * k, sprite.sizeMeters[1] * k, sprite.uv, {
        mat: 'plants', pivot: [0.5, 0], sway: [0, 0.7], phase: rng.next(), normal: [-right[2] * 0.35, 0.9, right[0] * 0.35], ao: 0.95,
      });
    }
  }
  world.collideCircle(x, z, r + 0.04, 0.6);
}

/** A coopered barrel standing on end. */
export function barrel(world, x, z, { r = 0.3, h = 0.86 } = {}) {
  const { geo } = world;
  const y = world.heightAt(x, z);
  geo.lathe([[r * 0.84, 0], [r, h * 0.3], [r * 1.04, h * 0.5], [r, h * 0.7], [r * 0.84, h]], { at: [x, y, z], segs: 12, mat: 'planks', color: 0xc9a880, capTop: true });
  for (const t of [0.14, 0.86]) {
    const rr = r * (0.84 + 0.2 * Math.sin(t * Math.PI)) + 0.008;
    geo.lathe([[rr, h * t - 0.025], [rr, h * t + 0.025]], { at: [x, y, z], segs: 12, mat: 'iron', color: 0x2a2826 });
  }
  world.collideCircle(x, z, r + 0.04, h);
}

/** A plank bench, `w` long along local x, facing local +z. */
export function bench(world, { x, z, rot = 0, w = 1.6 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const o = { mat: 'planks', color: WEATHERED };
    geo.box(0, 0.44, 0, w, 0.05, 0.38, { ...o, chamfer: 0.01 });
    geo.box(0, 0.8, -0.2, w, 0.3, 0.04, o);
    for (const s of [-1, 1]) {
      geo.box(s * (w / 2 - 0.12), 0.21, 0, 0.07, 0.44, 0.34, { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.8) });
      geo.box(s * (w / 2 - 0.12), 0.7, -0.2, 0.07, 0.55, 0.06, { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.8) });
    }
    world.collideBox(...toWorld(0, -0.05), w / 2, 0.24, rot, 0.9);
  });
}

/** A stone trough with an iron pump at one end: where the green waters its horses. */
export function pump(world, { x, z, rot = 0 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    geo.box(0, 0.26, 0, 1.7, 0.6, 0.7, { mat: 'fieldstone', color: 0xfff8ec, ao: 0.8 });
    geo.box(0, 0.5, 0, 1.46, 0.02, 0.46, { mat: 'iron', color: 0x0b1418 });
    const io = { mat: 'iron', color: TINT.iron };
    geo.cylinder(-1.1, 0, 0, 0.09, 0.07, 1.25, { ...io, segs: 8 });
    geo.blob([-1.1, 1.3, 0], 0.11, { ...io, detail: 1, lump: 0 });
    geo.tube([[-1.1, 1.02, 0], [-0.88, 1.06, 0], [-0.76, 0.98, 0]], 0.035, { ...io, sides: 6 });
    geo.tube([[-1.1, 1.24, 0], [-1.38, 1.36, 0], [-1.62, 1.12, 0]], 0.02, { ...io, sides: 5 });
    world.collideBox(...toWorld(-0.15, 0), 1.15, 0.42, rot, 1);
  });
}

// ---------------------------------------------------------------- what stands in a back garden

/** An open-fronted woodshed: plank walls on three sides under a lean-to roof, the winter's logs stacked inside. Front is local +z. */
export function woodshed(world, { x, z, rot = 0, w = 3.2, d = 1.5, h = 2.15 }) {
  const { geo } = world;
  const rng = new RNG(`woodshed:${x.toFixed(1)}:${z.toFixed(1)}`);
  world.site(x, z, rot, ({ toWorld }) => {
    const low = h - 0.5, hw = w / 2, hd = d / 2;
    const post = { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.8), up: [0, 0, 1], rough: 0.25 };
    for (const px of [-hw, 0, hw]) geo.beam([px, -0.3, hd], [px, h, hd], 0.13, 0.13, post);
    for (const px of [-hw, hw]) geo.beam([px, -0.3, -hd], [px, low, -hd], 0.12, 0.12, post);
    const boards = { mat: 'planks', color: WEATHERED.map((v) => v * 0.8), ao: 0.8 };
    geo.box(0, low / 2 - 0.1, -hd, w, low + 0.2, 0.04, boards);
    for (const s of [-1, 1]) {
      // The side walls follow the fall of the roof.
      geo.at([s * hw - 0.02, 0, 0], [0, -Math.PI / 2, 0], () => geo.extrude([[-hd, -0.2], [hd, -0.2], [hd, h - 0.06], [-hd, low - 0.06]], 0.04, { ...boards, back: true }));
    }
    // The roof: one slope of shakes, falling to the back.
    const fall = Math.atan2(h - low, d);
    geo.at([0, (h + low) / 2 + 0.06, 0], [fall, 0, 0], () => {
      geo.box(0, 0, 0, w + 0.5, 0.07, Math.hypot(d, h - low) + 0.55, { mat: 'shakes', color: TINT.shakeDark });
    });
    // Logs, cut to length and stacked with their ends to the front; the stack is lower where this week's fire came from.
    const step = 0.235;
    const cols = Math.floor((w - 0.3) / step);
    for (let c = 0; c < cols; c++) {
      const rows = Math.round(4.6 - 2.2 * smoothstep(0.55, 1, c / cols) + rng.range(-0.6, 0.6));
      for (let r = 0; r < rows; r++) {
        const rad = rng.range(0.085, 0.118), v = rng.range(0.75, 1.05);
        const lx = -hw + 0.22 + c * step + (r % 2) * step * 0.5 + rng.range(-0.015, 0.015), ly = 0.11 + r * 0.2;
        geo.at([lx, ly, -hd + 0.1], [Math.PI / 2, 0, 0], () => geo.cylinder(0, 0, 0, rad, rad * rng.range(0.85, 1), d - 0.25 + rng.range(-0.08, 0.06), {
          mat: 'planks', color: [0.95 * v, 0.84 * v, 0.66 * v], segs: 5, ao: 0.75,
        }));
      }
    }
    // The chopping block, before it.
    geo.cylinder(hw * 0.5, -0.1, hd + 0.75, 0.27, 0.25, 0.58, { mat: 'planks', color: [0.8, 0.72, 0.6], segs: 9 });
    world.collideBox(...toWorld(0, 0), hw + 0.1, hd + 0.1, rot, h);
    world.collideCircle(...toWorld(hw * 0.5, hd + 0.75), 0.3, 0.5);
  });
}

/** A hen house on legs, with a ramp up to its hatch. Front is local +z. */
export function henHouse(world, { x, z, rot = 0 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const boards = { mat: 'planks', color: WEATHERED.map((v) => v * 0.9) };
    for (const [lx, lz] of [[-0.55, -0.38], [0.55, -0.38], [-0.55, 0.38], [0.55, 0.38]]) {
      geo.beam([lx, -0.2, lz], [lx, 0.55, lz], 0.07, 0.07, { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.8), up: [0, 0, 1] });
    }
    geo.box(0, 0.93, 0, 1.3, 0.78, 0.92, boards);
    for (const s of [-1, 1]) {
      geo.at([0, 1.5, s * 0.27], [s * 0.72, 0, 0], () => geo.box(0, 0, 0, 1.5, 0.045, 0.82, { mat: 'shakes', color: TINT.shakeDark }));
    }
    for (const s of [-1, 1]) {
      geo.at([s * 0.65 + (s > 0 ? 0 : 0.02), 0, 0], [0, -Math.PI / 2, 0], () => geo.extrude([[-0.46, 1.3], [0.46, 1.3], [0, 1.72]], 0.02, { ...boards, back: true }));
    }
    // The hatch, dark inside, and the ramp the hens climb at dusk.
    geo.box(0.25, 0.82, 0.465, 0.3, 0.36, 0.012, { mat: 'paint', color: 0x090806 });
    geo.at([0.25, 0.32, 0.86], [0.62, 0, 0], () => {
      geo.box(0, 0, 0, 0.26, 0.025, 1.0, boards);
      for (let i = 0; i < 5; i++) geo.box(0, 0.02, -0.4 + i * 0.2, 0.26, 0.018, 0.03, boards);
    });
    world.collideBox(...toWorld(0, 0.1), 0.7, 0.75, rot, 1.6);
  });
}

/** Straw skeps on a plank shelf under a little roof of their own, backs to the hedge. Front is local +z. */
export function beehives(world, { x, z, rot = 0, n = 3 }) {
  const { geo } = world;
  world.site(x, z, rot, ({ toWorld }) => {
    const w = n * 0.62 + 0.3;
    const wood = { mat: 'planks', color: WEATHERED.map((v) => v * 0.85) };
    geo.box(0, 0.62, 0, w, 0.05, 0.62, wood);
    for (const s of [-1, 1]) {
      geo.box(s * (w / 2 - 0.08), 0.22, 0, 0.07, 0.84, 0.56, wood);
      geo.beam([s * (w / 2 - 0.08), 0.6, -0.26], [s * (w / 2 - 0.08), 1.42, -0.26], 0.07, 0.07, { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.8), up: [0, 0, 1] });
    }
    geo.at([0, 1.36, 0.02], [0.3, 0, 0], () => geo.box(0, 0, 0, w + 0.25, 0.045, 0.9, { mat: 'shakes', color: TINT.shakeDark }));
    for (let i = 0; i < n; i++) {
      const lx = (i - (n - 1) / 2) * 0.62;
      // Coils of straw rope: the profile steps in and out a little at every coil.
      const profile = [];
      for (let k = 0; k <= 9; k++) {
        const t = k / 9, r = 0.215 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.4))) + (k % 2 ? 0.012 : 0);
        profile.push([Math.max(r, 0.02), t * 0.46]);
      }
      geo.lathe(profile, { at: [lx, 0.645, 0.02], segs: 9, mat: 'planks', color: [1.25, 1.2, 0.72], crease: 80, capTop: true });
      geo.box(lx, 0.675, 0.225, 0.07, 0.04, 0.02, { mat: 'paint', color: 0x0a0806 });
    }
    world.collideBox(...toWorld(0, 0), w / 2 + 0.1, 0.42, rot, 1.4);
  });
}

/** A washing line between two posts with the day's wash on it; `len` metres along local x. */
export function washingLine(world, { x, z, rot = 0, len = 5.5 }) {
  const { geo } = world;
  const rng = new RNG(`washing:${x.toFixed(1)}:${z.toFixed(1)}`);
  world.site(x, z, rot, ({ toWorld }) => {
    const hl = len / 2, top = 1.95;
    const post = { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.85), up: [0, 0, 1], rough: 0.2 };
    for (const s of [-1, 1]) {
      geo.beam([s * hl, -0.3, 0], [s * hl, top + 0.08, 0], 0.09, 0.09, post);
      geo.beam([s * hl, top - 0.5, 0], [s * (hl - 0.4), top + 0.02, 0], 0.05, 0.05, post);
    }
    const lineY = (lx) => top - 0.16 * (1 - (lx / hl) ** 2);
    const rope = [];
    for (let i = 0; i <= 12; i++) { const lx = -hl + (i / 12) * len; rope.push([lx, lineY(lx), 0]); }
    geo.tube(rope, 0.008, { mat: 'paint', color: 0xcabd9c, sides: 4, caps: false });
    // Sheets, a shirt-length or two and a blue apron: unbleached linen, pegged at the corners and
    // hanging in folds. Flat and white they read as boards.
    const cloths = [[1.5, 1.05, 0xcfc6b0], [0.7, 0.72, 0xc4baa2], [1.3, 1.0, 0xd6cdb8], [0.55, 0.8, 0x5f748a], [0.8, 0.6, 0xbfb298]];
    let lx = -hl + 0.35;
    for (const [cw, ch, col] of cloths) {
      if (lx + cw > hl - 0.25) break;
      const x0 = lx, ph = rng.range(0, 6), belly = rng.range(0.06, 0.13), folds = (cw / rng.range(0.24, 0.34)) * Math.PI * 2;
      const fn = (u, v) => {
        // Between the pegs the top edge sags; lower down the cloth gathers into folds and its hem hangs unevenly.
        const top = -0.035 * Math.sin(u * Math.PI * 2) ** 2;
        const hem = 1 + 0.06 * Math.sin(u * 5.1 + ph);
        return [
          x0 + u * cw + Math.sin(v * 2.2 + ph) * 0.02 * v,
          lineY(x0 + u * cw) + top * (1 - v) - v * ch * hem,
          Math.sin(u * 3.4 + ph) * belly * v + Math.sin(u * folds + ph * 2) * 0.04 * (0.25 + 0.75 * v),
        ];
      };
      const nu = Math.max(8, Math.round(cw / 0.07));
      for (const flip of [false, true]) geo.grid(nu, 5, fn, { mat: 'paint', color: col, flip, wobble: 0, ao: (p) => 0.7 + 0.3 * Math.min(1, (p[1] - world.heightAt(p[0], p[2])) / 1.9) });
      lx += cw + rng.range(0.12, 0.35);
    }
    // Nobody walks through a sheet.
    world.collideWall(...toWorld(-hl, 0), ...toWorld(hl, 0), 0.3, 2);
  });
}

/** Runner beans on hazel poles tied in pairs along a ridge pole; `len` metres along local x. */
export function beanRow(world, { x, z, rot = 0, len = 4 }) {
  const { geo } = world;
  const rng = new RNG(`beans:${x.toFixed(1)}:${z.toFixed(1)}`);
  const set = atlas(world, 'ivy');
  world.site(x, z, rot, ({ toWorld }) => {
    const pairs = Math.max(3, Math.round(len / 0.55)), top = 2.05;
    const pole = { mat: 'timber', color: WEATHERED_TIMBER.map((v) => v * 0.75), up: [1, 0, 0], chamfer: 0, caps: false };
    geo.beam([-len / 2 - 0.15, top, 0], [len / 2 + 0.15, top, 0], 0.03, 0.03, { ...pole, up: Y });
    for (let i = 0; i < pairs; i++) {
      const lx = -len / 2 + (i / (pairs - 1)) * len;
      for (const s of [-1, 1]) {
        geo.beam([lx, -0.2, s * 0.42], [lx + rng.range(-0.04, 0.04), top + 0.22, -s * 0.05], 0.03, 0.03, pole);
        if (!set) continue;
        // The plants: leaves up the whole pole, thinning towards the top.
        for (let k = 0; k < 4; k++) {
          const t = (k + rng.range(0.1, 0.9)) / 4.3, size = rng.range(0.5, 0.68) * (1 - 0.3 * t);
          const p = [lx + rng.range(-0.08, 0.08), 0.25 + t * (top - 0.2), s * (0.42 - 0.47 * t) * 1.06];
          const yaw = rng.range(-0.6, 0.6), right = [Math.cos(yaw), 0, Math.sin(yaw) * s];
          const g = rng.range(0.9, 1.15);
          const sprite = set.sprites[Math.floor(rng.next() * set.sprites.length)];
          geo.card(p, right, [0, 0.9, -s * 0.42], size, size, sprite.uv, {
            // Bean leaves are a lighter, yellower green than the ivy the cards were drawn as.
            mat: 'ivy', color: [1.15 * g, 1.3 * g, 0.7 * g], normal: [0, 0.75, s * 0.6], ao: 0.7 + 0.3 * t, sway: [0.2, 0.3], phase: rng.next(),
          });
        }
      }
    }
    world.collideBox(...toWorld(0, 0), len / 2 + 0.1, 0.5, rot, 2);
  });
}
