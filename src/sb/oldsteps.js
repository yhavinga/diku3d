import { SWEPT, TINT } from './arch.js';
import { c2w, facing, polyDist, LEVEL } from './shim.js';
import { STONE, STONE_DARK, ball } from './oldkit.js';

// Steps, stairs and the edges of terraces: where the old work meets the walker's feet.
//
// The walker's floor on a stepped street is the smooth ribbon the plan grades (cityplan.js);
// the stair drawn here lies on that ribbon, every tread between a finger and a riser above it,
// so the eye sees steps and the feet never catch.

/**
 * A stair along a line that climbs.
 *
 * Treads are cut wherever the line has risen one riser; where it is level there are none, so a
 * level stretch in the plan becomes a landing by itself. With a `pitch`, the treads are not level
 * but slope that much themselves (a stepped ramp: cobbles between stone nosings), and only the
 * rest of the climb is taken in risers.
 *
 * @param {number[][]} line [[x, z, height], ...] in world coordinates, a point every metre or so, running uphill
 * @param {object} o
 * @param {number} o.width metres across @param {number} [o.riser] the height aimed at for a riser
 * @param {number} [o.pitch] slope of the treads themselves (0: level treads)
 * @param {'slab'|'ramp'} [o.kind] 'slab': every tread one stone; 'ramp': cobbled treads with a row of stones at each riser
 * @returns {{ risers: number, treads: {s0: number, s1: number, y: number}[] }}
 */
export function stairsAlong(world, line, { width, riser = 0.19, pitch = 0, kind = 'slab' }) {
  const { geo } = world;
  const n = line.length;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = cum[n - 1];
  // The part of the climb the treads' own slope takes, as far up the line as each point: never
  // more than half of what the line climbs there, so level ground stays level.
  const ramp = [0];
  for (let i = 1; i < n; i++) {
    const run = cum[i] - cum[i - 1], rise = line[i][2] - line[i - 1][2];
    ramp.push(ramp[i - 1] + Math.max(0, Math.min(pitch * run, 0.45 * rise)));
  }
  const at = (s) => {
    let i = Math.min(n - 2, Math.max(0, Math.floor((s / total) * (n - 1))));
    while (i > 0 && cum[i] > s) i--;
    while (i < n - 2 && cum[i + 1] < s) i++;
    const t = Math.min(1, Math.max(0, (s - cum[i]) / ((cum[i + 1] - cum[i]) || 1))), p = line[i], q = line[i + 1];
    const tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return {
      x: p[0] + (q[0] - p[0]) * t, z: p[1] + (q[1] - p[1]) * t, h: p[2] + (q[2] - p[2]) * t, ramp: ramp[i] + (ramp[i + 1] - ramp[i]) * t,
      tx: (q[0] - p[0]) / tl, tz: (q[1] - p[1]) / tl,
    };
  };
  // What the risers have to take: the climb without the treads' own slope.
  const v = (s) => { const q = at(s); return q.h - q.ramp; };
  const v0 = v(0), v1 = v(total), count = Math.max(1, Math.round((v1 - v0) / riser)), R = (v1 - v0) / count;
  // Where each riser stands: from the top down, wherever the line has dropped another riser.
  const breaks = [total];
  let s = total;
  for (let k = 1; k < count; k++) {
    const want = v1 + 0.005 - k * R;
    while (s > 0 && v(s) > want) s -= 0.02;
    breaks.push(Math.max(0, s));
  }
  breaks.push(0);
  const hw = width / 2, treads = [];
  const side = (q, lat) => [q.x - q.tz * lat, q.z + q.tx * lat];
  for (let k = 0; k < count; k++) {
    // The top tread lies a finger above the flags of the square it arrives on.
    const s1 = breaks[k], s0 = breaks[k + 1], level = v1 + 0.04 - k * R;
    if (s1 - s0 < 0.02) continue;
    treads.push({ s0, s1, y: level });
    // Stations along the tread: one at each end, more on a long one so it follows the street's bend.
    const parts = Math.max(1, Math.round((s1 - s0) / 1.6));
    const st = Array.from({ length: parts + 1 }, (_, i) => { const q = at(s0 + ((s1 - s0) * i) / parts); return { ...q, s: s0 + ((s1 - s0) * i) / parts, y: level + q.ramp }; });
    const lo = st[0], below = level - R;
    // Greener and darker along the walls, where no one treads; a step's own tone besides.
    const tone = 0.9 + 0.2 * (((k * 0.618) % 1));
    const cols = [-hw, -hw + 0.7, hw - 0.7, hw];
    const edge = [0.62 * tone, 0.68 * tone, 0.52 * tone], mid = [tone, tone, tone * 0.98];
    if (kind === 'slab') {
      // One stone: its top, with a nose over the riser.
      const P = [], C = [];
      for (const q of [lo, st[parts]]) for (const lat of cols) {
        const nose = q === lo ? -0.035 : 0.03;
        P.push([q.x - q.tz * lat + q.tx * nose, q.y, q.z + q.tx * lat + q.tz * nose]);
        C.push(Math.abs(lat) > hw - 0.1 ? edge : mid);
      }
      geo.mesh(P, [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6]], { mat: 'oldstone', colors: C, uv: (_p, _n, vi) => [cols[vi % 4], vi < 4 ? s0 : s1], normal: [0, 1, 0], wobble: 0.004 });
      const a = side(lo, -hw), b = side(lo, hw), nx = lo.tx * 0.035, nz = lo.tz * 0.035;
      // The nose's edge, then the riser a thumb's width behind it.
      geo.mesh([[a[0] - nx, lo.y, a[1] - nz], [b[0] - nx, lo.y, b[1] - nz], [b[0] - nx, lo.y - 0.05, b[1] - nz], [a[0] - nx, lo.y - 0.05, a[1] - nz],
        [a[0], lo.y - 0.05, a[1]], [b[0], lo.y - 0.05, b[1]], [b[0], below - 0.04, b[1]], [a[0], below - 0.04, a[1]]],
      [[1, 0, 3, 2], [2, 3, 4, 5], [5, 4, 7, 6]], { mat: 'oldstone', color: [0.78 * tone, 0.76 * tone, 0.7 * tone], ao: 0.72, smooth: 0, wobble: 0.004 });
    } else {
      // Cobbles laid on the slope between two rows of stones.
      const P = [], C = [], U = [], faces = [];
      st.forEach((q) => cols.forEach((lat) => { P.push([q.x - q.tz * lat, q.y, q.z + q.tx * lat]); C.push(Math.abs(lat) > hw - 0.1 ? [0.55, 0.6, 0.42] : [1, 1, 1]); U.push([lat, q.s]); }));
      for (let i = 0; i < parts; i++) for (let j = 0; j < 3; j++) faces.push([i * 4 + j, i * 4 + j + 1, (i + 1) * 4 + j + 1, (i + 1) * 4 + j]);
      geo.mesh(P, faces, { mat: 'cobble', colors: C, uv: (_p, _n, vi) => U[vi], normal: [0, 1, 0], wobble: 0.004 });
      // The row of stones that holds them: three or four long ones across the street, none in line with the next row's.
      const stones = 3 + (k % 2);
      let lat = -hw;
      for (let j = 0; j < stones; j++) {
        const w = ((2 * hw) / stones) * (j === stones - 1 ? 1 : 0.86 + 0.28 * (((k * 7 + j * 3) * 0.618) % 1));
        const l1 = j === stones - 1 ? hw : Math.min(hw, lat + w);
        const a = side(lo, lat + 0.012), b = side(lo, l1 - 0.012), dx = lo.tx * 0.14, dz = lo.tz * 0.14;
        geo.beam([a[0] + dx, lo.y - (R + 0.1) / 2 + 0.012, a[1] + dz], [b[0] + dx, lo.y - (R + 0.1) / 2 + 0.012, b[1] + dz], 0.3, R + 0.1, {
          ...SWEPT, mat: 'oldstone', color: (j + k) % 2 ? STONE : STONE_DARK, up: [0, 1, 0], segs: 1, chamfer: 0.025, wobble: 0.006,
        });
        lat = l1;
      }
    }
    // The stair's two flanks, where no house stands against it.
    for (const sgn of [-1, 1]) {
      const a = side(lo, sgn * hw), b = side(st[parts], sgn * hw);
      const quad = [[a[0], lo.y, a[1]], [b[0], st[parts].y, b[1]], [b[0], st[parts].y - R - 0.5, b[1]], [a[0], lo.y - R - 0.5, a[1]]];
      geo.mesh(quad, [sgn > 0 ? [1, 0, 3, 2] : [0, 1, 2, 3]], { mat: 'oldstone', color: STONE_DARK, ao: 0.7, smooth: 0, wobble: 0.004 });
    }
  }
  return { risers: count, riser: R, treads };
}

/**
 * The stepped streets of the plan: every street with `stepped` gets its stair, as wide as the
 * street and a hand wider, so it runs in under the house fronts.
 * @returns {Record<string, object>} what stairsAlong() says of each
 */
export function streetSteps(world, ctx) {
  const out = {};
  for (const [id, st] of Object.entries(ctx.terrain.streets)) {
    if (!st.stepped) continue;
    const line = st.pts.map((p) => [...c2w(p[0], p[1]), p[2]]);
    // The Hundred Steps are a stair of single stones; a stepped street has cobbled ramps between rows of stones.
    out[id] = st.stepped < 1
      ? stairsAlong(world, line, { width: st.w + 0.3, riser: 0.19, kind: 'slab' })
      : stairsAlong(world, line, { width: st.w + 0.3, riser: 0.15, pitch: 0.075, kind: 'ramp' });
  }
  return out;
}

// ---------------------------------------------------------------- parapets and walls

const Y = [0, 1, 0];

// A line of [x, y, z] points without those that lie on the straight between their neighbours.
function straightened(pts, tol = 0.025) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l2 = ac[0] * ac[0] + ac[1] * ac[1] + ac[2] * ac[2] || 1;
    const u = ((b[0] - a[0]) * ac[0] + (b[1] - a[1]) * ac[1] + (b[2] - a[2]) * ac[2]) / l2;
    if (Math.hypot(b[0] - a[0] - ac[0] * u, b[1] - a[1] - ac[1] * u, b[2] - a[2] - ac[2] * u) > tol) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// A moulded length of the old stone along a line on the ground: `section` is its outline as
// [across, up] points, up the left hand, over the top and down the right. The stone's blocks are
// drawn `grain` times smaller than on a tower: a parapet is built of stones one man lifts.
function moulded(geo, path, section, { color = STONE, grain = 2.3, ao = 1, closed = false } = {}) {
  const n = path.length, m = section.length, P = [], U = [], faces = [];
  const per = [0];
  for (let j = 1; j < m; j++) per.push(per[j - 1] + Math.hypot(section[j][0] - section[j - 1][0], section[j][1] - section[j - 1][1]));
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    // Across: the right hand of the way the line runs.
    const nx = -(b[2] - a[2]) / l, nz = (b[0] - a[0]) / l;
    if (i) dist += Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]);
    for (let j = 0; j < m; j++) { P.push([path[i][0] + nx * section[j][0], path[i][1] + section[j][1], path[i][2] + nz * section[j][0]]); U.push([dist * grain, per[j] * grain]); }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1 + (closed ? 1 : 0); j++) { const j1 = (j + 1) % m; faces.push([i * m + j, i * m + j1, (i + 1) * m + j1, (i + 1) * m + j]); }
  geo.mesh(P, faces, { mat: 'oldstone', color, uv: (_p, _n, vi) => U[vi], smooth: 40, ao, wobble: 0.006 });
}

/**
 * A low wall of the old stone along a line. With h about 0.9 it is a parapet one leans on and
 * looks over; with 1.9 a garden wall one does not see over. A plinth, the wall, a rounded coping,
 * and a pier with a ball on it at both ends and every few metres between. `open`: between its
 * piers it is a balustrade, turned stone under a rail, so that the view goes through it. It
 * stands on the ground `y(x, z)`.
 *
 * @param {number[][]} line [[x, z], ...] in world coordinates
 * @param {object} o y: ground height under it, as a function or a number; h: height; t: thickness;
 *   piers: metres between piers (0: none); collide: keep the walker from passing (default true); open
 */
export function parapet(world, line, { y, h = 0.9, t = 0.34, piers = 3.4, collide = true, open = false } = {}) {
  const { geo } = world;
  const ground = typeof y === 'function' ? y : () => y;
  const path = straightened(line.map(([x, z]) => [x, ground(x, z), z]));
  const ht = t / 2, foot = (p) => 0.66 + 0.34 * Math.min(1, Math.max(0, (p[1] - ground(p[0], p[2])) / 0.6));
  // Where along it one is: a point of the line, the ground there and the way the line runs.
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]));
  const total = cum[cum.length - 1];
  const at = (s) => {
    let i = 0;
    while (i < path.length - 2 && cum[i + 1] < s) i++;
    const k = (s - cum[i]) / ((cum[i + 1] - cum[i]) || 1), p = path[i], q = path[i + 1];
    return { x: p[0] + (q[0] - p[0]) * k, y: p[1] + (q[1] - p[1]) * k, z: p[2] + (q[2] - p[2]) * k, yaw: Math.atan2(-(q[2] - p[2]), q[0] - p[0]) };
  };
  const posts = [];
  if (piers > 0 && total > 0.5) { const n = Math.max(1, Math.round(total / piers)); for (let i = 0; i <= n; i++) posts.push((total * i) / n); }
  if (open) {
    // A kerb, a rail, and between them a baluster every hand's breadth and a half.
    moulded(geo, path, [[-ht - 0.05, -0.25], [-ht - 0.05, 0.15], [-ht + 0.03, 0.19], [ht - 0.03, 0.19], [ht + 0.05, 0.15], [ht + 0.05, -0.25]], { color: STONE_DARK, ao: foot });
    moulded(geo, path, [[-ht - 0.02, h - 0.17], [-ht - 0.05, h - 0.05], [-ht * 0.45, h + 0.02], [ht * 0.45, h + 0.02], [ht + 0.05, h - 0.05], [ht + 0.02, h - 0.17]], { color: STONE_DARK, closed: true });
    const H = h - 0.36, fine = world.engine.qualityName !== 'low';
    const vase = [[0.075, 0], [0.05, 0.08 * H], [0.095, 0.3 * H], [0.045, 0.66 * H], [0.06, 0.92 * H], [0.075, H]];
    for (let k = 0; k < posts.length - 1; k++) {
      const s0 = posts[k] + 0.42, s1 = posts[k + 1] - 0.42, nb = Math.max(1, Math.round((s1 - s0) / 0.27));
      for (let i = 0; i <= nb && s1 > s0; i++) {
        const q = at(s0 + ((s1 - s0) * i) / nb);
        if (fine) geo.lathe(vase, { mat: 'oldstone', color: STONE, at: [q.x, q.y + 0.19, q.z], segs: 6, crease: 60, wobble: 0 });
        else geo.at([q.x, q.y + 0.19 + H / 2, q.z], [0, q.yaw, 0], () => geo.box(0, 0, 0, 0.11, H, 0.11, { mat: 'oldstone', color: STONE, skip: ['-y', '+y'], wobble: 0 }));
      }
    }
  } else {
    moulded(geo, path, [[-ht - 0.05, -0.25], [-ht - 0.05, 0.19], [-ht, 0.23], [-ht, h - 0.03], [-ht - 0.07, h - 0.03], [-ht - 0.07, h + 0.04], [-ht * 0.5, h + 0.11],
      [ht * 0.5, h + 0.11], [ht + 0.07, h + 0.04], [ht + 0.07, h - 0.03], [ht, h - 0.03], [ht, 0.23], [ht + 0.05, 0.19], [ht + 0.05, -0.25]], { ao: foot });
  }
  // Piers: at both ends, and between them at even distances. The cap lies on the pier, the ball on the cap.
  for (const s of posts) {
    const q = at(s), pw = t + 0.2;
    geo.at([q.x, q.y, q.z], [0, q.yaw, 0], () => {
      geo.box(0, (h + 0.2 - 0.25) / 2, 0, pw, h + 0.45, pw, { mat: 'oldstone', color: STONE, skip: ['-y'], chamfer: 0.035 });
      geo.box(0, h + 0.25, 0, pw + 0.1, 0.1, pw + 0.1, { mat: 'oldstone', color: STONE_DARK, chamfer: 0.03 });
      ball(geo, [0, h + 0.455, 0], 0.17);
    });
  }
  if (collide) for (let i = 0; i < path.length - 1; i++) world.collideWall(path[i][0], path[i][2], path[i + 1][0], path[i + 1][2], t + 0.1, h);
}

/**
 * A retaining wall: the land stands higher behind it than before it. `line` runs along its foot
 * with the higher ground on the left hand; foot(x, z) and top(x, z) give the two heights. It
 * leans back a little, has a coping, and a band of flags behind its top `deck` metres wide. Where
 * it stands higher than a man can reach twice over it is held by buttresses, with a string course
 * across them: a high wall of the old stone is built to be seen.
 */
export function retainingWall(world, line, { foot, top, deck = 0, collide = true } = {}) {
  const { geo } = world;
  const P = [], uvs = [], D = [], rows = [];
  let dist = 0;
  line.forEach(([x, z], i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Towards the higher ground: the left hand.
    const nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
    if (i > 0) dist += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
    const y0 = foot(x, z) - 0.5, y1 = Math.max(y0 + 0.2, top(x, z)), lean = (y1 - y0) * 0.06;
    P.push([x - nx * 0.02, y0, z - nz * 0.02], [x + nx * lean, y1, z + nz * lean]);
    uvs.push([dist, 0], [dist, y1 - y0]);
    D.push([x + nx * lean, y1, z + nz * lean], [x + nx * (lean + deck), y1, z + nz * (lean + deck)]);
    rows.push({ x, z, nx, nz, y0, y1, s: dist });
  });
  const faces = [], decks = [];
  for (let i = 0; i < line.length - 1; i++) { faces.push([i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1]); decks.push([i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1]); }
  geo.mesh(P, faces, { mat: 'oldstone', color: STONE, uv: (_p, _n, vi) => uvs[vi], smooth: 25, wobble: 0.012, ao: (p) => 0.62 + 0.38 * Math.min(1, Math.max(0, (p[1] - foot(p[0], p[2])) / 2)) });
  if (deck > 0) geo.mesh(D, decks, { mat: 'flagstone', color: 0xe9e0cf, uv: (p) => [p[0], p[2]], normal: [0, 1, 0], wobble: 0.006 });
  // Its coping, a hand proud of the face.
  geo.sweep([[-0.12, -0.02], [0.3, -0.02], [0.3, 0.1], [0.2, 0.16], [-0.12, 0.16]], D.filter((_, i) => i % 2 === 0), { ...SWEPT, mat: 'oldstone', color: STONE_DARK, up: Y, caps: true, wobble: 0.008 });
  // Buttresses where it is high: one every four or five metres, each a wedge with a sloping head.
  const high = rows.filter((r) => r.y1 - r.y0 > 3.3);
  if (high.length > 2) {
    let next = high[0].s + 1.2;
    const band = [];
    for (const r of high) {
      // A string course two thirds of the way up, as far as the wall is high.
      band.push([r.x - r.nx * (0.02 - (r.y1 - r.y0) * 0.66 * 0.06 + 0.05), r.y0 + (r.y1 - r.y0) * 0.66, r.z - r.nz * (0.02 - (r.y1 - r.y0) * 0.66 * 0.06 + 0.05)]);
      if (r.s < next) continue;
      next = r.s + 4.6;
      const hh = r.y1 - r.y0, tx = -r.nz, tz = r.nx, w = 0.5, out0 = 0.95, out1 = 0.22, yt = r.y0 + hh * 0.84;
      // Its foot stands out from the wall's foot, its head lies against the leaning face.
      const B = (side, out, yy) => { const back = (yy - r.y0) * 0.06; return [r.x - r.nx * (out - back) + tx * side * w, yy, r.z - r.nz * (out - back) + tz * side * w]; };
      geo.mesh([B(-1, out0, r.y0), B(1, out0, r.y0), B(1, out1, yt), B(-1, out1, yt), B(-1, -0.05, r.y0), B(1, -0.05, r.y0), B(1, -0.05, yt + 0.55), B(-1, -0.05, yt + 0.55)],
        [[0, 1, 2, 3], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7]], { mat: 'oldstone', color: STONE_DARK, smooth: 0, ao: (p) => 0.62 + 0.38 * Math.min(1, Math.max(0, (p[1] - r.y0 - 0.5) / 2)) });
    }
    if (band.length > 1) geo.sweep([[-0.07, -0.1], [0.07, -0.1], [0.07, 0.1], [-0.07, 0.1]], band, { ...SWEPT, mat: 'oldstone', color: STONE_DARK, up: Y, caps: true, wobble: 0.008 });
  }
  if (collide) for (let i = 0; i < line.length - 1; i++) world.collideWall(line[i][0], line[i][1], line[i + 1][0], line[i + 1][1], 0.5);
}

// ---------------------------------------------------------------- the edges of where one walks

// Is (x, z) inside something that stands there? Lamp posts and tree trunks do not count: a
// parapet runs on behind them.
function builtAt(world, x, z) {
  for (const c of world.colliders) {
    if (c.kind === 'water') continue;
    if (c.type === 'circle') { if (c.r >= 1 && Math.hypot(x - c.x, z - c.z) < c.r) return true; continue; }
    const cs = Math.cos(c.rot || 0), sn = Math.sin(c.rot || 0), dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx * cs - dz * sn) < c.hw && Math.abs(dx * sn + dz * cs) < c.hd && Math.min(c.hw, c.hd) > 0.6) return true;
  }
  return false;
}

/**
 * Walks round one shape of the walker's region and sorts its edge into stretches: where another
 * part of the region goes on ('open'), where a building is the edge ('built'), where the land
 * falls away beyond it ('drop'), runs on level ('level') or rises ('rise').
 *
 * @param {object} shape { pts } in city coordinates, as cityRegion() gives it
 * @param {object} o inset: metres the line is moved inwards from the shape's edge (a street's
 *   corridor is a metre wider than the street); keep(a, b): only these points are looked at
 * @returns {{ kind: string, line: number[][], out: number[][] }[]} stretches with their points in
 *   world coordinates and the outward direction at each
 */
export function edgeRuns(world, ctx, shape, { inset = 0, keep = null, step = 0.5 } = {}) {
  const pts = shape.pts, others = ctx.layout.region.filter((r) => r !== shape);
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; }
  const samples = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 1e-6) continue;
    // Outwards: to the right of the way round when the corners are listed with the area positive, else to the left.
    const sgn = area > 0 ? 1 : -1, na = ((q[1] - p[1]) / l) * sgn, nb = (-(q[0] - p[0]) / l) * sgn;
    const n = Math.max(1, Math.round(l / step));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, a = p[0] + (q[0] - p[0]) * t - na * inset, b = p[1] + (q[1] - p[1]) * t - nb * inset;
      if (keep && !keep(a, b)) { samples.push({ kind: 'skip' }); continue; }
      const [x, z] = c2w(a, b), o = c2w(na, nb);
      let kind;
      if (others.some((r) => polyDist(r.pts, a + na * (inset + 0.7), b + nb * (inset + 0.7)) < 0)) kind = 'open';
      else if ([0.3, 0.8, 1.3, 1.8].some((d) => builtAt(world, x + o[0] * d, z + o[1] * d))) kind = 'built';
      else {
        const here = world.heightAt(x - o[0] * 0.5, z - o[1] * 0.5), there = world.heightAt(x + o[0] * 2.6, z + o[1] * 2.6);
        kind = there - here > 1.0 ? 'rise' : here - there > 0.5 ? 'drop' : 'level';
      }
      samples.push({ kind, x, z, o });
    }
  }
  // A stretch of one or two points between two of another kind is noise: it takes its neighbours' kind.
  const N = samples.length;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const a = samples[(i + N - 1) % N], b = samples[i], c = samples[(i + 1) % N], d = samples[(i + 2) % N];
      if (b.kind === 'skip' || a.kind === 'skip') continue;
      if (b.kind !== a.kind && (c.kind === a.kind || d.kind === a.kind) && b.x !== undefined && a.kind !== 'open' && a.kind !== 'built' && b.kind !== 'open' && b.kind !== 'built') b.kind = a.kind;
    }
  }
  // Begin at a change of kind, so no stretch is cut in two by where the list happens to start.
  let start = 0;
  for (let i = 0; i < N; i++) if (samples[i].kind !== samples[(i + N - 1) % N].kind) { start = i; break; }
  const runs = [];
  for (let k = 0; k < N; k++) {
    const sm = samples[(start + k) % N], last = runs[runs.length - 1];
    if (sm.kind === 'skip' || sm.kind === 'open' || sm.kind === 'built') { if (last && !last.done) last.done = true; continue; }
    if (last && !last.done && last.kind === sm.kind) { last.line.push([sm.x, sm.z]); last.out.push(sm.o); }
    else { if (last) last.done = true; runs.push({ kind: sm.kind, line: [[sm.x, sm.z]], out: [sm.o] }); }
  }
  return runs.filter((r) => r.line.length >= 2);
}

/**
 * Builds what the walker meets at the edge of the crown, of the look-out terrace and of Stair
 * Street's last climb, wherever no house stands there: a parapet where the land falls away, a
 * garden wall where it runs on level, a retaining wall where it rises.
 */
export function terraceEdges(world, ctx) {
  const region = ctx.layout.region, find = (id) => region.find((r) => r.id === id);
  const ground = (x, z) => world.heightAt(x, z);
  const shift = (run, by) => run.line.map(([x, z], i) => [x + run.out[i][0] * by, z + run.out[i][1] * by]);
  // `level`: the height of a terrace's floor, where the ground under the parapet is already the slope's.
  const build = (run, level = null, open = false) => {
    // A little longer than its points at both ends, to meet what it ends on.
    const line = shift(run, 0.22);
    const ext = (p, q, by) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + ((p[0] - q[0]) / l) * by, p[1] + ((p[1] - q[1]) / l) * by]; };
    line.unshift(ext(line[0], line[1], 0.3));
    line.push(ext(line[line.length - 1], line[line.length - 2], 0.3));
    if (run.kind === 'rise') {
      // The wall holds what is above the street: as high as the land stands a few metres in.
      const tops = run.line.map(([x, z], i) => Math.max(...[2.6, 3.6, 4.6].map((d) => world.heightAt(x + run.out[i][0] * d, z + run.out[i][1] * d))));
      const top = (x, z) => { let best = 0, bd = Infinity; run.line.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; best = i; } }); return tops[best]; };
      // Along its foot with the higher ground on the left hand: the way the points run, or the other way round.
      const a = line[0], b = line[1], o = run.out[0], left = (b[1] - a[1]) * o[0] - (b[0] - a[0]) * o[1] > 0;
      retainingWall(world, left ? line : line.slice().reverse(), { foot: ground, top, deck: 3.4 });
      return;
    }
    // Where the land falls away one looks out: a balustrade, low enough to see over and open enough to see through.
    parapet(world, line, { y: level === null ? (x, z) => ground(x, z) : level, h: run.kind === 'level' ? 1.9 : 0.9, piers: run.kind === 'level' ? 4.2 : 3.2, open: run.kind === 'drop' && open });
  };
  for (const pad of ctx.terrain.pads.filter((q) => q.id === 'crown' || q.terrace)) {
    for (const run of edgeRuns(world, ctx, find(pad.id))) build(run, pad.terrace ? pad.h + 0.03 : null, true);
  }
  // A terrace built out over the slope stands on a wall of its own: under every parapet at its
  // edge the old stone goes down to the ground at its foot.
  for (const pad of ctx.terrain.pads.filter((q) => q.terrace)) {
    const shape = find(pad.id) || { pts: pad.poly };
    for (const run of edgeRuns(world, ctx, shape)) {
      if (run.kind !== 'drop') continue;
      const line = shift(run, 0.5), a = line[0], b = line[1], o = run.out[0];
      // Along its foot with the terrace on the left hand.
      const left = (b[1] - a[1]) * o[0] - (b[0] - a[0]) * o[1] < 0;
      const foot = (x, z) => { let best = 0, bd = Infinity; line.forEach((q, i) => { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = i; } }); const oo = run.out[best]; return world.heightAt(x + oo[0] * 1.3, z + oo[1] * 1.3); };
      retainingWall(world, left ? line : line.slice().reverse(), { foot, top: () => pad.h - 0.02, collide: false });
    }
  }
  // Stair Street above its last houses on the hill's side, and at the turn on to the crown.
  const stair = ctx.terrain.streets.stair, last = stair.pts[stair.pts.length - 1];
  const near = (a, b) => { let best = Infinity, at = 0; stair.pts.forEach((p, i) => { const d = Math.hypot(p[0] - a, p[1] - b); if (d < best) { best = d; at = i; } }); return at; };
  for (const run of edgeRuns(world, ctx, find('stair'), { inset: 0.8, keep: (a, b) => near(a, b) > 96 && Math.hypot(a - last[0], b - last[1]) > 2.5 })) build(run);
  // What the look-out's bastion and terrace stand on: the bank below their parapets, faced with stone.
  return { runs: true };
}

// ---------------------------------------------------------------- what is laid in a square and set against a wall

/**
 * A figure laid in the flags of a square: a sun of sixteen rays, long and short, dark slate and
 * the pale old stone by turns, inside a ring of the old stone, a gilded boss at its heart. It
 * lies flat; one walks over it.
 * @param {object} o x, z: its middle; y: the height of the flags it is laid in; r: its radius; turn: which way its first ray points
 */
export function pavingFigure(world, { x, z, y, r = 5.4, turn = 0 }) {
  const { geo } = world;
  const pale = { mat: 'oldstone', color: STONE, normal: [0, 1, 0], wobble: 0 }, dark = { mat: 'flagstone', color: 0x7b8088, normal: [0, 1, 0], wobble: 0 };
  geo.pushTRS([x, y, z], [0, turn, 0]);
  const P = (rad, a, up = 0) => [Math.cos(a) * rad, up, -Math.sin(a) * rad];
  // Seen from above every triangle runs anticlockwise: its face looks up.
  const flat = (a, b, c, o) => geo.mesh([a, b, c], [(b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0 ? [0, 2, 1] : [0, 1, 2]], o);
  const r0 = r * 0.27, da = (Math.PI / 16) * 0.92;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, long = i % 2 === 0;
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

/**
 * A fountain against a wall of the old work: a slab with a gilded mask, a spout, and a half-round
 * basin at its foot that the water falls into. Local +z looks away from the wall; (x, z) is the
 * middle of the slab's foot.
 */
export function wallFountain(world, { x, z, y, rot = 0 }) {
  const { geo } = world;
  const so = { mat: 'oldstone', color: STONE }, sd = { mat: 'oldstone', color: STONE_DARK };
  world.site(x, z, rot, ({ toWorld }) => {
    geo.box(0, 1.0, 0.12, 1.3, 2.0, 0.3, { ...so, skip: ['-y'], chamfer: 0.04 });
    geo.box(0, 2.06, 0.14, 1.5, 0.13, 0.42, { ...sd, chamfer: 0.03 });
    geo.box(0, 1.22, 0.29, 0.52, 0.52, 0.06, sd);
    ball(geo, [0, 1.22, 0.3], 0.15, { mat: 'paint', color: 0xe2bd62, squash: [1, 0.5] });
    geo.tube([[0, 1.16, 0.3], [0, 1.14, 0.5]], 0.028, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    // What falls from the spout, as far as one sees it.
    geo.tube([[0, 1.14, 0.5], [0, 0.95, 0.58], [0, 0.5, 0.62]], 0.014, { ...SWEPT, mat: 'paint', color: 0xd4e2e6, sides: 4, caps: false, wobble: 0 });
    const half = [Math.PI, 2 * Math.PI];
    geo.lathe([[1.42, -0.3], [1.42, 0.12], [1.1, 0.14]], { ...sd, at: [0, 0, 0.26], segs: 12, arc: half, crease: 50 });
    geo.lathe([[1.02, 0.1], [1.06, 0.5], [1.12, 0.56], [1.12, 0.66], [0.92, 0.66], [0.88, 0.5], [0.88, 0.3]], { ...so, at: [0, 0, 0.26], segs: 12, arc: half, crease: 50 });
    geo.lathe([[0.88, 0.48], [0.02, 0.48]], { mat: 'water_still', color: [0.03, 0.05, 0.055], at: [0, 0, 0.26], segs: 12, arc: half, e: [0.7, 0], ao: 0.6, wobble: 0, normal: [0, 1, 0] });
    world.collideCircle(...toWorld(0, 0.5), 1.05, 0.9);
    const [sx, sz] = toWorld(0, 0.6);
    world.sound({ kind: 'stream', pos: [sx, y + 0.6, sz], radius: 8, gain: 0.22 });
  }, y);
}

// ---------------------------------------------------------------- the market's side on the canal

/**
 * Where the market lies open to the canal: stone bollards with a chain hung between them along
 * the quay, left open where the main bridge lands and at the head of the water stairs; and the
 * water stairs themselves, built against the quay wall down to a landing a hand above the water.
 * @returns {{ landing: number[] }} the middle of the landing as world [x, y, z], for whoever moors a boat there
 */
export function marketEdge(world, ctx) {
  const { geo } = world;
  const { terrain, plan } = ctx;
  const half = plan.canal.w / 2, poly = plan.market.poly;
  const b0 = Math.min(...poly.map((p) => p[1])) + 0.9, b1 = Math.max(...poly.map((p) => p[1])) - 0.9;
  // The quay's edge on the market's side at a given b, and the way the canal runs there.
  const edge = (b) => {
    const pts = terrain.canalPts;
    let i = 0;
    while (i < pts.length - 2 && pts[i + 1][1] < b) i++;
    const t = (b - pts[i][1]) / ((pts[i + 1][1] - pts[i][1]) || 1), l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    const ta = (pts[i + 1][0] - pts[i][0]) / l, tb = (pts[i + 1][1] - pts[i][1]) / l;
    // Going south the market is on the left hand: (tb, -ta) on the map.
    return { a: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t + tb * half, b, na: tb, nb: -ta };
  };
  const main = plan.canalBridges.find((c) => c.id === 'main');
  const stairs = { from: 6.4, to: 13.2 };                        // the water stairs, south of the bridge
  const free = (b) => Math.abs(b - main.b) < main.w / 2 + 1.5 || (b > stairs.from - 0.2 && b < stairs.from + 1.5);
  const so = { mat: 'oldstone', color: STONE };
  const posts = [];
  for (let b = b0; b <= b1 + 0.01; b += (b1 - b0) / Math.round((b1 - b0) / 2.5)) {
    if (free(b)) { posts.push(null); continue; }
    const e = edge(b), [x, z] = c2w(e.a + e.na * 0.62, e.b + e.nb * 0.62), y = world.heightAt(x, z);
    geo.lathe([[0.2, -0.1], [0.19, 0.5], [0.15, 0.58], [0.21, 0.64], [0.2, 0.76], [0.11, 0.86], [0.02, 0.88]], { ...so, at: [x, y, z], segs: 8, crease: 50, color: posts.length % 2 ? STONE : STONE_DARK });
    world.collideCircle(x, z, 0.22, 0.9);
    posts.push([x, y + 0.66, z]);
  }
  // The chain hangs from post to post.
  for (let i = 0; i < posts.length - 1; i++) {
    const p = posts[i], q = posts[i + 1];
    if (!p || !q) continue;
    const pts = [];
    for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - 0.22 * Math.sin(Math.PI * t), p[2] + (q[2] - p[2]) * t]); }
    geo.tube(pts, 0.022, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 4, caps: false });
    world.collideWall(p[0], p[2], q[0], q[2], 0.16, 0.7);
  }
  // The water stairs: solid steps against the quay wall, going down southward to a landing.
  const top = edge(stairs.from), rot = facing(top.na, top.nb), [x0, z0] = c2w(top.a, top.b);
  const yTop = world.heightAt(...c2w(top.a + top.na * 0.8, top.b + top.nb * 0.8)) + 0.03, yLand = LEVEL.water + 0.38;
  const n = Math.round((yTop - yLand) / 0.19), rise = (yTop - yLand) / n, tread = 0.36, wide = 1.25, len = stairs.to - stairs.from - n * tread;
  // Local frame at the stair head: +z from the water towards the market, +x along the quay towards the north.
  geo.pushTRS([x0, 0, z0], [0, rot, 0]);
  for (let k = 0; k < n; k++) {
    const yk = yTop - (k + 1) * rise, xk = -(k + 0.5) * tread;
    geo.box(xk, (yk - 1.8) / 2, -wide / 2, tread + 0.02, yk + 1.8, wide, { ...so, color: k % 2 ? STONE : STONE_DARK, skip: ['-y'], ao: (p) => 0.55 + 0.45 * Math.min(1, Math.max(0, (p[1] - LEVEL.water + 0.3) / 1.4)) });
  }
  const xl = -n * tread - len / 2;
  geo.box(xl, (yLand - 1.8) / 2, -wide / 2 - 0.25, len, yLand + 1.8, wide + 0.5, { ...so, skip: ['-y'], ao: (p) => 0.5 + 0.5 * Math.min(1, Math.max(0, (p[1] - LEVEL.water + 0.3) / 1.2)) });
  // A mooring ring on the quay wall above the landing, and a post at the landing's end.
  geo.tube([[xl, yLand + 0.95, 0.03], [xl + 0.09, yLand + 0.86, 0.06], [xl, yLand + 0.77, 0.09], [xl - 0.09, yLand + 0.86, 0.06]], 0.018, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5, closed: true, caps: false });
  geo.cylinder(xl - len / 2 + 0.2, yLand - 1.6, -wide - 0.5, 0.13, 0.11, 2.9, { mat: 'timber', color: 0x8a7a66, segs: 8 });
  const landing = geo.toWorld([xl, yLand, -wide / 2 - 0.25]);
  geo.pop();
  return { landing };
}
