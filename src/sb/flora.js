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
 * storybook's sprite atlases (plants, ivy, roses) are not baked here: what
 * asks for one leaves its plants out, as storybook does while one is missing.
 */
export function atlas() { return null; }
export function climber() {}
