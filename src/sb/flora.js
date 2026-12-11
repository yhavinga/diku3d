// Flowers in a window box, for the storybook kit in diku3d.
//
// Storybook's flora.js stands baked sprite cards of geraniums in the box; diku3d
// bakes no plant atlas, so here each plant is a small cushion of leaves with a
// few heads of flowers on it, in the kit's own geometry. From the street, which
// is the only place a window box is seen from, that reads the same.

const BLOOMS = {
  geranium: [0xc8323a, 0xd8485a, 0xe8607a, 0xf0f0ea],
  pansy: [0x6a4a9a, 0xe8c840, 0xf0f0ea],
  marigold: [0xe89a28, 0xd86a1a],
};

/** Flowers standing in a window box; drawn in the current transform, in the wall frame `f`. */
export function boxFlowers(world, f, at, w, name = 'geranium') {
  const { geo, rng } = world;
  const colours = BLOOMS[name] || BLOOMS.geranium;
  const bloom = colours[Math.floor(rng.next() * colours.length)];
  const n = Math.max(2, Math.round(w / 0.38));
  for (let i = 0; i < n; i++) {
    const u = at[0] - w / 2 + ((i + 0.5) / n) * w + rng.range(-0.04, 0.04);
    const k = rng.range(0.78, 1.02);
    const at3 = (du, dy, dn) => [
      f.origin[0] + f.right[0] * (u + du) + f.normal[0] * (0.17 + dn),
      f.origin[1] + at[1] - 0.12 + dy,
      f.origin[2] + f.right[2] * (u + du) + f.normal[2] * (0.17 + dn),
    ];
    geo.blob(at3(0, 0.06 * k, 0), 0.14 * k, { mat: 'sbleaf', color: [0.16, 0.3, 0.1], detail: 0, lump: 0.32, scale: [1.25, 0.75, 0.9] });
    const heads = 2;
    for (let j = 0; j < heads; j++) {
      const p = at3(rng.range(-0.1, 0.1), 0.13 + rng.range(0, 0.08) * k, rng.range(-0.04, 0.07));
      const s = 0.082 * k;
      geo.box(p[0], p[1], p[2], s, s * 0.85, s, { mat: 'sbbloom', color: bloom, skip: ['-y'] });
    }
  }
}

/**
 * storybook's sprite atlases (plants, ivy, roses) are not baked here.
 */
export function atlas() { return null; }

/**
 * 3D climbing ivy or rose vines clinging to a wall face, built from lean
 * `sbleaf` cushions (and occasional `sbbloom` flowers for roses) with zero
 * sprite atlases or alpha-sorting overhead.
 */
export function climber(world, o) {
  if (!o || !o.origin || !o.right || !o.normal) return;
  const { geo } = world;
  const { origin, right, normal, w = 3, h = 4, set = 'ivy', density = 1.2, size = 1.0, seed = 1, tint = 1.0, where } = o;
  // Deterministic PRNG local to this climber so it never disturbs world.rng.
  let s = Math.floor((seed * 2654435761) >>> 0) || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const isRose = set === 'rose';
  const leafPalette = isRose
    ? [[0.14, 0.28, 0.1], [0.18, 0.34, 0.12], [0.11, 0.24, 0.09]]
    : [[0.12, 0.25, 0.09], [0.16, 0.31, 0.11], [0.09, 0.2, 0.08], [0.19, 0.33, 0.12]];
  const roseCols = [0xc83a4a, 0xe47488, 0xf2e4d8, 0xd85266];
  const roseCol = roseCols[Math.floor(rnd() * roseCols.length)];

  // Draw 2-3 dark woody twisting vine stems so the foliage reads as a connected climber, not isolated dots.
  const nStems = Math.max(2, Math.min(3, Math.round(w / 1.4)));
  for (let st = 0; st < nStems; st++) {
    const uBase = (st + 0.35 + rnd() * 0.3) / nStems;
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const v = k / 5;
      const u = Math.max(0.05, Math.min(0.95, uBase + Math.sin(v * 5.2 + st * 2.1 + seed) * 0.12));
      if (where && where(u, v) < 0.05 && k > 0 && k < 5) continue;
      pts.push([
        origin[0] + right[0] * (u * w) + normal[0] * 0.03,
        origin[1] + v * h,
        origin[2] + right[2] * (u * w) + normal[2] * 0.03,
      ]);
    }
    if (pts.length >= 2) {
      geo.tube(pts, 0.018 * size, { mat: 'bark', color: 0x3b2e22, sides: 4, caps: false });
    }
  }

  // Tightly overlapping foliage cushions clinging to the wall & stems.
  const step = Math.max(0.28, 0.38 / Math.sqrt(Math.max(0.5, density))) * Math.max(0.82, size);
  const nu = Math.max(3, Math.min(20, Math.round(w / step)));
  const nv = Math.max(3, Math.min(18, Math.round(h / step)));
  let placed = 0;
  const maxClumps = world.geo.lean ? 44 : 62;
  for (let iv = 0; iv < nv && placed < maxClumps; iv++) {
    for (let iu = 0; iu < nu && placed < maxClumps; iu++) {
      const u = (iu + 0.2 + rnd() * 0.6) / nu;
      const v = (iv + 0.2 + rnd() * 0.6) / nv;
      const score = where ? where(u, v) : (1.15 - v * 0.7 - Math.abs(u - 0.5) * 1.4);
      if (score < 0.24 + rnd() * 0.22) continue;
      const rad = (0.19 + 0.11 * Math.min(1, score)) * size * (0.85 + rnd() * 0.32);
      const lift = 0.04 + 0.05 * Math.min(1, score);
      const px = origin[0] + right[0] * (u * w) + normal[0] * lift;
      const py = origin[1] + v * h;
      const pz = origin[2] + right[2] * (u * w) + normal[2] * lift;
      const col = leafPalette[Math.floor(rnd() * leafPalette.length)].map((c) => Math.min(1, c * tint));
      const sx = Math.abs(normal[0]) > 0.5 ? 0.42 : 1.2;
      const sz = Math.abs(normal[2]) > 0.5 ? 0.42 : 1.2;
      geo.blob([px, py, pz], rad, {
        mat: 'sbleaf', color: col, detail: 0, lump: 0.34, seed: seed * 13 + placed,
        scale: [sx, 0.92, sz], ao: 0.72 + 0.28 * v,
      });
      if (isRose && rnd() < 0.36) {
        const bx = px + normal[0] * (rad * 0.46) + right[0] * ((rnd() - 0.5) * rad);
        const by = py + (rnd() - 0.5) * rad;
        const bz = pz + normal[2] * (rad * 0.46) + right[2] * ((rnd() - 0.5) * rad);
        const bs = 0.078 * size * (0.85 + rnd() * 0.35);
        geo.box(bx, by, bz, bs, bs, bs, { mat: 'sbbloom', color: roseCol });
      }
      placed++;
    }
  }
}
