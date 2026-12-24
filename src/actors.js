/**
 * Everything that isn't architecture: the mobiles and objects the reset table
 * puts in each room, plus the fire, foliage, water and signage that make a
 * street look inhabited.
 *
 * Figures are assembled from capsules and spheres, coloured from the mobile's
 * own keywords and level, then merged down to two meshes each (body, head) so a
 * crowded market square still costs only a handful of draw calls.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ITEM, SECTOR, ACT_AGGRESSIVE, ACT_SENTINEL } from './are.js';
import { hash3, ROOM, CEIL, PIECES, CELL as GRID, LEVEL_H, inSlices } from './build.js';
import { InstanceBatch, StaticBatches, FURNITURE_NAMES, BURIED_MARK, indoorGeometry } from './assets.js';
import { buriedTwin, honourEnv } from './textures.js';
import { OVERLAY_LAYER } from './render.js';
import { interiorGlass, markPanes } from './windows.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createNav } from './nav.js';
import { createMotion } from './motion.js';
import { personOf, carryOf, CLIP_FACTS, HIT_FRAME, LOOPS, CLIPS } from './people.js';
import { dressedGeometry, personMaterial as dressMaterial, HERO_ON } from './dress.js';
import { litBeast } from './beastlight.js';

const SKIN = [0xe8c39e, 0xd9a877, 0xb5834f, 0x8a5a33, 0x6d4526, 0xc9b7a0];
const CLOTH = [
  0x6b3f3f, 0x3f4f6b, 0x4a5c3a, 0x6b5b3f, 0x4b3b52, 0x5c5c5c,
  0x7a5230, 0x2f4858, 0x71614a, 0x8a3b3b,
];

const strHash = (s, salt = 0) => {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
};

// ----------------------------------------------------------------- labels ----

const labelCache = new Map();
/**
 * A name, drawn as text on nothing.
 *
 * It used to sit on a rounded plate of `rgba(12,10,8,0.72)`, and the plate was
 * the problem. Sprites are tone mapped like everything else, and ACES takes an
 * sRGB 12 down to very nearly zero -- so the plate was not a dark glass panel,
 * it was 72% opaque black. Close up you read the text and never notice. At any
 * distance where the letters stop resolving, all that is left is a black bar
 * hanging over someone's head, which is exactly what it was reported as, twice.
 *
 * So: no plate. The text carries its own legibility in a soft dark halo, the
 * same trick the rest of the interface uses, and there is no rectangle left to
 * read as anything. Tone mapping is off as well, so the cream stays cream
 * instead of drifting with the exposure of whatever hour it is.
 */
function labelTexture(text, { size = 44, colour = '#f3e6cf' } = {}) {
  const key = `${text}|${size}|${colour}`;
  if (labelCache.has(key)) return labelCache.get(key);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `${size}px "Iowan Old Style", "Palatino Linotype", Georgia, serif`;
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(text).width) + 40;
  canvas.width = THREE.MathUtils.ceilPowerOfTwo(width);
  canvas.height = THREE.MathUtils.ceilPowerOfTwo(size * 2);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = canvas.width / 2;
  const cy = canvas.height / 2 + 2;
  // A thin outline and one soft shadow -- not a cloud.
  //
  // This started as a rounded plate, which tone mapped to 72% opaque black and
  // was reported as a bar. Removing the plate, I replaced it with three passes
  // of rgba(0,0,0,0.9) at blur 10, 6 and 3, which is a great deal of black ink
  // spread over a wide, soft, roughly oval area -- so against a dim interior it
  // still read as a dark blob above the figure's head, just with a softer edge.
  // Measured: hiding one label lifted the patch around a figure by 3.4 of
  // luminance.
  //
  // An outline does the same job for legibility with a fraction of the ink,
  // because it only ever covers the couple of pixels either side of a stroke.
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 4;
  ctx.lineWidth = Math.max(2, size * 0.085);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.strokeText(text, cx, cy);
  ctx.shadowBlur = 0;
  ctx.fillStyle = colour;
  ctx.fillText(text, cx, cy);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // No mip chain, because a mip chain over text on transparency is a footgun:
  // three uploads the canvas non-premultiplied, and glGenerateMipmap averages
  // RGB and alpha independently, so the black ink of the glyphs and their halo
  // bleeds into the transparent background and distant labels go muddy.
  //
  // What it does *not* do -- and an earlier version of this comment claimed it
  // did -- is turn the sprite into a solid black rectangle. A box filter
  // conserves the mean of every channel, so a canvas that is a fifth ink stays
  // a fifth ink all the way down: measured, mean alpha holds at 30/255 from
  // level 0 to the 1x1. That is a faint veil, not a plate. Mips on versus off
  // is worth about ten points of red against a lit background. The thing that
  // really did read as a black card was the semi-opaque plate this label used
  // to be drawn on, which ACES took to near-black; that is gone.
  //
  // So this stays for legibility, not as a cure. Labels are hidden past ten
  // metres and are a couple of hundred pixels at most, so one level with
  // linear filtering is all they ever needed.
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const record = { texture, aspect: canvas.width / canvas.height };
  labelCache.set(key, record);
  return record;
}

export function makeLabel(text, height = 0.5, options) {
  const { texture, aspect } = labelTexture(text, options);
  const material = new THREE.SpriteMaterial({
    map: texture, transparent: true, depthWrite: false, sizeAttenuation: true,
    fog: false, toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(height * aspect, height, 1);
  // What it wants to be at any distance. A sprite with size attenuation grows
  // without limit as you walk up to it, and a long name on a wide canvas is
  // three metres across -- which at arm's length is the whole frame. The cap
  // is applied per frame in `update`; this is what it caps.
  sprite.userData.baseScale = { x: height * aspect, y: height };
  // Off the default layer, which is how it stays out of the AO prepass. That
  // pass draws the scene through a single override material and never looks at
  // alpha, so it takes the whole quad for a wall and shades the sky behind the
  // label: 34 luma of darkening around a close one at noon.
  sprite.layers.set(OVERLAY_LAYER);
  return sprite;
}

/**
 * The shop's name, painted on its sign: "The Grunting Boar", "The Weapon
 * Shop" -- what a real one says. It replaced a two-metre serif word floating
 * over the keeper's head ("Bartender"), which made his bounds 3.2 m tall and
 * read as a debug label.
 *
 * build.js hangs the modelled `hanging_sign` beside a shop's street door and
 * reports where (`shopSign` decor); the name goes on both faces of that
 * board, between its battens. A shop with no sign out -- a bar reached through
 * another room -- gets a flat board high on its back wall instead, the first
 * thing seen coming in; and if the model is missing, the street door gets a
 * procedural bracket and board. A dealer in the open air has no wall to hang
 * anything from and gets nothing: his trade is on his look-plate.
 *
 * Every name is in one canvas and every board in one merged mesh: one draw
 * for the whole town.
 */
const SIGN_SLOT = [512, 352];
const SIGN_COLS = 4;
/** The panel between the model's battens, in its own frame: out along +z, up y. */
const SIGN_PANEL = { z0: 0.245, z1: 1.135, y0: 2.855, y1: 3.465, face: 0.034 };

function paintSign(ctx, x0, y0, text) {
  const [w, h] = SIGN_SLOT;
  // Dark paint fills the whole slot first, so a mip that bleeds across the
  // slot edge bleeds border, not the neighbour's lettering.
  ctx.fillStyle = '#1c130b';
  ctx.fillRect(x0, y0, w, h);
  const grad = ctx.createLinearGradient(0, y0, 0, y0 + h);
  grad.addColorStop(0, '#40291a'); grad.addColorStop(1, '#2b1b10');
  ctx.fillStyle = grad;
  ctx.fillRect(x0 + 8, y0 + 8, w - 16, h - 16);
  ctx.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const y = y0 + 10 + ((i * 53) % (h - 20));
    ctx.strokeStyle = `rgba(14,8,3,${0.10 + (i % 4) * 0.04})`;
    ctx.beginPath(); ctx.moveTo(x0 + 8, y + 0.5);
    ctx.bezierCurveTo(x0 + 170, y + 3, x0 + 340, y - 3, x0 + w - 8, y + 1); ctx.stroke();
  }
  // A gilt rule inset from the edge, the way a signwriter lines a board.
  ctx.strokeStyle = 'rgba(214,176,98,0.85)'; ctx.lineWidth = 4;
  ctx.strokeRect(x0 + 30, y0 + 30, w - 60, h - 60);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#efd59c';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowOffsetY = 2; ctx.shadowBlur = 3;
  const font = (px) => `600 ${px}px "Iowan Old Style", "Palatino Linotype", Georgia, serif`;
  const fit = (line, px, maxW) => {
    ctx.font = font(px);
    return Math.floor(px * Math.min(1, maxW / Math.max(1, ctx.measureText(line).width)));
  };
  // Two lines where there is an article, so the name gets the big letters;
  // otherwise one line, or two at a word break if one would be too small.
  const m = /^(the|ye)\s+(.+)$/i.exec(text.trim());
  let lines = m ? [m[2]] : [text.trim()];
  if (fit(lines[0], 76, w - 90) < 50 && / /.test(lines[0])) {
    const words = lines[0].split(' ');
    const cut = Math.ceil(words.length / 2);
    lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
  }
  const px = Math.min(...lines.map((line) => fit(line, 76, w - 90)));
  const top = m ? 44 : 0;
  if (m) {
    ctx.font = font(34);
    ctx.fillText(m[1].toUpperCase(), x0 + w / 2, y0 + 88);
  }
  ctx.font = font(px);
  const mid = y0 + h / 2 + top / 2 + 4;
  lines.forEach((line, k) => ctx.fillText(line, x0 + w / 2, mid + (k - (lines.length - 1) / 2) * px * 1.05));
  ctx.shadowColor = 'transparent';
}

function shopSigns(world, layout, built) {
  const CELL = 13;
  const SHELL = ROOM / 2 + 0.7;   // the wall's outer face, as build.js lays it
  const DOOR_W = 3.2;
  const DOOR_H = 3.1;
  const plans = [];
  const hung = new Set();
  for (const item of built.decor) {
    if (item.kind !== 'shopSign') continue;
    hung.add(item.vnum);
    plans.push({ text: item.name, kind: 'model', at: item });
  }
  for (const [vnum, info] of built.rooms) {
    if (hung.has(vnum) || info.unbuilt || info.outdoor) continue;
    const room = world.rooms.get(vnum);
    if (!room || !room.mobs.some((m) => m.shop)) continue;
    const sides = layout.sides.get(vnum) || [];
    const doors = [0, 1, 2, 3].filter((d) => sides[d] && sides[d].kind === 'alley' && sides[d].exit);
    const street = doors.find((d) => {
      const next = built.rooms.get(sides[d].exit.to);
      return next && next.outdoor;
    });
    const cx = info.cell.x * CELL; const cz = info.cell.z * CELL; const y = info.center.y;
    if (street !== undefined) {
      plans.push({ text: room.name, kind: 'blade', dir: street, cx, cz, y });
    } else if (doors.length) {
      const across = (doors[0] + 2) % 4;
      const wall = !sides[across] ? across : [0, 1, 2, 3].find((d) => !sides[d]);
      if (wall !== undefined) plans.push({ text: room.name, kind: 'wall', dir: wall, cx, cz, y });
    }
  }
  if (!plans.length) return null;

  const rows = Math.ceil(plans.length / SIGN_COLS);
  const canvas = document.createElement('canvas');
  canvas.width = SIGN_SLOT[0] * SIGN_COLS; canvas.height = SIGN_SLOT[1] * rows;
  const ctx = canvas.getContext('2d');
  const W = canvas.width; const H = canvas.height;
  plans.forEach((plan, i) => paintSign(ctx, (i % SIGN_COLS) * SIGN_SLOT[0], Math.floor(i / SIGN_COLS) * SIGN_SLOT[1], plan.text));

  const iron = [(SIGN_SLOT[0] * 0.5) / W, 1 - 3 / H];   // inside slot 0's dark border
  const flat = (geo) => {
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, iron[0], iron[1]);
    return geo;
  };
  const m4 = new THREE.Matrix4();
  const parts = [];
  plans.forEach((plan, i) => {
    const u0 = ((i % SIGN_COLS) * SIGN_SLOT[0]) / W; const u1 = u0 + SIGN_SLOT[0] / W;
    const v1 = 1 - (Math.floor(i / SIGN_COLS) * SIGN_SLOT[1]) / H; const v0 = v1 - SIGN_SLOT[1] / H;
    const slot = (geo, keep = () => true) => {
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) {
        if (keep(k)) uv.setXY(k, u0 + uv.getX(k) * (u1 - u0), v0 + uv.getY(k) * (v1 - v0));
        else uv.setXY(k, iron[0], iron[1]);
      }
      return geo;
    };
    if (plan.kind === 'model') {
      // Both faces of the modelled board, a few millimetres proud of it. A
      // plane turned a quarter to +x reads left to right from +x, and the
      // other quarter from -x, so neither face is mirrored.
      const p = SIGN_PANEL; const a = plan.at;
      const frame = new THREE.Matrix4().makeRotationY(a.rotY || 0).setPosition(a.x, a.y, a.z);
      for (const s of [1, -1]) {
        const panel = slot(new THREE.PlaneGeometry(p.z1 - p.z0, p.y1 - p.y0));
        panel.applyMatrix4(m4.makeRotationY(s * Math.PI / 2))
          .translate(s * p.face, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2).applyMatrix4(frame);
        parts.push(panel);
      }
      return;
    }
    const board = new THREE.BoxGeometry(1.0, 0.69, 0.05);
    const painted = board.groups.slice(4);
    slot(board, (k) => painted.some((g) => k >= g.start / 1.5 && k < (g.start + g.count) / 1.5));
    board.clearGroups();
    const [dx, , dz] = DIR_STEP4[plan.dir];
    if (plan.kind === 'blade') {
      // No model: an iron arm out of the wall beside the door, and the board
      // under it square to the wall, so it reads from up and down the street.
      const tx = -dz; const tz = dx;
      const side = DOOR_W / 2 + 0.75;
      const bx = plan.cx + dx * SHELL + tx * side; const bz = plan.cz + dz * SHELL + tz * side;
      const top = plan.y + DOOR_H + 0.75;
      const yaw = Math.atan2(-dz, dx);   // turns local +x out of the wall
      const at = (along, up, geo) => geo.applyMatrix4(m4.makeRotationY(yaw))
        .translate(bx + dx * along, top + up, bz + dz * along);
      parts.push(at(0.75, -0.52, board));
      parts.push(at(0.7, 0, flat(new THREE.BoxGeometry(1.4, 0.05, 0.05))));
      const brace = flat(new THREE.BoxGeometry(0.95, 0.04, 0.04));
      brace.applyMatrix4(m4.makeRotationZ(0.62));
      parts.push(at(0.38, -0.27, brace));
      for (const a of [0.35, 1.15]) parts.push(at(a, -0.09, flat(new THREE.BoxGeometry(0.025, 0.14, 0.025))));
      parts.push(at(0.03, -0.25, flat(new THREE.BoxGeometry(0.06, 0.62, 0.12))));
    } else {
      // Flat on the inner face of the back wall, high, and along it from any
      // wall torch: a flame licks up past four metres, and the Boar's first
      // board hung straight over one.
      const inner = ROOM / 2 - 0.04;
      const tx = -dz; const tz = dx;
      const wx = plan.cx + dx * inner; const wz = plan.cz + dz * inner;
      const torches = built.decor.filter((d) => d.kind === 'torch' && Math.abs(d.y - plan.y - 2.9) < 1.5
        && Math.abs((d.x - wx) * dx + (d.z - wz) * dz) < 1 && Math.abs((d.x - wx) * tx + (d.z - wz) * tz) < ROOM / 2);
      const slide = [0, 1.7, -1.7, 2.9, -2.9].find((o) => torches.every((d) => Math.abs((d.x - wx) * tx + (d.z - wz) * tz - o) > 1.25)) ?? 0;
      board.applyMatrix4(m4.makeRotationY(Math.atan2(-dx, -dz)));
      parts.push(board.translate(wx + tx * slide, plan.y + 4.2, wz + tz * slide));
    }
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.78, metalness: 0.05 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'shop-signs';
  mesh.userData.signs = plans.map((p) => ({ text: p.text, kind: p.kind }));
  return mesh;
}

/** north, east, south, west -- are.js's DIR_STEP, the four that lie flat. */
const DIR_STEP4 = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];

// ---------------------------------------------------------------- figures ----

// Set while a merged mesh is being built whose pieces stand in different rooms: each
// piece then carries `aIndoor`, so a window on a wall inside a keep is lit as the keep is.
let partIndoor = null;

function pushPart(parts, geometry, colour, matrix) {
  const geo = geometry.clone().applyMatrix4(matrix);
  const count = geo.attributes.position.count;
  const col = new Float32Array(count * 3);
  const c = new THREE.Color(colour);
  for (let i = 0; i < count; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  if (partIndoor !== null) geo.setAttribute('aIndoor', new THREE.BufferAttribute(new Float32Array(count).fill(partIndoor), 1));
  parts.push(geo);
}

/**
 * World-space UVs from whichever axis a face points along, in the material's
 * own tile -- the projection `Batcher` in build.js gives the town's walls, so
 * a surround's grain runs the way the wall's does.
 */
function projectUv(geo, material) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const scale = material.userData.uvScale ?? 1;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)); const ny = Math.abs(nor.getY(i)); const nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i);
    if (ny >= nx && ny >= nz) { uv[i * 2] = x * scale; uv[i * 2 + 1] = z * scale; }
    else if (nx >= nz) { uv[i * 2] = z * scale; uv[i * 2 + 1] = y * scale; }
    else { uv[i * 2] = x * scale; uv[i * 2 + 1] = y * scale; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

const G = {
  capsule: (r, len, seg = 8) => new THREE.CapsuleGeometry(r, len, 3, seg),
  sphere: (r, seg = 12) => new THREE.SphereGeometry(r, seg, seg * 0.75),
  cone: (r, h, seg = 10) => new THREE.ConeGeometry(r, h, seg),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cylinder: (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg),
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();

function at(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return _m.compose(_p, _q, _s);
}

const figureMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.82, metalness: 0.05,
});
const metalMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.35, metalness: 0.85,
});

/**
 * A halfling is a halfling because the mud says so -- and it usually says so in
 * the *description* rather than in the keywords: only two of the Shire's twelve
 * have "halfling" in a name you can see. "The shiriff is over waist high, quite
 * tall for a halfling"; "a personable yet serious halfling, the Thain"; "the
 * Miller is an impatient young halfling".
 *
 * This is the one test that reads the description, and it deliberately reads
 * nothing else out of it: `figureTraits` matches on words like "guard" and
 * "smith", and running those over a paragraph of prose would dress half the
 * world's mobiles by whatever their own description happens to mention.
 * Measured over all 45 stock areas, \b(halfling|hobbit)\b matches 12 mobiles
 * and all 12 are in the Shire -- so this is keyed to that area by the mud's own
 * vocabulary, and it would still be right if another area put a hobbit in it.
 */
const HALFLING = /\b(halflings?|hobbits?)\b/i;
/**
 * Tolkien's hobbits run two to four feet and 1.05 m is the usual figure. The
 * townsperson model is 1.762 m tall and the per-mobile jitter at the end of
 * `figureTraits` multiplies by 0.92-1.10, so this lands a crowd between 0.97
 * and 1.16 m -- measured after the change at 1.002 to 1.149 over 29 figures.
 */
const HALFLING_SCALE = 0.6;

/**
 * Build a body from the mobile's own words: a guard gets a helmet and a spear,
 * a wizard a robe and a staff, a baker an apron. It's a guess, but it's the
 * area author's vocabulary doing the guessing.
 */
function figureTraits(proto) {
  const words = `${proto.keywords} ${proto.short}`.toLowerCase();
  const has = (re) => re.test(words);
  const seed = strHash(proto.keywords, proto.vnum);

  const traits = {
    scale: 1,
    skin: SKIN[Math.floor(strHash(proto.keywords, 7) * SKIN.length)],
    cloth: CLOTH[Math.floor(seed * CLOTH.length)],
    trim: 0x3a3128,
    helmet: false, hood: false, robe: false, apron: false, cloak: false,
    weapon: null, shield: false, beard: false, hair: true,
  };

  if (has(/guard|soldier|knight|patrol|watch|legion|warrior|sentry/)) { traits.helmet = true; traits.weapon = 'spear'; traits.cloth = 0x4a4f57; traits.trim = 0x8d8f94; }
  if (has(/wizard|mage|sorcer|magi|witch|warlock/)) { traits.robe = true; traits.hood = true; traits.weapon = 'staff'; traits.cloth = 0x2f2a4a; }
  if (has(/cleric|priest|monk|acolyte|nun|abbot|bishop/)) { traits.robe = true; traits.hood = true; traits.cloth = 0x6a6152; }
  if (has(/baker|grocer|cook|butcher|barkeep|bartender|innkeep|waiter|maid/)) { traits.apron = true; traits.cloth = 0x8b7f6b; }
  if (has(/smith|armour|armor|weapon/)) { traits.apron = true; traits.cloth = 0x5a4230; traits.weapon = 'hammer'; traits.beard = true; }
  if (has(/thief|rogue|beggar|drunk|bum|urchin|cutpurse/)) { traits.hood = true; traits.cloth = 0x4a4239; }
  if (has(/king|lord|mayor|noble|duke|queen|lady/)) { traits.cloak = true; traits.cloth = 0x6b2f3f; traits.trim = 0xc8a24f; }
  if (has(/dwarf|dwarv/)) { traits.scale = 0.72; traits.beard = true; }
  if (has(/child|kid|boy|girl|pupil|smurf|gnome|hobbit/)) traits.scale = 0.66;
  // A word for how old someone is is a word for how tall they are, and this
  // list had no word for the youngest: a mob named "a toddler" was simply not
  // matched by anything above and stood a full 1.78 m, which a judge measured
  // against a doorway. 0.5 of a man is 0.89 m, which is a two-year-old; a
  // child at 0.66 is 1.17 m, which is about six. Everything that follows a
  // figure's size -- the label over its head and the contact patch under its
  // feet -- is derived from `height`, so both come with it.
  if (has(/toddler|infant|\bbaby\b|newborn/)) traits.scale = 0.50;
  if (has(/giant|ogre|troll|golem|titan/)) { traits.scale = 1.55; traits.skin = 0x6b7a5c; traits.hair = false; }
  if (has(/executioner|headsman/)) { traits.hood = true; traits.cloth = 0x2b2320; traits.weapon = 'axe'; }
  if (has(/skeleton|zombie|ghoul|wraith|ghost|spectre|spirit/)) { traits.skin = 0xd6d2c4; traits.cloth = 0x3b3a36; traits.hair = false; }
  // Last, so nothing above it can put a halfling back at a man's height. The
  // trades still land -- the grocer keeps his apron, the shiriff his helmet --
  // because those set clothing, and this sets only how big he is.
  if (HALFLING.test(`${proto.keywords} ${proto.short} ${proto.long || ''} ${proto.description || ''}`)) {
    traits.scale = HALFLING_SCALE;
  }

  for (const item of proto.equipment || []) {
    if (item.proto.itemType === ITEM.WEAPON) traits.weapon = traits.weapon || 'sword';
    if (item.wearLoc === 11) traits.shield = true;
    if (item.wearLoc === 6) traits.helmet = true;
  }
  if (proto.level > 25) traits.cloak = true;
  traits.scale *= 0.92 + strHash(proto.short, 3) * 0.18;
  return traits;
}

/**
 * The modelled townsperson, dressed for this particular mobile. The mesh is
 * shared geometry cloned per person because it is skinned and each one is on
 * its own point in its own idle; the cloth and skin materials are cloned too,
 * since the whole variety of a crowd comes from tinting those two.
 */
function buildModelledFigure(asset, proto, library) {
  const t = figureTraits(proto);
  const group = new THREE.Group();
  const body = cloneSkinned(asset.scene);
  const tint = new THREE.Color();
  body.traverse((node) => {
    if (!node.isMesh) return;
    // Deliberately not casting: 55 skinned meshes in the shadow map cost more
    // than the contact shadow of a person is worth, and the ambient occlusion
    // still grounds them.
    node.castShadow = false;
    const tag = node.material && node.material.name ? node.material.name.replace(/^MAT:/, '') : '';
    // `digest()` swaps the MAT: tags for real materials, but it only does that
    // for the batched primitives -- the skinned path clones `asset.scene`,
    // which still carries the raw glTF materials. glTF defaults
    // `metallicFactor` to 1.0, so every person in the town was a fully
    // metallic, fully rough, unmapped surface: no diffuse at all, and with
    // this little environment behind it that renders as a black silhouette.
    // Same tag lookup as the buildings, so a belt gets oak and a buckle iron.
    const resolved = library ? library.materialFor(tag) : null;
    node.material = (resolved || node.material).clone();
    // The baked materials expect a colour attribute; the figure meshes have
    // none, and a missing one reads as black rather than as white.
    if (!node.geometry.attributes.color) node.material.vertexColors = false;
    if (tag === 'cloth') node.material.color.copy(tint.setHex(t.cloth));
    else if (tag === 'skin') node.material.color.copy(tint.setHex(t.skin));
    else if (tag === 'iron') node.material.color.copy(tint.setHex(t.trim));
  });
  const scale = t.scale;
  body.scale.setScalar(scale);
  group.add(body);

  // Both clips run all the time at opposing weights, so moving off is a blend
  // rather than a cut. Playing idle while the figure slides across the ground
  // is exactly what reads as floating.
  let mixer = null;
  const actions = {};
  const idleClip = asset.animations.find((a) => /idle/i.test(a.name)) || asset.animations[0];
  const walkClip = asset.animations.find((a) => /walk/i.test(a.name));
  if (idleClip) {
    mixer = new THREE.AnimationMixer(body);
    const start = strHash(proto.short, 13);
    const fightClip = asset.animations.find((a) => /fight|attack|combat/i.test(a.name));
    for (const [name, clip] of [['idle', idleClip], ['walk', walkClip], ['fight', fightClip]]) {
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.enabled = true;
      action.time = start * clip.duration; // everyone on their own beat
      action.setEffectiveWeight(name === 'idle' ? 1 : 0);
      action.play();
      actions[name] = action;
      if (name === 'walk') actions.walkCycle = clip.duration;
    }
    // Stand them in the idle before anything draws. `play()` only arms an
    // action; nothing reaches the skeleton until a mixer update, and until then
    // the figure is in its bind pose -- limbs straight, arms locked, which is
    // exactly the "T-pose in the wild" a review reported. The frame loop
    // normally does that on the next tick, but not always: `state.benchmark`
    // returns out of the whole loop before `actors.update`, and that is the
    // switch the screenshot protocol itself sets. One update of zero seconds
    // applies the pose without advancing anyone's clock.
    if (mixer) mixer.update(0);
  }
  // No separate head group: the head is a bone inside a skinned mesh. Aliasing
  // it to the body made the head-turn write the body's own rotation and then
  // read it back as the error term, which flips between two poses every frame.
  return { group, headGroup: null, height: asset.size.y * scale, scale, mixer, actions };
}


// ------------------------------------------------------------------ people ----
//
// The people of the town, from tools/blender/people.py: three rigged files
// (person_male, person_female, troll), each holding every archetype that is
// built on that body as its own skinned mesh, the hair, beards and hats as
// separate small ones, and one set of clips. src/people.js decides who a
// mobile is; this dresses it.

/** Every file the people come from. assets.js loads them with the rest. */
export const PEOPLE_FILES = ['person_male', 'person_female', 'troll', 'minotaur'];

const RIGHT_ARM = ['upperarmR', 'forearmR', 'handR'];
const LEFT_ARM = ['upperarmL', 'forearmL', 'handL'];

/** Per asset: the clips by name, scale tracks stripped. */
const clipSets = new WeakMap();
/**
 * The clips as the file carries them, less every `.scale` track. The exporter
 * bakes a scale key for every bone every frame, all of them 1 -- and a mixer
 * writing 1 into a head bone every frame is what would undo the bigger head
 * a child or a halfling is given. Nothing in the rig is ever scaled by a clip.
 */
function clipsOf(asset) {
  let set = clipSets.get(asset);
  if (set) return set;
  set = { base: new Map(), carried: new Map() };
  for (const clip of asset.animations) {
    const c = clip.clone();
    c.tracks = c.tracks.filter((t) => !t.name.endsWith('.scale'));
    set.base.set(c.name, c);
  }
  clipSets.set(asset, set);
  return set;
}

/**
 * The standing and walking clips with an arm held still round what it
 * carries: a spear upright, a blade low, a shield at the side. The carry
 * poses are single-frame clips in the file; their arm tracks replace the
 * swinging ones and everything else -- the breathing, the stride, the head --
 * is left as it was. Cached per file and per pair of carry poses.
 */
function carriedClip(asset, name, carry) {
  const set = clipsOf(asset);
  const clip = set.base.get(name);
  if (!clip || (!carry.right && !carry.left)) return clip;
  if (name === 'fight') return guardClip(set, clip, carry);
  // The player's gaits too: a sprint keyed with both arms pumping swung the
  // sword over the head every stride. The free arm still pumps.
  if (!['idle', 'idle2', 'idle_hero', 'walk', 'run', 'jog', 'sprint', 'strafe_l', 'strafe_r', 'back', 'turn_l', 'turn_r'].includes(name)) return clip;
  const key = `${name}|${carry.right}|${carry.left}`;
  if (set.carried.has(key)) return set.carried.get(key);
  const swap = new Map();
  for (const [pose, bones] of [[carry.right, RIGHT_ARM], [carry.left, LEFT_ARM]]) {
    const src = pose && set.base.get(pose);
    if (!src) continue;
    for (const bone of bones) {
      const track = src.tracks.find((t) => t.name === `${bone}.quaternion`);
      if (track) swap.set(track.name, track.values.slice(0, 4));
    }
  }
  const out = clip.clone();
  out.name = `${name}+${carry.right || ''}+${carry.left || ''}`;
  out.tracks = out.tracks.map((t) => (swap.has(t.name)
    ? new THREE.QuaternionKeyframeTrack(t.name, [0], swap.get(t.name)) : t));
  set.carried.set(key, out);
  return out;
}

/**
 * The fighting guard with the shield opened out to the side. The clip holds
 * it square across the chest, and from the player's eye two metres off that
 * is a disc covering the whole torso and the sword arm -- judged as "the
 * shield fills the frame, you can't see his body or his swings". Each key of
 * the left arm is turned most of the way to the carry pose, so the guard
 * still bobs; the `block` clip, which is when a shield should be in the way,
 * is left alone.
 */
const GUARD_OPEN = 0.7;
function guardClip(set, clip, carry) {
  const src = carry.left && set.base.get(carry.left);
  if (!src) return clip;
  const key = `fight|${carry.left}`;
  if (set.carried.has(key)) return set.carried.get(key);
  const qa = new THREE.Quaternion(); const qb = new THREE.Quaternion();
  const out = clip.clone();
  out.name = `fight+${carry.left}`;
  out.tracks = out.tracks.map((t) => {
    const bone = t.name.replace(/\.quaternion$/, '');
    if (bone === t.name || !LEFT_ARM.includes(bone)) return t;
    const to = src.tracks.find((s) => s.name === t.name);
    if (!to) return t;
    qb.fromArray(to.values, 0);
    const values = t.values.slice();
    for (let i = 0; i < values.length; i += 4) qa.fromArray(values, i).slerp(qb, GUARD_OPEN).toArray(values, i);
    return new THREE.QuaternionKeyframeTrack(t.name, t.times.slice(), values);
  });
  set.carried.set(key, out);
  return out;
}

/**
 * Bodies that are not a man's at another size. A halfling was the adult rig
 * scaled to 0.6 -- a small man, with a man's long legs and a man's small
 * head, which is how the judge read them. Clips carry no scale tracks
 * (`clipsOf`), so bone scales set here hold through every clip. Uniform
 * scales only: a non-uniform one on a parent bone shears its children as
 * they turn. The legs are the thighs (the shin and foot follow), the arms the
 * upper arms, and the broader trunk is the spine a little up, which also
 * carries the arms and head with it. The body is lowered by what the legs
 * lost, measured on the bind pose, so the feet stay on the ground.
 * Returns the legs' scale, which the stride is timed against.
 */
const BUILDS = {
  halfling: { thigh: 0.8, upperarm: 0.9, spine: 1.08 },
  // A player's (people.js youngPlayer): broader through the shoulders and
  // deeper in the chest, the way a figure is drawn to be read as athletic.
  // The clavicles (`shoulder`) are scaled out from the chest's centre, which
  // moves each arm out by 0.15 of its 15 cm clavicle; the upper arm takes the
  // inverse of everything above it so the arm itself keeps its size and its
  // reach (the hands stay where the clips put them relative to the torso, give
  // or take the 2 cm the shoulders moved), and the neck the inverse of the
  // chest so the head is not fatter. The women's are a little less.
  athletic: { shoulder: 1.15, chest: 1.04 },
  athleticF: { shoulder: 1.08, chest: 1.02 },
};
function shapeBuild(body, build) {
  const b = BUILDS[build];
  if (!b) return 1;
  const foot = body.getObjectByName('footL');
  const low = () => { body.updateMatrixWorld(true); return foot.getWorldPosition(new THREE.Vector3()).y; };
  const before = low();
  const thigh = b.thigh || 1;
  const arm = b.upperarm || 1 / ((b.shoulder || 1) * (b.chest || 1));
  for (const side of ['L', 'R']) {
    if (b.thigh) body.getObjectByName(`thigh${side}`).scale.setScalar(thigh);
    if (b.shoulder) body.getObjectByName(`shoulder${side}`).scale.setScalar(b.shoulder);
    body.getObjectByName(`upperarm${side}`).scale.setScalar(arm);
  }
  if (b.spine) body.getObjectByName('spine').scale.setScalar(b.spine);
  if (b.chest) {
    body.getObjectByName('chest').scale.setScalar(b.chest);
    body.getObjectByName('neck').scale.setScalar(1 / b.chest);
  }
  const drop = low() - before;
  body.position.y -= drop;
  body.userData.drop = drop;
  return thigh;
}

/**
 * A file's rig, once: its bones, and one skinned mesh kept only to carry a
 * skeleton through the clone -- every person then gets the clone and swaps
 * that mesh's geometry for their own merged one (dress.js). The height of
 * each archetype is read off its body and a bare face in their rest pose:
 * Box3.setFromObject on a skinned mesh asks a skeleton that has not been
 * posed yet and answers NaN.
 */
const rigs = new Map();
function rigOf(asset, file) {
  if (rigs.has(file)) return rigs.get(file);
  const scene = cloneSkinned(asset.scene);
  // Only the rig's own children -- the meshes sit beside the root bone under
  // the armature node. Deeper, a multi-material mesh is a group of primitives.
  const holder = scene.getObjectByName('hips').parent;
  let carrier = null;
  for (const node of [...holder.children]) {
    if (node.isBone) continue;
    if (!carrier) {
      node.traverse((n) => { if (!carrier && n.isSkinnedMesh) carrier = n; });
      if (carrier) {
        carrier.removeFromParent();
        holder.add(carrier);
      }
    }
    if (node !== carrier) node.removeFromParent();
  }
  if (!carrier) throw new Error(`actors: ${file}.glb has no skinned mesh`);
  carrier.name = 'person';
  const record = { scene, heights: new Map() };
  rigs.set(file, record);
  return record;
}

function heightOf(asset, file, arch) {
  const r = rigOf(asset, file);
  if (r.heights.has(arch)) return r.heights.get(arch);
  const holder = asset.scene.getObjectByName('hips').parent;
  let top = 0;
  const face = holder.children.find((node) => node.name.startsWith('face_'));
  for (const part of [asset.scene.getObjectByName(`arch_${arch}`), face]) {
    part?.traverse((node) => {
      if (!node.isMesh) return;
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      top = Math.max(top, node.geometry.boundingBox.max.y);
    });
  }
  r.heights.set(arch, top);
  return top;
}

/**
 * A face of one's own. The face meshes are few -- young and old of each sex
 * -- and the difference between two people in a crowd is in the bones that
 * no clip keys: the jaw (wider or narrower, longer or shorter in the chin) and
 * the nose (bigger, smaller, more or less of it standing out). Bone-local
 * axes are x across the face, y out of it, z along it, as rig.py sets them.
 */
function shapeFace(body, key) {
  const jaw = body.getObjectByName('jaw');
  const nose = body.getObjectByName('nose');
  const r = (salt) => strHash(key, salt) * 2 - 1;
  if (jaw) jaw.scale.set(1 + 0.08 * r(41), 1 + 0.04 * r(43), 1 + 0.06 * r(47));
  if (nose) {
    const k = 1 + 0.12 * r(53);
    nose.scale.set(k * (1 + 0.08 * r(59)), k * (1 + 0.14 * r(61)), k);
  }
}

/** The camera the people were last drawn for: what their eyes follow. */
let viewer = null;
const _eyeTarget = new THREE.Vector3();
const _eyeInverse = new THREE.Matrix4();
const _eyeDir = new THREE.Vector3();
const _eyeTurn = new THREE.Quaternion();
const EYE_REACH = 0.42;       // radians either way the eyes will turn
const EYE_RANGE = 9;          // metres inside which someone meets your eye

/**
 * Eyes that look at you. The eye bones are the rig's and no clip keys them,
 * so after the mixer has posed the head they are turned towards the camera --
 * if it is near and in front of the face -- and otherwise let drift a little
 * about straight ahead, a new point every second or two, which is what eyes
 * at rest do. Wrapped round the mixer's own update so every caller of it gets
 * it for nothing; the camera is picked up by whichever face draws first.
 */
const LOD_FROM = 15;           // metres past which a person wears their far copy

/**
 * three walks every node under the scene each frame, drawn or not, and
 * recomposes its matrix. The people are ~15k of the town's ~17k nodes -- a
 * skeleton each -- and nearly all of them belong to figures motion.js has
 * hidden past RANGE, whose bones nobody draws or animates. That walk was the
 * single largest item on the main thread: 64 ms a second on the Market
 * Square. A hidden figure keeps its own matrix current (it still coasts, and
 * a ray or a label may ask where it is) but not its descendants'; the flag
 * is left raised so the first frame it is shown again brings them all up to
 * date before anything draws them.
 */
const updateSubtree = THREE.Object3D.prototype.updateMatrixWorld;
function holdWhileHidden(root) {
  root.updateMatrixWorld = function updateMatrixWorld(force) {
    if (this.visible) { updateSubtree.call(this, force); return; }
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      else this.matrixWorld.copy(this.matrix);
      this.matrixWorldNeedsUpdate = true;
    }
  };
}

function lookWithEyes(body, mixer, group, mesh, nearGeometry, farGeometry) {
  const eyes = ['eyeL', 'eyeR'].map((n) => body.getObjectByName(n)).filter(Boolean);
  const rest = eyes.map((e) => e.quaternion.clone());
  const forward = eyes.map((e) => new THREE.Vector3(0, 1, 0).applyQuaternion(e.quaternion));
  let drift = 0;
  const wander = new THREE.Vector3();
  body.traverse((node) => {
    if (node.isSkinnedMesh) node.onBeforeRender = (renderer, scene, camera) => { viewer = camera; };
  });
  const update = mixer.update.bind(mixer);
  mixer.update = (dt) => {
    update(dt);
    if (!viewer) return mixer;
    group.getWorldPosition(_eyeTarget);
    const d2 = _eyeTarget.distanceToSquared(viewer.position);
    const want = d2 > LOD_FROM * LOD_FROM ? farGeometry : nearGeometry;
    if (mesh.geometry !== want) mesh.geometry = want;
    const head = eyes.length ? eyes[0].parent : null;
    if (!head) return mixer;
    const far = d2 > EYE_RANGE * EYE_RANGE;
    if (far) return mixer;
    drift -= dt;
    if (drift <= 0) {
      drift = 0.8 + Math.random() * 1.6;
      wander.set((Math.random() - 0.5) * 0.35, 1, (Math.random() - 0.5) * 0.18);
    }
    head.updateWorldMatrix(true, false);
    _eyeInverse.copy(head.matrixWorld).invert();
    eyes.forEach((eye, i) => {
      const fwd = forward[i];
      if (!far) {
        _eyeDir.copy(viewer.position).applyMatrix4(_eyeInverse).sub(eye.position).normalize();
      } else {
        _eyeDir.set(0, 0, 0);
      }
      const angle = _eyeDir.lengthSq() ? fwd.angleTo(_eyeDir) : Infinity;
      if (angle > EYE_REACH * 1.8) {
        // Out of reach: rest ahead, with the drift.
        _eyeDir.copy(fwd).add(_eyeTarget.set(wander.x, 0, wander.z).applyQuaternion(rest[i])).normalize();
      } else if (angle > EYE_REACH) {
        _eyeDir.lerp(fwd, 1 - EYE_REACH / angle).normalize();
      }
      _eyeTurn.setFromUnitVectors(fwd, _eyeDir);
      eye.quaternion.copy(_eyeTurn).multiply(rest[i]);
    });
    return mixer;
  };
}

/**
 * A person, dressed. Returns the figure record the rest of the viewer drives:
 *
 *   { group, headGroup, height, scale, mixer, actions, clips, stride,
 *     hitFrame, weapon, shield, castPoint, archetype }
 *
 * `actions` holds all eleven clips (idle idle2 walk run fight attack attack2
 * hit block death cast). The five loops are playing, idle at weight 1 and the
 * rest at 0; the six one-shots are set to play once and clamp on their last
 * frame, at weight 0 and not started -- `reset().play()` them. `clips` is name
 * to seconds, `stride` metres of ground per cycle at this figure's size, and
 * `hitFrame` the fraction of `attack` and `attack2` at which the blow lands
 * and of `cast` at which the spell is released. `castPoint` is an Object3D at
 * the tip of a staff, or in the right fist.
 */
function buildPerson(library, who, proto, instance) {
  const asset = library.get(who.file);
  if (!asset.scene.getObjectByName(`arch_${who.arch}`)) throw new Error(`actors: ${who.file}.glb has no arch_${who.arch}`);
  const body = cloneSkinned(rigOf(asset, who.file).scene);
  const ghost = who.arch === 'ghost';
  // What it holds, folded into the same mesh on the bone that holds it. The
  // grip bones are in the weapons' own frame, so a weapon sits in the hand
  // with no offset at all -- see weapons.py.
  const held = [];
  const weaponAsset = who.weapon && library.get(who.weapon);
  const shieldAsset = who.shield && library.get(who.shield);
  if (weaponAsset) held.push({ asset: weaponAsset, bone: 'gripR' });
  if (shieldAsset) held.push({ asset: shieldAsset, bone: 'shieldL' });
  const names = [`arch_${who.arch}`, ...(who.face ? [who.face] : []), ...who.pieces];
  const key = `${who.file}|${names.join(',')}|${weaponAsset ? who.weapon : ''}|${shieldAsset ? who.shield : ''}`;
  const dressed = dressedGeometry(asset, names, held, key);
  // The far copy, if the file carries one: each piece's `lod_` twin.
  const lodNames = names.map((n) => `lod_${n}`);
  const far = lodNames.every((n) => asset.scene.getObjectByName(n))
    ? dressedGeometry(asset, lodNames, held, `lod|${key}`) : dressed;
  const mesh = body.getObjectByName('person');
  mesh.geometry = dressed.geometry;
  const show = new THREE.Vector2(1, 1);
  mesh.material = dressMaterial(library, who.tint, ghost, show, who.player ? { hero: HERO_ON } : {});
  // Figures stay out of the sun's shadow map: a skinned mesh there is a
  // second skinning pass for a shadow the hand-placed contact patch already
  // draws.
  mesh.castShadow = false;
  mesh.receiveShadow = !ghost;
  if (ghost) mesh.renderOrder = 2;
  shapeFace(body, `${proto.short}#${instance}`);
  // A little of each person's own height, so a crowd is not one stature.
  const scale = who.scale * (0.95 + strHash(`${proto.short}#${instance}`, 3) * 0.10);
  body.scale.setScalar(scale);
  if (who.headScale !== 1) {
    const head = body.getObjectByName('head');
    if (head) head.scale.setScalar(who.headScale);
  }
  const legK = shapeBuild(body, who.build);
  const group = new THREE.Group();
  group.add(body);
  // The figure contract has always handed back what is held, and items.js
  // lets go of it by `.visible`. They are in the mesh now, so these are
  // markers on the holding bones, named for the model, whose visibility is
  // the shader's (dress.js folds the hidden one's vertices away).
  // `userData.fromResets` says whether the mud put it in their hands or the
  // archetype did: a looted corpse gives up only the first kind.
  const marker = (name, bone, axis, fromResets) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.userData.fromResets = fromResets;
    // `visible` is whether it is held at all (items.js keeps it to the
    // game's word); `stowed` puts it by while its owner sits or leans, and
    // only hides it -- motion.js's business, never the game's.
    let held = show[axis] > 0.5;
    let stowed = false;
    Object.defineProperty(o, 'visible', {
      get: () => held,
      set: (v) => { held = !!v; show[axis] = held && !stowed ? 1 : 0; },
    });
    Object.defineProperty(o, 'stowed', {
      get: () => stowed,
      set: (v) => { stowed = !!v; show[axis] = held && !stowed ? 1 : 0; },
    });
    body.getObjectByName(bone).add(o);
    return o;
  };
  const weapon = weaponAsset ? marker(who.weapon, 'gripR', 'x', !!who.weaponFromResets) : null;
  const shield = shieldAsset ? marker(who.shield, 'shieldL', 'y', !!who.shieldFromResets) : null;

  // Where a spell leaves from: the knot of a staff, or else the right fist.
  // weapons.py puts the staff's top at 0.855 m up its own axis.
  const castPoint = new THREE.Object3D();
  castPoint.name = 'castPoint';
  if (weapon && who.weapon === 'weapon_staff') {
    castPoint.position.set(0, 0.86, 0);
    weapon.add(castPoint);
  } else {
    const grip = body.getObjectByName('gripR');
    if (!grip) throw new Error(`actors: ${who.file}.glb has no gripR bone`);
    castPoint.position.set(0, 0.03, 0);
    grip.add(castPoint);
  }

  const carry = carryOf({ weapon: weapon ? who.weapon : null, shield: shield ? who.shield : null });
  const mixer = new THREE.AnimationMixer(body);
  const actions = {};
  const clips = {};
  const start = strHash(`${proto.short}#${instance}`, 13);
  for (const name of CLIPS) {
    const clip = carriedClip(asset, name, carry);
    if (!clip) throw new Error(`actors: ${who.file}.glb has no clip "${name}"`);
    const action = mixer.clipAction(clip);
    clips[name] = clip.duration;
    if (LOOPS.has(name)) {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.time = start * clip.duration; // everyone on their own beat
      action.setEffectiveWeight(name === 'idle' ? 1 : 0);
      action.play();
    } else {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.setEffectiveWeight(0);
    }
    actions[name] = action;
  }
  // Clips a file has beyond the people's -- a minotaur's paw, snort and
  // charge -- for motion.js's pastimes, which weights them in by name.
  for (const [name, clip] of clipsOf(asset).base) {
    if (actions[name] || name.startsWith('carry_')) continue;
    actions[name] = mixer.clipAction(clip);
    actions[name].setEffectiveWeight(0);
    clips[name] = clip.duration;
  }
  // Kept for update(), which times the walk against it.
  actions.walkCycle = clips.walk;
  // Stand them in the idle before anything draws: until a mixer update the
  // skeleton is in its bind pose, and `state.benchmark` stops the loop before
  // the actors are updated.
  mixer.update(0);
  lookWithEyes(body, mixer, group, mesh, dressed.geometry, far.geometry);
  const facts = CLIP_FACTS[who.file];
  return {
    group, headGroup: null, height: heightOf(asset, who.file, who.arch) * scale - (body.userData.drop || 0), scale, mixer, actions, clips,
    // A leg scaled by legK carries the foot legK as far each stride.
    stride: Object.fromEntries(Object.entries(facts).map(([clip, metres]) => [clip, metres * scale * legK])),
    hitFrame: { ...HIT_FRAME }, weapon, shield, castPoint, archetype: who.arch,
    weaponName: weapon ? who.weapon : null,
    indoor: mesh.material.dikuIndoor, buried: mesh.material.dikuBuried,
    // A minotaur's: what it does when you come near (people.js).
    temper: who.temper || null,
  };
}


/**
 * Another player, in a page connected to a server: a person dressed the way
 * people.js dresses a mobile of that trade (a warrior as a soldier, a mage
 * in robes, a cleric as a priest, a thief as a rogue), holding what they
 * wield, with their name over their head.
 *
 * Not one of motion.js's figures: those plan their own paths, and where a
 * player stands is not this page's to decide. The body is put where the
 * server says (src/link.js interpolates the reports) and its legs follow
 * from how fast that point moves -- idle, walk or run, each clip played at
 * the rate its own stride covers the ground, as motion.js times a walk.
 *
 * `roomAt(x, y, z)` is the drawn zone's room record at a point, for lighting
 * the body as the room is lit (indoors, or underground).
 */
/** Where the sun is for other players' figures: the drawn zone's setSun writes it. */
const PLAYER_SUN = { x: 0.4, z: 0.4, elevation: 45, lift: 1 };
let playerShadowKit = null;
/**
 * The contact patch and the cast smear for one player's figure: the same
 * two quads, texture and opacities the zone's own figures get from
 * `updateContactShadows`, one mesh each instead of an instance -- a player
 * comes and goes with the server, not with the zone's build. Geometry and
 * the two materials are shared by every player.
 */
function playerShadows() {
  if (!playerShadowKit) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const alphaMap = shadowAlphaTexture();
    const material = (opacity) => new THREE.MeshBasicMaterial({
      color: 0x000000, alphaMap, transparent: true, opacity, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    playerShadowKit = { geometry, cast: material(0.34), contact: material(0.62) };
  }
  const make = (material, order) => {
    const mesh = new THREE.Mesh(playerShadowKit.geometry, material);
    mesh.renderOrder = order;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.layers.set(OVERLAY_LAYER); // out of the AO prepass, as the zone's are
    return mesh;
  };
  return { cast: make(playerShadowKit.cast, 2), contact: make(playerShadowKit.contact, 3) };
}

/**
 * A robe's spring (createPlayerFigure). Angles in radians, rates per second.
 * `max` is the swing the hem can make before it meets a thigh: in the page,
 * with the real mage, the nearest robe vertex to a leg vertex is 63 mm away
 * at rest, 33 mm at 6 degrees and 12-18 mm at 8-12. The limit is 4 degrees
 * (soft-clipped by tanh, so never quite reached) on each axis, which leaves
 * 24 mm at the worst corner (hem forward and sideways together) and 39+ mm
 * on any single axis. `knee` is the
 * extra turn the shin-level bone takes, so the hem swings further than the
 * hip does. w2 is 14 rad/s squared (2.2 Hz, a heavy cloth) and damp 2*0.35*14,
 * which rings about twice and is still by the second swing.
 */
const SKIRT = {
  max: 0.07, wind: 1.6, knee: 0.5, w2: 196, damp: 9.8,
  gain: 3.3, twist: 1.5, lift: 0.6, drag: 2, maxTurn: 20, maxFlare: 40,
};

/**
 * The hair's chain (createPlayerFigure): hairtail1-3, three bones down the
 * nape that the ponytail, the plait and the tail are weighted to. Each bone is
 * a damped spring about its parent, pulled to where hair would hang if the
 * apparent gravity at its root (gravity less that point's acceleration, so a
 * turn, a stride's bob and a landing all count) were the world's. `share` is
 * the part of the swing each bone takes (normalised, the tip's reach is all of
 * it); `w2`/`damp` fall towards the tip, so the end lags the root as a whip
 * does: 2.2, 1.8 and 1.5 Hz at about a fifth of critical damping, which rings
 * twice and is still in a second. `back` and `body` bound the pitch the whole
 * chain is pulled to, in radians, away from the back and towards it, `side` the
 * sideways swing. In a sprint, a jump, a turn and a cast the hair tip stays as
 * far from the upper back as without the spring to within ~1 cm on the
 * plait, the tail and the warrior's, and the plait lies on the back at rest, so
 * towards it there is hardly anything to give, while away from it hair may fly.
 * `droop` is the extra pitch a vertical load puts on the lifted ponytail
 * (|apparent gravity| / g - 1 times it): a landing drops it, a take-off lifts it.
 */
const HAIR = {
  share: [0.4, 0.35, 0.35], w2: [190, 130, 90], damp: [6.0, 5.0, 4.0],
  back: 0.6, body: 0.03, side: 0.12, droop: 0.12,
};

/** How much heavier than the idle beneath it a cast gesture plays (see perform). */
const GESTURE_WEIGHT = 5;

/**
 * A player's bearing (createPlayerFigure): the clips are a townsperson's, who
 * stands easy and slightly forward with the arms hanging. A hero's chest is
 * up, the shoulders back, the head level and the arms clear of the hips. Bone-
 * local Euler angles in radians, added after the mixer exactly as the robe's
 * spring is, and scaled to 0 while a one-shot, a sit, a death or a jump is
 * playing so those clips are untouched. `arm` is the swing out from the
 * body at idle; it fades with the walk, whose own swing needs the room.
 */
const BEARING = {
  chest: [-0.06, 0, 0], neck: [-0.05, 0, 0], head: [-0.03, 0, 0],
  shoulder: [0, 0, 0], arm: 0.1,
};

/**
 * What a player said, over their head for a few seconds: the name label's
 * lettering, warmer, on no plate (see `labelTexture` for why not). Its own
 * canvas, not the label cache -- every line said would stay in that.
 */
function speechSprite(text, height = 0.36) {
  const said = text.length > 56 ? `${text.slice(0, 55)}\u2026` : text;
  const size = 96;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `italic 600 ${size}px "Iowan Old Style", "Palatino Linotype", Georgia, serif`;
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(`\u201c${said}\u201d`).width) + 40;
  canvas.width = THREE.MathUtils.ceilPowerOfTwo(width);
  canvas.height = THREE.MathUtils.ceilPowerOfTwo(size * 2);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 4;
  // Thinner than the name's: at a third of a metre the name's outline ate
  // the italic's hairlines, and the words read as dark against a pale wall.
  ctx.lineWidth = Math.max(2, size * 0.05);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.strokeText(`\u201c${said}\u201d`, canvas.width / 2, canvas.height / 2 + 2);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f6e7b8';
  ctx.fillText(`\u201c${said}\u201d`, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const sprite = new THREE.Sprite(material);
  const aspect = canvas.width / canvas.height;
  sprite.scale.set(height * aspect, height, 1);
  sprite.layers.set(OVERLAY_LAYER);
  return sprite;
}

// A body that pivots more than this, going somewhere, swings round faster; one standing still and
// held facing one way turns on the spot by the clip once it is further off than TURN_FROM (rig.py TURN_DEG).
const REVERSE = THREE.MathUtils.degToRad(135);
const TURN_FROM = THREE.MathUtils.degToRad(55);
const TURN_DEG = THREE.MathUtils.degToRad(90);
// Bank into a turn and lean with the acceleration, in radians: gain on the physical value, then the ceiling.
const BANK = { gain: 0.2, max: THREE.MathUtils.degToRad(11) };
const LEAN = { gain: THREE.MathUtils.degToRad(0.5), fwd: THREE.MathUtils.degToRad(6), back: THREE.MathUtils.degToRad(5) };
const ramp = (v, a, b) => { const t = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smooth01 = (t) => ramp(t, 0, 1);
/**
 * Which forward clip a speed (m/s) belongs to. Each plays near its natural
 * speed -- walk about 1.3, run 3.9, jog 4.8, sprint 9 -- and the ramps sit
 * where one hands over to the next, so the legs never run at twice the pace
 * they were made for. The four always sum to one.
 */
function gaitBands(v) {
  const toRun = ramp(v, 1.7, 2.6);
  const toJog = ramp(v, 3.7, 4.3);
  const toSprint = ramp(v, 7.0, 8.2);
  return { walk: 1 - toRun, run: toRun * (1 - toJog), jog: toJog * (1 - toSprint), sprint: toSprint };
}

/** Poses held until let go (createPlayerFigure's `pose`), each on its own weight. */
const HELD = ['sit', 'rest_ground', 'sleep'];
/** Those on the ground itself: no bench, so nothing is held out and the springs lie down. */
const GROUND = new Set(['rest_ground', 'sleep']);

export function createPlayerFigure({
  library, name, title = '', cls = 3, sex = 1, level = 1, weapon = 0, shield = 0, worn = [], objProtos = null, roomAt = null,
  lying = false,
}) {
  const trade = ['mage', 'cleric', 'thief', 'warrior'][cls] || 'warrior';
  // `worn` is every other slot as { vnum, wearLoc }: personOf reads armour (a robe's colour) off the same list a mobile's resets give it.
  const gear = [[weapon, 16], [shield, 11], ...worn.map((w) => [w.vnum, w.wearLoc])]
    .map(([vnum, wearLoc]) => (vnum && objProtos && objProtos.get(vnum) ? { proto: objProtos.get(vnum), wearLoc } : null))
    .filter(Boolean);
  const proto = {
    vnum: 0, keywords: `${name.toLowerCase()} ${trade} ${sex === 2 ? 'woman' : 'man'}`,
    short: `${name}${title}`, long: '', description: '', level, sex, act: 0, equipment: gear,
    // A player's body: what they wear on their head is worn (people.js applyEquipment).
    player: true,
  };
  const seed = Math.floor(strHash(name, 7) * 1e6);
  const who = personOf(proto, ITEM, seed);
  const made = who && library && library.has(who.file) ? buildPerson(library, who, proto, seed) : buildFigure(proto);
  const group = new THREE.Group();
  group.name = `player ${name}`;
  group.add(made.group);
  const label = makeLabel(name, 0.34);
  label.position.y = made.height + 0.34;
  group.add(label);
  // A player's corpse (`lying`): the same body on its back, head away along
  // -z of its own frame, no name over it and no shadow but the patch under it.
  if (lying) {
    made.group.rotation.x = -Math.PI / 2;
    made.group.position.y = 0.14;
    label.visible = false;
  }

  const shadows = playerShadows();
  group.add(shadows.cast, shadows.contact);

  // What was in the hands while the body is down on the ground: not held out
  // over nothing, nor through the body, but laid on the ground by its side,
  // as the items module lays a dropped blade (a flat down, a shield face up).
  // The markers keep what is held; `stowed` only puts it by (motion.js).
  const onGround = { group: null, down: false };
  function gearModel(name, kind) {
    const asset = library && library.get && library.get(name);
    if (!asset || !asset.primitives) return null;
    const indoor = made.indoor && made.indoor.value > 0.5 ? 1 : 0;
    const holder = new THREE.Group();
    const lay = new THREE.Group();
    const min = asset.bounds.min;
    for (const p of asset.primitives) {
      const g = p.geometry.clone();
      g.setAttribute('aIndoor', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(indoor), 1));
      const mesh = new THREE.Mesh(g, p.material);
      mesh.castShadow = false;
      lay.add(mesh);
    }
    if (kind === 'blade') { lay.rotation.z = Math.PI / 2; lay.position.y = -min.x; holder.rotation.y = Math.PI / 2; } else { lay.rotation.x = -Math.PI / 2; lay.position.y = -min.z; }
    holder.add(lay);
    return holder;
  }
  function layGear(down) {
    if (down === onGround.down || (!made.weapon && !made.shield)) return;
    onGround.down = down;
    for (const o of [made.weapon, made.shield]) if (o) o.stowed = down;
    if (!down) {
      if (onGround.group) { onGround.group.removeFromParent(); onGround.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); onGround.group = null; }
      return;
    }
    onGround.group = new THREE.Group();
    const s = made.scale || 1;
    // The figure's right is -X: the left hand and knee are the near side.
    const blade = made.weapon && gearModel(made.weapon.name, 'blade');
    if (blade) { blade.position.set(-0.5 * s, 0.02, 0); onGround.group.add(blade); }
    const round = made.shield && gearModel(made.shield.name, 'shield');
    if (round) { round.position.set(-1.0 * s, 0.02, 0.1 * s); onGround.group.add(round); }
    made.group.add(onGround.group);
  }
  let speech = null;
  let speechLeft = 0;

  const actions = made.actions || null;
  // The player stands in `idle_hero` (seven seconds of weight shifting, breath
  // and glances) where a mobile stands in `idle`. Everything below -- the
  // weights, BASE, the bearing -- keeps saying `idle`, so the one clip is
  // swapped in under that name and the crowd's idle is stopped, as the swan's
  // `float` is.
  if (actions && actions.idle_hero) {
    actions.idle.stop();
    actions.idle = actions.idle_hero;
    actions.idle.setEffectiveWeight(1);
    made.mixer.update(0); // posed before anything draws, as createFigure does
  }
  const natural = (clip, fallback) => (made.stride && made.clips && made.clips[clip] && made.stride[clip] ? made.stride[clip] / made.clips[clip] : fallback);
  // The speed each locomotion clip covers the ground at when played as
  // authored (rig.py: stride over the length of the cycle). A clip is only
  // ever played near it -- see the bands in update() -- or the legs spin.
  const gaits = {
    walk: natural('walk', 1.3), run: natural('run', 3.6), jog: natural('jog', 4.8), sprint: natural('sprint', 9),
    strafe_l: natural('strafe_l', 4.2), strafe_r: natural('strafe_r', 4.2), back: natural('back', 3.2),
  };
  const GAITS = Object.keys(gaits);
  const stridesOf = (clip) => (made.stride && made.stride[clip]) || gaits[clip] * (made.clips[clip] || 1);
  const BASE = ['idle', 'turn_l', 'turn_r', ...GAITS];
  const weights = { idle: 1, turn_l: 0, turn_r: 0 };
  for (const g of GAITS) weights[g] = 0;
  let speed = 0;
  // Body-relative velocity, smoothed: forward and to the left, m/s.
  let velFwd = 0;
  let velLeft = 0;
  let rawFwd = 0;
  // One shared phase for every locomotion clip (they all strike the left heel
  // at 0), so crossfading walk, jog and sprint never has the feet pass through
  // each other, and a diagonal's two clips step together.
  let gaitPhase = 0;
  let turning = null;
  const moveAt = new THREE.Vector3();
  let moveKnown = false;
  const tilt = { bank: 0, lean: 0, yawRate: 0, accel: 0 };
  let yawNow = null;
  let lit = null;
  // Your own figure's states (src/view.js): a held pose, in the air, and the
  // one-shots that fade only as they end. Other players' bodies use none.
  let posed = null;
  let airborne = false;
  let clock = 0;
  const ending = [];

  // A robe's inertia (this figure only: a crowd of mobiles keeps the baked
  // skirt). The clips drive skirtL/R and skirt2L/R to follow the thighs and
  // shins; this adds a damped spring per leg on top, after the mixer, for
  // fore-aft swing (bone-local X: +X sends the hem back, measured in the page)
  // and sideways swing (local Z: +Z sends it towards -x of the figure, i.e.
  // its right, on both legs). Left out when the rig has no skirt bones.
  const skirt = ['L', 'R'].map((side) => {
    const hip = made.group.getObjectByName(`skirt${side}`);
    const knee = made.group.getObjectByName(`skirt2${side}`);
    return hip && knee ? { hip, knee, p: 0, pv: 0, r: 0, rv: 0, sign: side === 'L' ? 1 : -1 } : null;
  });
  const skirtOn = skirt.every(Boolean);
  const skirtQ = new THREE.Quaternion();
  const skirtE = new THREE.Euler();
  const skirtAt = new THREE.Vector3();
  const skirtV = { x: 0, y: 0, z: 0, fresh: false };
  let skirtYaw = 0;
  let skirtGate = 1;

  // The hair: three bones no clip keys (rig.py HAIR_BONES), so the spring
  // writes their whole rotation each frame, from the rest one, and nothing
  // accumulates. A rig without them is left as it is.
  const hair = [1, 2, 3].map((i, k) => {
    const bone = made.group.getObjectByName(`hairtail${i}`);
    return bone ? { bone, rest: bone.quaternion.clone(), p: 0, pv: 0, r: 0, rv: 0, k } : null;
  });
  const hairOn = hair.every(Boolean) && !!made.group.getObjectByName('head');
  const hairHead = hairOn ? made.group.getObjectByName('head') : null;
  const hairAt = new THREE.Vector3();
  const hairV = new THREE.Vector3();
  const hairDown = new THREE.Vector3();
  const hairPull = new THREE.Vector3();
  const hairQ = new THREE.Quaternion();
  const hairQ2 = new THREE.Quaternion();
  const hairE = new THREE.Euler();
  let hairKnown = false;
  let hairGate = 1;
  // Which way is down in the head's own frame when it hangs as modelled:
  // taken from the first frame, with the head as the idle holds it.
  const hairRest = new THREE.Vector3();
  let hairRestKnown = false;

  // The bearing: bones looked up once; a rig without them is left as it is.
  const bearing = {
    chest: made.group.getObjectByName('chest'), neck: made.group.getObjectByName('neck'),
    head: made.group.getObjectByName('head'),
    arms: ['L', 'R'].map((side) => made.group.getObjectByName(`upperarm${side}`)),
    shoulders: ['L', 'R'].map((side) => made.group.getObjectByName(`shoulder${side}`)),
  };
  const bearingOn = !!(bearing.chest && bearing.neck && bearing.head && bearing.arms.every(Boolean) && bearing.shoulders.every(Boolean));
  const oneShots = actions ? Object.keys(actions).filter((n) => !LOOPS.has(n) && n !== 'walkCycle' && actions[n].setLoop) : [];
  let bearingGate = 1;
  const bearingQ = new THREE.Quaternion();
  const bearingE = new THREE.Euler();
  // A bone the playing clips do not key (the arm that carries a staff may be
  // one) keeps what was left in it from the last frame, so a plain multiply
  // would turn it further every frame. Remember what was left and, if the
  // bone still holds exactly that, take the turn back off first.
  const left = new Map();
  const turnBy = (bone, x, y, z, k) => {
    const mine = left.get(bone);
    if (mine && bone.quaternion.equals(mine.after)) bone.quaternion.copy(mine.before);
    const before = mine ? mine.before.copy(bone.quaternion) : bone.quaternion.clone();
    bearingQ.setFromEuler(bearingE.set(x * k, y * k, z * k));
    bone.quaternion.multiply(bearingQ);
    if (mine) mine.after.copy(bone.quaternion); else left.set(bone, { before, after: bone.quaternion.clone() });
  };
  function holdBearing(dt) {
    // Eased out for anything that is not standing, walking or running, and for
    // any clip that is not a loop while it has weight.
    const free = !posed && !airborne && !oneShots.some((n) => actions[n].getEffectiveWeight() > 0.02);
    bearingGate += ((free ? 1 : 0) - bearingGate) * Math.min(1, dt * 8);
    const k = bearingGate;
    turnBy(bearing.chest, BEARING.chest[0], BEARING.chest[1], BEARING.chest[2], k);
    turnBy(bearing.neck, BEARING.neck[0], BEARING.neck[1], BEARING.neck[2], k);
    turnBy(bearing.head, BEARING.head[0], BEARING.head[1], BEARING.head[2], k);
    const out = BEARING.arm * k * (0.35 + 0.65 * weights.idle);
    bearing.shoulders.forEach((bone) => turnBy(bone, BEARING.shoulder[0], BEARING.shoulder[1], BEARING.shoulder[2], k));
    bearing.arms.forEach((bone, i) => turnBy(bone, 0, 0, i === 0 ? out : -out, 1));
  }

  /**
   * The springs, one frame, from the figure's velocity in the world (m/s) and
   * the yaw it turned by this frame (`skirtYaw`).
   */
  function swingSkirt(dt, vx, vy, vz) {
    const h = Math.min(dt, 1 / 30);
    // Velocity smoothed over ~80 ms: a frame's position is quantised by the
    // tick rate and its second difference is noise otherwise.
    const k = Math.min(1, h * 12);
    const nx = skirtV.x + (vx - skirtV.x) * k;
    const ny = skirtV.y + (vy - skirtV.y) * k;
    const nz = skirtV.z + (vz - skirtV.z) * k;
    const ax = (nx - skirtV.x) / h;
    const ay = (ny - skirtV.y) / h;
    const az = (nz - skirtV.z) / h;
    skirtV.x = nx; skirtV.y = ny; skirtV.z = nz;
    // The figure's own frame: forward is (sin yaw, cos yaw), its left (cos, -sin).
    const sn = Math.sin(yawNow);
    const cs = Math.cos(yawNow);
    const accFwd = ax * sn + az * cs;
    const accLeft = ax * cs - az * sn;
    const turnRate = THREE.MathUtils.clamp(skirtYaw / h, -SKIRT.maxTurn, SKIRT.maxTurn);
    const fall = Math.max(0, -ny);
    // Pulled down while the feet push up (takeoff, landing), out while falling.
    const flare = THREE.MathUtils.clamp(-SKIRT.lift * ay + SKIRT.drag * fall, -SKIRT.maxFlare, SKIRT.maxFlare);
    skirtGate += ((posed ? 0 : 1) - skirtGate) * Math.min(1, h * 5);
    for (const leg of skirt) {
      // The hem lags what the body does: back when it speeds up, to the side it
      // is pushed from, and against the turn on each side of the midline.
      const dp = SKIRT.gain * accFwd + leg.sign * SKIRT.twist * turnRate;
      const dr = SKIRT.gain * accLeft - leg.sign * flare;
      leg.pv += (dp - SKIRT.w2 * leg.p - SKIRT.damp * leg.pv) * h;
      leg.rv += (dr - SKIRT.w2 * leg.r - SKIRT.damp * leg.rv) * h;
      leg.p = THREE.MathUtils.clamp(leg.p + leg.pv * h, -SKIRT.wind * SKIRT.max, SKIRT.wind * SKIRT.max);
      leg.r = THREE.MathUtils.clamp(leg.r + leg.rv * h, -SKIRT.wind * SKIRT.max, SKIRT.wind * SKIRT.max);
      // tanh keeps the swing under the leg-clearance limit without a hard stop.
      const px = SKIRT.max * Math.tanh(leg.p / SKIRT.max) * skirtGate;
      const rz = SKIRT.max * Math.tanh(leg.r / SKIRT.max) * skirtGate;
      skirtQ.setFromEuler(skirtE.set(px, 0, rz));
      leg.hip.quaternion.multiply(skirtQ);
      skirtQ.setFromEuler(skirtE.set(px * SKIRT.knee, 0, rz * SKIRT.knee));
      leg.knee.quaternion.multiply(skirtQ);
    }
  }

  // Soft limits that differ by side: `pos` is the room to swing positive, `neg` negative.
  const softSide = (x, pos, neg) => (x >= 0 ? pos * Math.tanh(x / pos) : neg * Math.tanh(x / neg));

  /**
   * The hair, one frame. The point it hangs from is followed in the world:
   * its velocity (smoothed over ~50 ms, as the skirt's is) and the change in
   * that is the acceleration the hair feels, whatever caused it.
   */
  function swingHair(dt) {
    const h = Math.min(dt, 1 / 30);
    // Down on the ground the hair lies as modelled: gravity in the head's frame
    // is then sideways, and the spring would hang it out over the shoulder.
    hairGate += ((posed && GROUND.has(posed) ? 0 : 1) - hairGate) * Math.min(1, h * 5);
    const root = hair[0].bone;
    root.updateWorldMatrix(true, false);
    const px = root.matrixWorld.elements[12];
    const py = root.matrixWorld.elements[13];
    const pz = root.matrixWorld.elements[14];
    const hop = hairKnown ? Math.hypot(px - hairAt.x, py - hairAt.y, pz - hairAt.z) : -1;
    const vx = hop >= 0 ? (px - hairAt.x) / dt : 0;
    const vy = hop >= 0 ? (py - hairAt.y) / dt : 0;
    const vz = hop >= 0 ? (pz - hairAt.z) / dt : 0;
    hairAt.set(px, py, pz);
    hairKnown = true;
    // A teleport (a recall, a new zone) is not a move to swing at.
    if (hop > 18 * dt) { hairV.set(0, 0, 0); return; }
    const k = Math.min(1, h * 20);
    const ax = (vx - hairV.x) * k / h;
    const ay = (vy - hairV.y) * k / h;
    const az = (vz - hairV.z) * k / h;
    hairV.x += (vx - hairV.x) * k; hairV.y += (vy - hairV.y) * k; hairV.z += (vz - hairV.z) * k;
    // Apparent gravity, in the head's frame.
    hairHead.getWorldQuaternion(hairQ);
    hairQ.invert();
    hairPull.set(-ax, -9.81 - ay, -az);
    const load = hairPull.length() / 9.81;
    hairPull.normalize().applyQuaternion(hairQ);
    // Standing still in the idle is how the hair was modelled to hang, so that
    // is what "down" is measured against: the head's own tilt at rest (the
    // bearing, the idle's breath) would otherwise lean it on the back all day.
    if (!hairRestKnown) { hairRest.copy(hairPull); hairRestKnown = true; }
    else if (weights.idle > 0.95 && speed < 0.2 && !posed && !airborne) hairRest.lerp(hairPull, Math.min(1, h * 3)).normalize();
    // Where hair hangs from the head now against where it hangs as modelled,
    // as a turn about the head's axes; its pitch is the bone's own X, its
    // sideways swing the head's Z reversed (the bones point down, the head up).
    // Weak loads (free fall) pull to the modelled shape, not to a direction noise gives.
    hairQ2.setFromUnitVectors(hairRest, hairPull);
    const angle = 2 * Math.acos(THREE.MathUtils.clamp(hairQ2.w, -1, 1)) * Math.min(1, load);
    const sine = Math.sqrt(Math.max(1e-9, 1 - hairQ2.w * hairQ2.w));
    // The limits bound what the spring is pulled to, not what it is allowed to
    // reach: a stride's head bob gives a pull well past 45 degrees, and with
    // the bound on the output instead the state rails at its clamp and the hair
    // chatters from one side to the other. Bounded, the spring stays linear.
    const eqP = softSide((hairQ2.x / sine) * angle + HAIR.droop * (load - 1), HAIR.back, HAIR.body);
    const eqR = HAIR.side * Math.tanh((-(hairQ2.z / sine) * angle) / HAIR.side);
    for (const link of hair) {
      const i = link.k;
      const sh = HAIR.share[i] / HAIR.share.reduce((a, b) => a + b, 0);
      link.pv += (HAIR.w2[i] * (sh * eqP - link.p) - HAIR.damp[i] * link.pv) * h;
      link.rv += (HAIR.w2[i] * (sh * eqR - link.r) - HAIR.damp[i] * link.rv) * h;
      // A ring past the target may go a little beyond it, not without end.
      link.p = THREE.MathUtils.clamp(link.p + link.pv * h, -1.5 * sh * HAIR.body, 1.5 * sh * HAIR.back);
      link.r = THREE.MathUtils.clamp(link.r + link.rv * h, -1.5 * sh * HAIR.side, 1.5 * sh * HAIR.side);
      hairQ.setFromEuler(hairE.set(link.p * hairGate, 0, link.r * hairGate));
      link.bone.quaternion.copy(link.rest).multiply(hairQ);
    }
  }

  /**
   * One frame: stand at `feet`, face `yaw` (the camera's convention: forward
   * is (-sin, -cos)), and move the legs for `pace` metres a second.
   *
   * `local` is the body's own account of its motion, for your figure only
   * (src/view.js): { fwd, side } the velocity along the body's front and to
   * its left, `locked` whether the body is held facing one way (fighting,
   * casting) rather than turning to where it goes, `face` the yaw it is held
   * to. Without it -- other players -- the direction is read off the figure's
   * own travel against the yaw it is given, which for them is where they look.
   */
  function update(dt, feet, yaw, pace, local) {
    // Read before the position moves: this frame's travel, for the robe.
    const hop = skirtOn && !lying && skirtAt.lengthSq() > 0 ? Math.hypot(feet.x - skirtAt.x, feet.y - skirtAt.y, feet.z - skirtAt.z) : -1;
    const vx = hop >= 0 ? (feet.x - skirtAt.x) / dt : 0;
    const vy = hop >= 0 ? (feet.y - skirtAt.y) / dt : 0;
    const vz = hop >= 0 ? (feet.z - skirtAt.z) / dt : 0;
    skirtAt.set(feet.x, feet.y, feet.z);
    // The same for the legs, which need it with or without a robe.
    let stepX = 0;
    let stepZ = 0;
    if (moveKnown && dt > 0) { stepX = (feet.x - moveAt.x) / dt; stepZ = (feet.z - moveAt.z) / dt; }
    moveAt.set(feet.x, feet.y, feet.z);
    moveKnown = true;
    group.position.set(feet.x, feet.y, feet.z);
    const locked = !!(local && local.locked);
    // A figure faces +Z at yaw 0; the camera looks down -Z.
    const want = (locked && local.face !== undefined ? local.face : yaw) + Math.PI;
    if (yawNow === null) yawNow = want;
    const free = !posed && !airborne && !lying;
    let turn = Math.atan2(Math.sin(want - yawNow), Math.cos(want - yawNow));
    if (turning) {
      // A turn on the spot is the clip's: the root is carried through the
      // angle the clip was authored for (rig.py TURN_DEG) on the clip's own
      // easing, which is what keeps the planted feet planted.
      turning.t += dt;
      const u = Math.min(1, turning.t / turning.length);
      const before = yawNow;
      yawNow = turning.from + turning.dir * TURN_DEG * smooth01(u);
      skirtYaw = yawNow - before;
      if (u >= 1 || !free || pace > 0.5) turning = null;
    } else {
      const rate = pace > 1 && Math.abs(turn) > REVERSE ? 22 : 10;
      skirtYaw = turn * Math.min(1, dt * rate);
      yawNow += skirtYaw;
      if (locked && free && pace < 0.25 && speed < 0.3 && Math.abs(turn) > TURN_FROM) {
        const clip = turn > 0 ? 'turn_l' : 'turn_r';
        const action = actions && actions[clip];
        if (action && made.clips[clip]) {
          action.reset();
          action.timeScale = 1;
          action.setEffectiveWeight(1);
          action.play();
          turning = { clip, dir: turn > 0 ? 1 : -1, from: yawNow - skirtYaw, t: 0, length: made.clips[clip] };
        }
      }
    }
    if (lying) group.rotation.y = yawNow; else made.group.rotation.y = yawNow;
    speed += (pace - speed) * Math.min(1, dt * 6);
    // Which way the body is going in its own frame.
    let wantFwd = pace;
    let wantLeft = 0;
    if (local && local.fwd !== undefined) {
      wantFwd = locked ? local.fwd : pace;
      wantLeft = locked ? local.side : 0;
    } else if (pace > 0.3 && Math.hypot(stepX, stepZ) > 0.3 && Math.hypot(stepX, stepZ) < 18) {
      const sn = Math.sin(yawNow - Math.PI);
      const cs = Math.cos(yawNow - Math.PI);
      const across = Math.hypot(stepX, stepZ);
      const f = (-stepX * sn - stepZ * cs) / across;
      const l = (-stepX * cs + stepZ * sn) / across;
      wantFwd = pace * f;
      wantLeft = pace * l;
    }
    const kv = Math.min(1, dt * 6);
    velFwd += (wantFwd - velFwd) * kv;
    velLeft += (wantLeft - velLeft) * kv;
    tilt.accel += ((dt > 0 ? (wantFwd - rawFwd) / dt : 0) - tilt.accel) * Math.min(1, dt * 8);
    rawFwd = wantFwd;
    placeShadows();
    if (speech) {
      speechLeft -= dt;
      speech.material.opacity = Math.min(1, speechLeft / 0.6);
      if (speechLeft <= 0) dropSpeech();
    }
    if (roomAt && made.indoor) {
      const info = roomAt(feet.x, feet.y, feet.z);
      if (info) lit = { indoor: info.outdoor ? 0 : 1, buried: info.cell.level < 0 ? 1 : 0 };
      if (lit) {
        made.indoor.value += THREE.MathUtils.clamp(lit.indoor - made.indoor.value, -dt * 2, dt * 2);
        if (made.buried) made.buried.value += THREE.MathUtils.clamp(lit.buried - made.buried.value, -dt * 2, dt * 2);
      }
    }
    if (!actions || !made.mixer) return;
    clock += dt;
    for (let i = ending.length - 1; i >= 0; i--) {
      if (clock < ending[i].at) continue;
      ending[i].action.fadeOut(0.22);
      ending.splice(i, 1);
    }
    // Sitting, lying dead or off the ground, the legs are not walking.
    const aim = {};
    for (const k of BASE) aim[k] = 0;
    const along = {};
    if (turning) {
      aim[turning.clip] = 1;
    } else if (free) {
      const idle = 1 - ramp(speed, 0.2, 0.7);
      aim.idle = idle;
      const moving = 1 - idle;
      const mag = Math.hypot(velFwd, velLeft);
      const ca = mag > 0.05 ? velFwd / mag : 1;
      const sa = mag > 0.05 ? velLeft / mag : 0;
      const df = Math.max(0, ca);
      const dl = Math.max(0, sa);
      const dr = Math.max(0, -sa);
      const db = Math.max(0, -ca);
      const sum = df + dl + dr + db || 1;
      const band = gaitBands(speed * df);
      for (const g of ['walk', 'run', 'jog', 'sprint']) { aim[g] = moving * (df / sum) * band[g]; along[g] = speed * df; }
      aim.strafe_l = moving * dl / sum;
      aim.strafe_r = moving * dr / sum;
      aim.back = moving * db / sum;
      along.strafe_l = speed * dl; along.strafe_r = speed * dr; along.back = speed * db;
    }
    for (const clip of BASE) {
      weights[clip] += (aim[clip] - weights[clip]) * Math.min(1, dt * 10);
      if (actions[clip]) actions[clip].setEffectiveWeight(weights[clip]);
    }
    // Each held pose fades in and out on its own weight (about half a second
    // to settle), so rest to sleep to standing is one blend, not three cuts.
    for (const name of HELD) {
      if (!actions[name]) continue;
      weights[name] = (weights[name] || 0) + ((posed === name ? 1 : 0) - (weights[name] || 0)) * Math.min(1, dt * 5);
      actions[name].setEffectiveWeight(weights[name]);
    }
    layGear(posed && GROUND.has(posed) && (weights[posed] || 0) > 0.5);
    // The shared phase runs at the weighted rate each clip would need on its
    // own to cover its share of the ground at its own stride. A floor on the
    // speed keeps the first step out of slow motion.
    let rate = 0;
    let share = 0;
    for (const g of GAITS) {
      const w = weights[g];
      if (w < 1e-3) continue;
      rate += w * Math.max(along[g] || 0, gaits[g] * 0.45) / stridesOf(g);
      share += w;
    }
    if (share > 1e-3) gaitPhase = (gaitPhase + dt * rate / share) % 1;
    for (const g of GAITS) {
      const action = actions[g];
      action.timeScale = 0;
      action.time = gaitPhase * made.clips[g];
    }
    made.mixer.update(dt);
    if (bearingOn && !lying) holdBearing(dt);
    leanIntoMotion(dt);
    if (hairOn && !lying && dt > 0) swingHair(dt);
    // A teleport (a recall, a new zone) or a long frame is not a move to swing at.
    if (!skirtOn || lying || dt <= 0) return;
    if (hop < 0 || hop > 18 * dt) { skirtV.x = skirtV.y = skirtV.z = 0; return; }
    swingSkirt(dt, vx, vy, vz);
  }

  const leanBones = ['spine', 'chest'].map((n) => made.group.getObjectByName(n)).filter(Boolean);
  const leanQ = new THREE.Quaternion();
  const leanE = new THREE.Euler();
  made.group.rotation.order = 'YXZ';

  /**
   * The body's weight in what it is doing, laid over the clips after the
   * mixer: banked into a turn (the whole body about the feet, from the yaw
   * rate and the speed, as a rider leans), and the chest pitched forward as
   * it speeds up and back as it brakes. Its own function and its own state:
   * the clips know nothing of either, and it adds to whatever else is laid
   * on the bones, never replaces it.
   */
  function leanIntoMotion(dt) {
    if (lying || dt <= 0) return;
    const h = Math.min(dt, 1 / 30);
    const k = Math.min(1, h * 6);
    const rate = THREE.MathUtils.clamp(skirtYaw / h, -SKIRT.maxTurn, SKIRT.maxTurn);
    tilt.yawRate += (rate - tilt.yawRate) * Math.min(1, h * 10);
    const gate = turning || posed || airborne ? 0 : 1;
    // Centripetal lean tamed to a few degrees: v * omega / g, a fraction of it.
    const bank = gate * THREE.MathUtils.clamp(BANK.gain * Math.atan((speed * tilt.yawRate) / 9.8), -BANK.max, BANK.max);
    tilt.bank += (bank - tilt.bank) * k;
    const lean = gate * THREE.MathUtils.clamp(LEAN.gain * tilt.accel, -LEAN.back, LEAN.fwd) * Math.min(1, speed / 1.5 + Math.abs(tilt.accel) / 12);
    tilt.lean += (lean - tilt.lean) * k;
    // Positive roll about +Z lifts the figure's left side: a left turn banks negative.
    made.group.rotation.z = -tilt.bank;
    for (const bone of leanBones) {
      leanQ.setFromEuler(leanE.set(tilt.lean / leanBones.length, 0, 0));
      bone.quaternion.multiply(leanQ);
    }
  }

  /**
   * updateContactShadows for one standing figure, in the group's frame (the
   * feet): a dense patch under them, and a smear away from the sun as long as
   * the figure's height over the tangent of the sun's elevation.
   */
  function placeShadows() {
    const sun = PLAYER_SUN;
    const height = made.height || 1.7;
    const width = Math.max(0.5, height * 0.42);
    const tan = Math.max(0.06, Math.tan(THREE.MathUtils.degToRad(Math.max(3, sun.elevation))));
    if (lying) {
      shadows.contact.position.set(0, 0.02, -height * 0.45);
      shadows.contact.scale.set(width * 1.32, 1, height * 1.05);
      shadows.cast.visible = false;
      return;
    }
    // Asleep, the patch follows the body down: along the facing axis, the head
    // to the back, and to the left where sleep.lies on its left side.
    const k = height / 1.7;
    const w = THREE.MathUtils.clamp(weights.sleep || 0, 0, 1);
    shadows.contact.position.set(0.2 * k * w, 0.02, -0.05 * k * w);
    shadows.contact.scale.set(width * 1.32 + (0.85 * k - width * 1.32) * w, 1, width * 1.45 + (1.8 * k - width * 1.45) * w);
    const dirX = -sun.x;
    const dirZ = -sun.z;
    const length = width + (height / tan) * sun.lift;
    shadows.cast.visible = sun.lift > 0.001 && w < 0.3;
    shadows.cast.position.set(dirX * (length / 2 - width * 0.35), 0.02, dirZ * (length / 2 - width * 0.35));
    shadows.cast.rotation.set(0, Math.atan2(dirX, dirZ), 0);
    shadows.cast.scale.set(width, 1, length);
    // Shared by every player, set to the same values by each: the zone's formula.
    playerShadowKit.contact.opacity = 0.52 + 0.26 * sun.lift;
    playerShadowKit.cast.opacity = (0.30 + 0.16 * sun.lift) * Math.min(1, 4 / (1 + tan * 6));
  }

  function dropSpeech() {
    if (!speech) return;
    speech.removeFromParent();
    speech.material.map.dispose();
    speech.material.dispose();
    speech = null;
  }

  /** `say`: the words over the head for `seconds`, replacing any still there. */
  function say(text, seconds = 4.5) {
    dropSpeech();
    speech = speechSprite(String(text));
    speech.position.y = label.position.y + 0.36;
    group.add(speech);
    speechLeft = seconds;
  }

  /**
   * A blow, or one taken: the clip once, over whatever the legs are doing.
   * `contactIn` times it so the clip's own contact (people.js HIT_FRAME) falls
   * that many seconds from now -- a spell's release on the end of its words --
   * and plays it whole, fading only as it ends; without it, as before.
   */
  function perform(clip, { contactIn = null, whole = false } = {}) {
    const action = actions && actions[clip];
    if (!action) return;
    // Still reeling from a heavy blow, the next one is carried by the reel, as
    // motion.js react() has it for a mobile.
    const reel = actions.stagger;
    if ((clip === 'stagger' || clip === 'hit') && reel && reel.isRunning() && reel.time < 0.6 * ((made.clips && made.clips.stagger) || 1)) return;
    action.reset();
    const length = made.clips && made.clips[clip];
    action.timeScale = contactIn !== null && HIT_FRAME[clip] && length
      ? (HIT_FRAME[clip] * length) / Math.max(0.25, contactIn) : 1;
    // The idle under a clip stays at weight 1 and three averages by weight, so
    // a clip of weight 1 is half itself. A cast gesture is the whole body (the
    // weight shifts through the hips and feet), so it is weighted to be most of
    // the pose: 5 against the idle's 1 is five parts in six. A stagger is the
    // whole body too: at weight 1 it would be half an idle. The ramp in keeps
    // the first frame from snapping to it.
    const gesture = clip.startsWith('cast_') || clip === 'stagger';
    action.setEffectiveWeight(gesture ? GESTURE_WEIGHT : 1);
    if (gesture) action.fadeIn(0.08);
    if (contactIn !== null || whole) {
      const at = clock + (length ? length / action.timeScale : 0.5) - 0.22;
      for (let i = ending.length - 1; i >= 0; i--) if (ending[i].action === action) ending.splice(i, 1);
      ending.push({ action, at });
    } else {
      action.fadeOut(0.5);
    }
    action.play();
  }

  /** A held pose: 'rest_ground', 'sleep', 'sit' (a bench), 'death' (down and staying down), or null. */
  function pose(name) {
    if (name === posed || !actions) return;
    if (posed === 'death' && actions.death) actions.death.fadeOut(0.3);
    posed = name;
    // A ground pose is entered from its first frame, not from wherever its
    // loop was left, so the head turn and the breath start the same way.
    if (name && HELD.includes(name) && actions[name] && !(weights[name] > 0.05)) actions[name].time = 0;
    if (name === 'death' && actions.death) {
      actions.death.reset();
      actions.death.timeScale = 1;
      actions.death.setEffectiveWeight(1);
      actions.death.play();
    }
  }

  /** Off the ground (true) and back on it (false): the jump held, then the landing. */
  function air(up) {
    if (up === airborne || !actions) return;
    airborne = up;
    if (up && actions.jump) {
      actions.jump.reset();
      actions.jump.timeScale = 1;
      actions.jump.setEffectiveWeight(1);
      actions.jump.play();
    } else if (!up) {
      if (actions.jump) actions.jump.fadeOut(0.12);
      if (actions.land) perform('land', { whole: true });
    }
  }

  return {
    group, height: made.height, update, perform, say, pose, air,
    /** Whether the rig carries a clip: `perform` is silent for one it lacks, and a caller may want a stand-in. */
    has: (clip) => !!(actions && actions[clip]),
    /** The meshes a click can land on: the body, not its shadow or its words. */
    body: made.group,
    /** Where a spell leaves it: the knot of its staff, or its right fist. */
    castPoint: made.castPoint || null,
    /** Whether that knot is a staff's. */
    staff: made.weaponName === 'weapon_staff',
    dispose() {
      dropSpeech();
      layGear(false);
      group.removeFromParent();
      label.material.dispose();
    },
  };
}

/**
 * Not everything in a mud is a person. Midgaard alone has a swan, a sparrow, a
 * wolf, two puppies and a duckling; the Shire keeps cows, pigs, hens and
 * horses; Haon Dor has a bear, a deer, a fox and a pack of wolves.
 *
 * Each of these is one of a handful of modelled, rigged animals out of
 * tools/blender/beasts.py -- a canine, a feline, an equine and so on -- and
 * the breed or species is laid on here: a scale, a coat, a pale belly, dark
 * points, patches, and which of the model's optional parts it has. A beagle,
 * a rottweiler, a grey wolf and a red fox are one mesh. The masks those
 * colours go into are in the model's vertex colours (R pale, G points, B a
 * noise thresholded into patches); the mix is done once per look and shared.
 *
 * Order matters: the first entry whose test matches wins, so the narrower
 * words come before the broader ones. `box` is the old primitive figure --
 * shoulder, length, kind, colour -- which is still what gets built if the
 * model is missing or `?assets=off`.
 *
 * Tested over all 45 stock areas. The reject list is as load-bearing as the
 * match list: a wererat is a man, Herald the ettin has "mouse" in his
 * keywords, a wolf spider is a spider, the dark horseman rides nothing, and
 * the dragon master, the Dragonknights and the attendant of the dragon are
 * people.
 */
const NOT_A_BEAST = /\b(were(?!rats?\b)\w+|ettin|herald|horseman|horsehead|nebula|vampire|minotaur|master|dragonlord|dragonknight|hierophant|attendant)\b/;

const BEASTS = [
  // --- the taurs (tools/blender/hybrids.py): a person's top half where an
  // animal's neck would be. The coat is the animal, pale the skin, points
  // the hair (and a horse's tail and stockings). Wyvern's Tower's centaurs
  // have 'the upper torso of a man and lower body of a horse' -- a woman's,
  // for the two mares; the old ones and the chief keep their beards.
  { test: /\bfemale centaurs?\b|\bcentaurs?\b.*\b(female|mare)\b/, asset: 'beast_centaur_f', scale: 0.96, coats: 'centaur', box: [1.2, 2.0, 'quad', 0x6a4226] },
  { test: /\b(old|elder|chief)\b.*\bcentaurs?\b|\bcentaurs?\b.*\b(old|elder|chief)\b/, asset: 'beast_centaur', scale: 1.04, coats: 'centaur_old', box: [1.2, 2.0, 'quad', 0x6a4226] },
  { test: /\bcentaur guards?\b/, asset: 'beast_centaur', scale: 1.06, coats: 'centaur', hide: ['beard'], temper: { alarm: ['alert', 4.5] }, box: [1.2, 2.0, 'quad', 0x6a4226] },
  { test: /\bcentaurs?\b/, asset: 'beast_centaur', scale: 1.0, coats: 'centaur', hide: ['beard'], box: [1.2, 2.0, 'quad', 0x6a4226] },
  // Thalos's: 'the upper torso of a beautiful woman, but the lower body of
  // a four-legged beast' -- a lioness's, as the bestiary has it.
  // Dylan's harpies, 'caked in filth and grime', hair 'matted and greasy',
  // and screaming: they shriek at whoever comes near.
  { test: /\bharp(y|ies)\b.*\bleader\b|\bleader\b.*\bharp(y|ies)\b/, asset: 'beast_harpy', scale: 1.14, coat: 0x40362c, pale: 0x8e7a64, points: 0x1a1714, patch: 0x2e261c, cover: 0.42, temper: { alarm: ['shriek', 6.5] }, box: [0.6, 1.6, 'quad', 0x40362c] },
  { test: /\bharp(y|ies)\b/, asset: 'beast_harpy', scale: 1.0, coat: 0x4a4034, pale: 0x9a8670, points: 0x1e1a16, patch: 0x342a20, cover: 0.45, temper: { alarm: ['shriek', 6.0] }, box: [0.5, 1.5, 'quad', 0x4a4034] },
  // Golems (hybrids.py): one hulk of fitted blocks, made of whatever its
  // prose says by the surface it wears -- `surface` maps the model's `hide`
  // to a recipe -- tinted by the coat; its eyes are lit slits.
  { test: /\bdiamond golems?\b|\bgolems?\b.*\bdiamond\b/, asset: 'beast_golem', scale: 1.08, surface: { hide: 'phial' }, coat: 0xcfe2ec, pale: 0xe8f2f6, points: 0x9ab4c4, glow: 0x9ad8ff, box: [1.0, 0.8, 'quad', 0xcfe2ec] },
  { test: /\bgolems?\b.*\bwooden\b|\bwooden golems?\b/, asset: 'beast_golem', scale: 0.92, surface: { hide: 'wood' }, coat: 0xc8a47c, pale: 0xc8a47c, points: 0x6a4a30, glow: 0xffb040, box: [0.9, 0.7, 'quad', 0x8a6a48] },
  { test: /\bgolems?\b.*\bgranite\b|\bgranite golems?\b/, asset: 'beast_golem', scale: 1.02, surface: { hide: 'rock' }, coat: 0xb4aca4, pale: 0xb4aca4, points: 0x5a5450, glow: 0xffa040, box: [1.0, 0.8, 'quad', 0x8a8480] },
  { test: /\bgolems?\b.*\b(bronze|brass)\b|\b(bronze|brass) golems?\b/, asset: 'beast_golem', scale: 1.0, surface: { hide: 'brass' }, coat: 0xf0d4a8, pale: 0xf0d4a8, points: 0x7a5a30, glow: 0xffd060, box: [1.0, 0.8, 'quad', 0xa07a40] },
  // 'A potpourri of different body parts': skin of several shades, the
  // patch channel the pieces, seams dark.
  { test: /\bgolems?\b.*\bflesh\b|\bflesh golems?\b/, asset: 'beast_golem', scale: 0.96, surface: { hide: 'skin' }, coat: 0xd8b8a0, pale: 0xd8b8a0, points: 0x5a3028, patch: 0x9a7466, cover: 0.45, glow: 0xffe0a0, box: [0.9, 0.7, 'quad', 0xb08a74] },
  { test: /\bgolems?\b.*\bcloth\b|\bcloth golems?\b/, asset: 'beast_golem', scale: 0.9, surface: { hide: 'cloth' }, coat: 0xa49478, pale: 0xa49478, points: 0x4a4032, patch: 0x6e604c, cover: 0.5, glow: 0xffd080, box: [0.9, 0.7, 'quad', 0x8a7a60] },
  // 'Forged of dark metal'.
  { test: /\bgolems?\b.*\badamantite\b|\badamantite golems?\b/, asset: 'beast_golem', scale: 1.06, surface: { hide: 'iron' }, coat: 0x7a8088, pale: 0x7a8088, points: 0x30343a, glow: 0xff4020, box: [1.0, 0.8, 'quad', 0x40444a] },
  // Clay, and Wyvern's lesser golem, 'made of some kind of clay'.
  { test: /\bgolems?\b.*\b(clay|lesser)\b|\b(clay|lesser) golems?\b/, asset: 'beast_golem', scale: 0.94, surface: { hide: 'earthwall' }, coat: 0xd0a07a, pale: 0xd0a07a, points: 0x6a4a34, glow: 0xffa040, box: [0.9, 0.7, 'quad', 0x9a7458] },
  // Stone, and the rest: 'a big chunk of rock ... formed into a giant stone creature'.
  { test: /\bgolems?\b/, asset: 'beast_golem', scale: 1.04, surface: { hide: 'statuary' }, coat: 0xd2cec6, pale: 0xd2cec6, points: 0x6a6660, glow: 0xffa040, box: [1.0, 0.8, 'quad', 0x8a8680] },
  // The fire newts' black mountain goats: a goat 'hungry and searching for
  // food' grazes; the ewe 'watching her young'; the kid at half the size,
  // with no horns or beard yet.
  // The fire newts: a people of upright newts (hybrids.py), fire red over
  // a yellow belly, black-spotted; the baby 'crawling and drooling' is a
  // newt on all fours -- the lizard, small and red.
  { test: /\bfire ?newts?\b.*\bbab(y|ies)\b/, asset: 'beast_lizard', scale: 0.42, coat: 0xa83a18, pale: 0xd8a030, points: 0x3a120a, patch: 0x241008, cover: 0.3, box: [0.1, 0.5, 'quad', 0xa83a18] },
  { test: /\bfire ?newts?\b.*\b(guard|sergeant|general|leader)\b/, asset: 'beast_newt', scale: 1.06, coat: 0x9a3214, pale: 0xd0a02c, points: 0x3a120a, patch: 0x1e0c06, cover: 0.3, box: [0.5, 1.4, 'quad', 0x9a3214] },
  { test: /\bfire ?newts?\b/, asset: 'beast_newt', scale: 0.98, coat: 0xa83a18, pale: 0xd8a830, points: 0x3a120a, patch: 0x1e0c06, cover: 0.3, box: [0.5, 1.4, 'quad', 0xa83a18] },
  // Moria's centipedes, 'small' and 'looking for vegetation', one 'white'
  // (the colour word paints it): a metre of banded segments at most.
  { test: /\bcentipedes?\b/, asset: 'beast_centipede', scale: 0.8, coat: 0x6a3018, pale: 0xa07040, points: 0x2a1408, patch: 0x3a1a0c, cover: 0.5, box: [0.06, 0.8, 'quad', 0x6a3018] },
  { test: /\bmountain kids?\b|\bkids?\b.*\bgoats?\b/, asset: 'beast_goat', scale: 0.52, coat: 0x2a2522, pale: 0x3a3430, points: 0x1a1715, hide: ['horn', 'beard'], grow: { head: 1.2, ear: 0.8 }, box: [0.35, 0.5, 'quad', 0x2a2522] },
  { test: /\bewes?\b/, asset: 'beast_goat', scale: 0.92, coat: 0x2a2522, pale: 0x3a3430, points: 0x1a1715, grow: { horn: 0.6, beard: 0.6, ear: 0.7 }, box: [0.6, 0.9, 'quad', 0x2a2522] },
  { test: /\b(goat|goats|billy)\b/, asset: 'beast_goat', scale: 1.0, coat: 0x2a2522, pale: 0x3a3430, points: 0x1a1715, grow: { ear: 0.7 }, box: [0.7, 1.0, 'quad', 0x2a2522] },
  { test: /\blamias?\b/, asset: 'beast_lamia', scale: 1.1, coat: 0xa8834e, pale: 0xd2a684, points: 0x2a1c14, box: [0.9, 1.9, 'quad', 0xa8834e] },
  // --- the monsters (tools/blender/monsters.py). First, because their names
  // borrow the animals' words: a wolf spider and a bird spider are spiders.
  // Half drow, half spider: the skin is the pale channel, the hair the points.
  // The chreffn: 'head and torso copper-covered, with yellow, glowing eyes,
  // the lower body in an orange shading', crawling -- the drider's build, in
  // copper over orange.
  { test: /\bchreffns?\b/, asset: 'beast_drider', scale: 0.72, coat: 0xa8521c, pale: 0xb07a44, points: 0x6a4020, patch: 0xd08a3a, cover: 0.5, glow: 0xffd02a, box: [1.0, 1.6, 'quad', 0xa8521c] },
  { test: /\bdriders?\b/, asset: 'beast_drider', scale: 1.0, coat: 0x26222c, pale: 0x4a4458, points: 0xe8e4ee, patch: 0x6a5282, cover: 0.5, glow: 0xff3a24, box: [1.2, 2.2, 'quad', 0x19161a] },
  { test: /\b(huge|giant|queen|empress|arachnos)\b.*\bspiders?\b|\bspiders?\b.*\b(huge|giant|queen|empress|arachnos)\b/, asset: 'beast_spider', scale: 2.2, coat: 0x1c1816, pale: 0x7a2a1c, points: 0x0d0b0a, patch: 0x2c2420, cover: 0.3, box: [0.5, 1.6, 'quad', 0x1c1816] },
  { test: /\bspiders?\b/, asset: 'beast_spider', scale: 0.6, coat: 0x2e2621, pale: 0x8f7d66, points: 0x16120f, patch: 0x44382e, cover: 0.35, box: [0.15, 0.5, 'quad', 0x2e2621] },
  { test: /\bscorpions?\b/, asset: 'beast_scorpion', scale: 0.8, coat: 0x7a3218, pale: 0xb0643c, points: 0x2e1409, patch: 0x5a2410, cover: 0.3, box: [0.12, 0.45, 'quad', 0x7a3218] },
  { test: /\bbeetles?\b/, asset: 'beast_beetle', scale: 2.2, coat: 0x1d1a19, pale: 0x3a302a, points: 0x0f0d0c, patch: 0x2a2420, cover: 0.2, box: [0.3, 1.1, 'quad', 0x1d1a19] },
  // A bat lives in the air: its idle is a hover and its walk is flight.
  { test: /\bbats?\b/, asset: 'beast_bat', scale: 1.8, coat: 0x4a3b30, pale: 0x7a6452, points: 0x241b16, air: true, box: [0.1, 0.2, 'bird', 0x3a2e27] },
  // The Mud School's: "the beast" feeds off you through a lamprey's disc of
  // teeth; the diploma beast, "hideous", is the same thing bigger, warted
  // and horned (tools/blender/creatures.py).
  { test: /\bdiploma beast\b/, asset: 'beast_beast', scale: 1.15, coat: 0x6e7a4c, pale: 0x9a9868, points: 0x2e3320, patch: 0x847a50, cover: 0.42, glow: 0xffb020, box: [1.0, 1.8, 'quad', 0x56603e] },
  { test: /^\s*beast\s+the beast\s*$/, asset: 'beast_beast', scale: 1.0, coat: 0x7a625a, pale: 0xa88a80, points: 0x342622, patch: 0x5a4640, cover: 0.3, glow: 0xff3020, hide: ['horn'], box: [0.9, 1.6, 'quad', 0x7a625a] },
  // A heap of jelly with a mouth: the school's caged blob, and a small blob of acid.
  { test: /\bacid\b.*\bblob\b|\bblob\b.*\bacid\b/, asset: 'beast_blob', scale: 0.4, coat: 0x9aa636, pale: 0xd8e070, points: 0x5a6a1c, patch: 0x3a4214, cover: 0.2, box: [0.4, 0.6, 'quad', 0x9aa636] },
  { test: /^(?!.*\blemure).*\bblobs?\b/, asset: 'beast_blob', scale: 1.0, coat: 0x5e8436, pale: 0x9ec268, points: 0x30441a, patch: 0x2c2a1a, cover: 0.22, box: [1.2, 1.6, 'quad', 0x5e8436] },
  // The mud thing and what else is made of something that is not flesh.
  { test: /\bmud ?monsters?\b/, asset: 'beast_mud', scale: 1.0, coat: 0x5e4a34, pale: 0x6a563e, points: 0x241a12, patch: 0x3a2c1c, cover: 0.45, glow: 0xff7020, box: [1.6, 1.0, 'quad', 0x4a3a28] },
  { test: /\blemures?\b/, asset: 'beast_mud', scale: 0.62, coat: 0x9a7466, pale: 0xb08a7a, points: 0x5a4038, patch: 0x7a5a50, cover: 0.4, glow: 0xffc830, box: [1.0, 0.8, 'quad', 0x9a7466] },
  { test: /\bshambling\b|\bmound\b/, asset: 'beast_mud', scale: 0.82, coat: 0x3b3a20, pale: 0x4a4626, points: 0x1c1a0e, patch: 0x56662a, cover: 0.55, glow: 0x302c14, box: [1.4, 1.0, 'quad', 0x3b3a20] },
  { test: /\bswamp thing\b/, asset: 'beast_mud', scale: 0.95, coat: 0x32401e, pale: 0x3e4a24, points: 0x1a2010, patch: 0x4e5a26, cover: 0.5, glow: 0xc0d040, box: [1.6, 1.0, 'quad', 0x32401e] },
  // Walking fungus: the cap is the coat, the stalk the pale, the gills the points.
  { test: /\bmyconoid\b.*\bshaman\b|\bshaman\b.*\bmyconoid\b/, asset: 'beast_myconoid', scale: 1.25, coat: 0x6a3c52, pale: 0xd6cab4, points: 0x3a2a26, patch: 0xe6dccb, cover: 0.4, box: [1.6, 1.0, 'quad', 0x6a3c52] },
  { test: /\bmyconoids?\b/, asset: 'beast_myconoid', scale: 1.0, coat: 0x7a5a3a, pale: 0xd8ccb6, points: 0x3a2c24, patch: 0xe8dcc6, cover: 0.3, box: [1.3, 0.9, 'quad', 0x7a5a3a] },
  // Rats that stand: the sewer's wererats, and the morkoth, 'somewhere
  // between a human and a rat', a shadow with lit eyes.
  { test: /\bmorkoth\b/, asset: 'beast_ratman', scale: 1.02, coat: 0x151315, pale: 0x221e21, points: 0x0b0a0b, horn: 0x3a3436, glow: 0xff4a1c, box: [1.5, 0.6, 'quad', 0x151315] },
  { test: /\bwererats?\b/, asset: 'beast_ratman', scale: 0.84, coat: 0x5a4636, pale: 0x8c7864, points: 0x2c221a, glow: 0x3a1a0c, box: [1.2, 0.5, 'quad', 0x5a4636] },
  // Winged imps: the homonculus is eighteen inches of green; a gargoyle is
  // the same creature four times over, in stone grey.
  { test: /\bgargoyles?\b/, asset: 'beast_imp', scale: 4.0, coat: 0x6a6964, pale: 0x7c7b76, points: 0x3c3b38, glow: 0xff5a24, box: [1.9, 0.8, 'quad', 0x6a6964] },
  { test: /\b(homonc?ulus|imps?|quasits?)\b/, asset: 'beast_imp', scale: 1.0, coat: 0x4a5a28, pale: 0x7a8a48, points: 0x283018, glow: 0xffc020, box: [0.45, 0.3, 'quad', 0x4a5a28] },
  { test: /\bnagas?\b/, asset: 'beast_naga', scale: 1.0, stands: 1.9, coat: 0x56662a, pale: 0xc8b25e, points: 0x56662a, patch: 0x8a8a3a, cover: 0.35, glow: 0xf0c040, box: [0.3, 5, 'quad', 0x56662a] },
  { test: /\bbasilisks?\b/, asset: 'beast_basilisk', scale: 1.0, coat: 0x5a4a32, pale: 0xbca264, points: 0x3a3020, patch: 0x4a3c28, cover: 0.3, glow: 0x9cff9c, box: [0.5, 2.5, 'quad', 0x5a4a32] },
  // Purple in the mud's own words, and it has to stay purple with the sun
  // behind it: at 0x4c2458 (3.5% albedo) it read black against the sand.
  // The worm stands in a crater of its own sand, which is all the ground it
  // touches: its contact patch is the crater's, not ten metres of body, and
  // sand is thrown up wherever the body goes through the surface.
  { test: /\b(sand ?worms?|purple worms?)\b|\bpurple\b.*\bworm\b/, asset: 'beast_sandworm', scale: 1.0, stands: 4.1, coat: 0x74428a, pale: 0xb892b0, points: 0x40224e, patch: 0x5a3270, cover: 0.3, footprint: [2.4, 2.4], sand: 0xc9ae84, box: [0.8, 9, 'quad', 0x5c2c68] },
  { test: /\bdustdiggers?\b/, asset: 'beast_dustdigger', scale: 1.0, coat: 0xc2a070, pale: 0x9a7c58, points: 0x7a5a3a, patch: 0xb08c5c, cover: 0.35, box: [0.3, 4, 'quad', 0xc2a070] },
  { test: /\bcamels?\b/, asset: 'beast_camel', scale: 1.0, coat: 0xb48c5c, pale: 0xd6be96, points: 0x8a6a44, box: [1.9, 3, 'quad', 0xb48c5c] },
  // The dracolich lies as a heap of bones (`heap`) until it fights, and then
  // rises (`rise`, createAwaken) into its stance.
  { test: /\bdracolich\b/, asset: 'beast_dracolich', scale: 0.8, coat: 0xe0d2ae, pale: 0xf6f0dc, points: 0x6a5236, patch: 0xc4a468, cover: 0.3, glow: 0x70ff9a, awaken: true, box: [1.7, 9, 'quad', 0xcfc2a2] },
  { test: /\bwisps?\b|\bwill-o/, wisp: true, glow: 0xa8e0ff, box: [0.3, 0.3, 'bird', 0xa8e0ff] },
  // --- canines. Two ear sets are modelled; `hide` collapses the one a breed
  // does not have.
  { test: /\bwargs?\b/, asset: 'beast_canine', scale: 1.6, coat: 0x26221f, pale: 0x3a342e, points: 0x151311, hide: ['flop'], box: [1.0, 1.6, 'quad', 0x2b2724] },
  { test: /\b(guardian|roving) beast\b/, asset: 'beast_canine', scale: 1.7, coat: 0x1b1918, pale: 0x2b2724, points: 0x100f0e, hide: ['flop'], grow: { head: 1.1 }, box: [1.0, 1.6, 'quad', 0x1b1918] },
  { test: /\b(wolf|wolves)\b/, asset: 'beast_canine', scale: 1.32, coat: 0x7e7568, pale: 0xdcd4c4, points: 0x9c8a70, patch: 0x45403a, cover: 0.38, hide: ['flop'], grow: { tail1: 1.1 }, box: [0.72, 1.15, 'quad', 0x5b5750] },
  { test: /\bfox(es)?\b/, asset: 'beast_canine', scale: 0.72, coat: 0xa4501e, pale: 0xefe8dc, points: 0x1f1813, hide: ['flop'], grow: { ear: 1.35, tail1: 1.3, ruff: 0.7 }, box: [0.4, 0.7, 'quad', 0xa4501e] },
  { test: /\b(rottweiler|doberman)\b/, asset: 'beast_canine', scale: 1.08, width: 1.12, coat: 0x1c1917, pale: 0x8a5630, points: 0x8a5630, hide: ['ear', 'ruff'], grow: { flop: 0.7 }, box: [0.62, 1.0, 'quad', 0x2e2622] },
  { test: /\b(hound|mastiff|cooshee|pitbull)s?\b/, asset: 'beast_canine', scale: 1.15, width: 1.1, coat: 0x5f4d3c, pale: 0xb8a58a, points: 0x3a2f25, hide: ['ear', 'ruff'], box: [0.72, 1.15, 'quad', 0x5b5750] },
  { test: /\bbeagles?\b/, asset: 'beast_canine', scale: 0.7, coat: 0xa06c38, pale: 0xf1ede4, points: 0xf1ede4, patch: 0x1e1a16, cover: 0.42, hide: ['ear', 'ruff'], grow: { flop: 1.15 }, box: [0.5, 0.85, 'quad', 0x7a6247] },
  { test: /\b(puppy|puppies|pup)\b/, asset: 'beast_canine', scale: 0.5, coat: 0x8e7152, pale: 0xe2d6c2, points: 0x5a4632, hide: ['ear', 'ruff'], grow: { head: 1.35, flop: 1.1 }, box: [0.26, 0.42, 'quad', 0x8a7355] },
  { test: /\b(fido|dog|dogs|cur|mutt|mongrel)\b/, asset: 'beast_canine', scale: 0.82, coat: 0x6b5641, pale: 0xa6927a, points: 0x3a3028, patch: 0xcfc6b4, cover: 0.2, hide: ['ear', 'ruff'], box: [0.5, 0.85, 'quad', 0x7a6247] },
  // --- cats, great and small. The patch channel on the feline is tabby
  // stripes, so `cover` is how striped it is.
  { test: /\btigers?\b/, asset: 'beast_feline', scale: 4.0, coat: 0xc0692a, pale: 0xefe6d6, points: 0xc0692a, patch: 0x1a1512, cover: 0.42, box: [1.0, 1.9, 'quad', 0xc0692a] },
  { test: /\b(lion|lions|cougar|puma)\b/, asset: 'beast_feline', scale: 3.6, coat: 0xa98352, pale: 0xe3d6bc, points: 0xa98352, box: [1.0, 1.9, 'quad', 0xa98352] },
  { test: /\b(panther|jaguar|displacer)\b/, asset: 'beast_feline', scale: 3.3, coat: 0x161515, pale: 0x221f1d, points: 0x161515, box: [0.8, 1.6, 'quad', 0x161515] },
  { test: /\b(leopard|lynx)\b/, asset: 'beast_feline', scale: 2.6, coat: 0xc49a55, pale: 0xefe6d6, points: 0xc49a55, patch: 0x2a2018, cover: 0.3, box: [0.7, 1.3, 'quad', 0xc49a55] },
  { test: /\bkittens?\b/, asset: 'beast_feline', scale: 0.6, coat: 0x7d7266, pale: 0xd8d0c4, points: 0x7d7266, patch: 0x3b342e, cover: 0.5, grow: { head: 1.25, ear: 1.15 }, box: [0.2, 0.34, 'quad', 0x6f6558] },
  { test: /\b(cat|cats|feline)\b/, asset: 'beast_feline', scale: 1.0, coat: 0x6b5a48, pale: 0xcfc3b0, points: 0x6b5a48, patch: 0x2f2720, cover: 0.5, box: [0.3, 0.5, 'quad', 0x4a4038] },
  // --- rodents.
  { test: /\b(mouse|mice)\b/, asset: 'beast_rodent', scale: 0.45, coat: 0x7b6e62, pale: 0xc8bdb0, points: 0x7b6e62, grow: { head: 1.2, ear: 1.4 }, box: [0.07, 0.13, 'quad', 0x7b6e62] },
  // Ten foot from head to tail, in the mud's own words: the model is half a
  // metre with its tail.
  { test: /\b(gigantic|giant) rat\b|\brat (gigantic|giant)\b/, asset: 'beast_rodent', scale: 6.0, coat: 0x4a3f35, pale: 0x8a7e70, points: 0x4a3f35, box: [0.5, 0.9, 'quad', 0x4d453c] },
  { test: /\b(great|sewer) rats?\b/, asset: 'beast_rodent', scale: 2.4, coat: 0x4e4238, pale: 0x8a7e6e, points: 0x4e4238, box: [0.25, 0.5, 'quad', 0x4d453c] },
  // A rabbit is not a rat with long ears: it has its own body, crouched on
  // long hind feet, and goes in hops (tools/blender/creatures.py).
  { test: /\b(rabbits?|hares?|bunny|bunnies)\b/, asset: 'beast_rabbit', scale: 1.1, coat: 0x8a7458, pale: 0xe6ddd0, points: 0x4a3c2e, box: [0.2, 0.4, 'quad', 0x8a735a] },
  { test: /\b(rat|rats|rodent|vermin)\b/, asset: 'beast_rodent', scale: 1.2, coat: 0x5e5043, pale: 0x9e9180, points: 0x5e5043, box: [0.14, 0.26, 'quad', 0x4d453c] },
  // --- horses, and the deer, which is a lighter build of the same frame.
  // Horses vary coat by the mobile, so a stable of four is not one horse.
  { test: /\b(donkey|donkeys)\b/, asset: 'beast_equine', scale: 0.72, sleek: true, coat: 0x756b60, pale: 0xdcd4c8, points: 0x2c2723, grow: { ear: 1.8 }, box: [1.1, 1.6, 'quad', 0x756b60] },
  { test: /\b(mule|mules)\b/, asset: 'beast_equine', scale: 0.88, sleek: true, coat: 0x5a4636, pale: 0xb7a58e, points: 0x2a221c, grow: { ear: 1.5 }, box: [1.3, 1.9, 'quad', 0x5a4636] },
  { test: /\b(pony|ponies)\b/, asset: 'beast_equine', scale: 0.72, coats: 'horse', sleek: true, box: [1.1, 1.6, 'quad', 0x6b4f36] },
  { test: /\bpegasus\b/, asset: 'beast_equine', scale: 1.0, sleek: true, coat: 0xe9e5dd, pale: 0xe9e5dd, points: 0xcfcac2, box: [1.45, 2.1, 'quad', 0xe9e5dd] },
  { test: /\b(horse|horses|mare|stallion|steed|colt|foal)\b/, asset: 'beast_equine', scale: 1.0, coats: 'horse', sleek: true, box: [1.45, 2.1, 'quad', 0x6b4f36] },
  { test: /\b(stag|stags|elk)\b/, asset: 'beast_cervid', scale: 1.15, coat: 0x8c5c32, pale: 0xefe6d6, points: 0x3a2c20, patch: 0xefe6d6, cover: 0.14, box: [0.95, 1.4, 'quad', 0x8c5c32] },
  // 'With horns and spots over coarse, brown hair': a deer's frame without
  // the antlers, tawny and dappled.
  { test: /\bantelopes?\b/, asset: 'beast_cervid', scale: 0.92, coat: 0xa8743e, pale: 0xefe6d6, points: 0x3a2c20, patch: 0xd8c4a0, cover: 0.3, hide: ['antler'], box: [0.8, 1.2, 'quad', 0xa8743e] },
  { test: /\b(deer|doe|fawn)\b/, asset: 'beast_cervid', scale: 1.0, coat: 0x9c6a3a, pale: 0xefe6d6, points: 0x3a2c20, patch: 0xefe6d6, cover: 0.18, hide: ['antler'], box: [0.85, 1.3, 'quad', 0x9c6a3a] },
  // --- cattle. `\bbull\b` would match hood.are's pitbull, which is why the
  // dogs come first. Cows have small horns, a bull big ones and no udder.
  { test: /\b(bull|bulls|ox|oxen|steer)\b/, asset: 'beast_bovine', scale: 1.1, width: 1.12, coat: 0x2a221d, pale: 0x3a302a, points: 0x1f1915, hide: ['udder'], grow: { horn: 1.25, neck: 1.1 }, box: [1.4, 2.15, 'quad', 0x2a221d] },
  { test: /\b(calf|calves)\b/, asset: 'beast_bovine', scale: 0.55, coats: 'cow', hide: ['udder', 'horn'], grow: { head: 1.25, ear: 1.1 }, box: [0.8, 1.2, 'quad', 0x6d5a4a] },
  { test: /\b(cow|cows|cattle|heifer)\b/, asset: 'beast_bovine', scale: 1.0, coats: 'cow', grow: { horn: 0.7 }, box: [1.4, 2.15, 'quad', 0x6d5a4a] },
  // --- pigs.
  // A wild boar is grizzled grey-brown, not black, with the bristle crest
  // standing along its back and tusks out of its jaw; a farm pig has neither.
  { test: /\b(boar|boars|warthog)\b/, asset: 'beast_pig', scale: 1.0, coat: 0x6e5d4b, pale: 0x8e7e69, points: 0x2a221b, patch: 0x4e4234, cover: 0.45, grow: { tusk: 1.9 }, box: [0.62, 1.0, 'quad', 0x3a3029] },
  { test: /\b(pig|pigs|hog|hogs|sow|swine|piglet)\b/, asset: 'beast_pig', scale: 1.0, sleek: true, coat: 0xd6a494, pale: 0xe8c4b6, points: 0xd6a494, hide: ['tusk', 'mane1', 'mane2', 'mane3', 'mane4'], box: [0.62, 1.0, 'quad', 0x9a7a6c] },
  // --- bears. The marsh's "huge hairy beast" is twenty feet of green-furred
  // claws, and a bear is the nearest thing the library has to one.
  // Its small kin, which 'cringes in terror': the same green-furred thing
  // at a bear cub's size.
  { test: /\bsmall beast\b/, asset: 'beast_bear', scale: 0.34, coat: 0x4a5634, pale: 0x5a6640, points: 0x2c3420, grow: { head: 1.3 }, box: [0.35, 0.6, 'quad', 0x4a5634] },
  { test: /\bhairy beast\b/, asset: 'beast_bear', scale: 2.4, coat: 0x3d4a2e, pale: 0x4d5a3a, points: 0x252e1c, box: [2.0, 3.2, 'quad', 0x3d4a2e] },
  { test: /\bteddy\b/, asset: 'beast_bear', scale: 0.32, coat: 0x9a7248, pale: 0xc9a77c, points: 0x9a7248, grow: { head: 1.4, ear: 1.3 }, box: [0.3, 0.45, 'quad', 0x9a7248] },
  { test: /\bbears?\b/, asset: 'beast_bear', scale: 1.0, coat: 0x4a3322, pale: 0x5c4230, points: 0x2a1d14, box: [1.0, 1.6, 'quad', 0x4a3728] },
  // --- birds. The duck's patch channel is its head, so a drake's goes green.
  // --- dragons, before the worms: "dragon wormkin" is a dragon. Haon Dor's
  // is "huge"; hatchlings and fairy dragons are the same beast, small.
  { test: /\b(fairy dragon|pet dragon)\b/, asset: 'beast_dragon', scale: 0.12, coat: 0x6a8a4a, pale: 0xc8c890, points: 0x3a4a2a, box: [0.2, 1, 'quad', 0x6a8a4a] },
  { test: /\b(hatchling|baby|young)\b.*\bdragon\b|\bdragon\b.*\b(hatchling|baby|young)\b/, asset: 'beast_dragon', scale: 0.3, coat: 0x5a7a3a, pale: 0xb8b880, points: 0x2e3e20, box: [0.5, 2.5, 'quad', 0x5a7a3a] },
  { test: /\bwyverns?\b/, asset: 'beast_dragon', scale: 0.75, coat: 0x5a5244, pale: 0xa89c80, points: 0x2e2a22, box: [1.3, 6, 'quad', 0x5a5244] },
  // The sewer's red dragon is asleep on its hoard when you come in -- its
  // idle is `lair`, which also keeps nine metres of it inside the room.
  { test: /\bred dragon\b/, asset: 'beast_dragon', scale: 0.95, coat: 0x7a2616, pale: 0xc08a4a, points: 0x3a100a, patch: 0x5a180e, cover: 0.3, lair: true, box: [1.7, 9, 'quad', 0x7a2616] },
  { test: /\bdragons?\b/, asset: 'beast_dragon', scale: 0.8, coat: 0x3a5a2a, pale: 0xa8a870, points: 0x1e2e16, patch: 0x2a3a1c, cover: 0.3, box: [1.7, 9, 'quad', 0x3a5a2a] },
  // --- lizards (tools/blender/creatures.py): low, long-tailed, sprawling.
  // A lizard man is a man (people.js); a fire lizard is red.
  { test: /\bfire lizards?\b/, asset: 'beast_lizard', scale: 0.6, coat: 0x9a3418, pale: 0xe09a3a, points: 0x3a120a, patch: 0xd8661c, cover: 0.3, box: [0.12, 0.9, 'quad', 0x9a3418] },
  { test: /\b(giant|huge) lizards?\b/, asset: 'beast_lizard', scale: 1.6, coat: 0x55553a, pale: 0xaaa480, points: 0x2a2a1c, patch: 0xbcb27a, cover: 0.25, box: [0.3, 2.3, 'quad', 0x55553a] },
  { test: /\blizards?\b(?!\s*(m[ae]n|folk))/, asset: 'beast_lizard', scale: 0.9, coat: 0x5c5836, pale: 0xb4ac84, points: 0x2c2a1c, patch: 0xc4bb84, cover: 0.25, box: [0.18, 1.3, 'quad', 0x5c5836] },
  // --- serpents. A python is three metres; the marsh's anaconda is ten in the
  // mud's own words, and gets six, which is still the largest thing in it.
  { test: /\banaconda\b/, asset: 'beast_snake', scale: 2.0, coat: 0x4a5230, pale: 0x9a9468, points: 0x4a5230, patch: 0x1a1c12, cover: 0.4, box: [0.3, 6, 'quad', 0x4a5230] },
  { test: /\bpython\b/, asset: 'beast_snake', scale: 1.1, coat: 0x8a7248, pale: 0xd8ccaa, points: 0x8a7248, patch: 0x3a2c1a, cover: 0.45, box: [0.2, 3, 'quad', 0x8a7248] },
  // Red, yellow and black in rings: laid on in bands along the body rather
  // than through the patch noise every other snake is mottled with.
  { test: /\bcoral snake\b|\bsnake coral\b/, asset: 'beast_snake', scale: 0.4, coat: 0xb02a18, pale: 0xb02a18, points: 0xb02a18, bands: [0xb02a18, 0xe0b830, 0x141212, 0xe0b830], band: 0.07, box: [0.08, 1, 'quad', 0xb02a18] },
  // A snail big enough to be in the way: grey foot (coat), the shell its
  // pale channel in tan, banded in the points' brown.
  // The Rock Toad is 'about the size of a cow. Small horns grow all over its
  // body': grey, warted. The killer frog 'rises up out of the water'.
  { test: /\brock toads?\b|\btoads? rock\b/, asset: 'beast_frog', scale: 4.6, coat: 0x6c675c, pale: 0xa49d8e, points: 0x34312a, patch: 0x4a463c, cover: 0.55, box: [0.6, 1.4, 'quad', 0x6c675c] },
  { test: /\bkiller frogs?\b/, asset: 'beast_frog', scale: 2.4, coat: 0x4c6a2c, pale: 0xd6cc98, points: 0x1c2612, patch: 0x2c3c18, cover: 0.42, box: [0.3, 0.7, 'quad', 0x4c6a2c] },
  { test: /\b(frogs?|toads?)\b/, asset: 'beast_frog', scale: 1.0, coat: 0x5a6a32, pale: 0xd8d0a0, points: 0x22281a, patch: 0x34401e, cover: 0.4, box: [0.12, 0.3, 'quad', 0x5a6a32] },
  { test: /\bsnails?\b/, asset: 'beast_snail', scale: 1.0, coat: 0x7c7266, pale: 0xa88458, points: 0x4a3020, patch: 0x5e554a, cover: 0.3, box: [0.12, 0.5, 'quad', 0x8a7a66] },
  { test: /\bmaggots?\b/, asset: 'beast_worm', scale: 0.8, coat: 0xd8ccae, pale: 0xe6ddc6, points: 0xb8aa8a, patch: 0xc8b898, cover: 0.2, box: [0.14, 1.0, 'quad', 0xd8ccae] },
  { test: /\b(snake|snakes|serpent|viper|cobra|adder|asp)\b/, asset: 'beast_snake', scale: 0.55, coat: 0x5a5a3a, pale: 0xb8b490, points: 0x5a5a3a, patch: 0x26261a, cover: 0.35, box: [0.12, 1.5, 'quad', 0x5a5a3a] },
  { test: /\b(worm|worms|iceworm|slug)\b/, asset: 'beast_worm', scale: 1.0, coat: 0x8a6a62, pale: 0xb08a80, points: 0x8a6a62, patch: 0x6a4c46, cover: 0.3, box: [0.14, 1.3, 'quad', 0x8a6a62] },
  { test: /\bswans?\b/, asset: 'beast_swan', scale: 1.0, coat: 0xefeeea, pale: 0xf4f3ef, points: 0xe2e0da, box: [0.62, 0.9, 'bird', 0xf2f0ea] },
  { test: /\bducklings?\b/, asset: 'beast_duck', scale: 0.45, coat: 0xd6be5c, pale: 0xe8d88e, points: 0xb09a48, grow: { head: 1.45, wing1: 0.7 }, horn: 0x7a6a50, box: [0.16, 0.24, 'bird', 0xc8b06a] },
  { test: /\b(goose|geese)\b/, asset: 'beast_duck', scale: 1.55, coat: 0x8c877e, pale: 0xdad6ce, points: 0x3c3732, horn: 0xffb070, box: [0.4, 0.6, 'bird', 0x8c877e] },
  { test: /\b(duck|ducks|mallard)\b/, asset: 'beast_duck', scale: 1.0, coat: 0x8f8a80, pale: 0x6e4332, points: 0x2c2b2a, patch: 0x1d5a2c, cover: 0.5, box: [0.28, 0.42, 'bird', 0xb9a06d] },
  { test: /\b(hen|hens|chicken|chickens|rooster|cockerel|pullet)\b/, asset: 'beast_hen', scale: 1.0, coats: 'hen', box: [0.28, 0.42, 'bird', 0xb9a06d] },
  { test: /\b(raven|crow|rook|jackdaw)s?\b/, asset: 'beast_songbird', scale: 2.5, coat: 0x17171b, pale: 0x1f1f24, points: 0x101012, horn: 0x383838, box: [0.3, 0.45, 'bird', 0x17171b] },
  { test: /\b(gull|seagull)s?\b/, asset: 'beast_songbird', scale: 2.7, coat: 0xe6e6e4, pale: 0xf0f0ee, points: 0x3a3a3c, horn: 0xffd070, box: [0.3, 0.45, 'bird', 0xe6e6e4] },
  { test: /\b(pigeon|dove)s?\b/, asset: 'beast_songbird', scale: 2.0, coat: 0x86888f, pale: 0x9c8c98, points: 0x3a3c42, patch: 0x5d6b70, cover: 0.5, horn: 0x8a6060, box: [0.2, 0.3, 'bird', 0x86888f] },
  { test: /\b(sparrow|bird|finch|robin|wren|songbird)s?\b/, asset: 'beast_songbird', scale: 1.0, coat: 0x7a5a3c, pale: 0xbcae9a, points: 0x3a2a1e, patch: 0x6c6a66, cover: 0.5, box: [0.11, 0.17, 'bird', 0x6b5a45] },
];

/**
 * Coats that vary by the mobile rather than the breed: the Shire keeps four
 * horses, three cows and six hens, and a herd of identical clones reads as
 * exactly what it is. `seed` picks one per mobile in the room.
 */
const COATS = {
  horse: [
    { coat: 0x6a4226, pale: 0x6a4226, points: 0x1b1714 }, // bay
    { coat: 0x8a4f26, pale: 0x9a5c30, points: 0x8a4f26 }, // chestnut
    { coat: 0x9c9890, pale: 0xb8b4ac, points: 0x4a4744 }, // grey
    { coat: 0x221e1c, pale: 0x2a2522, points: 0x151312 }, // black
    { coat: 0xa88a5a, pale: 0xd8ccb4, points: 0x2a241e }, // dun
  ],
  cow: [
    { coat: 0xe6e2da, pale: 0xece8e0, points: 0xd8d2c8, patch: 0x1d1a18, cover: 0.52 }, // black and white
    { coat: 0x70482c, pale: 0xc7b49a, points: 0x5a3a24 }, // brown
    { coat: 0x8a4a28, pale: 0xe2d8cc, points: 0x8a4a28, patch: 0xe8e2d8, cover: 0.35 }, // red and white
    { coat: 0xb89a70, pale: 0xe0d2bc, points: 0x8a7050 }, // fawn
  ],
  // A centaur's horse and the man on it: bay, chestnut, dun, black and
  // grey under skin from fair to dark, the hair dark, auburn or black.
  centaur: [
    { coat: 0x6a4226, pale: 0xc69a78, points: 0x1e1712 },
    { coat: 0x8a4f26, pale: 0xd8b090, points: 0x5a2a14 },
    { coat: 0xa88a5a, pale: 0xb88a64, points: 0x2a201a },
    { coat: 0x2a2420, pale: 0x8a5e40, points: 0x141110 },
    { coat: 0x9c9890, pale: 0xd0a888, points: 0x3a2e24 },
  ],
  // The old, the elders and the chief: grey in the beard and the tail.
  centaur_old: [
    { coat: 0x6a4226, pale: 0xc69a78, points: 0x8e877c },
    { coat: 0x9c9890, pale: 0xd0a888, points: 0xb4aea4 },
    { coat: 0x8a4f26, pale: 0xb88a64, points: 0x9a9286 },
  ],
  hen: [
    { coat: 0x8a4a26, pale: 0x9a5a30, points: 0x3a2418 }, // russet
    { coat: 0xe8e4dc, pale: 0xf0ece6, points: 0xcfc8bc }, // white
    { coat: 0x2a2624, pale: 0x3a3430, points: 0x1a1816, horn: 0x8a8070 }, // black
    { coat: 0xb88a4a, pale: 0xd8b88a, points: 0x5a3a20 }, // buff
  ],
};

/** Colour words in a mobile's name that should win over the breed's coat. */
const COAT_WORDS = [
  [/\bblack\b/, 0x221e1b], [/\bwhite\b/, 0xe4e0d8], [/\b(grey|gray)\b/, 0x807d78],
  [/\bbrown\b/, 0x5e4531], [/\bred\b/, 0x8c3f1f], [/\bgold(en)?\b/, 0xb0873f],
  [/\bgreen\b/, 0x3a5a2a], [/\bblue\b/, 0x34506e], [/\b(brass|bronze)\b/, 0x9a7a3a],
];

/**
 * What a creature's own prose says about its temper, for motion.js: whether
 * it shows you a display when you come close (`alarm`, a clip and metres at
 * scale 1; null for never) and which of its pastimes it is given to (`odds`,
 * multipliers). The alley cat 'hisses at you', the white cat 'is here
 * preening its fur', the grey cat is 'lounging lazily', the python 'rests in
 * a coil' and the Moria python 'rears its head ... sways back and forth'.
 * Read off the long description and the look-at text, never the name.
 */
const TEMPERS = [
  [/\bhiss(es|ing)?\b|\bfur up\b|\bspits?\b/, { alarm: ['hiss', 3.0] }],
  [/\b(preen(s|ing)?|grooming|washing)\b|\blicking (?!(its|his|her) lips)/, { odds: { groom: 5 } }],
  [/\b(lounging|lazily|lazy|resting|rests|reclines|reclining|asleep|sleeping|dozing|curled)\b/, { odds: { loaf: 4, coil: 3, bask: 2 } }],
  // The lamia 'waiting for her next meal' who 'looks at you greedily'
  // crooks a finger at whoever comes near.
  [/\bnext meal\b|\bgreedily\b/, { alarm: ['beckon', 5.0] }],
  [/\bcoil(s|ed)?\b/, { odds: { coil: 6 } }],
  [/\bsits? on (her|his|its|a|the) nest\b|\bnesting\b|\bbrooding\b/, { odds: { brood: 12 } }],
  [/\bflapping\b/, { odds: { flap: 8 } }],
  [/\bcroak(s|ing)?\b/, { odds: { croak: 5 } }],
  [/\bsways?\b|\brears? (its|his|her) head\b/, { odds: { sway: 5 } }],
  [/\b(watch(es|ing)? you|stares?|staring)\b/, { odds: { taste: 2, haunch: 2 } }],
];

export function temperOf(proto) {
  const prose = `${proto.long || ''} ${proto.description || ''}`.toLowerCase();
  let out = null;
  for (const [re, t] of TEMPERS) {
    if (!re.test(prose)) continue;
    out = out || {};
    if (t.alarm !== undefined) out.alarm = t.alarm;
    if (t.odds) out.odds = { ...(out.odds || {}), ...t.odds };
  }
  return out;
}

/** A breed's own temper (BEASTS `temper`), with the mobile's prose over it. */
function mergeTemper(base, own) {
  if (!base) return own;
  if (!own) return base;
  return { ...base, ...own, odds: { ...(base.odds || {}), ...(own.odds || {}) } };
}

export function beastKind(proto) {
  const words = `${proto.keywords} ${proto.short}`.toLowerCase();
  if (NOT_A_BEAST.test(words)) return null;
  return BEASTS.find((b) => b.test.test(words)) || null;
}

/**
 * The modelled animal if its asset loaded, the primitive one if not. Either
 * way the record has the shape `update()` expects of a figure.
 */
function buildBeastFigure(spec, proto, library, options = {}) {
  if (spec.wisp) return buildWisp(spec, proto);
  const asset = library && spec.asset ? library.get(spec.asset) : null;
  if (asset && asset.animations.length) return buildModelledBeast(asset, spec, proto, library, options);
  return buildBoxBeast(spec.box, proto);
}

// Clips that play on a loop, blended by weight. The rest are one-shots the
// caller starts: attack, hit, and death (which holds its last frame).
const LOOPED_CLIPS = new Set(['idle', 'walk', 'run', 'swim', 'fly', 'float']);

/**
 * Once per asset: the clips lose their scale tracks, because breeds are
 * proportioned by scaling bones -- a puppy's head, a fox's ears -- and a
 * sampled scale track would put every bone back to 1 on the first frame.
 * The numbers the viewer needs about the rig (stride per cycle, when a bite
 * lands) were measured in Blender and ride along in the file as extras.
 */
function prepareBeast(asset) {
  if (asset.beast) return asset.beast;
  for (const clip of asset.animations) {
    clip.tracks = clip.tracks.filter((track) => !track.name.endsWith('.scale'));
  }
  let info = null;
  asset.scene.traverse((node) => {
    if (!info && node.userData && node.userData.diku) info = node.userData.diku;
  });
  if (typeof info === 'string') info = JSON.parse(info);
  asset.beast = info || {};
  asset.beastGeometry = new Map();
  return asset.beast;
}

const _paint = new THREE.Color();
const _pale = new THREE.Color();
const _points = new THREE.Color();
const _patch = new THREE.Color();

/**
 * One coat, mixed into a copy of the geometry and shared by every mobile that
 * wears it. Fur and feathers read their masks; the horn parts (eyes, hooves,
 * beaks) keep the colour they were modelled with, times `horn` if the look
 * darkens them -- a crow's beak and legs are the duck's, in black.
 */
// `skin` is the drider's drow half: its face, hair and torso are painted from
// the masks like any coat, the skin the pale channel and the hair the points.
const COATED = new Set(['fur', 'feather', 'scales', 'chitin', 'ooze', 'hide', 'bone', 'skin']);

function paintedGeometry(asset, node, tag, look) {
  const key = `${node.name}|${look.key}`;
  const cache = asset.beastGeometry;
  if (cache.has(key)) return cache.get(key);
  const geometry = node.geometry.clone();
  const source = geometry.attributes.color;
  const count = geometry.attributes.position.count;
  const out = new Float32Array(count * 3);
  const coated = COATED.has(tag);
  _paint.setHex(look.coat);
  _pale.setHex(look.pale);
  _points.setHex(look.points);
  _patch.setHex(look.patch);
  // What glows takes the look's own colour: one pair of eyes, burning green
  // on a basilisk and red on a drow.
  const horn = new THREE.Color(tag === 'glow' || tag === 'glowcore' ? (look.glow ?? 0xffffff) : (look.horn ?? 0xffffff));
  const edge = 1 - (look.cover || 0);
  const bands = look.bands ? look.bands.map((hex) => new THREE.Color(hex)) : null;
  const position = geometry.attributes.position;
  for (let i = 0; i < count; i++) {
    const a = source ? source.getX(i) : 0;
    const b = source ? source.getY(i) : 0;
    const c = source ? source.getZ(i) : 0;
    if (!coated) {
      out[i * 3] = (source ? a : 1) * horn.r;
      out[i * 3 + 1] = (source ? b : 1) * horn.g;
      out[i * 3 + 2] = (source ? c : 1) * horn.b;
      continue;
    }
    let r = _paint.r; let g = _paint.g; let bl = _paint.b;
    if (look.cover) {
      const t = THREE.MathUtils.smoothstep(c, edge - 0.035, edge + 0.035);
      r += (_patch.r - r) * t; g += (_patch.g - g) * t; bl += (_patch.b - bl) * t;
    }
    if (bands) {
      // Rings round the body: the model lies along +z (forward), so a band
      // is a slab of z, whatever the vertex's pale or points mask says.
      const k = Math.floor((position.getZ(i) / look.band) % bands.length + bands.length * 64) % bands.length;
      r = bands[k].r; g = bands[k].g; bl = bands[k].b;
      out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = bl;
      continue;
    }
    r += (_pale.r - r) * a; g += (_pale.g - g) * a; bl += (_pale.b - bl) * a;
    r += (_points.r - r) * b; g += (_points.g - g) * b; bl += (_points.b - bl) * b;
    out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = bl;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(out, 3));
  cache.set(key, geometry);
  return geometry;
}

const DARKEST = 0x30;
function floorColour(hex) {
  const r = (hex >> 16) & 255; const g = (hex >> 8) & 255; const b = hex & 255;
  const top = Math.max(r, g, b);
  if (top >= DARKEST) return hex;
  if (top === 0) return (DARKEST << 16) | (DARKEST << 8) | DARKEST;
  const k = DARKEST / top;
  return (Math.round(r * k) << 16) | (Math.round(g * k) << 8) | Math.round(b * k);
}

function beastLook(spec, proto, seed = 0) {
  const words = `${proto.keywords} ${proto.short}`.toLowerCase();
  const base = spec.coats ? COATS[spec.coats][Math.floor(seed * COATS[spec.coats].length)] : spec;
  const look = {
    coat: base.coat ?? 0x6b5641, pale: base.pale ?? base.coat ?? 0x6b5641,
    points: base.points ?? base.coat ?? 0x6b5641, patch: base.patch ?? 0x000000,
    cover: base.cover || 0, horn: base.horn ?? spec.horn, glow: spec.glow,
    bands: spec.bands || null, band: spec.band || 0.1,
  };
  for (const [re, hex] of COAT_WORDS) {
    if (!re.test(words)) continue;
    // A black wolf is black all over; a white cat keeps nothing of the tabby.
    look.coat = hex;
    look.pale = spec.pale && hex === 0x221e1b ? 0x3a3430 : hex;
    look.cover = 0;
    break;
  }
  // Nothing lit is black. A coat at 0x15 is 0.007 in linear light; under
  // the ambient occlusion in a dark room that rounds to RGB 0, and a black
  // beast came out as a hole in the frame (measured: 1% of a morkoth shot).
  // Every coat keeps its hue but is lifted to at least this much.
  for (const k of ['coat', 'pale', 'points', 'patch']) {
    if (k === 'patch' && !look.cover) continue;
    look[k] = floorColour(look[k]);
  }
  look.key = [look.coat, look.pale, look.points, look.patch, look.cover, look.horn, look.glow, look.bands].join(',');
  return look;
}

/**
 * A short, groomed coat -- a horse's, a pig's -- is the same hair as the
 * shaggy ones, only short. The fur maps are drawn at three times the density,
 * so a lock is half a centimetre across and not two: at that size the light
 * guard-hair tips stop reading as the grain of carved wood (which is what
 * they were at the shaggy size) and read as the hair lying down the body.
 * Their relief runs across the lie, so the highlight they make is a streak
 * along it. A little smoother than a wolf's, and no smoother: at roughness
 * 0.7 with no map a bay in the barn came out as varnished timber, and with
 * no sheen at all as a brown blob.
 */
const sleekCache = new WeakMap();
function sleekFur(library) {
  let m = sleekCache.get(library);
  if (!m) {
    const base = library.materialFor('fur');
    m = base.clone();
    m.name = 'fur-sleek';
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
      if (!base[k]) continue;
      const t = base[k].clone();
      t.repeat.set(3, 3);
      // A clone starts at version 0, which three takes for "nothing to upload".
      t.needsUpdate = true;
      m[k] = t;
    }
    m.roughness = 0.82;
    m.envMapIntensity = 0.6;
    m.normalScale = new THREE.Vector2(0.3, 0.3);
    // A clone keeps none of the base's hooks, so its 0.6 would be ignored.
    honourEnv(m);
    sleekCache.set(library, m);
  }
  return m;
}

/**
 * A dracolich lies as a heap of bones (`heap`, a loop) until it fights, and
 * then gets up: `rise`, once, whose last frame is `idle`'s first. The state
 * machine is here, the trigger and the weights in motion.js. What goes with
 * the clip, keyed to its own time so that it follows the pose:
 *   1.2 s  the heave -- dust and bone fragments thrown off, the ribs kindle
 *   2.0-3.0 the skull lifts -- the eyes ignite
 *   3.0 s  the roar (an event for audio.js, with the rattle at 0)
 * and a low green mist that swirls round the heap from the first twitch and
 * thins out after it stands. A few dozen points, no lights: the glow is the
 * model's own `eye` and `glowcore` meshes, whose material each dracolich owns
 * a clone of so it can be driven.
 */
const MIST = 26;
const DUST = 18;
const BONES = 14;
let softDot = null;
function dotTexture() {
  if (softDot) return softDot;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  softDot = new THREE.CanvasTexture(c);
  softDot.generateMipmaps = false;
  softDot.minFilter = THREE.LinearFilter;
  return softDot;
}

function makePoints(count, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3).fill(-50), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

function riseFx(scale, rand) {
  const additive = (size, map) => new THREE.PointsMaterial({
    size, map, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const mist = makePoints(MIST, additive(0.95 * scale, dotTexture()));
  const dust = makePoints(DUST, additive(0.7 * scale, dotTexture()));
  const frag = makePoints(BONES, new THREE.PointsMaterial({ size: 0.075, color: 0xe6dcc2, sizeAttenuation: true }));
  const root = new THREE.Group();
  root.add(mist, dust, frag);
  // Mist: each puff on its own orbit round the heap, low, drifting out.
  const m = Array.from({ length: MIST }, () => ({
    a: rand() * Math.PI * 2, r: (0.5 + rand() * 1.9) * scale, h: 0.08 + rand() * 0.4, w: (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.7),
    s: 0.4 + rand() * 0.8, out: 0.15 + rand() * 0.35,
  }));
  // Dust and bone, thrown from the chest at the heave.
  const d = Array.from({ length: DUST }, () => {
    const a = rand() * Math.PI * 2;
    const v = (0.7 + rand() * 1.8) * scale;
    return { born: 1.15 + rand() * 0.8, life: 1.0 + rand() * 0.8, x: Math.cos(a) * 0.5 * scale, z: Math.sin(a) * 0.9 * scale,
      vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (0.6 + rand() * 1.3) * scale };
  });
  const b = Array.from({ length: BONES }, () => {
    const a = rand() * Math.PI * 2;
    const v = (1.4 + rand() * 2.4) * scale;
    return { born: 1.2 + rand() * 0.5, life: 1.3 + rand() * 0.6, x: Math.cos(a) * 0.4 * scale, z: Math.sin(a) * 0.8 * scale,
      vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (2.2 + rand() * 2.4) * scale };
  });
  const sm = (a, c, x) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
  return {
    object: root,
    /** `T` seconds into the rise (and on, as the mist thins). False once there is nothing left to draw. */
    update(T) {
      // The mist climbs with the first twitches, is full as it heaves, gone by 6 s.
      const level = sm(0.0, 1.4, T) * (1 - sm(3.6, 6.0, T));
      const mp = mist.geometry.attributes.position.array;
      const mc = mist.geometry.attributes.color.array;
      for (let i = 0; i < MIST; i++) {
        const p = m[i];
        const ang = p.a + T * p.w;
        const r = p.r + p.out * Math.max(0, T - 1.5) * scale;
        mp[i * 3] = Math.cos(ang) * r;
        mp[i * 3 + 1] = p.h + 0.18 * Math.sin(T * p.s * 2 + i) + 0.12 * Math.max(0, T - 2);
        mp[i * 3 + 2] = Math.sin(ang) * r * 0.55;
        const k = level * 0.34 * (0.6 + 0.4 * Math.sin(T * 1.7 + i * 2.1));
        mc[i * 3] = 0.25 * k; mc[i * 3 + 1] = 1.0 * k; mc[i * 3 + 2] = 0.45 * k;
      }
      mist.geometry.attributes.position.needsUpdate = true;
      mist.geometry.attributes.color.needsUpdate = true;
      const fly = (list, pts, colour, gravity, fade) => {
        const pa = pts.geometry.attributes.position.array;
        const ca = pts.geometry.attributes.color.array;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const age = T - p.born;
          if (age < 0 || age > p.life) { pa[i * 3 + 1] = -50; continue; }
          pa[i * 3] = p.x + p.vx * age * (fade ? 0.7 : 1);
          pa[i * 3 + 2] = p.z + p.vz * age * (fade ? 0.7 : 1);
          pa[i * 3 + 1] = Math.max(0.03, 0.2 + p.vy * age - 0.5 * gravity * age * age);
          const k = fade ? Math.sin(Math.PI * Math.min(1, age / p.life)) * 0.5 : 1;
          ca[i * 3] = colour[0] * k; ca[i * 3 + 1] = colour[1] * k; ca[i * 3 + 2] = colour[2] * k;
        }
        pts.geometry.attributes.position.needsUpdate = true;
        pts.geometry.attributes.color.needsUpdate = true;
      };
      fly(d, dust, [0.75, 0.66, 0.5], 0.8, true);
      fly(b, frag, [1, 1, 1], 9.8, false);
      return T < 6.2;
    },
    dispose() {
      root.removeFromParent();
      for (const o of [mist, dust, frag]) { o.geometry.dispose(); o.material.dispose(); }
    },
  };
}

function createAwaken({ group, actions, clips, embers, scale, rand, start }) {
  const DUR = clips.rise;
  const heap = actions.heap;
  const rise = actions.rise;
  heap.setLoop(THREE.LoopRepeat, Infinity);
  heap.clampWhenFinished = false;
  heap.time = start * clips.heap;
  heap.play();
  const sm = (a, c, x) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
  let fx = null;
  let roared = false;
  let tail = 0;
  const aw = {
    state: 'heap',
    /** Seconds into the rise: 0 as a heap, the clip's length once up. */
    t: 0,
    /** Things audio.js is to play at the figure: 'rattle' as it begins, 'roar' as the jaws open. */
    events: [],
    glow(eyes, core) {
      for (const node of embers.eyes) { node.material.color.setScalar(2.6 * eyes); node.visible = eyes > 0.003; }
      for (const node of embers.core) { node.material.color.setScalar(1.5 * core); node.visible = core > 0.003; }
    },
    /** Called at the fight's first frame; no-op once it is up. */
    begin() {
      if (aw.state !== 'heap') return;
      aw.state = 'rising';
      aw.t = 0;
      roared = false;
      rise.reset();
      rise.timeScale = 1;
      rise.setEffectiveWeight(0);
      rise.play();
      fx = riseFx(scale, rand);
      group.add(fx.object);
      aw.events.push('rattle');
    },
    /**
     * Weights for this frame; true while the body is held (not walking, not
     * fighting). Everything but the heap and the rise is silenced.
     */
    step(dt) {
      if (aw.state === 'up') {
        if (!fx) return false;
        tail += dt;
        aw.t = DUR + tail;
        if (!fx.update(aw.t)) { fx.dispose(); fx = null; }
        return false;
      }
      for (const name of Object.keys(actions)) {
        const a = actions[name];
        if (a !== heap && a !== rise && a.getEffectiveWeight() !== 0) a.setEffectiveWeight(0);
      }
      if (aw.state === 'heap') {
        heap.setEffectiveWeight(1);
        aw.glow(0, 0);
        return true;
      }
      const T = Math.min(rise.time, DUR);
      aw.t = T;
      // The heap's pose is the rise's first frame: a short crossfade hides the
      // moment between the loop's own twitches.
      const w = Math.min(1, T / 0.15);
      rise.setEffectiveWeight(w);
      heap.setEffectiveWeight(1 - w);
      aw.glow(sm(2.0, 3.0, T), sm(1.1, 2.6, T));
      if (!roared && T >= 3.0) { roared = true; aw.events.push('roar'); }
      fx.update(T);
      if (T >= DUR - 0.03 || (!rise.isRunning() && rise.time >= DUR - 0.03)) {
        // Over: idle's first frame is this one, and it takes the body from here.
        aw.state = 'up';
        tail = 0;
        rise.setEffectiveWeight(0);
        rise.stop();
        heap.setEffectiveWeight(0);
        if (actions.idle) { actions.idle.time = 0; actions.idle.setEffectiveWeight(1); }
        aw.glow(1, 1);
        return false;
      }
      return true;
    },
    /** Back to a heap: the reset table refilling, or the body set down anew. */
    reset() {
      if (fx) { fx.dispose(); fx = null; }
      rise.setEffectiveWeight(0);
      rise.stop();
      heap.setEffectiveWeight(1);
      if (actions.idle) actions.idle.setEffectiveWeight(0);
      aw.state = 'heap';
      aw.t = 0;
      aw.glow(0, 0);
    },
    /** Dead, or otherwise taken out of it: no more rising. */
    release() {
      if (aw.state === 'up' && !fx) return;
      if (fx) { fx.dispose(); fx = null; }
      rise.setEffectiveWeight(0);
      rise.stop();
      heap.setEffectiveWeight(0);
      aw.state = 'up';
      aw.glow(1, 1);
    },
  };
  aw.glow(0, 0);
  return aw;
}

function buildModelledBeast(asset, spec, proto, library, options = {}) {
  const info = prepareBeast(asset);
  const look = beastLook(spec, proto, options.seed || 0);
  const group = new THREE.Group();
  const body = cloneSkinned(asset.scene);
  // How far indoors it stands, eased by easeIndoor like a person's: the
  // figure fill of beastlight.js.
  const indoor = { value: 0 };
  // What a dracolich can kindle: the fires of its sockets and of its ribs.
  const embers = { eyes: [], core: [] };
  body.traverse((node) => {
    if (!node.isMesh) return;
    // Out of the shadow map like the people, for the same reason: a skinned
    // mesh there is a second skinning pass. The contact shadow is placed by
    // hand in populate(), and knows how long the animal is.
    node.castShadow = false;
    const tag = node.material && node.material.name ? node.material.name.replace(/^MAT:/, '') : '';
    // `surface` dresses a tag in another recipe: a golem's hide is stone, clay or bronze.
    node.material = tag === 'fur' && spec.sleek ? sleekFur(library) : library.materialFor((spec.surface && spec.surface[tag]) || tag);
    // Lit as the sewer's own surfaces are (textures.js `buriedTwin`): a
    // creature underground wore the sky's light, which under the street at
    // night is none -- the guardian naga was 88% under luma 8 at night
    // against a tunnel wall lit at luma 14. Sunless, because a skinned body
    // takes no shadow and the noon sun reached it through the rock.
    if (options.buried) node.material = buriedTwin(node.material, { sunless: true });
    node.material = litBeast(node.material, indoor);
    node.geometry = paintedGeometry(asset, node, tag, look);
    if (spec.awaken && (tag === 'glow' || tag === 'glowcore')) {
      node.material = node.material.clone();
      (tag === 'glow' ? embers.eyes : embers.core).push(node);
    }
  });
  const scale = (spec.scale || 1) * (0.94 + strHash(proto.short, 3) * 0.12);
  const width = spec.width || 1;
  body.scale.set(scale * width, scale, scale);
  // Proportions: bones scaled in the bind pose. `hide` collapses a part the
  // breed does not have (a beagle's pricked ears, a cow's horns) to nothing.
  const grow = { ...(spec.grow || {}) };
  for (const part of spec.hide || []) grow[part] = 0.001;
  const prefixes = Object.keys(grow).map((k) => [THREE.PropertyBinding.sanitizeNodeName(k), grow[k]]);
  body.traverse((node) => {
    if (!node.isBone) return;
    for (const [prefix, k] of prefixes) {
      if (node.name === prefix || (node.name.startsWith(prefix) && /^[LR]$/.test(node.name.slice(prefix.length)))) {
        node.scale.setScalar(k);
      }
    }
  });
  group.add(body);

  const mixer = new THREE.AnimationMixer(body);
  const actions = {};
  const clips = {};
  const start = strHash(proto.short, 13);
  for (const clip of asset.animations) {
    const action = mixer.clipAction(clip);
    clips[clip.name] = clip.duration;
    if (LOOPED_CLIPS.has(clip.name)) {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.time = start * clip.duration;
      action.setEffectiveWeight(clip.name === 'idle' ? 1 : 0);
      action.play();
    } else {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.setEffectiveWeight(0);
    }
    actions[clip.name] = action;
  }
  const stride = {};
  for (const [k, v] of Object.entries(info.stride || {})) stride[k] = v * scale;
  // On water a swan or a duck floats and paddles: its idle is `float` and its
  // walk is `swim`, both of which carry the body down to the waterline. The
  // land clips are stopped rather than kept at zero, so nothing else can
  // blend a standing duck back in over the pond.
  let afloat = false;
  if (options.afloat && actions.float && actions.swim) {
    afloat = true;
    actions.idle.stop();
    actions.walk.stop();
    actions.float.setEffectiveWeight(1);
    actions.idle = actions.float;
    actions.walk = actions.swim;
    delete actions.float;
    delete actions.swim;
    clips.idle = clips.float;
    clips.walk = clips.swim;
    if (stride.swim) stride.walk = stride.swim;
    // Its pastimes too: preening and wing-beating at the waterline.
    for (const name of ['preen', 'flap']) {
      if (!actions[`${name}_float`]) continue;
      actions[name] = actions[`${name}_float`];
      clips[name] = clips[`${name}_float`];
      delete actions[`${name}_float`];
    }
  }
  // A dragon at home lies curled on its hoard: `lair` is its idle, and the
  // walk crossfades it up onto its feet when it has somewhere to go.
  if (spec.lair && actions.lair) {
    actions.idle.stop();
    actions.lair.setLoop(THREE.LoopRepeat, Infinity);
    actions.lair.time = start * clips.lair;
    actions.lair.setEffectiveWeight(1);
    actions.lair.play();
    actions.idle = actions.lair;
    clips.idle = clips.lair;
    delete actions.lair;
  }
  // A dracolich is a heap until it fights: nothing but `heap` shows.
  let awaken = null;
  if (spec.awaken && actions.heap && actions.rise) {
    actions.idle.setEffectiveWeight(0);
    awaken = createAwaken({ group, actions, clips, embers, scale: spec.scale || 1, rand: mulberry(Math.floor(strHash(proto.short, 29) * 1e9)), start });
  }
  mixer.update(0);

  const size = asset.size;
  // `ahead`: how far forward of the feet's origin the body's middle is -- a
  // horse is its head and neck in front and only a tail behind, and a
  // capsule centred on the origin let a cow's head into a horse's flank.
  group.userData.footprint = spec.footprint
    ? { length: spec.footprint[0] * scale, width: spec.footprint[1] * scale, ahead: 0 }
    : { length: size.z * scale, width: size.x * scale * width, ahead: ((asset.bounds.max.z + asset.bounds.min.z) / 2) * scale };
  if (spec.sand) group.add(sandSpray(body, spec.sand));
  // A flier is built on the ground and flown by its clips, `hover` metres up
  // (in the model's units): its name and its examine point go up with it.
  const hover = spec.air ? (info.hover || 0) * scale : 0;
  // A body that stands up out of its rest pose -- the reared naga, the worm
  // out of the sand -- says how tall it really is, for the label over it.
  const height = spec.stands ? spec.stands * scale : size.y * scale + hover;
  const record = {
    group, headGroup: null, height, scale, mixer, actions, clips, stride,
    hitFrame: { ...(info.hitFrame || {}) }, weapon: null, archetype: info.archetype || null, legs: null,
    afloat, indoor, temper: mergeTemper(spec.temper, temperOf(proto)), awaken,
  };
  // A bat under a roof hangs from it while it is idle: its `roost` clip,
  // moved up from the height it was authored at (`info.roost`, in the
  // model's units) to the ceiling of the room it was reset in, `up` metres
  // over its feet. It drops into flight when it has somewhere to go.
  if (spec.air && actions.roost && info.roost) {
    record.roost = (up) => {
      const lift = up / scale - info.roost;
      const clip = asset.animations.find((c) => c.name === 'roost').clone();
      for (const track of clip.tracks) {
        if (!track.name.endsWith('.position')) continue;
        for (let i = 1; i < track.values.length; i += 3) track.values[i] += lift;
      }
      mixer.uncacheAction(actions.roost.getClip());
      const roost = mixer.clipAction(clip);
      roost.setLoop(THREE.LoopRepeat, Infinity);
      roost.time = start * clip.duration;
      roost.setEffectiveWeight(1);
      roost.play();
      actions.idle.stop();
      actions.idle = roost;
      clips.idle = clip.duration;
      delete actions.roost;
      mixer.update(0);
      record.height = up;
    };
  }
  return record;
}

/**
 * How far above `at` the underside of whatever roofs it is, or null in the
 * open or when it is out of a bat's reach: one ray straight up through the
 * built world.
 */
const _ceilRay = new THREE.Raycaster();
const _up = new THREE.Vector3(0, 1, 0);
function ceilingAbove(root, at) {
  _ceilRay.set(new THREE.Vector3(at.x, at.y + 1.2, at.z), _up);
  _ceilRay.far = 14;
  const hit = _ceilRay.intersectObject(root, true)[0];
  return hit ? hit.point.y - at.y : null;
}

/**
 * Sand thrown up where a burrowing body goes through the ground: a trickle
 * off a worm standing still in its hole, a spray where it surfaces or dives.
 * It finds the crossings itself, from the chain of body bones either side of
 * the surface, and emits in proportion to how fast each crossing slides --
 * so it follows the clips without knowing which one is playing.
 *
 * Lit, not glowing: each puff is a camera-facing quad whose normal points up,
 * so it takes exactly the light the sand beneath it does -- an unlit sprite in
 * the sand's own colour read as dark smudges against sand in full sun. One
 * instanced draw, updated only while the worm is on screen.
 */
function sandSpray(body, colour) {
  const COUNT = 96;
  const chain = [];
  for (let i = 1; ; i++) {
    const bone = body.getObjectByName(`body${i}`);
    if (!bone) break;
    chain.push(bone);
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  const normal = quad.attributes.normal;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  const material = new THREE.MeshStandardMaterial({
    color: colour, map: wispHaloTexture(), transparent: true, depthWrite: false, roughness: 1, metalness: 0,
    opacity: 0.6,
  });
  const mesh = new THREE.InstancedMesh(quad, material, COUNT);
  mesh.frustumCulled = false;
  mesh.name = 'sandSpray';
  mesh.layers.set(OVERLAY_LAYER); // kept out of the AO prepass, see makeLabel
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const pos = new Float32Array(COUNT * 3);
  const vel = new Float32Array(COUNT * 3);
  const life = new Float32Array(COUNT).fill(1);
  const age = new Float32Array(COUNT).fill(1e9);
  const grow = new Float32Array(COUNT);
  const last = new Map();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _gq = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  let next = 0;
  let before = performance.now();
  let carry = 0;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    const holder = mesh.parent;
    if (!holder || dt <= 0) return;
    // Where the body passes through y = 0, in the figure's own frame.
    for (let i = 0; i < chain.length - 1; i++) {
      holder.worldToLocal(chain[i].getWorldPosition(_a));
      holder.worldToLocal(chain[i + 1].getWorldPosition(_b));
      if ((_a.y > 0) === (_b.y > 0)) { last.delete(i); continue; }
      const k = _a.y / (_a.y - _b.y);
      const x = _a.x + (_b.x - _a.x) * k;
      const z = _a.z + (_b.z - _a.z) * k;
      const prev = last.get(i);
      const speed = prev ? Math.min(8, Math.hypot(x - prev[0], z - prev[1]) / dt) : 0;
      last.set(i, [x, z]);
      carry += dt * (6 + speed * 36);
      while (carry >= 1) {
        carry -= 1;
        const j = next;
        next = (next + 1) % COUNT;
        const a = Math.random() * Math.PI * 2;
        const r = 0.5 + Math.random() * 0.3;
        pos[j * 3] = x + Math.cos(a) * r;
        pos[j * 3 + 1] = 0.25 + Math.random() * 0.25;
        pos[j * 3 + 2] = z + Math.sin(a) * r;
        const out = 0.3 + Math.random() * 0.8 + speed * 0.25;
        vel[j * 3] = Math.cos(a) * out;
        vel[j * 3 + 1] = 0.7 + Math.random() * 1.5 + speed * 0.45;
        vel[j * 3 + 2] = Math.sin(a) * out;
        age[j] = 0;
        life[j] = 0.9 + Math.random() * 0.9;
        grow[j] = 0.35 + Math.random() * 0.35;
      }
    }
    holder.getWorldQuaternion(_gq).invert();
    _q.copy(_gq).multiply(camera.quaternion);
    for (let j = 0; j < COUNT; j++) {
      age[j] += dt;
      const t = age[j] / life[j];
      if (t >= 1) {
        _m.makeScale(0, 0, 0);
        mesh.setMatrixAt(j, _m);
        continue;
      }
      vel[j * 3 + 1] -= 6.5 * dt;
      // Air drag: the dust a spray raises slows and hangs.
      const drag = Math.exp(-1.6 * dt);
      vel[j * 3] *= drag;
      vel[j * 3 + 2] *= drag;
      pos[j * 3] += vel[j * 3] * dt;
      pos[j * 3 + 1] = Math.max(0.08, pos[j * 3 + 1] + vel[j * 3 + 1] * dt);
      pos[j * 3 + 2] += vel[j * 3 + 2] * dt;
      // Swells as it spreads, gone by the end of its life.
      const size = grow[j] * (0.5 + 1.6 * t) * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.05));
      _p.set(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
      _s.set(size, size, size);
      mesh.setMatrixAt(j, _m.compose(_p, _q, _s));
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}

let wispHalo = null;
function wispHaloTexture() {
  if (wispHalo) return wispHalo;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  wispHalo = new THREE.CanvasTexture(canvas);
  wispHalo.colorSpace = THREE.SRGBColorSpace;
  return wispHalo;
}

/**
 * The Will-O-Wisp: "a glowing ball of floating light" with "a small pair of
 * glowing eyes" -- nothing to model, so it is made here: an unlit core bright
 * enough to bloom, a soft halo, two eyes, and a real point light offered to
 * the light pool (`light`, a candidate that reads the wisp's position live).
 * Its clips are keyframed on the core: a bob and a drift, darting when it
 * travels, a lunge, a flinch, and going out.
 */
function buildWisp(spec, proto) {
  const group = new THREE.Group();
  const core = new THREE.Group();
  core.name = 'wispCore';
  const colour = new THREE.Color(spec.glow ?? 0xa8e0ff);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12),
    new THREE.MeshBasicMaterial({ color: colour.clone().multiplyScalar(4) }));
  core.add(ball);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: wispHaloTexture(), color: colour.clone().multiplyScalar(1.6), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.scale.setScalar(0.9);
  core.add(halo);
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 5) });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), eyeMaterial);
    eye.position.set(side * 0.035, 0.02, 0.1);
    core.add(eye);
  }
  const HOVER = 1.35;
  core.position.set(0, HOVER, 0);
  group.add(core);

  const track = (name, times, values) => new THREE.VectorKeyframeTrack(`wispCore.${name}`, times, values);
  const loop = (duration, fn, n = 24) => {
    const times = []; const values = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      times.push(t * duration);
      values.push(...fn(t));
    }
    return { times, values };
  };
  const bob = loop(3.2, (t) => [0.18 * Math.sin(t * Math.PI * 2), HOVER + 0.12 * Math.sin(t * Math.PI * 4),
    0.12 * Math.sin(t * Math.PI * 2 + 1.3)]);
  const dart = loop(0.8, (t) => [0.25 * Math.sin(t * Math.PI * 2), HOVER + 0.08 * Math.sin(t * Math.PI * 4), 0]);
  const lunge = loop(0.7, (t) => {
    const k = Math.sin(Math.PI * Math.min(1, t / 0.6));
    return [0, HOVER - 0.25 * k, 0.9 * k];
  }, 14);
  const flinch = loop(0.4, (t) => [0.2 * Math.sin(t * Math.PI * 6) * (1 - t), HOVER + 0.1 * (1 - t), -0.3 * Math.sin(Math.PI * t)], 12);
  const out = loop(1.2, (t) => [0, HOVER - 1.2 * t * t, 0], 12);
  const fade = loop(1.2, (t) => { const k = Math.max(0.001, 1 - t); return [k, k, k]; }, 12);
  const clipsOf = {
    idle: new THREE.AnimationClip('idle', 3.2, [track('position', bob.times, bob.values)]),
    walk: new THREE.AnimationClip('walk', 0.8, [track('position', dart.times, dart.values)]),
    attack: new THREE.AnimationClip('attack', 0.7, [track('position', lunge.times, lunge.values)]),
    hit: new THREE.AnimationClip('hit', 0.4, [track('position', flinch.times, flinch.values)]),
    death: new THREE.AnimationClip('death', 1.2, [track('position', out.times, out.values), track('scale', fade.times, fade.values)]),
  };
  const mixer = new THREE.AnimationMixer(group);
  const actions = {};
  const clips = {};
  for (const [name, clip] of Object.entries(clipsOf)) {
    const action = mixer.clipAction(clip);
    clips[name] = clip.duration;
    if (LOOPED_CLIPS.has(name)) {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.time = strHash(proto.short, 13) * clip.duration;
      action.setEffectiveWeight(name === 'idle' ? 1 : 0);
      action.play();
    } else {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.setEffectiveWeight(0);
    }
    actions[name] = action;
  }
  mixer.update(0);
  group.userData.footprint = { length: 0.3, width: 0.3 };
  // Offered to the light pool: it reads where the wisp is now, not where it
  // was reset, and it is out by day like every other outdoor light.
  const light = {
    get x() { return group.position.x + core.position.x; },
    get y() { return group.position.y + core.position.y; },
    get z() { return group.position.z + core.position.z; },
    color: colour.getHex(), intensity: 5, radius: 8, flicker: true, outdoor: true,
  };
  return {
    group, headGroup: null, height: HOVER + 0.25, scale: 1, mixer, actions, clips,
    stride: { walk: 1.6 }, hitFrame: { attack: 0.55 }, weapon: null, archetype: 'wisp', legs: null, light,
  };
}

function buildBoxBeast(spec, proto) {
  const [shoulder, length, kind, colour] = spec;
  const tint = new THREE.Color(colour);
  const dark = tint.clone().multiplyScalar(0.7).getHex();
  const parts = [];
  const legs = [];
  const group = new THREE.Group();
  const r = shoulder * 0.34;

  if (kind === 'bird') {
    pushPart(parts, G.sphere(r * 1.5, 10), colour, at(0, shoulder * 0.62, 0, 0, 0, 0, 1, 0.95, 1.5));
    pushPart(parts, G.sphere(r * 0.85, 10), colour, at(0, shoulder * 0.92, length * 0.3));
    pushPart(parts, G.cone(r * 0.32, r * 0.9, 6), 0xc8a13c,
      at(0, shoulder * 0.9, length * 0.42, Math.PI / 2, 0, 0));
    pushPart(parts, G.cone(r * 1.1, length * 0.55, 5), dark,
      at(0, shoulder * 0.66, -length * 0.42, -Math.PI / 2.2, 0, 0));
    for (const side of [-1, 1]) {
      pushPart(parts, G.sphere(r * 0.9, 8), dark,
        at(side * r * 1.1, shoulder * 0.68, 0, 0, 0, 0, 0.35, 0.9, 1.5));
    }
  } else {
    pushPart(parts, G.capsule(r, length * 0.55, 9), colour,
      at(0, shoulder, 0, Math.PI / 2, 0, 0));
    pushPart(parts, G.sphere(r * 0.95, 10), colour, at(0, shoulder * 1.08, length * 0.42));
    pushPart(parts, G.capsule(r * 0.42, r * 0.7, 7), dark,
      at(0, shoulder * 0.96, length * 0.58, Math.PI / 2, 0, 0));
    for (const side of [-1, 1]) {
      pushPart(parts, G.cone(r * 0.34, r * 0.7, 5), dark,
        at(side * r * 0.5, shoulder * 1.32, length * 0.36));
    }
    pushPart(parts, G.capsule(r * 0.22, length * 0.34, 6), dark,
      at(0, shoulder * 1.05, -length * 0.5, -0.7, 0, 0));
  }

  const bodyMesh = new THREE.Mesh(mergeGeometries(parts, false), figureMaterial);
  bodyMesh.castShadow = true;
  group.add(bodyMesh);

  // Legs are their own groups so they can swing from the walk speed.
  const legLen = kind === 'bird' ? shoulder * 0.38 : shoulder * 0.62;
  const stance = kind === 'bird' ? [[0, 0]] : [[-1, 1], [1, 1], [-1, -1], [1, -1]];
  const pairs = kind === 'bird' ? [[-1, 0], [1, 0]] : stance;
  for (const [sx, sz] of pairs) {
    const leg = new THREE.Group();
    leg.position.set(sx * r * 0.62, shoulder - r * 0.2, sz * length * 0.3);
    const geo = [];
    pushPart(geo, G.capsule(r * 0.2, legLen * 0.8, 6), dark, at(0, -legLen / 2, 0));
    const mesh = new THREE.Mesh(mergeGeometries(geo, false), figureMaterial);
    mesh.castShadow = true;
    leg.add(mesh);
    group.add(leg);
    legs.push(leg);
  }

  return { group, headGroup: null, height: shoulder * 1.5, scale: 1, mixer: null, actions: null, legs };
}

function buildFigure(proto) {
  const t = figureTraits(proto);
  const body = [];
  const head = [];
  const metal = [];
  const s = t.scale;
  const hip = 0.95 * s;
  const shoulder = 1.5 * s;

  pushPart(body, G.capsule(0.11 * s, 0.62 * s), t.cloth, at(-0.14 * s, hip - 0.42 * s, 0));
  pushPart(body, G.capsule(0.11 * s, 0.62 * s), t.cloth, at(0.14 * s, hip - 0.42 * s, 0));
  pushPart(body, G.box(0.26 * s, 0.1 * s, 0.34 * s), 0x2c231b, at(-0.14 * s, 0.05 * s, 0.04 * s));
  pushPart(body, G.box(0.26 * s, 0.1 * s, 0.34 * s), 0x2c231b, at(0.14 * s, 0.05 * s, 0.04 * s));

  // torso
  pushPart(body, G.capsule(0.2 * s, 0.42 * s), t.cloth, at(0, hip + 0.2 * s, 0, 0, 0, 0, 1.15, 1, 0.8));
  if (t.robe) pushPart(body, G.cone(0.42 * s, 1.15 * s, 12), t.cloth, at(0, hip - 0.32 * s, 0));
  if (t.apron) pushPart(body, G.box(0.36 * s, 0.6 * s, 0.05 * s), 0xd8cdb4, at(0, hip + 0.02 * s, 0.19 * s));
  if (t.cloak) pushPart(body, G.cone(0.36 * s, 0.95 * s, 10), t.trim, at(0, hip + 0.12 * s, -0.1 * s, 0.12));

  // arms
  for (const side of [-1, 1]) {
    pushPart(body, G.capsule(0.075 * s, 0.5 * s), t.cloth,
      at(side * 0.29 * s, shoulder - 0.42 * s, 0, 0, 0, side * 0.1));
    pushPart(body, G.sphere(0.075 * s, 8), t.skin, at(side * 0.32 * s, shoulder - 0.72 * s, 0));
  }

  // head
  pushPart(head, G.capsule(0.115 * s, 0.08 * s), t.skin, at(0, 0, 0, 0, 0, 0, 1, 1.05, 0.95));
  pushPart(head, G.box(0.06 * s, 0.03 * s, 0.03 * s), 0x1b1613, at(-0.05 * s, 0.03 * s, 0.11 * s));
  pushPart(head, G.box(0.06 * s, 0.03 * s, 0.03 * s), 0x1b1613, at(0.05 * s, 0.03 * s, 0.11 * s));
  if (t.beard) pushPart(head, G.sphere(0.1 * s, 8), 0x9a9188, at(0, -0.08 * s, 0.05 * s, 0, 0, 0, 1, 0.8, 0.8));
  else if (t.hair) pushPart(head, G.sphere(0.125 * s, 10), 0x2e241c, at(0, 0.03 * s, -0.01 * s, 0, 0, 0, 1, 0.85, 1));
  if (t.hood) pushPart(head, G.cone(0.19 * s, 0.34 * s, 10), t.cloth, at(0, 0.06 * s, -0.03 * s, -0.25));
  if (t.helmet) pushPart(metal, G.sphere(0.145 * s, 10), t.trim, at(0, 0.05 * s, 0, 0, 0, 0, 1, 0.85, 1));

  // hand-held gear
  const hand = new THREE.Vector3(0.34 * s, shoulder - 0.78 * s, 0.06 * s);
  switch (t.weapon) {
    case 'spear':
      pushPart(body, G.cylinder(0.03 * s, 0.03 * s, 2.1 * s, 6), 0x53402c, at(hand.x, hand.y + 0.75 * s, hand.z));
      pushPart(metal, G.cone(0.07 * s, 0.3 * s, 6), 0xb8bcc0, at(hand.x, hand.y + 1.9 * s, hand.z));
      break;
    case 'staff':
      pushPart(body, G.cylinder(0.035 * s, 0.045 * s, 1.9 * s, 6), 0x4a3a26, at(hand.x, hand.y + 0.7 * s, hand.z, 0, 0, 0.06));
      pushPart(metal, G.sphere(0.09 * s, 10), 0x9fd8e6, at(hand.x + 0.06 * s, hand.y + 1.66 * s, hand.z));
      break;
    case 'hammer':
      pushPart(body, G.cylinder(0.035 * s, 0.035 * s, 0.7 * s, 6), 0x53402c, at(hand.x, hand.y - 0.2 * s, hand.z));
      pushPart(metal, G.box(0.2 * s, 0.16 * s, 0.16 * s), 0x6f7377, at(hand.x, hand.y - 0.55 * s, hand.z));
      break;
    case 'axe':
      pushPart(body, G.cylinder(0.04 * s, 0.04 * s, 1.5 * s, 6), 0x4a3a26, at(hand.x, hand.y + 0.4 * s, hand.z));
      pushPart(metal, G.box(0.06 * s, 0.42 * s, 0.3 * s), 0xa9adb2, at(hand.x + 0.1 * s, hand.y + 1.05 * s, hand.z));
      break;
    case 'sword':
      pushPart(metal, G.box(0.055 * s, 0.9 * s, 0.14 * s), 0xc2c6cb, at(hand.x, hand.y - 0.4 * s, hand.z));
      pushPart(body, G.box(0.05 * s, 0.16 * s, 0.09 * s), 0x3a2b1d, at(hand.x, hand.y + 0.12 * s, hand.z));
      break;
    default: break;
  }
  if (t.shield) {
    pushPart(metal, G.cylinder(0.28 * s, 0.28 * s, 0.06 * s, 12), 0x7a5a3a,
      at(-0.4 * s, shoulder - 0.55 * s, 0.1 * s, Math.PI / 2, 0, 0.25));
  }

  const group = new THREE.Group();
  const bodyMesh = new THREE.Mesh(mergeGeometries(body, false), figureMaterial);
  bodyMesh.castShadow = true;
  group.add(bodyMesh);
  if (metal.length) {
    const metalMesh = new THREE.Mesh(mergeGeometries(metal, false), metalMaterial);
    metalMesh.castShadow = true;
    group.add(metalMesh);
  }
  const headGroup = new THREE.Group();
  headGroup.position.set(0, shoulder + 0.12 * s, 0);
  const headMesh = new THREE.Mesh(mergeGeometries(head, false), figureMaterial);
  headMesh.castShadow = true;
  headGroup.add(headMesh);
  group.add(headGroup);

  return { group, headGroup, height: shoulder + 0.35 * s, scale: s };
}

// ---------------------------------------------------------------- objects ----

const propMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 });
const shinyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.9 });
const glassMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.75,
});

function buildObject(proto) {
  const parts = []; const metal = []; const glass = [];
  const seed = strHash(proto.keywords, proto.vnum);
  const wood = 0x6b4d31;

  switch (proto.itemType) {
    case ITEM.WEAPON:
      pushPart(metal, G.box(0.05, 0.95, 0.12), 0xc4c8cd, at(0, 0.55, 0, 0, 0, 1.3));
      pushPart(parts, G.box(0.05, 0.2, 0.08), 0x3a2b1d, at(-0.42, 0.12, 0, 0, 0, 1.3));
      break;
    case ITEM.ARMOR:
      pushPart(metal, G.capsule(0.24, 0.2, 10), 0x8d9298, at(0, 0.3, 0, 0.3, 0, 0, 1.1, 1, 0.75));
      break;
    case ITEM.CONTAINER:
      pushPart(parts, G.box(0.75, 0.45, 0.5), wood, at(0, 0.22, 0));
      pushPart(metal, G.box(0.78, 0.06, 0.53), 0x4a4a4a, at(0, 0.45, 0));
      pushPart(metal, G.box(0.08, 0.12, 0.55), 0x6a6a6a, at(0, 0.3, 0));
      break;
    case ITEM.DRINK_CON:
      pushPart(parts, G.cylinder(0.28, 0.24, 0.7, 12), wood, at(0, 0.35, 0));
      pushPart(metal, G.cylinder(0.29, 0.29, 0.05, 12), 0x50504a, at(0, 0.5, 0));
      pushPart(metal, G.cylinder(0.29, 0.29, 0.05, 12), 0x50504a, at(0, 0.2, 0));
      break;
    case ITEM.POTION: case ITEM.PILL:
      pushPart(glass, G.sphere(0.12, 10), 0x6fd0c0, at(0, 0.14, 0));
      pushPart(glass, G.cylinder(0.04, 0.05, 0.12, 8), 0x6fd0c0, at(0, 0.29, 0));
      pushPart(parts, G.cylinder(0.045, 0.045, 0.05, 8), 0x6b4a2c, at(0, 0.37, 0));
      break;
    case ITEM.SCROLL:
      pushPart(parts, G.cylinder(0.06, 0.06, 0.42, 10), 0xd9cba6, at(0, 0.07, 0, 0, 0, Math.PI / 2));
      break;
    case ITEM.WAND: case ITEM.STAFF:
      pushPart(parts, G.cylinder(0.035, 0.045, 1.1, 8), 0x4a3a26, at(0, 0.55, 0, 0, 0, 0.1));
      pushPart(metal, G.sphere(0.08, 10), 0x9fd8e6, at(0.06, 1.1, 0));
      break;
    case ITEM.TREASURE: case ITEM.MONEY:
      for (let i = 0; i < 7; i++) {
        const a = seed * 6 + i;
        pushPart(metal, G.cylinder(0.07, 0.07, 0.02, 10), 0xd8b445,
          at(Math.cos(a) * 0.12, 0.02 + i * 0.012, Math.sin(a) * 0.12, 0, a, 0));
      }
      break;
    case ITEM.FOUNTAIN:
      pushPart(parts, G.cylinder(1.5, 1.7, 0.55, 20), 0x8e8a80, at(0, 0.27, 0));
      pushPart(parts, G.cylinder(1.25, 1.25, 0.5, 20), 0x6d6a63, at(0, 0.55, 0));
      pushPart(parts, G.cylinder(0.22, 0.3, 1.1, 12), 0x9a968c, at(0, 1.0, 0));
      pushPart(parts, G.sphere(0.34, 12), 0xa8a49a, at(0, 1.6, 0));
      break;
    case ITEM.FURNITURE:
      pushPart(parts, G.box(1.6, 0.12, 0.8), wood, at(0, 0.85, 0));
      for (const [ox, oz] of [[-0.7, -0.3], [0.7, -0.3], [-0.7, 0.3], [0.7, 0.3]]) {
        pushPart(parts, G.box(0.1, 0.85, 0.1), 0x4a3421, at(ox, 0.42, oz));
      }
      break;
    case ITEM.LIGHT:
      pushPart(parts, G.cylinder(0.06, 0.08, 0.5, 8), 0x4a3a26, at(0, 0.25, 0));
      pushPart(parts, G.sphere(0.1, 8), 0xffb066, at(0, 0.55, 0));
      break;
    case ITEM.FOOD:
      pushPart(parts, G.sphere(0.16, 10), 0xb98a4e, at(0, 0.15, 0, 0, 0, 0, 1.2, 0.7, 1));
      break;
    case ITEM.KEY:
      pushPart(metal, G.cylinder(0.02, 0.02, 0.28, 6), 0x9a8b5a, at(0, 0.05, 0, 0, 0, Math.PI / 2));
      pushPart(metal, G.cylinder(0.06, 0.06, 0.02, 10), 0x9a8b5a, at(-0.16, 0.05, 0, Math.PI / 2, 0, 0));
      break;
    case ITEM.CORPSE_NPC: case ITEM.CORPSE_PC: case ITEM.TRASH:
      pushPart(parts, G.capsule(0.2, 0.6, 8), 0x5a5248, at(0, 0.2, 0, 0, seed * 3, Math.PI / 2));
      break;
    case ITEM.BOAT:
      pushPart(parts, G.capsule(0.6, 2.2, 8), wood, at(0, 0.4, 0, 0, 0, Math.PI / 2, 1, 1, 0.5));
      break;
    default:
      pushPart(parts, G.box(0.35, 0.35, 0.35), 0x7a6a55, at(0, 0.18, 0, 0, seed * 3, 0));
      break;
  }

  const group = new THREE.Group();
  if (parts.length) group.add(new THREE.Mesh(mergeGeometries(parts, false), propMaterial));
  if (metal.length) group.add(new THREE.Mesh(mergeGeometries(metal, false), shinyMaterial));
  if (glass.length) group.add(new THREE.Mesh(mergeGeometries(glass, false), glassMaterial));
  for (const child of group.children) { child.castShadow = true; child.receiveShadow = true; }
  return group;
}

// ------------------------------------------------------------------ flame ----

// Billboarded: the quad is built in view space around the instance origin, so
// a flame always faces you however you walk around the sconce.
const FLAME_VERT = `
  attribute float seed;
  varying vec2 vUv;
  varying float vSeed;
  uniform float time;
  void main() {
    vUv = uv;
    vSeed = seed;
    vec3 pos = position;
    float flick = sin(time * 11.0 + seed * 30.0) * 0.5 + sin(time * 17.0 + seed * 11.0) * 0.5;
    pos.x += flick * 0.05 * uv.y;
    pos.y *= 1.0 + flick * 0.14;
    float scale = length(instanceMatrix[0].xyz);
    vec4 origin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec4 mv = modelViewMatrix * origin;
    mv.xy += pos.xy * scale;
    gl_Position = projectionMatrix * mv;
  }`;

const FLAME_FRAG = `
  varying vec2 vUv;
  varying float vSeed;
  uniform float time;
  void main() {
    vec2 p = vUv - vec2(0.5, 0.0);
    float taper = smoothstep(1.0, 0.15, vUv.y);
    float body = 1.0 - smoothstep(0.0, 0.34 * taper, abs(p.x));
    float alpha = body * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.1, vUv.y);
    if (alpha < 0.02) discard;
    vec3 hot = vec3(1.0, 0.8, 0.42);
    vec3 mid = vec3(1.0, 0.55, 0.16);
    vec3 cool = vec3(0.75, 0.16, 0.03);
    vec3 colour = mix(hot, mid, smoothstep(0.0, 0.5, vUv.y));
    colour = mix(colour, cool, smoothstep(0.45, 1.0, vUv.y));
    gl_FragColor = vec4(colour * (1.6 + sin(time * 13.0 + vSeed * 20.0) * 0.25), alpha);
  }`;

function makeFlames(count) {
  const geo = new THREE.PlaneGeometry(0.34, 0.62);
  geo.translate(0, 0.31, 0);
  const material = new THREE.ShaderMaterial({
    vertexShader: FLAME_VERT,
    fragmentShader: FLAME_FRAG,
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.frustumCulled = false;
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) seeds[i] = Math.random();
  mesh.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
  return { mesh, material };
}

// ----------------------------------------------------------------- embers ----

/**
 * Sparks going up off an open fire: tiny billboards that rise, drift and go
 * out, all of it in the vertex shader off one clock, so a fire costs one
 * instanced draw for every ember in the town and no script at all. World-
 * sized quads rather than points, so they need no pixel scale from the
 * composer's resolution.
 */
const EMBER_VERT = `
  attribute float seed;
  uniform float time;
  varying float vHeat;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    float life = fract(time * (0.3 + seed * 0.35) + seed * 7.13);
    float a = seed * 43.0;
    vec4 origin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 p = origin.xyz;
    p.y += life * (1.6 + fract(seed * 5.3) * 2.2);
    p.x += (sin(a + time * 1.9 + life * 6.0) * 0.18 + cos(a) * 0.35) * life;
    p.z += (cos(a * 1.3 + time * 1.4 + life * 5.0) * 0.18 + sin(a) * 0.35) * life;
    vHeat = (1.0 - life) * smoothstep(0.0, 0.06, life);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    mv.xy += position.xy * (0.028 + 0.02 * fract(seed * 13.0)) * (0.4 + vHeat * 0.6);
    gl_Position = projectionMatrix * mv;
  }`;

const EMBER_FRAG = `
  varying float vHeat;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.35, 1.0, d)) * vHeat;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(1.0, 0.42 + 0.38 * vHeat, 0.1) * 2.4, a);
  }`;

function makeEmbers(origins, per = 26) {
  const count = origins.length * per;
  const material = new THREE.ShaderMaterial({
    vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG, uniforms: { time: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const seeds = new Float32Array(count);
  const m = new THREE.Matrix4();
  origins.forEach((o, i) => {
    for (let k = 0; k < per; k++) {
      const j = i * per + k;
      seeds[j] = strHash(`${o.x},${o.z}`, k + 300);
      mesh.setMatrixAt(j, m.makeTranslation(o.x, o.y, o.z));
    }
  });
  mesh.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
  mesh.instanceMatrix.needsUpdate = true;
  return { mesh, material };
}

// ------------------------------------------------------- contact shadows ----

/**
 * Figures are deliberately kept out of the sun's shadow map -- they are skinned
 * meshes, so each one there costs a second skinning pass -- which left every
 * person in the town standing on nothing. Without a contact shadow the eye
 * files a figure as a layer composited over the scene rather than as something
 * occupying it, and no amount of work on the figure itself repairs that.
 *
 * So: soft ellipses laid flat, all of them in a single InstancedMesh, which
 * costs one draw call for the whole town.
 *
 * Two per figure, because one cannot do both jobs. A single ellipse stretched
 * away from the sun spreads its density over its whole length, so the part that
 * matters -- the hand's-breadth where the boot meets the paving -- ends up
 * fainter the longer the shadow gets. Measured, one ellipse darkened 0.04% of
 * the frame by a mean of 6 luma, which is why a review looking straight at a
 * pair of feet reported no contact shadow at all. So: a tight dense patch under
 * the feet that never stretches, and a long faint smear away from the sun that
 * is only ever the cast shadow. The patch is the contact; the smear is the sun.
 */
function shadowAlphaTexture(size = 64) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const r = Math.hypot(u, v);
      const t = Math.max(0, 1 - r);
      // smoothstep, so the edge has no ring and the core stays dense
      const a = t * t * (3 - 2 * t);
      const i = (y * size + x) * 4;
      data[i] = 255; data[i + 1] = a * 255; data[i + 2] = 255; data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function makeContactShadows(count, opacity, renderOrder) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);   // flat, normal up, local +Z is the length
  const material = new THREE.MeshBasicMaterial({
    color: 0x000000,
    alphaMap: shadowAlphaTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    fog: false,
    // The quad sits a centimetre over the floor it darkens; the offset keeps it
    // off the z-buffer's toes on ground that isn't perfectly flat.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.layers.set(OVERLAY_LAYER); // kept out of the AO prepass, see makeLabel
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

// ------------------------------------------------------------------ water ----

const WATER_VERT = `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

// Water has no light of its own here: it is the sky, bent through a surface.
// So every dial below is a way of saying how much of the sky is showing and
// how bright that sky is, and `setSky()` is what feeds them. At their defaults
// they are the constants this shader shipped with, so a viewer that never
// calls the setter renders exactly what it always did.
const WATER_FRAG = `
  uniform float time;
  uniform vec3 shallow;
  uniform vec3 deep;
  uniform vec3 skyColour;
  uniform float skyMix;
  uniform float skyGain;
  uniform float bodySky;
  uniform float chop;
  uniform float glint;
  varying vec3 vWorld;
  varying vec2 vUv;
  float wave(vec2 p, float t) {
    return sin(p.x * 1.7 + t) * 0.5 + sin(p.y * 2.3 - t * 1.3) * 0.3 + sin((p.x + p.y) * 3.1 + t * 0.7) * 0.2;
  }
  void main() {
    vec2 p = vWorld.xz * 0.35;
    float h = wave(p, time * 1.1);
    vec2 grad = vec2(
      wave(p + vec2(0.06, 0.0), time * 1.1) - h,
      wave(p + vec2(0.0, 0.06), time * 1.1) - h);
    vec3 normal = normalize(vec3(-grad.x * 6.0 * chop, 1.0, -grad.y * 6.0 * chop));
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
    // What the sheet is reflecting. skyColour is a *tone*; skyGain is how
    // bright that tone stands in the frame, which is the whole difference
    // between a deck that is lighting the town and a swatch of grey paint.
    vec3 above = skyColour * skyGain;
    float mirror = clamp(fresnel * skyMix, 0.0, 0.9);
    // The body is not a colour of its own either -- it is the same light on
    // its way back up, minus what the water took out of it. Under a flat deck
    // that leaves hardly any tint, which is why a real overcast river reads
    // grey and not teal; and with no sun to shade them the waves have nothing
    // to say either, so chop flattens the tint and the surface together.
    vec3 body = mix(mix(deep, shallow, 0.5 + 0.5 * h * chop), above, bodySky);
    vec3 colour = mix(body, above, mirror);
    float spec = pow(max(dot(reflect(-viewDir, normal), normalize(vec3(0.4, 0.8, 0.2))), 0.0), 48.0);
    gl_FragColor = vec4(colour + spec * glint, 0.88);
  }`;

// ------------------------------------------------------------------ doors ----

/**
 * Every modelled door leaf in the world, drawn as one instanced mesh per
 * primitive rather than three meshes a leaf. From the marsh looking east, 93
 * leaves in the frustum were 279 draws a pass, twice over with the AO
 * prepass: a fifth of the frame's calls for doors, nearly all of them behind
 * a facade two hundred metres off. The pivots stay in the scene graph --
 * they are what the game swings -- and their leaves stop drawing; each
 * swing rewrites that door's instances.
 *
 * The right-hand leaf is the left one mirrored, and three picks the winding
 * from the object's matrix, not the instance's: mirrored leaves get meshes of
 * their own, flipped as a whole, with the flip taken back out of every
 * instance.
 */
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);

function instanceDoorLeaves(doors, group) {
  group.updateMatrixWorld(true);
  const kinds = new Map(); // primitive + handedness -> { mesh, slots }
  const slots = new Map(); // door -> [{ source, kind, index }]
  for (const door of doors) {
    for (const pivot of door.pivots) {
      pivot.node.traverse((mesh) => {
        const primitive = mesh.userData.doorPrimitive;
        if (!primitive) return;
        const mirrored = mesh.matrixWorld.determinant() < 0;
        const key = `${primitive.geometry.uuid}|${primitive.material.uuid}|${mirrored}|${door.buried}`;
        if (!kinds.has(key)) kinds.set(key, { primitive, mirrored, buried: door.buried, sources: [] });
        const kind = kinds.get(key);
        if (!slots.has(door)) slots.set(door, []);
        slots.get(door).push({ source: mesh, kind, index: kind.sources.length });
        kind.sources.push(mesh);
        mesh.visible = false;
      });
    }
  }
  const m = new THREE.Matrix4();
  const write = (slot) => {
    m.copy(slot.source.matrixWorld);
    if (slot.kind.mirrored) m.premultiply(MIRROR);
    slot.kind.mesh.setMatrixAt(slot.index, m);
    slot.kind.mesh.instanceMatrix.needsUpdate = true;
  };
  for (const kind of kinds.values()) {
    // A leaf takes no shadow, so underground it must not take the sun either.
    const material = kind.buried ? buriedTwin(kind.primitive.material, { sunless: true }) : kind.primitive.material;
    const mesh = new THREE.InstancedMesh(kind.primitive.geometry, material, kind.sources.length);
    mesh.name = 'door leaves';
    // As the leaves they stand for: casting, not receiving.
    mesh.castShadow = true;
    if (kind.mirrored) mesh.scale.x = -1;
    kind.mesh = mesh;
    group.add(mesh);
  }
  for (const list of slots.values()) for (const slot of list) write(slot);
  for (const kind of kinds.values()) kind.mesh.computeBoundingSphere();
  return {
    update(door) {
      const list = slots.get(door);
      if (!list) return;
      for (const p of door.pivots) p.node.updateMatrixWorld(true);
      for (const slot of list) write(slot);
    },
  };
}

// --------------------------------------------------------------- fountain ----

/**
 * A fountain's water, as water rather than as the river's shader cut into a
 * disc. That shader is a sky tone laid over a teal body, which is right for a
 * reach of river seen at a slant and wrong for a basin a metre off: from
 * above it has no sky to show, so it read as a flat teal plate -- "a flat
 * teal disc", at night more than ever, when the only light on it is the lamp
 * beside it and the shader cannot see lamps at all.
 *
 * The model (tools/blender/props.py `build_fountain`) is a tazza fountain,
 * and the water tells one story through it: a jet out of the finial falls
 * back into the bowl, the bowl spills over its lip all round, and the spill
 * lands in a ring in the basin, which is where the basin's rings and foam
 * are. Looking down you see into the water, and at a slant it is a mirror
 * (Fresnel, in the surface's alpha); the floor under it carries the sun's
 * caustics, from the direct light alone, so they go with the sun and the
 * shadows and are gone at night and under cloud. The old model's basin was a
 * solid drum with the water a film on its cap, and four thin jets that read
 * as glass rods.
 */
/** The basin's water above the fountain's floor, and its octagon to the corner inside. */
const BASIN_WATER = 0.62;
const BASIN_CORNER = 1.025;
const BASIN_FLOOR = 0.10;
/** The tazza's water, brimming at its lip, and how far across it is inside. */
const TAZZA_WATER = 1.935;
const TAZZA_R = 0.603;
/** The spill: off the water at the lip, over the bead, then falling. */
const SPILL_PATH = [[0.612, 1.951], [0.645, 1.949], [0.667, 1.933]];
const SPILL_OFF = [0.676, 1.90];
/** Outward and downward speed as it leaves the bead (m/s). */
const SPILL_V = [0.25, 0.3];
const SPILLS = 48;
const NOZZLE = 2.16;
const JET_RISE = 0.34;

const fall = (h, vy) => (-vy + Math.sqrt(vy * vy + 2 * 9.81 * h)) / 9.81;
/** Where the spill lands in the basin, from its own flight. */
const SPILL_T = fall(SPILL_OFF[1] - BASIN_WATER, SPILL_V[1]);
const SPILL_LAND = SPILL_OFF[0] + SPILL_V[0] * SPILL_T;

const FOUNT_GLSL = `
  float fhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float fnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fhash(i), fhash(i + vec2(1.0, 0.0)), f.x), mix(fhash(i + vec2(0.0, 1.0)), fhash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

/**
 * The surface: rings born where the water lands -- each one a single wave
 * running out and dying, born again at its own rate -- over a faint chop.
 * The old surface was standing sine rings, which read as circles cut into
 * glass. `ring` is how far out the water lands, `foam` how much white it
 * churns up there.
 */
function rippled(time, centre, ring, { foam = 0, alpha = 0.5 } = {}) {
  const material = new THREE.MeshStandardMaterial({
    color: 0x0d1d1a, roughness: 0.05, metalness: 0, transparent: true, opacity: 1, envMapIntensity: 1.2,
  });
  material.name = 'fountainwater';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.uniforms.fountC = { value: new THREE.Vector3(centre.x, centre.y, ring) };
    shader.uniforms.fountFoam = { value: foam };
    shader.uniforms.fountAlpha = { value: alpha };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFount;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFount = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float time;
        uniform vec3 fountC;
        uniform float fountFoam;
        uniform float fountAlpha;
        varying vec3 vFount;
        ${FOUNT_GLSL}
        float fountHeight(vec2 p) {
          vec2 q = p - fountC.xy;
          float h = 0.0;
          for (int i = 0; i < 20; i++) {
            float fi = float(i);
            float a = fi * 0.31415927 + (fhash(vec2(fi, 1.0)) - 0.5) * 0.25;
            vec2 o = vec2(cos(a), -sin(a)) * fountC.z * (0.92 + 0.16 * fhash(vec2(fi, 2.0)));
            float period = 0.5 + 0.6 * fhash(vec2(fi, 3.0));
            float age = fract(time / period + fhash(vec2(fi, 4.0))) * period;
            float d = length(q - o) - (0.03 + age * 0.5);
            h += exp(-d * d * 900.0) * exp(-age * 3.2) * cos(d * 70.0) * 0.005;
          }
          h += (sin(q.x * 13.0 + time * 1.7) * sin(q.y * 15.0 - time * 1.3)
            + 0.5 * sin((q.x + q.y) * 23.0 - time * 2.3)) * 0.0011;
          return h;
        }
        float fountFroth(vec2 p) {
          vec2 q = p - fountC.xy;
          float band = smoothstep(0.13, 0.0, abs(length(q) - fountC.z));
          float churn = fnoise(q * 22.0 + vec2(time * 0.9, -time * 0.7)) * 0.6 + fnoise(q * 47.0 - time * 1.9) * 0.4;
          return fountFoam * band * smoothstep(0.42, 0.78, churn + 0.25 * band);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float froth = fountFroth(vFount.xz);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.83, 0.82), froth);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.55, froth);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 p = vFount.xz;
          float e = 0.004;
          float h = fountHeight(p);
          vec3 up = normalize(vec3(-(fountHeight(p + vec2(e, 0.0)) - h) / e, 1.0, -(fountHeight(p + vec2(0.0, e)) - h) / e));
          normal = normalize((viewMatrix * vec4(up, 0.0)).xyz);
        }`)
      .replace('#include <opaque_fragment>', `
        {
          // Schlick, water's F0 0.02: you see into it looking down and the
          // sky on it at a slant.
          float c = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float fres = 0.02 + 0.98 * pow(1.0 - c, 5.0);
          diffuseColor.a = max(mix(fountAlpha, 1.0, fres), froth * 0.92);
        }
        #include <opaque_fragment>`);
  };
  honourEnv(material);
  return material;
}

/**
 * The sun's caustics on the basin floor: added light, shaped by the surface
 * above, from the direct lights only -- so the shadow map decides where they
 * fall, and with no sun (night, overcast) there is next to nothing to add.
 */
function caustics(time) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, envMapIntensity: 0,
  });
  material.name = 'fountaincaustics';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFount;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFount = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float time;
        varying vec3 vFount;
        // Dave Hoskins' tileable caustic; a tile of it is 0.5 m of floor, so
        // its cells are a hand across. At 2.2 m they were soft blobs.
        float fountCaustic(vec2 uv, float t) {
          vec2 p = mod(uv * 6.2831853, 6.2831853) - 250.0;
          vec2 i = p;
          float c = 1.0;
          for (int n = 0; n < 4; n++) {
            float tn = t * (1.0 - (3.5 / float(n + 1)));
            i = p + vec2(cos(tn - i.x) + sin(tn + i.y), sin(tn - i.y) + cos(tn + i.x));
            c += 1.0 / length(vec2(p.x / (sin(i.x + tn) / 0.005), p.y / (cos(i.y + tn) / 0.005)));
          }
          c /= 4.0;
          c = 1.17 - pow(c, 1.4);
          return pow(abs(c), 8.0);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= fountCaustic(vFount.xz / 0.5, time * 0.6) * 1.2;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse = vec3(0.0);
        reflectedLight.indirectSpecular = vec3(0.0);`);
  };
  return material;
}

/**
 * Falling water: thin streams that run in lumps and, as they fall, part into
 * threads and drops. `aSpill` is (across 0-1, metres along, how far down 0-1)
 * and `aSeed` keeps neighbouring streams out of step. One material for the
 * spill and the jet: the jet's `along` runs upward, so its lumps rise.
 */
function streamMaterial(time) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xdcebee, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.78,
    depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.3,
  });
  material.name = 'fountainfall';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aSpill;\nattribute float aSeed;\nvarying vec3 vSpill;\nvarying float vSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpill = aSpill;\nvSeed = aSeed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float time;
        varying vec3 vSpill;
        varying float vSeed;
        ${FOUNT_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float across = vSpill.x; float along = vSpill.y; float down = vSpill.z;
          float edge = pow(max(sin(3.14159265 * across), 0.0), 0.6);
          // The phase is where the water is in its flight minus the clock:
          // the stream's points are even steps of its flight, so down is that
          // time. A speed that varied along the stream, time * (1.6 +
          // 1.4 * down), drifted further out of step every second and after
          // about one the lumps crept upward.
          float lump = fnoise(vec2(across * 2.5 + vSeed * 17.0, (down * 0.6 - time) * 12.0));
          float thread = 0.65 + 0.35 * sin(across * 17.0 + vSeed * 9.0 + along * 3.0);
          float parted = smoothstep(0.2 + down * 0.45, 0.45 + down * 0.4, lump);
          diffuseColor.a *= edge * thread * mix(1.0, parted, down);
        }`);
  };
  honourEnv(material);
  return material;
}

/** One stream as a ribbon along `points` ([x, y, z] world), facing `out`. */
function ribbon(points, out, width, seed) {
  const n = points.length;
  const pos = []; const nor = []; const spill = []; const seeds = []; const index = [];
  let along = 0;
  for (let k = 0; k < n; k++) {
    const p = points[k];
    if (k > 0) along += Math.hypot(p[0] - points[k - 1][0], p[1] - points[k - 1][1], p[2] - points[k - 1][2]);
    const w = width(k / (n - 1)) / 2;
    // Across the stream is along the lip, at right angles to `out`.
    const sx = -out.y; const sz = out.x;
    for (const side of [0, 1]) {
      const sgn = side ? 1 : -1;
      pos.push(p[0] + sx * w * sgn, p[1], p[2] + sz * w * sgn);
      nor.push(out.x, 0, out.y);
      spill.push(side, along, k / (n - 1));
      seeds.push(seed);
    }
    if (k > 0) {
      const a = (k - 1) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aSpill', new THREE.Float32BufferAttribute(spill, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  g.setIndex(index);
  return g;
}

/**
 * Drops thrown off where water meets water: each instance a small bead on
 * its own parabola, born again every `life` seconds, hidden once it is back
 * under `floor`. `aDrop` is (heading, outward speed, upward speed, phase).
 */
function drops(time, { count, centre, y0, r0, out, up, life, floor, size, seed }) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xe8f2f3, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.85, envMapIntensity: 1.4,
  });
  material.name = 'fountaindrops';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.uniforms.dropLife = { value: life };
    shader.uniforms.dropFloor = { value: floor - y0 };
    shader.uniforms.dropR0 = { value: r0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aDrop;\nuniform float time;\nuniform float dropLife;\nuniform float dropFloor;\nuniform float dropR0;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float age = fract(time / dropLife + aDrop.w) * dropLife;
          float y = aDrop.z * age - 4.905 * age * age;
          float r = dropR0 + aDrop.y * age;
          vec2 dir = vec2(cos(aDrop.x), -sin(aDrop.x));
          // Drawn out along its fall, and gone once it is back in the water.
          float vy = abs(aDrop.z - 9.81 * age);
          transformed *= vec3(1.0, 1.0 + vy * 0.9, 1.0) * step(dropFloor, y);
          transformed += vec3(dir.x * r, y, dir.y * r);
        }`);
  };
  honourEnv(material);
  const geometry = new THREE.IcosahedronGeometry(size, 0);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const rnd = mulberry(seed);
  const attr = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    attr[i * 4] = rnd() * Math.PI * 2;
    attr[i * 4 + 1] = out[0] + rnd() * (out[1] - out[0]);
    attr[i * 4 + 2] = up[0] + rnd() * (up[1] - up[0]);
    attr[i * 4 + 3] = rnd();
  }
  geometry.setAttribute('aDrop', new THREE.InstancedBufferAttribute(attr, 4));
  const identity = new THREE.Matrix4();
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, identity);
  mesh.position.set(centre.x, y0, centre.z);
  // Every bead sits at the instance's origin until the shader throws it.
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  return mesh;
}

/** A small seeded generator, so every boot throws the same drops. */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFountainWater(w) {
  const group = new THREE.Group();
  group.name = 'fountain water';
  const time = { value: 0 };
  const rotY = w.basin.rotY;
  const base = w.y - BASIN_WATER; // the fountain's own floor
  const centre = new THREE.Vector2(w.x, w.z);

  // The basin: an octagon like the stone round it, its corners at the
  // model's (props.py's octagons have a corner at angle 0).
  const lower = new THREE.Mesh(new THREE.CircleGeometry(BASIN_CORNER, 8).rotateX(-Math.PI / 2),
    rippled(time, centre, SPILL_LAND, { foam: 1, alpha: 0.42 }));
  lower.position.set(w.x, w.y, w.z);
  lower.rotation.y = rotY;
  lower.receiveShadow = true;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(BASIN_CORNER, 8).rotateX(-Math.PI / 2), caustics(time));
  floor.position.set(w.x, base + BASIN_FLOOR + 0.004, w.z);
  floor.rotation.y = rotY;
  floor.receiveShadow = true;
  floor.renderOrder = -1;
  const upper = new THREE.Mesh(new THREE.CircleGeometry(TAZZA_R, 32).rotateX(-Math.PI / 2),
    rippled(time, centre, 0.2, { alpha: 0.55 }));
  upper.position.set(w.x, base + TAZZA_WATER, w.z);
  upper.receiveShadow = true;
  group.add(floor, lower, upper);

  // The spill: a stream every 7.5 degrees, wide enough at the lip to be one
  // sheet and parting into threads as it falls and thins.
  const rnd = mulberry(Math.round(w.x * 31 + w.z * 17));
  const streams = [];
  for (let i = 0; i < SPILLS; i++) {
    const a = (i + (rnd() - 0.5) * 0.4) * (Math.PI * 2 / SPILLS);
    const out = new THREE.Vector2(Math.cos(a), -Math.sin(a));
    const vOut = SPILL_V[0] * (0.85 + rnd() * 0.3);
    const points = SPILL_PATH.map(([r, y]) => [w.x + out.x * r, base + y, w.z + out.y * r]);
    for (let k = 0; k <= 12; k++) {
      const t = (k / 12) * SPILL_T;
      const r = SPILL_OFF[0] + vOut * t;
      points.push([w.x + out.x * r, base + SPILL_OFF[1] - SPILL_V[1] * t - 4.905 * t * t, w.z + out.y * r]);
    }
    const wide = (Math.PI * 2 * 0.64 / SPILLS) * (1.1 + rnd() * 0.3);
    streams.push(ribbon(points, out, (f) => wide * (1 - 0.6 * Math.sqrt(f)), rnd()));
  }
  // The jet: a cone of water up out of the nozzle, its lumps rising.
  const jet = new THREE.CylinderGeometry(0.006, 0.013, JET_RISE, 10, 6, true);
  jet.translate(w.x, base + NOZZLE + JET_RISE / 2, w.z);
  {
    const p = jet.attributes.position;
    const spill = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const h = (p.getY(i) - base - NOZZLE) / JET_RISE;
      // Round a tube there is no edge to fade, so it is all middle.
      spill[i * 3] = 0.5; spill[i * 3 + 1] = h * JET_RISE; spill[i * 3 + 2] = h;
    }
    jet.setAttribute('aSpill', new THREE.BufferAttribute(spill, 3));
    jet.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(p.count).fill(0.37), 1));
    jet.deleteAttribute('uv');
  }
  streams.push(jet);
  const fallMesh = new THREE.Mesh(mergeGeometries(streams, false), streamMaterial(time));
  for (const g of streams) g.dispose();
  fallMesh.castShadow = false;
  group.add(fallMesh);

  // The jet breaks at its top into drops that fall back into the bowl, and
  // the spill throws drops up where it lands.
  const seed = Math.round(w.x * 13 + w.z * 7);
  group.add(drops(time, {
    count: 70, centre: new THREE.Vector3(w.x, 0, w.z), y0: base + NOZZLE + JET_RISE - 0.04, r0: 0.01,
    out: [0.15, 0.55], up: [0.1, 0.9], life: 0.6, floor: base + TAZZA_WATER, size: 0.009, seed,
  }));
  group.add(drops(time, {
    count: 90, centre: new THREE.Vector3(w.x, 0, w.z), y0: w.y, r0: SPILL_LAND,
    out: [-0.25, 0.3], up: [0.35, 0.95], life: 0.22, floor: w.y - 0.005, size: 0.007, seed: seed + 1,
  }));
  return {
    group,
    update(t) {
      time.value = t;
    },
  };
}

// ------------------------------------------------------------------ smoke ----

function smokeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * One puff of low cloud: soft blobs heaped inside a circle, so it reads as
 * billow rather than as the single radial smear the chimney smoke uses.
 * Seeded, so every boot draws the same cloud.
 */
function mistTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2; const r = Math.sqrt(rnd()) * 34;
    const x = 64 + Math.cos(a) * r; const y = 64 + Math.sin(a) * r * 0.8;
    const size = 14 + rnd() * 20;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, size);
    grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ------------------------------------------------------------------- main ----

/**
 * How far off the rooms' furniture is drawn. It stands indoors: past a street
 * and a doorway it is a few pixels through an opening, when it can be seen at
 * all. Figures go at 46 m; a table is smaller than a person.
 */
const FURNITURE_REACH = 32;

/** Below ground or dug into rock: lit by the fixed fill, not the sky. */
const isBuriedRoom = (info) => !!info && (info.cell.level < 0 || !!(info.materials && info.materials.inRock));

/**
 * Put the zone's people, animals, fittings and lights in. `peopleOf` does the
 * work and yields how far it has got, 0 to 1 -- between rooms and between
 * windows, the two stretches that take most of it on the home zone (330 and
 * 210 ms of 730) -- and this hands the thread back through `onProgress` as
 * `buildScene` does (build.js `inSlices`).
 */
/**
 * build.js's `tree` decor as modelled trees, into `instances`. Exported for
 * vista.js, which plants a neighbouring zone's trees exactly where and as
 * that zone plants them.
 */
export function plantTrees(trees, instances, model) {
  const fallback = model(['tree_oak', 'tree_fir']);
  for (const t of trees) {
    // A forest cell asks for conifers (`choose` picks uniformly, so
    // repeating a name is how a species gets weighted); everywhere else --
    // parks, field edges -- keeps the broadleaf mix it always had.
    const kind = (t.conifer
      ? model(['tree_fir', 'tree_fir', 'tree_cedar', 'tree_pine', 'tree_oak'], strHash(`${t.x},${t.z}`, 2))
      : model(['tree_oak', 'tree_pine'], strHash(`${t.x},${t.z}`, 2))) || fallback;
    instances.add(kind, {
      x: t.x, y: t.y, z: t.z,
      rotY: strHash(`${t.x},${t.z}`, 4) * Math.PI * 2,
      scale: t.scale * (0.85 + strHash(`${t.z}`, 6) * 0.35),
    }, 'trees');
  }
}

export function populate(world, layout, built, options = {}, onProgress = null) {
  return inSlices(peopleOf(world, layout, built, options), onProgress, options.cancelled || null);
}

function* peopleOf(world, layout, built, options = {}) {
  const group = new THREE.Group();
  group.name = 'actors';
  if (options.onGroup) options.onGroup(group);
  // Modelled props are used where they exist and quietly skipped where they
  // don't, so the library can be finished asset by asset.
  const assets = options.assets || null;
  // A prop in a room is lit as the room is (see `indoorGeometry` in assets.js).
  const inHallAt = (x, y, z) => {
    const h = built.hall;
    return !!h && y >= h.level * LEVEL_H - 0.5 && y <= h.level * LEVEL_H + h.H
      && x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1;
  };
  const instances = assets ? new InstanceBatch(assets, {
    // By the walls, not the mud's INDOORS flag: that means "no sky" and is on
    // forty-odd of Haon Dor's forest rooms, whose trees are out of doors.
    // The Arena's column cells have no room or passage of their own, so fall
    // back to `built.hall` or their iron torch sconces mirror blue sky.
    indoorAt: (x, y, z) => { const info = roomInfoAt(x, y, z); return info ? info.openAir === false && !isBuriedRoom(info) : inHallAt(x, y, z); },
  }) : null;
  // The rooms' furniture is batched apart from the street's props and never
  // instanced (see the end of `populate`).
  const furnishing = assets ? new InstanceBatch(assets) : null;
  const furnished = [];
  const model = (names, seed = 0) => (assets ? assets.choose(names, seed) : null);
  const interactables = [];
  const updaters = [];
  // Whether a point is in a buried room -- one lit as the sewer is and not by
  // the sky (textures.js `buriedTwin`) -- by the room's own cell or the nearer
  // end of a passage, as nav.roomAt decides. What is placed there is filed
  // under a chunk that says so, and StaticBatches dresses it accordingly.
  const roomInfoAt = (x, y, z) => {
    const level = Math.round(y / LEVEL_H); const cx = Math.round(x / GRID); const cz = Math.round(z / GRID);
    let vnum = layout.at(level, cx, cz);
    if (vnum === undefined) {
      const passage = layout.passageAt(level, cx, cz);
      if (passage) {
        const da = (passage.from.x * GRID - x) ** 2 + (passage.from.z * GRID - z) ** 2;
        const db = (passage.to.x * GRID - x) ** 2 + (passage.to.z * GRID - z) ** 2;
        vnum = da <= db ? passage.from.vnum : passage.to.vnum;
      }
    }
    return built.rooms.get(vnum);
  };
  const buriedAt = (x, y, z) => isBuriedRoom(roomInfoAt(x, y, z));
  // As the props' batch says it (`indoorAt` above): by the walls, not the mud's flag.
  const walledAt = (x, y, z) => { const info = roomInfoAt(x, y, z); return info ? info.openAir === false && !isBuriedRoom(info) : inHallAt(x, y, z); };
  const chunkAt = (chunk, x, y, z) => (buriedAt(x, y, z) ? `${chunk}${BURIED_MARK}` : chunk);

  const trees = [];
  const windows = [];
  const flames = [];
  const smokes = [];
  const mists = [];
  const waters = [];
  const millwheels = [];
  const clutter = [];
  const banners = [];
  const tables = [];
  const fittings = [];
  const pieces = [];
  // Where people settle: seats on the benches, places at a bar and a hearth
  // (motion.js `spots`). Filled as the furniture is placed.
  const spots = [];
  // The furniture those spots belong to, as turned boxes { x, z, yaw, hx, hz,
  // y0, y1, seat? } in the same frame as `at()`: motion.js lifts a foot over a
  // bench by it, and a probe can test a settled body against it. The nav
  // grid's colliders are one box round a whole table and its two benches.
  const furniture = [];
  const solid = (x, z, yaw, hx, hz, y0, y1, part) => furniture.push({ x, z, yaw, hx, hz, y0, y1, part });
  // Declared here rather than with the windows: the hearths built below push
  // their fires into it, and those run first.
  const windowLights = [];

  // --- mobiles ------------------------------------------------------------

  const figures = [];
  const POST_CLEAR = 1.2;
  let roomsDone = 0;
  for (const [vnum, info] of built.rooms) {
    yield 0.45 * (roomsDone++ / built.rooms.size);
    const room = world.rooms.get(vnum);
    if (!room || !room.mobs.length) continue;
    const count = room.mobs.length;
    room.mobs.forEach((mob, index) => {
      const proto = { ...mob.proto, equipment: mob.equipment };
      const beast = beastKind(mob.proto);
      // Who this is, per instance: the same prototype reset twice is two
      // people with the same trade and their own hair.
      const who = beast ? null : personOf({ ...proto, shop: mob.shop }, ITEM, vnum * 31 + index);
      const person = !beast && !who ? model(['townsperson']) : null;
      const made = beast ? buildBeastFigure(beast, proto, assets, {
        seed: strHash(`${vnum}|${mob.proto.vnum}`, index),
        afloat: room.sector === SECTOR.WATER_SWIM || room.sector === SECTOR.WATER_NOSWIM,
        buried: isBuriedRoom(info),
      })
        : (who && assets && assets.has(who.file) ? buildPerson(assets, who, proto, vnum * 31 + index)
          : (person && assets.get(person).animations.length
            ? buildModelledFigure(assets.get(person), proto, assets)
            : buildFigure(proto)));
      const { group: fig, headGroup, height } = made;
      // A creature that is itself a light (the Will-O-Wisp) joins the pool.
      if (made.light) windowLights.push(made.light);
      // Never at the centre of the room: that is where you arrive.
      let angle = (index / count) * Math.PI * 2 + strHash(mob.proto.keywords, 1) * 2;
      let radius = 2.1 + strHash(mob.proto.short, 2) * 1.5;
      // ...nor against or inside a wall, a gate tower or a fence: a post that
      // fell within POST_CLEAR of one is turned round the room to the first
      // that does not. Posts that were clear stay where they were.
      const blockedAt = (a) => {
        const x = info.center.x + Math.cos(a) * radius;
        const z = info.center.z + Math.sin(a) * radius;
        return built.colliders.some((c) => !c.door && x > c.x0 - POST_CLEAR && x < c.x1 + POST_CLEAR
          && z > c.z0 - POST_CLEAR && z < c.z1 + POST_CLEAR && c.y0 < info.center.y + 0.5 && c.y1 > info.center.y + 1.8);
      };
      if (blockedAt(angle)) {
        for (let k = 1; k <= 12; k++) {
          const a = angle + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * 0.3;
          if (!blockedAt(a)) { angle = a; break; }
        }
      }
      fig.position.set(
        info.center.x + Math.cos(angle) * radius,
        info.center.y,
        info.center.z + Math.sin(angle) * radius,
      );
      fig.rotation.y = -angle + Math.PI / 2;
      // A guard at a grand gate stands with the gate behind him, facing whoever comes.
      if ((mob.proto.act & ACT_SENTINEL) && built.doors.some((dr) => dr.room === vnum && dr.grand)) fig.rotation.y += Math.PI;
      group.add(fig);
      holdWhileHidden(fig);
      if (made.roost && !info.outdoor) {
        built.group.updateMatrixWorld(true);
        // No room is taller than CEIL inside, but the ray does not always
        // meet the roof it is under: from 8 points in every enclosed room,
        // 525 of 2800 found their first surface over 5.4 m up -- the floor of
        // the level above, through a sewer junction's vault -- and a bat
        // roosted there hung inside the rock.
        const up = ceilingAbove(built.group, fig.position);
        if (up && up > 2.2) made.roost(Math.min(up, CEIL - 0.15));
      }

      const aggressive = !!(mob.proto.act & ACT_AGGRESSIVE);
      // The figure contract: whatever the builder handed back, plus where this
      // one stands and who it is. motion.js reads the clips, stride and hit
      // frames off it and fills in what an older rig does not carry.
      const record = {
        ...made,
        object: fig, head: headGroup, home: fig.position.clone(), height: made.height,
        mixer: made.mixer || null, actions: made.actions || null, legs: made.legs || null,
        aggressive, walking: false,
        sentinel: !!(mob.proto.act & ACT_SENTINEL),
        shop: !!mob.shop,
        room: vnum,
        homeSpot: { x: fig.position.x, z: fig.position.z },
        seed: Math.floor(strHash(`${mob.proto.short}#${vnum}#${index}`, 17) * 1e9) + 1,
        // A bird reset afloat stays on the water it was reset on -- its idle
        // and walk are `float` and `swim`, which ride at the waterline and
        // would sink it into dry ground. The boxed birds keep the old licence.
        swims: !!(beast && (made.afloat || (!made.mixer && beast.box && beast.box[2] === 'bird'))),
        flies: !!(beast && beast.air),
      };
      figures.push(record);

      record.interactable = {
        position: fig.position.clone().setY(fig.position.y + record.height * 0.6),
        radius: 2.6,
        // Mobiles walk about, so their examine point moves with them: main.js
        // looks these up by distance each frame instead of from its fixed grid.
        figure: record,
        title: mob.proto.short,
        subtitle: `level ${mob.proto.level}${mob.shop ? ' · shopkeeper' : ''}${aggressive ? ' · aggressive' : ''}`,
        body: mob.proto.description.trim() || mob.proto.long,
        kind: 'mob',
      };
      interactables.push(record.interactable);

    });
  }

  // --- shop signs -----------------------------------------------------------
  yield 0.45;
  const signs = shopSigns(world, layout, built);
  if (signs) group.add(signs);

  // --- objects on the ground ---------------------------------------------

  for (const [vnum, info] of built.rooms) {
    const room = world.rooms.get(vnum);
    if (!room || !room.items.length) continue;
    room.items.forEach((item, index) => {
      // What can be picked up is a game object now and items.js draws it
      // wherever it lies; only what stays put is scenery built here.
      if (item.proto.wearFlags & 1) return;
      const modelled = item.proto.itemType === ITEM.FOUNTAIN ? model(['fountain'])
        : (/\bwell\b/.test(item.proto.keywords) ? model(['well']) : null);
      const mesh = modelled && instances ? new THREE.Group() : buildObject(item.proto);
      const angle = strHash(item.proto.keywords, index + 3) * Math.PI * 2;
      const radius = item.proto.itemType === ITEM.FOUNTAIN ? 0 : 2.4 + strHash(item.proto.short, index) * 2.4;
      mesh.position.set(
        info.center.x + Math.cos(angle) * radius,
        info.center.y,
        info.center.z + Math.sin(angle) * radius,
      );
      mesh.rotation.y = strHash(item.proto.short, 11) * Math.PI * 2;
      if (modelled && instances) {
        instances.add(modelled, { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, rotY: mesh.rotation.y },
          chunkAt('props', mesh.position.x, mesh.position.y, mesh.position.z));
      } else {
        group.add(mesh);
      }
      interactables.push({
        position: mesh.position.clone().setY(mesh.position.y + 0.6),
        radius: 2.0,
        title: item.proto.short,
        subtitle: item.contents.length ? `contains ${item.contents.length} item(s)` : '',
        body: item.proto.description || item.proto.long,
        kind: 'item',
        // Which of the game's objects this is (rules/world.js lays the reset
        // table out in the same order), so E can act on it.
        reset: { room: vnum, index, vnum: item.proto.vnum },
      });
      // Anything you'd bump into gets a box, so the fountain in the middle of
      // the square is something you walk around rather than stand inside.
      const solid = { [ITEM.FOUNTAIN]: 1.7, [ITEM.FURNITURE]: 0.9, [ITEM.CONTAINER]: 0.5, [ITEM.BOAT]: 1.2 }[item.proto.itemType];
      if (solid) {
        built.colliders.push({
          x0: mesh.position.x - solid, x1: mesh.position.x + solid,
          z0: mesh.position.z - solid, z1: mesh.position.z + solid,
          y0: mesh.position.y, y1: mesh.position.y + 1.6,
          // A fountain is a drum: round, so you walk round it (player.js).
          // The modelled one's coping is 1.28 m out at its corners (props.py).
          r: item.proto.itemType === ITEM.FOUNTAIN ? (modelled && instances ? 1.3 : solid) : undefined,
        });
      }
      if (item.proto.itemType === ITEM.FOUNTAIN) {
        // The basin's water, at the model's own level (props.py
        // `build_fountain`, makeFountainWater above): the old model capped
        // its drum with a solid disc and the water had to sit on the cap.
        waters.push({
          x: mesh.position.x, y: mesh.position.y + BASIN_WATER, z: mesh.position.z,
          radius: BASIN_CORNER,
          basin: { rotY: mesh.rotation.y },
        });
      }
    });
  }

  // --- decor from the builder ---------------------------------------------

  for (const item of built.decor) {
    switch (item.kind) {
      case 'torch': flames.push(item); break;
      case 'lamp': flames.push({ ...item, y: item.y + 4.3, lamp: true }); break;
      case 'tree': trees.push(item); break;
      case 'windows': windows.push(item); break;
      case 'smoke': smokes.push(item); break;
      case 'chainMist': mists.push(item); break;
      case 'water': waters.push(item); break;
      case 'millwheel': millwheels.push(item); break;
      case 'clutter': clutter.push(item); break;
      case 'banner': banners.push(item); break;
      case 'table': tables.push(item); break;
      case 'fitting': fittings.push(item); break;
      case 'piece': pieces.push(item); break;
      // What the prose puts in a room above ground (src/clutter.js): drawn
      // with the furniture, so it is switched off past FURNITURE_REACH
      // instead of drawing behind the walls from the street.
      case 'prop': if (furnishing) furnishing.add(item.name, item, chunkAt('furniture', item.x, item.y, item.z)); break;
      // Something on a wall the mud has words for (clutter.js): E reads them.
      case 'examine':
        interactables.push({
          position: new THREE.Vector3(item.x, item.y, item.z), radius: 2.0,
          title: item.title, subtitle: '', body: item.body, kind: 'extra',
        });
        break;
      // A sealed gate gets no placard. "The way up lies beyond the map" is
      // the interface talking, and painted on planks it read as a prop the
      // mud never had; the ways-out panel says it, when you look that way.
      default: break;
    }
  }

  // barrels, crates and hay against the walls, a table where there's a floor
  // of boards, a banner where the room sounds like a hall.
  {
    const props = [];
    // The modelled furniture (tools/blender/furniture.py), or null where the
    // library has none -- `?assets=off` -- and the boxes below stand in.
    const furn = (names, seed = 0) => (instances ? model(names, seed) : null);
    const place = (name, x, y, z, rotY, scale = null) => furnishing.add(name, {
      x, y, z, rotY, ...(scale && { scaleX: scale[0], scaleY: scale[1], scaleZ: scale[2] }),
    }, chunkAt('furniture', x, y, z));
    const WALL_VEC = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    /**
     * How far along the axis (wx, wz) from (x, z) the nearest standing face
     * is -- a wall at least 2.6 m tall, wide enough to take a ladder -- or
     * null for none within `reach`, or for a point already inside one.
     */
    const faceAhead = (x, y, z, wx, wz, reach) => {
      let best = null;
      for (const c of built.colliders) {
        if (c.y0 > y + 0.4 || c.y1 < y + 2.6) continue;
        if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return null;
        let d;
        if (wx) {
          if (z < c.z0 + 0.8 || z > c.z1 - 0.8) continue;
          d = ((wx > 0 ? c.x0 : c.x1) - x) * wx;
        } else {
          if (x < c.x0 + 0.8 || x > c.x1 - 0.8) continue;
          d = ((wz > 0 ? c.z0 : c.z1) - z) * wz;
        }
        if (d >= 0 && d <= reach && (best === null || d < best)) best = d;
      }
      return best;
    };
    for (const item of clutter) {
      const kinds = Math.floor(item.seed * 3);
      const half = item.half || 6.5;
      const walls = item.walls && item.walls.length ? item.walls : [0, 1, 2, 3];
      const count = 2 + Math.floor(strHash(`${item.x},${item.z}`, 31) * 4);
      for (let i = 0; i < count; i++) {
        // Against a wall with no door in it, not scattered over the floor:
        // people stack their barrels where they are out of the way, and the
        // middle of the room is where the player arrives.
        const [wx, wz] = WALL_VEC[walls[Math.floor(strHash(`${item.z}`, i + 17) * walls.length) % walls.length]];
        const out = half - 0.95 - strHash(`${item.x}`, i + 23) * 0.7;
        const along = (strHash(`${item.x},${item.z}`, i) - 0.5) * (half * 1.5);
        const px = item.x + wx * out + wz * along;
        const pz = item.z + wz * out + wx * along;
        // Not inside the counter, the forge or the bed: the room's furniture
        // got there first.
        const ox = px - item.x; const oz = pz - item.z;
        if (item.busy && item.busy.some((b) => ox > b.x0 - 0.55 && ox < b.x1 + 0.55 && oz > b.z0 - 0.55 && oz < b.z1 + 0.55)) continue;
        const spin = strHash(`${item.x}`, i + 9) * Math.PI * 2;
        // A room may name its own list -- a barn stacks hay and a pig pen wants
        // its trough, and neither is well served by the general one, which is
        // mostly a guild hall's.
        const prop = model(item.props || [
          'barrel', 'crate', 'sack', 'hay_bale', 'bench', 'trough',
          'stacked_crates', 'barrel_stack', 'firewood_pile', 'water_butt', 'bucket',
          'rope_coil', 'ladder', 'planks_pile', 'herb_pots', 'broom', 'cartwheel', 'nettles',
        ], strHash(`${item.z}`, i));
        if (prop === 'ladder' && instances) {
          // A ladder leans on something or it is not a ladder. At a random
          // turn in the open it stood on its own feet in the Market Square,
          // leaning on the air. props.py builds it with its top on the wall
          // plane z = 0 and its feet 0.93 m out, so it goes against the
          // nearest tall face in the direction of the wall it was meant for,
          // turned to it -- or, with nothing within reach, not at all.
          const wall = faceAhead(px, item.y, pz, wx, wz, 2.6);
          const tally = built.stats.ladders || (built.stats.ladders = { leaned: [], dropped: [] });
          if (wall === null) { tally.dropped.push([Math.round(px), Math.round(pz)]); continue; }
          tally.leaned.push([Math.round(px + wx * wall), Math.round(pz + wz * wall)]);
          instances.add('ladder', { x: px + wx * (wall - 0.03), y: item.y, z: pz + wz * (wall - 0.03), rotY: Math.atan2(-wx, -wz) }, 'props');
          continue;
        }
        if (prop && instances) {
          // Indoors a wall bench is a high-backed settle, sat on exactly the
          // same way: furniture.py builds it to props.py's bench's seat.
          const settle = prop === 'bench' && item.indoor ? furn(['furn_settle']) : null;
          if (settle) place(settle, px, item.y, pz, spin);
          else instances.add(prop, { x: px, y: item.y, z: pz, rotY: spin }, chunkAt('props', px, item.y, pz));
          // props.py's bench: 1.85 m long, seat at 0.45, its back to local -Z.
          if (prop === 'bench') {
            // props.py: seat 1.85 x 0.42 x 0.07 centred 0.45 up, back rails and
            // uprights 0.16-0.17 behind it.
            solid(px, pz, spin, 0.925, 0.21, item.y + 0.415, item.y + 0.485, 'seat');
            solid(px - 0.17 * Math.sin(spin), pz - 0.17 * Math.cos(spin), spin, 0.9, 0.04, item.y + 0.485, item.y + 1.02, 'back');
            for (const lx of [-0.5, 0.5]) {
              spots.push({ kind: 'sit', seat: 0.48, x: px + lx * Math.cos(spin) + 0.06 * Math.sin(spin), y: item.y, z: pz - lx * Math.sin(spin) + 0.06 * Math.cos(spin), yaw: spin });
            }
          }
          continue;
        }
        if ((kinds + i) % 3 === 0) {
          pushPart(props, G.cylinder(0.32, 0.28, 0.82, 12), 0x6b4d31, at(px, item.y + 0.41, pz, 0, spin, 0));
          pushPart(props, G.cylinder(0.335, 0.335, 0.06, 12), 0x40403a, at(px, item.y + 0.62, pz));
          pushPart(props, G.cylinder(0.335, 0.335, 0.06, 12), 0x40403a, at(px, item.y + 0.2, pz));
        } else if ((kinds + i) % 3 === 1) {
          const sz = 0.5 + strHash(`${px}`, i) * 0.3;
          pushPart(props, G.box(sz, sz, sz), 0x7a5c3a, at(px, item.y + sz / 2, pz, 0, spin, 0));
        } else {
          pushPart(props, G.cylinder(0.45, 0.45, 0.55, 10), 0xa08a4a, at(px, item.y + 0.28, pz, 0, spin, 0));
        }
      }
    }
    for (const item of tables) {
      const spin = item.spin || 0;
      const s2 = Math.sin(spin); const c2 = Math.cos(spin);
      // Two to a bench, facing the table, stepped over from behind.
      for (const side of [-1, 1]) {
        for (const lx of [-0.3, 0.3]) {
          // The hips a little behind the bench's middle: the hands in a lap
          // and a cup coming up must clear the table's edge.
          const lz = side * 0.77;
          spots.push({ kind: 'sit', from: 'behind', seat: 0.455, x: item.x + lx * c2 + lz * s2, y: item.y, z: item.z - lx * s2 + lz * c2, yaw: spin + (side > 0 ? Math.PI : 0) });
        }
      }
      const set = (lx, y, lz) => at(item.x + lx * c2 + lz * s2, y, item.z - lx * s2 + lz * c2, 0, spin, 0);
      const part = (lx, lz, hx, hz, y0, y1, name) => solid(item.x + lx * c2 + lz * s2, item.z - lx * s2 + lz * c2, spin, hx, hz, item.y + y0, item.y + y1, name);
      part(0, 0, 0.75, 0.375, 0.77, 0.83, 'top');
      for (const [ox, oz] of [[-0.62, -0.28], [0.62, -0.28], [-0.62, 0.28], [0.62, 0.28]]) part(ox, oz, 0.045, 0.045, 0, 0.77, 'leg');
      for (const s of [-1, 1]) {
        part(0, s * 0.72, 0.7, 0.17, 0.365, 0.455, 'seat');
        for (const e of [-0.52, 0.52]) part(e, s * 0.72, 0.045, 0.14, 0, 0.365, 'benchleg');
      }
      // A 6 cm top and a 0.455 m bench -- a table and bench at the heights
      // people sit at. With a 10 cm top over a 0.505 m bench, a seated
      // body's hands in its lap were 5 cm up inside the table. furniture.py
      // builds the modelled ones to exactly these parts.
      const key = `${item.x},${item.z}`;
      const table = furn(['furn_table_trestle', 'furn_table_board'], strHash(key, 41));
      if (table) {
        place(table, item.x, item.y, item.z, spin);
        for (const s of [-1, 1]) {
          const bench = furn(['furn_bench_plank', 'furn_bench_staked'], strHash(key, 43 + s));
          place(bench, item.x + s * 0.72 * s2, item.y, item.z + s * 0.72 * c2, spin + (s < 0 ? Math.PI : 0));
        }
      } else {
        pushPart(props, G.box(1.5, 0.06, 0.75), 0x93714a, set(0, item.y + 0.80, 0));
        for (const [ox, oz] of [[-0.62, -0.28], [0.62, -0.28], [-0.62, 0.28], [0.62, 0.28]]) {
          pushPart(props, G.box(0.09, 0.77, 0.09), 0x6b4d31, set(ox, item.y + 0.385, oz));
        }
        for (const s of [-1, 1]) {
          pushPart(props, G.box(1.4, 0.09, 0.34), 0x84633f, set(0, item.y + 0.41, s * 0.72));
          for (const e of [-0.52, 0.52]) {
            pushPart(props, G.box(0.09, 0.365, 0.28), 0x6b4d31, set(e, item.y + 0.1825, s * 0.72));
          }
        }
      }
      // Tankards, because an empty table is furniture and a table with two
      // mugs on it is somewhere two people were sitting a minute ago.
      if (item.benches) {
        const n = 1 + Math.floor(strHash(key, 5) * 3);
        for (let i = 0; i < n; i++) {
          const tx = (strHash(`${item.x}`, i + 11) - 0.5) * 1.1;
          const tz = (strHash(`${item.z}`, i + 13) - 0.5) * 0.44;
          const cup = furn(['furn_tankard', 'furn_tankard', 'furn_tankard_pewter'], strHash(key, i + 17));
          if (cup) {
            place(cup, item.x + tx * c2 + tz * s2, item.y + 0.83, item.z - tx * s2 + tz * c2, strHash(key, i + 19) * 6.28);
          } else {
            pushPart(props, G.cylinder(0.048, 0.042, 0.13, 8), 0x7d6a4a, set(tx, item.y + 0.895, tz));
            pushPart(props, G.box(0.03, 0.07, 0.05), 0x7d6a4a, set(tx + 0.06, item.y + 0.895, tz));
          }
        }
        // A candle on some, burning down: after dark it is the light a
        // drinker's face is lit by.
        const candle = strHash(key, 23) < 0.5 ? furn(['furn_candle']) : null;
        if (candle) {
          const tx = strHash(key, 29) < 0.5 ? -0.12 : 0.12;
          const wx = item.x + tx * c2; const wz = item.z - tx * s2;
          place(candle, wx, item.y + 0.83, wz, 0);
          flames.push({ x: wx, y: item.y + 0.83 + 0.215, z: wz, bare: true, candle: true });
        }
      }
      built.colliders.push({
        x0: item.x - 0.95, x1: item.x + 0.95, z0: item.z - 0.95, z1: item.z + 0.95,
        y0: item.y, y1: item.y + 0.85,
      });
    }
    // --- fittings the room's own description asks for ---------------------
    //
    // Built in the wall's own frame: local +x runs along the wall, local -z
    // points into it, so the inner face is at z = -5 whichever wall it is.
    const FACE = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
    const WALL_Z = -ROOM / 2;
    for (const item of fittings) {
      const ry = FACE[item.dir];
      const sin = Math.sin(ry); const cos = Math.cos(ry);
      const put = (lx, y, lz, spin = 0) => at(
        item.x + lx * cos + lz * sin, y, item.z - lx * sin + lz * cos, 0, ry + spin, 0,
      );
      const worldOf = (lx, lz) => [item.x + lx * cos + lz * sin, item.z - lx * sin + lz * cos];
      // Clear the doorway if the mud put the fitting on the wall it also put
      // the door in. Half the room is still free either side of a 3.2 m opening.
      // build.js decides both, from the walls it built (`plan.settle`).
      const shift = item.shift ?? (item.blocked ? -(1.6 + 1.55) : 0);
      // The wall's real inner face, and the fitting brought out past a buttress.
      const WALL_Z = -ROOM / 2 - (item.face || 0) + (item.out || 0);
      const solid = (lx, lz, halfX, halfZ, y0, y1) => {
        const [wx, wz] = worldOf(lx, lz);
        const ax = Math.abs(cos) * halfX + Math.abs(sin) * halfZ;
        const az = Math.abs(sin) * halfX + Math.abs(cos) * halfZ;
        built.colliders.push({
          x0: wx - ax, x1: wx + ax, z0: wz - az, z1: wz + az,
          y0: item.y + y0, y1: item.y + y1,
        });
      };

      if (item.fitting === 'counter') {
        const L = 4.4; const D = 0.72; const H = 1.06;
        // A metre out from the wall: room behind it for whoever keeps it,
        // clear of the shelves. At 0.45 m the keeper's head was in them, so
        // the bartender stood out in the middle of the floor instead.
        const front = WALL_Z + 1.0 + D / 2;
        // A tavern's bar, or a shop's counter: no stools, no gantry of bottles
        // and no tankards on a smith's or a baker's.
        const bar = !item.trade || item.trade === 'tavern';
        const top = item.y + H + 0.045;
        const counter = furn([bar ? 'furn_bar_counter' : 'furn_shop_counter']);
        if (counter) {
          const [cx, cz] = worldOf(shift, front);
          place(counter, cx, item.y, cz, ry);
          if (bar) {
            const [bx, bz] = worldOf(shift, WALL_Z);
            if (furn(['furn_backbar'])) place('furn_backbar', bx, item.y, bz, ry);
          }
        } else {
          pushPart(props, G.box(L, H - 0.09, D), 0x8a6740, put(shift, item.y + (H - 0.09) / 2, front));
          // The top is what the description is about: "old archaic writing,
          // carvings and symbols cover its top". Darker than the carcase, worn
          // pale along the edge where four hundred years of elbows have been.
          pushPart(props, G.box(L + 0.18, 0.09, D + 0.24), 0x6b4c2c, put(shift, item.y + H, front));
          for (let i = 0; i < 9; i++) {
            const gx = shift + (i / 8 - 0.5) * (L - 0.5);
            pushPart(props, G.box(0.035, 0.012, D * 0.62), 0x40301e,
              put(gx, item.y + H + 0.046, front, (strHash(`${item.x}`, i) - 0.5) * 0.8));
          }
          pushPart(props, G.box(L, 0.07, 0.07), 0x5c4227, put(shift, item.y + 0.17, front + D / 2 + 0.14));
          if (bar) {
            // The gantry behind it, and what stands on it.
            for (const [sy, sd] of [[1.42, 0.30], [2.02, 0.26]]) {
              pushPart(props, G.box(L * 0.86, 0.05, sd), 0x76583a, put(shift, item.y + sy, WALL_Z + sd / 2 + 0.06));
              for (let i = 0; i < 7; i++) {
                const gx = shift + (strHash(`${item.z},${sy}`, i) - 0.5) * (L * 0.76);
                const h = 0.20 + strHash(`${item.x},${sy}`, i) * 0.16;
                pushPart(props, G.cylinder(0.055, 0.07, h, 7), i % 3 === 0 ? 0x3d5340 : 0x6b4d31,
                  put(gx, item.y + sy + 0.025 + h / 2, WALL_Z + sd / 2 + 0.06));
              }
            }
            // "A small sign with big letters is fastened to the bar."
            pushPart(props, G.box(0.78, 0.34, 0.04), 0xc9b083, put(shift + L * 0.28, item.y + 0.74, front + D / 2 + 0.03));
            pushPart(props, G.box(0.84, 0.05, 0.05), 0x5c4227, put(shift + L * 0.28, item.y + 0.93, front + D / 2 + 0.03));
          }
        }
        // Left on the counter: what somebody was just served -- or, in a
        // shop, what it sells.
        if (bar) {
          for (let i = 0; i < 5; i++) {
            const gx = shift + (strHash(`${item.x},c`, i) - 0.5) * (L - 0.8);
            const gz = front + (strHash(`${item.z},c`, i) - 0.5) * (D - 0.35);
            const thing = i === 4 ? furn(['furn_jug']) : furn(['furn_tankard', 'furn_tankard_pewter'], strHash(`${item.z}`, i + 31));
            if (thing) {
              const [wx, wz] = worldOf(gx, gz);
              place(thing, wx, top, wz, ry + strHash(`${item.x}`, i + 37) * 6.28);
            } else if (i === 4) {
              pushPart(props, G.cylinder(0.10, 0.12, 0.30, 9), 0x55483a, put(gx, item.y + H + 0.20, gz));
              pushPart(props, G.cylinder(0.045, 0.045, 0.08, 7), 0x55483a, put(gx, item.y + H + 0.39, gz));
            } else {
              pushPart(props, G.cylinder(0.048, 0.042, 0.13, 8), 0x7d6a4a, put(gx, item.y + H + 0.11, gz));
              pushPart(props, G.box(0.03, 0.07, 0.05), 0x7d6a4a, put(gx + 0.06, item.y + H + 0.11, gz));
            }
          }
        } else {
          const wares = { grocer: ['furn_scales', 'furn_basket'], baker: ['furn_basket', 'furn_basket'] }[item.trade] || [];
          wares.forEach((name, i) => {
            if (!furn([name])) return;
            const [wx, wz] = worldOf(shift + (i ? -1.1 : 1.0), front - 0.05);
            place(name, wx, top, wz, ry + (i ? 0.7 : 0));
          });
        }
        // Stools, because a bar nobody can sit at is a counter.
        for (let i = 0; bar && i < 4; i++) {
          const sx = shift + (i - 1.5) * 1.05;
          const sz = front + D / 2 + 0.72 + strHash(`${item.z}`, i) * 0.22;
          const spin = strHash(`${item.x}`, i + 3) * Math.PI;
          const [cx, cz] = worldOf(sx, sz);
          const stool = furn(['furn_stool']);
          if (stool) {
            place(stool, cx, item.y, cz, ry + spin);
          } else {
            pushPart(props, G.cylinder(0.19, 0.19, 0.07, 10), 0x7a5a38, put(sx, item.y + 0.63, sz, spin));
            pushPart(props, G.cylinder(0.055, 0.075, 0.60, 8), 0x60472c, put(sx, item.y + 0.30, sz, spin));
            pushPart(props, G.cylinder(0.17, 0.17, 0.04, 8), 0x60472c, put(sx, item.y + 0.05, sz, spin));
          }
          furniture.push({ x: cx, z: cz, yaw: ry, hx: 0.19, hz: 0.19, y0: item.y, y1: item.y + 0.665, part: 'stool' });
        }
        solid(shift, front, L / 2, D / 2 + 0.12, 0, H);
        {
          const [cx, cz] = worldOf(shift, front);
          furniture.push({ x: cx, z: cz, yaw: ry, hx: L / 2 + 0.09, hz: D / 2 + 0.12, y0: item.y, y1: item.y + H + 0.045, part: 'counter' });
        }
        // Somewhere to stand with your elbows on it.
        // Behind it, facing the room: the keeper's place (motion.js puts the
        // room's shopkeeper there).
        {
          // Not under a wall torch: the sconce is centred on the back wall
          // as often as the counter is, and from the shop floor the flame
          // grew out of the weaponsmith's head. Along the counter a step,
          // away from it.
          let along = shift;
          const [tx, tz] = worldOf(shift, WALL_Z + 0.52);
          const torch = flames.find((f) => !f.candle && !f.lamp && f.y > item.y + 1.2 && f.y < item.y + 3.4
            && Math.hypot(f.x - tx, f.z - tz) < 0.9);
          if (torch) {
            const [px1, pz1] = worldOf(shift + 1, WALL_Z + 0.52);
            const side = (px1 - tx) * (torch.x - tx) + (pz1 - tz) * (torch.z - tz) > 0 ? -1 : 1;
            along = shift + side * 1.15;
          }
          const [kx, kz] = worldOf(along, WALL_Z + 0.52);
          spots.push({ kind: 'keeper', x: kx, y: item.y, z: kz, yaw: ry + Math.PI });
        }
        // Between the stools (at -1.575, -0.525, 0.525, 1.575), not on them:
        // at -1.3 and 1.3 a drinker stood 0.28 m from a stool's centre.
        for (const lx of [-1.05, 0, 1.05]) {
          const [wx, wz] = worldOf(shift + lx, front + D / 2 + 0.52);
          spots.push({ kind: 'bar', x: wx, y: item.y, z: wz, yaw: ry + Math.PI });
        }
      } else if (item.fitting === 'hearth') {
        const OPEN_W = 1.5; const OPEN_H = 1.35; const BREAST = 2.5; const DEEP = 0.72;
        const face = WALL_Z + DEEP / 2 + 0.02;
        const jamb = (BREAST - OPEN_W) / 2;
        // Warming your hands at it: off the hearthstone, facing the fire.
        for (const lx of [-0.7, 0.7]) {
          const [wx, wz] = worldOf(shift + lx, WALL_Z + 1.25 + 0.5);
          spots.push({ kind: 'stand', x: wx, y: item.y, z: wz, yaw: ry + Math.PI });
        }
        // Pale: this is dressed stone standing in a dark room with a fire at
        // the foot of it, and the whole point of a chimney breast is that it
        // is the brightest thing in the room after the fire itself.
        const hearth = furn([item.pot ? 'furn_hearth_pot' : 'furn_hearth']);
        if (hearth) {
          const [hx, hz] = worldOf(shift, WALL_Z);
          place(hearth, hx, item.y, hz, ry);
        } else {
          for (const s of [-1, 1]) {
            pushPart(props, G.box(jamb, OPEN_H, DEEP), 0xc4bba6,
              put(shift + s * (OPEN_W + jamb) / 2, item.y + OPEN_H / 2, face));
          }
          const above = CEIL - OPEN_H - 0.18;
          pushPart(props, G.box(BREAST, 0.18, DEEP + 0.16), 0xa89e88, put(shift, item.y + OPEN_H + 0.09, face));
          pushPart(props, G.box(BREAST * 0.78, above, DEEP), 0xbcb39e, put(shift, item.y + OPEN_H + 0.18 + above / 2, face));
          // The fireback, sooted, and the hearth you would sweep.
          pushPart(props, G.box(OPEN_W, OPEN_H, 0.10), 0x181410, put(shift, item.y + OPEN_H / 2, WALL_Z + 0.05));
          pushPart(props, G.box(BREAST + 0.5, 0.09, 1.25), 0x6b6357, put(shift, item.y + 0.045, WALL_Z + 0.62));
          pushPart(props, G.box(BREAST + 0.34, 0.11, DEEP + 0.34), 0x5a4a34, put(shift, item.y + OPEN_H + 0.24, face));
          for (let i = 0; i < 4; i++) {
            const lx = shift + (strHash(`${item.x},h`, i) - 0.5) * (OPEN_W - 0.4);
            pushPart(props, G.cylinder(0.075, 0.09, 0.9, 7), i === 3 ? 0x2a211a : 0x5b4128,
              put(lx, item.y + 0.16 + i * 0.08, WALL_Z + 0.42, 0.35 + i * 0.4));
          }
        }
        // A fire, and a light to go with it. No sconce: this one is in a grate.
        const [fx, fz] = worldOf(shift, WALL_Z + 0.42);
        flames.push({ x: fx, y: item.y + 0.24, z: fz, rotY: ry, bare: true, hearth: true });
        // The light sits at the mouth of the opening rather than up the flue.
        // Back inside it lit the fireback to a bright rectangle and left the
        // stone around the opening unlit, which is the wrong way round.
        const [lx2, lz2] = worldOf(shift, WALL_Z + 0.95);
        windowLights.push({
          x: lx2, y: item.y + 0.55, z: lz2, color: 0xff9a4a,
          intensity: 6.5, radius: 12, flicker: true,
        });
        solid(shift, face, BREAST / 2, DEEP / 2 + 0.3, 0, CEIL);
      } else if (item.fitting === 'shelves') {
        const L = 3.0;
        // What the shelves hold is the trade's: bread at the baker's, jars
        // and books at the wizard's, hides at the leather worker's.
        const shelves = furn([{ baker: 'furn_shelves_bread', magic: 'furn_shelves_jars', leather: 'furn_shelves_hides' }[item.trade]
          || 'furn_shelves_goods']);
        if (shelves) {
          const [sx, sz] = worldOf(shift, WALL_Z);
          place(shelves, sx, item.y, sz, ry);
          solid(shift, WALL_Z + 0.21, L / 2 + 0.05, 0.21, 0, 2.48);
        }
        for (let b = 0; !shelves && b < 3; b++) {
          const sy = 1.05 + b * 0.62;
          pushPart(props, G.box(L, 0.055, 0.34), 0x8a6740, put(shift, item.y + sy, WALL_Z + 0.23));
          for (const s of [-1, 1]) {
            pushPart(props, G.box(0.07, 0.30, 0.28), 0x6b4d31,
              put(shift + s * (L / 2 - 0.1), item.y + sy - 0.16, WALL_Z + 0.21));
          }
          for (let i = 0; i < 6; i++) {
            const gx = shift + (strHash(`${item.z},${b}`, i) - 0.5) * (L - 0.5);
            const h = 0.16 + strHash(`${item.x},${b}`, i) * 0.18;
            pushPart(props, G.box(0.2, h, 0.24), 0x8e7448, put(gx, item.y + sy + 0.028 + h / 2, WALL_Z + 0.23));
          }
        }
      } else if (item.fitting === 'altar') {
        const W = 2.2; const D = 1.0; const H = 1.05;
        const front = WALL_Z + 0.55 + D / 2;
        // A marble altar is the modelled block (tools/blender/statues.py):
        // 3.3 m on a low step, its candles lit. A wooden one keeps the boxes.
        const marble = !item.wooden && furn(['altar_marble']);
        if (marble) {
          const [ax, az] = worldOf(shift, front);
          place(marble, ax, item.y, az, ry);
          for (const s of [-1, 1]) {
            const [cx, cz] = worldOf(shift + s * 1.25, front - 0.05);
            flames.push({ x: cx, y: item.y + 1.55, z: cz, bare: true, candle: true });
          }
          solid(shift, front, 1.72, 0.58, 0, 1.12);
          solid(shift, front, 2.0, 0.72, 0, 0.16);
          continue;
        }
        for (let s = 0; s < 2; s++) {
          pushPart(props, G.box(W + 1.1 - s * 0.55, 0.17, D + 1.1 - s * 0.55),
            0xb3ab99, put(shift, item.y + 0.085 + s * 0.17, front));
        }
        pushPart(props, G.box(W * 0.66, H - 0.5, D * 0.62), 0xc3bba7, put(shift, item.y + 0.34 + (H - 0.5) / 2, front));
        pushPart(props, G.box(W, 0.16, D), 0xd0c8b2, put(shift, item.y + H, front));
        for (const s of [-1, 1]) {
          pushPart(props, G.cylinder(0.07, 0.09, 0.42, 8), 0xb8a56a, put(shift + s * W * 0.34, item.y + H + 0.29, front));
        }
        solid(shift, front, W / 2 + 0.55, D / 2 + 0.55, 0, H);
      }
    }

    // --- the tools of a trade, and what the prose puts in a room ------------
    //
    // build.js chose each piece and found it a clear place (`PIECES`, the
    // floor plan in `buildInteriorProps`); here it is set down in the same
    // wall frame as the fittings, turned by `spin` about its own origin.
    for (const item of pieces) {
      const spec = PIECES[item.piece];
      if (!spec) throw new Error(`actors: no furniture piece '${item.piece}' (build.js PIECES)`);
      const base = FACE[item.dir];
      const ry = base + (item.spin || 0);
      const lz = -ROOM / 2 - (item.face || 0) + item.out;
      const wx = item.x + item.along * Math.cos(base) + lz * Math.sin(base);
      const wz = item.z - item.along * Math.sin(base) + lz * Math.cos(base);
      const c = Math.cos(ry); const sn = Math.sin(ry);
      const toWorld = (a, b) => [wx + a * c + b * sn, wz - a * sn + b * c];
      const name = furn([spec.model]);
      if (name) {
        place(name, wx, item.y, wz, ry, spec.scale);
      } else if (spec.h > 0) {
        const [bx, bz] = toWorld((spec.x0 + spec.x1) / 2, (spec.z0 + spec.z1) / 2);
        pushPart(props, G.box(spec.x1 - spec.x0, spec.h, spec.z1 - spec.z0), 0x6b4d31, at(bx, item.y + spec.h / 2, bz, 0, ry, 0));
      }
      if (spec.h > 0) {
        const xs = []; const zs = [];
        for (const a of [spec.x0, spec.x1]) {
          for (const b of [spec.z0, spec.z1]) { const [px, pz] = toWorld(a, b); xs.push(px); zs.push(pz); }
        }
        built.colliders.push({
          x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs),
          y0: item.y, y1: item.y + spec.h,
        });
      }
      if (item.piece === 'forge') {
        // furniture.py: the fire pot is 0.55 out from the wall, its coals at 0.8.
        const [fx, fz] = toWorld(0, 0.55);
        flames.push({ x: fx, y: item.y + 0.8, z: fz, rotY: ry, bare: true, hearth: true, forge: true });
        const [lx, lz2] = toWorld(0, 1.0);
        windowLights.push({ x: lx, y: item.y + 1.1, z: lz2, color: 0xff7a34, intensity: 5.5, radius: 10, flicker: true });
      }
      if (item.piece === 'desk' && item.things && name && furn(['furn_desk_things'])) {
        place('furn_desk_things', wx, item.y, wz, ry);
      }
    }

    for (const item of banners) {
      const [dx, , dz] = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][item.dir];
      const ry = (item.dir === 1 || item.dir === 3) ? Math.PI / 2 : 0;
      for (const s of [-1.7, 1.7]) {
        const bx = item.x + dx * 4.7 + (dx ? 0 : s);
        const bz = item.z + dz * 4.7 + (dz ? 0 : s);
        pushPart(props, G.box(1.1, 2.4, 0.06), 0xb04a52, at(bx, item.y + 3.1, bz, 0, ry, 0));
        pushPart(props, G.box(1.4, 0.11, 0.11), 0xc0a765, at(bx, item.y + 4.35, bz, 0, ry, 0));
      }
    }
    if (props.length) {
      const mesh = new THREE.Mesh(mergeGeometries(props, false), propMaterial);
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // torch brackets and lamp posts (static geometry, one merged mesh each)
  {
    const brackets = [];
    const posts = [];
    for (const f of flames) {
      // A fire in a grate has no bracket and wants no torch.
      if (f.bare) continue;
      const lampModel = f.lamp ? model(['lamp_post']) : model(['torch_sconce']);
      if (lampModel && instances) {
        // The models come out of Blender with their origin on the floor, so a
        // sconce's bracket sits two metres up its own bounding box. Placed at
        // the height of the fire it hung the bracket 1.84 m *above* it, which
        // is the flame burning in mid-air with nothing holding it that the
        // review reported. Sit the model so the top of it meets the base of
        // the flame instead of guessing an offset.
        let dy = -4.25;                       // the lamp post is already right
        if (!f.lamp) {
          const top = instances.library?.get(lampModel)?.bounds?.max.y;
          dy = top !== undefined ? 0.26 - top : -0.1;
        }
        instances.add(lampModel, {
          x: f.x, y: f.y + dy, z: f.z, rotY: f.rotY || 0,
        }, chunkAt('props', f.x, f.y, f.z));
        continue;
      }
      if (f.lamp) {
        pushPart(posts, G.cylinder(0.09, 0.13, 4.3, 8), 0x2f2b26, at(f.x, f.y - 2.15, f.z));
        pushPart(posts, G.box(0.42, 0.5, 0.42), 0x1f1d1a, at(f.x, f.y + 0.12, f.z));
        pushPart(posts, G.cone(0.34, 0.3, 4), 0x1f1d1a, at(f.x, f.y + 0.5, f.z, 0, Math.PI / 4, 0));
      } else {
        pushPart(brackets, G.cylinder(0.045, 0.045, 0.5, 6), 0x2f2b26, at(f.x, f.y - 0.1, f.z, 0.5, f.rotY || 0, 0));
        pushPart(brackets, G.cylinder(0.075, 0.055, 0.34, 8), 0x33251a, at(f.x, f.y + 0.12, f.z));
      }
    }
    if (brackets.length) group.add(new THREE.Mesh(mergeGeometries(brackets, false), propMaterial));
    if (posts.length) group.add(new THREE.Mesh(mergeGeometries(posts, false), propMaterial));
  }

  // --- flames -------------------------------------------------------------

  let flameSystem = null;
  if (flames.length) {
    flameSystem = makeFlames(flames.length);
    const dummy = new THREE.Object3D();
    const torchHeadOut = model(['torch_sconce']) ? 0.31 : 0;
    flames.forEach((f, i) => {
      // A hearth fire sits where it was put, and is wider and lower than a
      // torch: it is a bed of logs, not a brand.
      // A torch flame starts a hand lower and a quarter larger than it did:
      // at scale 1 from 0.2 up, the tarred head poked out under it and a
      // review read the head as the flame. The fire has to wrap its fuel.
      dummy.position.set(f.x, f.y + (f.hearth || f.fire || f.lantern ? 0 : f.lamp ? 0.05 : 0.1), f.z);
      // The sconce model's head stands 0.31 m out from the origin it is placed by
      // (the bracket arm), so a flame left over the origin burns beside its torch
      // and, seen from above, floats off it.
      if (!f.bare && !f.lamp && torchHeadOut && instances) {
        dummy.position.x += Math.sin(f.rotY || 0) * torchHeadOut;
        dummy.position.z += Math.cos(f.rotY || 0) * torchHeadOut;
      }
      // A forge's fire is a bed of coals under the blast, not logs.
      if (f.forge) dummy.scale.set(1.5, 0.55, 1.5);
      // A fire the room is full of (clutter.js `fireRing`): tall, and each its own height.
      // The shader takes one scale (the matrix's first column), so a fire's
      // tongues differ by size, not by shape.
      else if (f.blaze) dummy.scale.setScalar(f.blaze);
      else if (f.hearth) dummy.scale.set(1.9, 1.15, 1.9);
      // An open fire out of doors: three tongues, each taller than a torch's.
      else if (f.fire) dummy.scale.setScalar(f.size || 1.6);
      else if (f.candle) dummy.scale.setScalar(0.14);
      else if (f.lantern) dummy.scale.setScalar(0.34);
      else dummy.scale.setScalar(f.lamp ? 1.15 : 0.9);
      dummy.updateMatrix();
      flameSystem.mesh.setMatrixAt(i, dummy.matrix);
    });
    flameSystem.mesh.instanceMatrix.needsUpdate = true;
    group.add(flameSystem.mesh);
  }
  const emberOrigins = flames.filter((f) => f.embers);
  const emberSystem = emberOrigins.length ? makeEmbers(emberOrigins) : null;
  if (emberSystem) {
    // Out of the AO prepass, like the smoke: a spark is not an occluder.
    emberSystem.mesh.layers.set(OVERLAY_LAYER);
    group.add(emberSystem.mesh);
  }

  // --- trees --------------------------------------------------------------

  const treeModel = model(['tree_oak', 'tree_fir']);
  if (trees.length && treeModel && instances) {
    plantTrees(trees, instances, model);
  } else if (trees.length) {
    const trunkGeo = G.cylinder(0.22, 0.34, 4.2, 7);
    trunkGeo.translate(0, 2.1, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ map: options.materials?.bark?.map, roughness: 0.95, color: 0x6a5540 });
    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    const canopyGeo = mergeGeometries([
      G.sphere(1.7, 9).translate(0, 5.0, 0),
      G.sphere(1.25, 9).translate(1.1, 4.1, 0.5),
      G.sphere(1.15, 9).translate(-0.9, 4.4, -0.7),
    ], false);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x3f5a2c, roughness: 0.95, flatShading: true });
    const canopy = new THREE.InstancedMesh(canopyGeo, canopyMat, trees.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    trees.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.y = strHash(`${t.x},${t.z}`, 4) * 6.28;
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunk.setMatrixAt(i, dummy.matrix);
      canopy.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.24 + strHash(`${t.x}`, i) * 0.08, 0.42, 0.24 + strHash(`${t.z}`, i) * 0.12);
      canopy.setColorAt(i, tint);
    });
    trunk.castShadow = true; canopy.castShadow = true; canopy.receiveShadow = true;
    trunk.instanceMatrix.needsUpdate = true;
    canopy.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    group.add(trunk, canopy);
  }

  // --- lit windows --------------------------------------------------------

  let glassMaterial = null;
  let glowMaterial = null;
  yield 0.48;
  if (windows.length) {
    const panes = [];
    const dark = [];
    const materials = options.materials;
    if (!materials || !materials.wood || !materials.dressing) throw new Error('actors: windows need the wood and dressing materials');
    // Surrounds and glazing bars wear baked surfaces, grouped by material.
    const dressings = new Map();
    const dressing = (name) => {
      if (!dressings.has(name)) dressings.set(name, []);
      return dressings.get(name);
    };
    const bars = dressing('wood');
    // 1.4 x 1.7 is a picture window. A casement in a town of this date is
    // barely a metre across, and at five metres -- which is what a street is
    // now -- the old size subtended sixteen degrees and read as a shop front.
    const PANE_W = 1.02;
    const PANE_H = 1.34;
    // The buildings are solid boxes, so a window is something laid onto the
    // face: the lit pane just proud of the wall, its frame and sill proud of
    // that. Read from a step away it sits in the wall convincingly enough.
    const FACES = [
      { nx: 0, nz: 1, ry: 0, dir: 2 }, { nx: 0, nz: -1, ry: Math.PI, dir: 0 },
      { nx: 1, nz: 0, ry: Math.PI / 2, dir: 1 }, { nx: -1, nz: 0, ry: -Math.PI / 2, dir: 3 },
    ];
    // A hobbit's window: a round light in a painted ring, a cross of glazing
    // bars, and a box of flowers under it where a casement has its sill.
    const ROUND_R = 0.5;
    const ringSeg = 16;
    const roundPane = G.cylinder(ROUND_R, ROUND_R, 0.06, 24).rotateX(Math.PI / 2);
    const ringParts = [];
    for (let k = 0; k < ringSeg; k++) {
      const a = (k / ringSeg) * Math.PI * 2;
      ringParts.push(G.box(2 * Math.PI * (ROUND_R + 0.08) / ringSeg + 0.015, 0.16, 0.3)
        .translate(0, ROUND_R + 0.08, 0.15).rotateZ(a));
    }
    const FACE_ROT_OF = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
    let windowsDone = 0;
    for (const w of windows) {
      yield 0.48 + 0.29 * (windowsDone++ / windows.length);
      // The surround is what the wall is built of: dressed stone round a
      // window in masonry, oak in a timber frame. It was vertex-coloured flat
      // brown in the prop material, and a raking dusk sun turned every one of
      // them into a saturated orange block standing off the wall.
      const surround = dressing(w.frame === 'stone' ? 'dressing' : 'wood');
      const rows = Math.max(1, Math.floor((w.h - 1.4) / 2.6));
      for (const f of FACES) {
        if (w.only && !w.only.includes(f.dir)) continue;
        // A box may come turned (`rot`, a house front following a bending
        // street): the face is laid out in the box's own frame and turned
        // with it, as build.js's `windowSpots` does.
        const cs = Math.cos(w.rot || 0); const sn = Math.sin(w.rot || 0);
        const turn = (x, z) => [x * cs + z * sn, -x * sn + z * cs];
        const [fnx, fnz] = turn(f.nx, f.nz);
        const fry = f.ry + (w.rot || 0);
        const [tx, tz] = turn(f.nz, -f.nx);
        const span = (f.nx ? w.d : w.w);
        const cols = Math.max(1, Math.floor(span / 3.0));
        const [ocx, ocz] = turn(f.nx * (w.w / 2), f.nz * (w.d / 2));
        const cx = w.x + ocx;
        const cz = w.z + ocz;
        for (let row = 0; row < rows; row++) {
          const y = w.y + 1.8 + row * 2.6;
          if (y > w.y + w.h - 0.9) continue;
          for (let c = 0; c < cols; c++) {
            const spread = (c - (cols - 1) / 2) * (span / cols);
            if (row === 0 && Math.abs(spread) < 1.5 && w.doorSides) continue; // that is the doorway
            const px = cx + tx * spread;
            const pz = cz + tz * spread;
            // Lit as the room the face looks into: a surround on a wall inside
            // a walled room took the open sky's hemisphere and read as a white
            // box against the dim stone beside it, at noon and at night.
            const seen = roomInfoAt(px + fnx * 1.0, w.y + 1, pz + fnz * 1.0);
            partIndoor = seen?.openAir === false && !isBuriedRoom(seen) ? 1 : 0;
            const out = (o) => at(px + fnx * o, y, pz + fnz * o, 0, fry, 0);
            const lit = hash3(Math.round(px * 4), Math.round(y * 4), Math.round(pz * 4), 71) > 0.42;
            if (w.round) {
              pushPart(lit ? panes : dark, roundPane, lit ? 0xffc47e : 0xffffff, out(0.03));
              pushPart(bars, G.box(0.05, ROUND_R * 2, 0.05), 0xb8a896, out(0.065));
              pushPart(bars, G.box(ROUND_R * 2, 0.05, 0.05), 0xb8a896, out(0.065));
              const ring = dressing(w.paint || 'doorgreen');
              for (const part of ringParts) pushPart(ring, part, 0xffffff, out(0));
              if (instances) {
                instances.add('shire_window_box', {
                  x: px + fnx * 0.02, y: y - ROUND_R - 0.34, z: pz + fnz * 0.02, rotY: FACE_ROT_OF[f.dir] + (w.rot || 0),
                }, chunkAt('props', px, y, pz));
              }
              if (lit) {
                windowLights.push({
                  x: px + fnx * 0.9, y, z: pz + fnz * 0.9,
                  color: 0xffb063, intensity: 5.0, radius: 9.0, flicker: false, outdoor: true,
                });
              }
              continue;
            }
            // A wall is half a metre thick, so a window is a hole with depth
            // and the head of the reveal is always in shade. The pane used to
            // sit *proud* of the wall with its frame proud of that, which is a
            // card stuck on the outside -- the one thing a window can never
            // read as. Now the glass is flush and the reveal stands 34 cm off
            // the face, so the opening has a jamb, a head and a shadow.
            const REVEAL = 0.34;
            // An unlit pane used to be 0x14110e in with the woodwork, which
            // after tone mapping is pure black -- a hole cut in the wall, and
            // the blackest thing in any frame it appears in. Real glass at
            // this angle is mostly Fresnel: it mirrors the sky and reads as a
            // cool mid grey, darker than the wall but nowhere near zero. Its
            // own material, so it can be smooth and see the environment.
            pushPart(lit ? panes : dark, G.box(PANE_W, PANE_H, 0.06), lit ? 0xffc47e : 0xffffff, out(0.03));
            // Glazing bars. Without them a pane is one flat rectangle, which
            // is the single thing that says "a texture of a window" rather
            // than "a window" -- and a light of this date is a small leaded
            // one, not a sheet. One mullion, one transom: four lights.
            pushPart(bars, G.box(0.055, PANE_H, 0.05), 0xb8a896, out(0.065));
            pushPart(bars, G.box(PANE_W, 0.055, 0.05), 0xb8a896, out(0.065));
            // Jamb, head and sill were 0x36291d, which is a dark enough brown
            // that in a dim interior it tone maps to nothing and the window
            // keeps its black rectangle -- only now as a thick border round a
            // lit pane. That is backwards: the reveal is the piece of wall
            // standing closest to a daylight opening, so it is the *best* lit
            // surface in the room, not the worst. Weathered oak catching light
            // off its own window.
            // The jambs stand between the sill and the head, not through
            // them: run past both, their ends lay in the plane of the head's
            // top and front and of the sill's underside, and those faces took
            // turns to be drawn -- the flicker under every upper window.
            for (const s of [-1, 1]) {
              pushPart(surround, G.box(0.17, PANE_H + 0.02, REVEAL), 0xffffff,
                at(px + tx * s * (PANE_W / 2 + 0.085) + fnx * (REVEAL / 2),
                   y - 0.01, pz + tz * s * (PANE_W / 2 + 0.085) + fnz * (REVEAL / 2), 0, fry, 0));
            }
            pushPart(surround, G.box(PANE_W + 0.34, 0.17, REVEAL), 0xffffff,
              at(px + fnx * (REVEAL / 2), y + PANE_H / 2 + 0.085, pz + fnz * (REVEAL / 2), 0, fry, 0));
            // The sill oversails the reveal and is what the rain runs off.
            pushPart(surround, G.box(PANE_W + 0.56, 0.15, REVEAL + 0.14), 0xe8e2d8,
              at(px + fnx * (REVEAL / 2 + 0.05), y - PANE_H / 2 - 0.095,
                 pz + fnz * (REVEAL / 2 + 0.05), 0, fry, 0));
            // A window bright enough to see from thirty metres is spilling
            // light on the wall under it. One candidate per lit pane; the pool
            // only ever lights the nearest handful, so this costs nothing until
            // you are standing in front of one.
            //
            // `outdoor` matters: without it the pool ran this at a flat 3.4
            // around the clock -- daylight included -- while the street lamp
            // beside it earned its 2.6x night lift, a 20:1 ratio, and a judge
            // standing under a lit window at night metered the paving as cold
            // as paving fifteen metres off. Marked outdoor it is 13 after
            // dark and nothing at noon, which is what a window does.
            if (lit) {
              windowLights.push({
                x: px + fnx * 0.9, y, z: pz + fnz * 0.9,
                color: 0xffb063, intensity: 5.0, radius: 9.0, flicker: false,
                outdoor: true,
              });
            }
          }
        }
      }
    }
    partIndoor = null;
    if (panes.length) {
      // A lit pane is glass that happens to have a fire behind it, not a lamp
      // set into a wall. This used to be pure emissive at full strength around
      // the clock, so at noon every window in Midgaard was a flat tan panel --
      // which is exactly how they read. Same glass as the unlit ones, and the
      // glow is driven by the hour: nearly nothing by day, everything at night.
      const glow = new THREE.MeshStandardMaterial({
        vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.08,
        color: 0x141a24, roughness: 0.10, metalness: 0.22,
        envMapIntensity: 1.25, transparent: true, opacity: 0.86,
      });
      // A room behind every lit pane, tinted by the pane's vertex colour.
      interiorGlass(glow, { tint: true, opaque: true });
      honourEnv(glow);
      glowMaterial = glow;
      const mesh = new THREE.Mesh(markPanes(mergeGeometries(panes, false)), glow);
      group.add(mesh);
    }
    if (dark.length) {
      // Smooth, dark and almost entirely environment: at any angle off normal
      // this reads as sky reflected in old glass rather than as a void.
      // Metalness at 0.38 is not what glass is; it is what old glass *looks*
      // like from the street. A true dielectric reflects 4% head-on, so a pane
      // seen square stays almost black, and a wall of black rectangles is what
      // this was reported as twice. Raising F0 buys the sky reflection that a
      // real window gets from being slightly bowed and never quite flat.
      // Env at 2.8 with no transparency made this a mirror, not a window: on a
      // cloudless day every pane in town reflected the same patch of sky, so
      // every building wore identical flat pale panels. Glass reflects the sky
      // *and* lets you see the dark behind it, and the second half is what was
      // missing -- so it is transparent now, the reflection is dialled back to
      // something a bowed old pane would really give, and the depth comes from
      // the tint rather than from opacity.
      const glass = new THREE.MeshStandardMaterial({
        vertexColors: true, color: 0x141a24, roughness: 0.10, metalness: 0.22,
        envMapIntensity: 1.25, transparent: true, opacity: 0.82,
      });
      glass.name = 'windowglass';
      // The other half of the same window. Everything above is about how a
      // pane looks from the street; from *inside* a room it was a black
      // rectangle at head height, which is what got reported. A window is a
      // hole: in daylight it is the brightest thing in a dark room, not the
      // darkest. The buildings are solid boxes so there is no hole to see
      // through, and the emissive is what stands in for one -- driven from
      // the hour's haze colour by setDaylight(), so it goes out at night and
      // the lit-window glow takes over.
      glass.emissive = new THREE.Color(0x000000);
      // ...and what that daylight shows is a room, not a flat panel -- nor,
      // opaque, the masonry of the wall the pane is laid on.
      interiorGlass(glass, { opaque: true, day: 'day' });
      honourEnv(glass);
      glassMaterial = glass;
      const mesh = new THREE.Mesh(mergeGeometries(dark, false), glass);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    for (const [name, list] of dressings) {
      const mesh = new THREE.Mesh(projectUv(mergeGeometries(list, false), materials[name]), materials[name]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // --- water surfaces -----------------------------------------------------

  const waterMaterials = [];
  const fountains = [];
  for (const w of waters) {
    if (w.basin) {
      const fountain = makeFountainWater(w);
      group.add(fountain.group);
      fountains.push(fountain);
      continue;
    }
    // A reach of river fills its cell and is square; a basin is round. Round
    // ones say so with a radius, and a step of rapids with its two sides.
    const geo = w.radius
      ? new THREE.CircleGeometry(w.radius, 28)
      : new THREE.PlaneGeometry(w.w ?? w.size, w.d ?? w.size, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: {
        time: { value: 0 },
        shallow: { value: new THREE.Color(w.shallow ?? 0x4d8f8c) },
        deep: { value: new THREE.Color(w.deep ?? 0x14343c) },
        skyColour: { value: new THREE.Color(0x9fc4e8) },
        skyMix: { value: 1.3 },
        skyGain: { value: 1 },
        bodySky: { value: 0 },
        chop: { value: w.chop ?? 1 },
        glint: { value: w.glint ?? 0.8 },
      },
      transparent: true,
    });
    // What this body of water is, as against what the weather is doing to it.
    // `refreshWater` scales both by the hour, so they have to be kept.
    material.userData.chopBase = w.chop ?? 1;
    material.userData.glintBase = w.glint ?? 0.8;
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(w.x, w.y, w.z);
    group.add(mesh);
    waterMaterials.push(material);
  }

  // --- mill wheels --------------------------------------------------------

  // An undershot wheel (build.js `buildShireMill`, after storybook mill.js):
  // two rims on eight spokes each, sixteen floats between them, a hub and the
  // axle on to its bearings; the floats at the bottom dip in the leat and go
  // with the water. Its axle is along `ax`, `az` (out of the mill's wall).
  const wheels = [];
  const wheelWood = options.materials?.wood || null;
  for (const w of millwheels) {
    if (!wheelWood) break;
    const R = w.r; const wide = w.wide;
    const parts = [];
    const put = (geo, x, y, z, rx = 0) => { geo.rotateX(rx); geo.translate(x, y, z); parts.push(geo); };
    for (const sx of [-1, 1]) {
      const rim = new THREE.TorusGeometry(R - 0.15, 0.1, 5, 32).rotateY(Math.PI / 2);
      rim.translate(sx * (wide / 2 - 0.05), 0, 0);
      parts.push(rim);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.2;
        const g = new THREE.BoxGeometry(0.09, R - 0.4, 0.13).translate(0, (R - 0.4) / 2 + 0.2, 0);
        put(g, sx * (wide / 2 - 0.05), 0, 0, a);
      }
    }
    for (let k = 0; k < 16; k++) {
      const g = new THREE.BoxGeometry(wide - 0.02, 0.62, 0.05).translate(0, R - 0.1, 0);
      put(g, 0, 0, 0, (k / 16) * Math.PI * 2);
    }
    parts.push(new THREE.CylinderGeometry(0.27, 0.27, wide + 0.12, 12).rotateZ(Math.PI / 2));
    const axle = new THREE.CylinderGeometry(0.13, 0.13, w.axle, 10).rotateZ(Math.PI / 2);
    axle.translate(w.axleMid, 0, 0);
    parts.push(axle);
    const merged = mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g));
    for (const g of parts) g.dispose();
    // The batched materials colour by vertex: silvered oak, paler than the wall behind it.
    const tone = new Float32Array(merged.attributes.position.count * 3);
    for (let i = 0; i < tone.length; i += 3) { tone[i] = 1.25; tone[i + 1] = 1.17; tone[i + 2] = 1.04; }
    merged.setAttribute('color', new THREE.BufferAttribute(tone, 3));
    const spin = new THREE.Mesh(merged, wheelWood);
    spin.castShadow = true;
    const holder = new THREE.Group();
    holder.name = 'millwheel';
    holder.position.set(w.x, w.y, w.z);
    holder.rotation.y = Math.atan2(-w.az, w.ax);
    holder.add(spin);
    group.add(holder);
    wheels.push({ spin, flow: w.flow ?? 1 });
  }

  // --- chimney smoke ------------------------------------------------------

  let smokeSystem = null;
  if (smokes.length) {
    // Big soft sprites are pure overdraw: at 3.2 m across, a few of them near
    // the camera cost more than the whole town behind them. Measured at 4.5 ms
    // a frame on an M4 Max, against 1.8 for everything else put together.
    const perEmitter = 6;
    const total = smokes.length * perEmitter;
    const positions = new Float32Array(total * 3);
    const seeds = new Float32Array(total);
    smokes.forEach((s, i) => {
      for (let p = 0; p < perEmitter; p++) {
        const idx = i * perEmitter + p;
        positions[idx * 3] = s.x;
        positions[idx * 3 + 1] = s.y;
        positions[idx * 3 + 2] = s.z;
        seeds[idx] = p / perEmitter + strHash(`${s.x}${s.z}`, p) * 0.05;
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
    const material = new THREE.PointsMaterial({
      size: 1.3, map: smokeTexture(), transparent: true, depthWrite: false,
      color: 0x9a978f, opacity: 0.42, sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    points.layers.set(OVERLAY_LAYER); // kept out of the AO prepass, see makeLabel
    group.add(points);
    smokeSystem = { points, geo, base: positions.slice(), seeds };
  }

  // --- the cloud the giant chain goes up into ----------------------------
  // #3120: "The chain disappears in the clouds." Drawn to its full height it
  // was 130 m of iron, a hairline hanging from the top of the frame down the
  // Concourse. It stops at 36 m now, inside a heap of low cloud that hides
  // where it goes. Lit, not glowing: at night it is barely there, as a cloud
  // is. One instanced draw of camera-facing puffs, turned each frame.
  let mistSystem = null;
  if (mists.length) {
    const PUFFS = 20;
    // Coloured each frame from the fog, which is the colour of the haze at
    // the horizon at this hour: lit by the sun, a cloud seen against the
    // light at dusk came out as a black blot on the sky.
    const material = new THREE.MeshBasicMaterial({
      map: mistTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
      fog: false, toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, mists.length * PUFFS);
    const puffs = [];
    mists.forEach((m, k) => {
      for (let i = 0; i < PUFFS; i++) {
        const a = strHash(`${m.x},${m.z}`, i) * Math.PI * 2;
        // The first few sit on the chain's end and hide it; the rest spread
        // it into a bank, wider than it is deep.
        // The core is stacked up the last of the chain to past its end, so
        // no line of sight -- from the Concourse or from right under it --
        // finds the end outside the cloud.
        const core = 7;
        const r = i < core ? 0.5 + (i % 2) * 0.8 : 2 + strHash(`${m.z}`, i + 40) * 10;
        const size = i < core ? 7 + (i % 3) : 8 + strHash(`${m.x}`, i + 80) * 7;
        const span = (m.top ?? m.y + 6) + 3 - m.y;
        puffs.push({
          x: m.x + Math.cos(a) * r, y: m.y + (i < core ? (i / (core - 1)) * span - 1 : -2 + strHash(`${m.x}${m.z}`, i + 9) * 7), z: m.z + Math.sin(a) * r,
          w: size * 2.1, h: size, spin: strHash(`${m.z}${m.x}`, i) * Math.PI * 2, index: k * PUFFS + i,
        });
      }
    });
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.layers.set(OVERLAY_LAYER); // out of the AO prepass, like the smoke
    group.add(mesh);
    mistSystem = { mesh, puffs, white: new THREE.Color(0.93, 0.94, 0.96), q: new THREE.Quaternion(), roll: new THREE.Quaternion(), m: new THREE.Matrix4(), p: new THREE.Vector3(), s: new THREE.Vector3(), z: new THREE.Vector3(0, 0, 1) };
  }

  // --- doors --------------------------------------------------------------

  // A 2.7 m opening is a gateway, not a house door, and one leaf across the
  // whole of it read as a barn lid -- a review metered the old untextured
  // panel at luminance 1.4 against a sky of 133 and called it a black
  // rectangle, which it was: bare vertex colour has nothing to catch the
  // light with. So: two boarded leaves from the library, planks and iron
  // dressed by the baked materials, hinged on their own jambs. The flat
  // panel survives as the fallback, half-width, for `?assets=off`.
  const doorMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const leafAsset = assets ? assets.get('door_leaf') : null;
  // Reference size the leaf was modelled at; the viewer scales to the opening.
  const LEAF_W = 1.35;
  const LEAF_H = 2.85;
  const doors = [];
  // A door under the street is lit as the sewer's walls are: wearing the
  // sky's light it was black boards with only their torch-lit arrises
  // showing, which a judge read as embers.
  // `swap`, tag -> tag, as InstanceBatch's: see LID_WEAR.
  // `indoor`: the leaf lies in a walled room's floor and is lit as that room (assets.js `indoorGeometry`).
  const primitivesOf = (asset, buried = false, swap = null, indoor = false) => {
    const leaf = new THREE.Group();
    for (const kit of asset.primitives) {
      const worn = swap && swap[kit.materialName] ? { ...kit, material: assets.materialFor(swap[kit.materialName]) } : kit;
      const base = indoor ? { ...worn, geometry: indoorGeometry(worn.geometry) } : worn;
      const primitive = buried ? { ...base, material: buriedTwin(base.material) } : base;
      const mesh = new THREE.Mesh(primitive.geometry, primitive.material);
      mesh.castShadow = true;
      mesh.userData.doorPrimitive = primitive;
      leaf.add(mesh);
    }
    return leaf;
  };
  // Same hinge and reference size as `door_leaf`, in iron bars: a grate.
  const grateAsset = assets ? assets.get('grate_leaf') : null;
  /**
   * Mahn-Tor's gates (build.js `grandGateFor`): a leaf modelled at 3.2 x 7.2 m
   * and carved on both faces, hung like every other leaf -- hinge edge at x =
   * 0, running out along +x -- and scaled to the opening it was given.
   */
  const GRAND_LEAF = [3.2, 7.2];
  const makeGrandLeaf = (spec, leafWidth) => {
    const asset = assets ? assets.get(spec.grand) : null;
    if (!asset) throw new Error(`actors: grand gate leaf ${spec.grand} is missing`);
    const leaf = primitivesOf(asset);
    leaf.scale.set(leafWidth / GRAND_LEAF[0], spec.height / GRAND_LEAF[1], 1);
    return leaf;
  };
  const makeLeaf = (leafWidth, height, grate = false, buried = false) => {
    if (grate && grateAsset) {
      const leaf = primitivesOf(grateAsset, buried);
      leaf.scale.set(leafWidth / LEAF_W, (height - 0.05) / LEAF_H, 1);
      return leaf;
    }
    if (leafAsset) {
      const leaf = primitivesOf(leafAsset, buried);
      leaf.scale.set(leafWidth / LEAF_W, (height - 0.05) / LEAF_H, 1);
      return leaf;
    }
    const parts = [];
    pushPart(parts, G.box(leafWidth - 0.06, height - 0.1, 0.14), 0x5a4028, at(leafWidth / 2, height / 2, 0));
    for (const y of [height * 0.25, height * 0.75]) {
      pushPart(parts, G.box(leafWidth - 0.1, 0.16, 0.18), 0x33302c, at(leafWidth / 2, y, 0));
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts, false), doorMaterial);
    mesh.castShadow = true;
    return mesh;
  };

  /**
   * The Shire's door: one round leaf covering the whole opening.
   *
   * Same conventions as `door_leaf` -- hinge edge at x = 0, leaf running out
   * along +x, boards in the z = 0 plane, ironwork out along +z -- measured off
   * the file rather than assumed: planks span x 0..1.5, y 0.004..1.496,
   * z +/-0.034, and the iron rim overshoots the nominal circle by 8 mm at
   * -0.016 / 1.508. So the circle's centre is (0.75, 0.75) and its diameter
   * is 1.5.
   *
   * The one thing it cannot share with `door_leaf` is the scale: that one is
   * stretched width/1.35 by height/2.85 independently, and doing that to a
   * circle gives an ellipse. This scales uniformly on the shorter side of the
   * opening, so a 3.2 x 3.1 m doorway carries a 3.1 m circle with 5 cm of
   * jamb showing either side.
   */
  const ROUND_LEAF = 1.5;
  const roundAsset = assets ? assets.get('door_round') : null;
  /**
   * The Shire's doors in a round doorway (tools/blender/shire.py): the circle
   * the ring round them makes, 3.2 m across with the floor cutting its foot,
   * at its real size and hung on the left jamb like every leaf here. Its
   * boards are modelled in `doorgreen` and wear the colour the room chose.
   */
  const shireLeafAsset = assets ? assets.get('shire_door_leaf') : null;
  const makeShireLeaf = (width, paint) => {
    const leaf = primitivesOf(shireLeafAsset);
    leaf.scale.setScalar(width / 3.2);
    const coat = paint && options.materials && options.materials[paint];
    if (coat) {
      for (const mesh of leaf.children) if (mesh.material && mesh.material.name === 'doorgreen') mesh.material = coat;
    }
    return leaf;
  };
  const makeRoundLeaf = (size) => {
    if (roundAsset) {
      const leaf = primitivesOf(roundAsset);
      leaf.scale.setScalar(size / ROUND_LEAF);
      return leaf;
    }
    // The `?assets=off` fallback: a flat panel, as wide as it is tall, with
    // its boards running the way the model's do.
    const parts = [];
    pushPart(parts, G.cylinder(size / 2 - 0.02, size / 2 - 0.02, 0.14, 24), 0x4f6a3a,
      at(size / 2, size / 2, 0, Math.PI / 2, 0, 0));
    pushPart(parts, G.cylinder(0.1, 0.1, 0.2, 10), 0x33302c,
      at(size / 2, size / 2, 0, Math.PI / 2, 0, 0));
    const mesh = new THREE.Mesh(mergeGeometries(parts, false), doorMaterial);
    mesh.castShadow = true;
    return mesh;
  };

  /**
   * A door the room's words say is not boards (build.js `doorLeaf`): "a large
   * black stone door" is one slab with a raised margin round a sunk field,
   * iron is a plate with rows of studs, the great tree's door is its own wood
   * with the carving standing proud. Same hinge frame as `door_leaf`.
   */
  const slabMaterials = new Map();
  const slabMaterial = (leaf) => {
    const key = `${leaf.material}|${leaf.tint ? leaf.tint.map((c) => c.toFixed(3)).join(',') : ''}`;
    if (slabMaterials.has(key)) return slabMaterials.get(key);
    const base = options.materials && options.materials[leaf.material];
    if (!base) throw new Error(`actors: door leaf material ${leaf.material} is missing`);
    const m = base.clone();
    // A clone keeps the maps but not the shader hooks that light it like the wall.
    m.onBeforeCompile = base.onBeforeCompile;
    m.customProgramCacheKey = base.customProgramCacheKey;
    m.onBeforeRender = base.onBeforeRender;
    // Nor its defines, which say whether it is lit as underground: without
    // them a buried stone door mirrored the sky and came out white.
    m.defines = { ...base.defines };
    m.defaultAttributeValues = base.defaultAttributeValues;
    if (leaf.tint) m.color.setRGB(leaf.tint[0], leaf.tint[1], leaf.tint[2]);
    slabMaterials.set(key, m);
    return m;
  };
  const makeSlab = (leafWidth, height, leaf) => {
    const parts = [];
    const w = leafWidth - 0.03; const h = height - 0.05; const T = 0.12;
    pushPart(parts, G.box(w, h, T), 0xffffff, at(w / 2, h / 2, 0));
    // The margin, proud of the field on both faces.
    const m = leaf.carved ? 0.16 : 0.12;
    for (const face of [-1, 1]) {
      const z = face * (T / 2 + 0.015);
      pushPart(parts, G.box(w, m, 0.03), 0xffffff, at(w / 2, h - m / 2, z));
      pushPart(parts, G.box(w, m, 0.03), 0xffffff, at(w / 2, m / 2, z));
      pushPart(parts, G.box(m, h, 0.03), 0xffffff, at(m / 2, h / 2, z));
      pushPart(parts, G.box(m, h, 0.03), 0xffffff, at(w - m / 2, h / 2, z));
      pushPart(parts, G.box(w - 2 * m, m * 0.7, 0.03), 0xffffff, at(w / 2, h * 0.52, z));
      if (leaf.studs) {
        for (let y = 0.35; y < h - 0.2; y += 0.42) {
          for (const x of [m * 0.5, w - m * 0.5]) pushPart(parts, G.sphere(0.035, 6), 0xffffff, at(x, y, z + face * 0.015));
        }
      }
      if (leaf.carved) {
        // A knot of leaves in each field: rings of lobes, proud of the wood.
        for (const cy of [h * 0.27, h * 0.77]) {
          for (let k = 0; k < 7; k++) {
            const a = (k / 7) * Math.PI * 2;
            pushPart(parts, G.sphere(0.07, 8), 0xffffff, at(w / 2 + Math.cos(a) * 0.17, cy + Math.sin(a) * 0.17, z, 0, 0, a, 1.5, 0.7, 0.35));
          }
          pushPart(parts, G.sphere(0.06, 8), 0xffffff, at(w / 2, cy, z, 0, 0, 0, 1, 1, 0.4));
        }
      }
    }
    pushPart(parts, G.cylinder(0.06, 0.06, 0.06, 12), 0x9a9a9a, at(w - m - 0.12, h * 0.5, -(T / 2 + 0.05), Math.PI / 2, 0, 0));
    const material = slabMaterial(leaf);
    const geo = projectUv(mergeGeometries(parts, false), material);
    // One stone, not courses of it: the whole leaf reads from inside a single
    // block of the tile, clear of its joints (a 3 m tile of 1.5 x 0.6 m slabs).
    if (!leaf.carved && !leaf.studs) {
      const uv = geo.attributes.uv; const sc = material.userData.uvScale ?? 1;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, 0.04 + ((uv.getX(i) / sc) / Math.max(w, 0.1) % 1) * 0.42, 0.025 + ((uv.getY(i) / sc) / h % 1) * 0.15);
      }
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    return mesh;
  };

  // --- lids: what shuts a way up or down (build.js `buildLidStair`, `hangLid`) --

  /**
   * A lid's leaf, lying shut in its own frame: the hinge along z at x = 0, the
   * leaf out along +x, its top face at y = 0 and its thickness below -- the
   * conventions of tools/blender/hatches.py, so the model and the fallback
   * hang the same way. Scaled to the opening it lies in: [model, x, z] are
   * the size the model was made at.
   */
  const LID_MODELS = {
    trapdoor: ['trapdoor_leaf', 1.2, 1.2], boards: ['trapdoor_leaf', 1.2, 1.2],
    slab: ['tomb_slab', 1.0, 2.1], stone: ['tomb_slab', 1.0, 2.1], grate: ['floor_grate', 1.0, 1.0],
    coffin: ['coffin_lid', 1.62, 2.46],
  };
  // "A jet black coffin": its wood as dark as build.js tints the coffin's
  // (LID_DRESS), which still holds a value in a room without sun.
  const COFFIN_TINT = [0.16, 0.14, 0.14];
  // The trapdoor's brace is tagged `oak`, assets.js's flat brown for shoes,
  // which has no hook to take the sky's blue out of shade: under an open
  // leaf in a room it read near black, as its frame did (build.js LID_DRESS).
  const LID_WEAR = { oak: 'wood' };
  const lidMaterial = (name, buried) => {
    const base = options.materials && options.materials[name];
    if (!base) throw new Error(`actors: lid material ${name} is missing`);
    // A leaf takes no shadow: underground it must not take the sun either.
    return buried ? buriedTwin(base, { sunless: true }) : base;
  };
  // A forcefield is light, not a thing: unlit, a translucent sheet that fades
  // as it opens. Added to what is behind it, it vanished against a noon sky.
  const fieldMaterial = new THREE.MeshBasicMaterial({
    color: 0x86dcff, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide,
  });
  const makeField = (w, l, flat) => {
    const geo = new THREE.PlaneGeometry(w, l);
    if (flat) geo.rotateX(-Math.PI / 2);
    geo.translate(w / 2, flat ? 0 : l / 2, 0);
    const mesh = new THREE.Mesh(geo, fieldMaterial.clone());
    mesh.renderOrder = 2;
    return mesh;
  };
  const fadeField = (mesh, t) => {
    mesh.material.opacity = 0.38 * (1 - t);
    mesh.visible = t < 0.98;
  };
  /**
   * A leaf over a room underground, lying in a floor that is not (build.js
   * `buriedBelow`): shut, its underside is seen only from below, and there it
   * has to be lit as that room is. Lit as the graveyard, the tombs' slabs read
   * (48,45,37) at noon and (7,8,10) at night from inside the tomb. So the
   * faces that look down are a mesh of their own -- the room below's twin
   * while the lid is shut, the leaf's own surface once it stands in the air --
   * and the rest keeps the leaf's shared geometry, instanced as it was.
   */
  const splitCache = new WeakMap(); // geometry -> { rest, under }
  const splitUnder = (geometry) => {
    let split = splitCache.get(geometry);
    if (split) return split;
    const pos = geometry.getAttribute('position');
    const index = geometry.index ? geometry.index.array : Array.from({ length: pos.count }, (_, i) => i);
    const rest = []; const under = [];
    const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3();
    for (let i = 0; i < index.length; i += 3) {
      a.fromBufferAttribute(pos, index[i]); b.fromBufferAttribute(pos, index[i + 1]); c.fromBufferAttribute(pos, index[i + 2]);
      const n = b.sub(a).cross(c.sub(a)).normalize();
      (n.y < -0.5 ? under : rest).push(index[i], index[i + 1], index[i + 2]);
    }
    const part = (list) => {
      const g = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
      g.setIndex(list);
      return g;
    };
    split = under.length ? { rest: part(rest), under: part(under) } : { rest: geometry, under: null };
    splitCache.set(geometry, split);
    return split;
  };
  const splitUnderside = (leaf) => {
    const meshes = [];
    leaf.traverse((m) => { if (m.isMesh) meshes.push(m); });
    const unders = [];
    for (const mesh of meshes) {
      const { rest, under } = splitUnder(mesh.geometry);
      if (!under) continue;
      mesh.geometry = rest;
      if (mesh.userData.doorPrimitive) mesh.userData.doorPrimitive = { ...mesh.userData.doorPrimitive, geometry: rest };
      const open = mesh.material;
      const shut = buriedTwin(open, { sunless: true });
      const u = new THREE.Mesh(under, shut);
      u.position.copy(mesh.position); u.quaternion.copy(mesh.quaternion); u.scale.copy(mesh.scale);
      u.castShadow = mesh.castShadow;
      u.userData.underside = { open, shut };
      mesh.parent.add(u);
      unders.push(u);
    }
    return unders;
  };
  const makeLidLeaf = (h, buried, indoor = false) => {
    const leaf = new THREE.Group();
    const kit = LID_MODELS[h.kind];
    const found = kit && assets ? assets.get(kit[0]) : null;
    if (found) {
      const node = primitivesOf(found, buried, LID_WEAR, indoor);
      // The leaves are drawn instanced from their primitives
      // (`instanceDoorLeaves`), so the coffin's own colour goes there.
      for (const mesh of node.children) {
        const primitive = mesh.userData.doorPrimitive;
        if (h.kind !== 'coffin' || primitive.materialName !== 'wood') continue;
        const geometry = primitive.geometry.clone();
        const col = geometry.attributes.color;
        for (let i = 0; i < col.count; i++) col.setXYZ(i, ...COFFIN_TINT);
        mesh.geometry = geometry;
        mesh.userData.doorPrimitive = { ...primitive, geometry };
      }
      node.scale.set(h.width / kit[1], 1, h.length / kit[2]);
      leaf.add(node);
      return leaf;
    }
    // The fallback (`?assets=off`), from the baked surfaces. White where the
    // surface is its own colour: they are vertex-coloured, and black without.
    const byMaterial = new Map();
    const part = (material, geo, colour, matrix) => {
      if (!byMaterial.has(material)) byMaterial.set(material, []);
      pushPart(byMaterial.get(material), geo, colour, matrix);
    };
    const W = h.width; const L = h.length;
    if (h.kind === 'grate') {
      for (const z of [-L / 2 + 0.025, L / 2 - 0.025]) part('iron', G.box(W, 0.05, 0.05), 0xffffff, at(W / 2, -0.025, z));
      for (const x of [0.025, W - 0.025]) part('iron', G.box(0.05, 0.05, L - 0.1), 0xffffff, at(x, -0.025, 0));
      for (let z = -L / 2 + 0.14; z < L / 2 - 0.08; z += 0.12) part('iron', G.box(W - 0.06, 0.035, 0.022), 0xffffff, at(W / 2, -0.022, z));
      for (let x = 0.26; x < W - 0.15; x += 0.24) part('iron', G.box(0.03, 0.05, L - 0.08), 0xffffff, at(x, -0.035, 0));
    } else if (h.kind === 'slab' || h.kind === 'stone') {
      // "A large rectangular slab of dark grey stone": a field sunk a little
      // inside a margin, where the name was cut.
      const tone = h.kind === 'slab' ? 0x8c8c90 : 0xb0aca4;
      part('rock', G.box(W - 0.01, 0.15, L - 0.01), tone, at(W / 2, -0.087, 0));
      if (h.kind === 'slab') {
        const m = 0.09;
        for (const z of [-L / 2 + m / 2, L / 2 - m / 2]) part('rock', G.box(W - 0.01, 0.012, m), tone, at(W / 2, -0.006, z));
        for (const x of [m / 2, W - m / 2]) part('rock', G.box(m, 0.012, L - 2 * m), tone, at(x, -0.006, 0));
      }
    } else if (h.kind === 'coffin') {
      // "A jet black coffin": the lid of one, with a raised panel. Never RGB 0.
      part('wood', G.box(W, 0.055, L), 0x2e2828, at(W / 2, -0.0525, 0));
      part('wood', G.box(W - 0.24, 0.025, L - 0.34), 0x2e2828, at(W / 2, -0.0125, 0));
    } else {
      // Boards across from the hinge, two battens under them, two straps and a ring.
      const n = Math.max(3, Math.round(L / 0.24));
      for (let k = 0; k < n; k++) {
        const z = -L / 2 + (k + 0.5) * (L / n);
        part('doorboard', G.box(W - 0.01, 0.04, L / n - 0.01), 0xffffff, at(W / 2, -0.032, z));
      }
      for (const z of [-L / 3, L / 3]) part('wood', G.box(W - 0.16, 0.035, 0.12), 0xffffff, at(W / 2, -0.07, z));
      for (const z of [-L / 4, L / 4]) part('iron', G.box(W * 0.8, 0.008, 0.06), 0xffffff, at(W * 0.4 + 0.02, -0.006, z));
      const ring = new THREE.TorusGeometry(0.055, 0.011, 6, 14);
      part('iron', ring, 0xffffff, at(W - 0.14, -0.004, 0, Math.PI / 2, 0, 0));
      ring.dispose();
    }
    for (const [material, parts] of byMaterial) {
      const m = lidMaterial(material, buried);
      const geometry = projectUv(mergeGeometries(parts, false), m);
      if (indoor) geometry.setAttribute('aIndoor', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(1), 1));
      const mesh = new THREE.Mesh(geometry, m);
      mesh.castShadow = true;
      leaf.add(mesh);
    }
    return leaf;
  };
  /** A lid lying in a floor, hung on its hinge: rotation.z about the hinge raises the free edge. */
  const hangLidLeaf = (h, buried, indoor = false) => {
    const pivot = new THREE.Group();
    pivot.position.set(h.x, h.y, h.z);
    // Local +x out of the hinge across the leaf: (cos, -sin) of the turn about y.
    pivot.rotation.y = Math.atan2(-h.uz, h.ux);
    const hinge = new THREE.Group();
    pivot.add(hinge);
    group.add(pivot);
    if (h.kind === 'forcefield') {
      const field = makeField(h.width, h.length, true);
      hinge.add(field);
      return [{ node: pivot, swing: (t) => fadeField(field, t) }];
    }
    const leaf = makeLidLeaf(h, buried, indoor);
    hinge.add(leaf);
    const unders = h.buriedBelow && !buried ? splitUnderside(leaf) : [];
    return [{
      node: pivot,
      swing: (t) => {
        hinge.rotation.z = t * h.angle;
        for (const u of unders) u.material = t > 0 ? u.userData.underside.open : u.userData.underside.shut;
      },
    }];
  };
  /** A forcefield standing in a doorway (build.js `climb`). */
  const hangField = (spec) => {
    const pivot = new THREE.Group();
    const [ux, uz] = [Math.cos(spec.rotY), -Math.sin(spec.rotY)];
    pivot.position.set(spec.x - ux * spec.width / 2, spec.y, spec.z - uz * spec.width / 2);
    pivot.rotation.y = spec.rotY;
    const field = makeField(spec.width, spec.height, false);
    pivot.add(field);
    group.add(pivot);
    return [{ node: pivot, swing: (t) => fadeField(field, t) }];
  };
  /**
   * Every face of one lid -- the room above's and the room below's, the
   * ladder's end and the pit's -- is a door of its own in `doors`, so that the
   * rules' `hingesOf`, main.js's step and nav.js's `doorOpen` find it by
   * (room, dir) from either side. They share one state: the lid is open only
   * while every face says it is, which is how both sides of a way the resets
   * leave half shut (#910 down shut, #918 up open) agree on what stands
   * there. `stored` is each face's own word, set by the rules' `syncDoor`.
   */
  const lids = new Map();
  const lidOf = (way) => {
    let lid = lids.get(way);
    if (!lid) {
      lid = { way, faces: [], portals: [], shown: true, get open() { return this.faces.every((f) => f.stored); } };
      lids.set(way, lid);
    }
    return lid;
  };
  const swingPivot = (p, t) => {
    if (p.swing) p.swing(t);
    else p.node.rotation.y = p.base + p.sign * t * (Math.PI / 2) * 0.95;
  };
  /** A lid's portals are in `portals` only while it is open: walking into a shut one goes nowhere. */
  const showLidPortals = (lid) => {
    if (lid.open === lid.shown || !lid.portals.length) return;
    lid.shown = lid.open;
    if (lid.shown) built.portals.push(...lid.portals);
    else for (const p of lid.portals) { const i = built.portals.indexOf(p); if (i >= 0) built.portals.splice(i, 1); }
  };

  yield 0.78;
  for (const spec of built.doors) {
    const [ux, uz] = [Math.cos(spec.rotY), -Math.sin(spec.rotY)];
    // `single` is a one-leaf opening: the log cabin's doorway is 1.00 m of
    // clear width and a one-room cabin does not have double doors, so the leaf
    // spans the whole of it instead of being half of a pair.
    const leafWidth = spec.single ? spec.width - 0.03 : spec.width / 2 - 0.015;
    const lid = spec.way ? lidOf(spec.way) : null;
    // A lid's face seen from the room it has no leaf in; a lid lying in a
    // floor; a forcefield in a doorway. Everything else hangs on its jambs.
    const pivots = spec.leafless ? [] : spec.hatch ? hangLidLeaf(spec.hatch, buriedAt(spec.x, spec.y, spec.z), walledAt(spec.x, spec.y, spec.z)) : spec.forcefield ? hangField(spec) : [];
    // A circle cannot be split down the middle and still be a circle, so a
    // round door is a single leaf hung on one jamb -- and so is `single`.
    for (const side of (spec.leafless || spec.hatch || spec.forcefield ? [] : spec.round || spec.single ? [-1] : [-1, 1])) {
      const pivot = new THREE.Group();
      pivot.position.set(spec.x + side * ux * spec.width / 2, spec.y, spec.z + side * uz * spec.width / 2);
      pivot.rotation.y = spec.rotY;
      const leaf = spec.grand ? makeGrandLeaf(spec, leafWidth)
        : spec.shire && shireLeafAsset ? makeShireLeaf(spec.width, spec.paint)
        : spec.round
        ? makeRoundLeaf(Math.min(spec.width, spec.height))
        : (spec.leaf && !spec.grate ? makeSlab(leafWidth, spec.height, spec.leaf) : makeLeaf(leafWidth, spec.height, spec.grate, spec.y < -2));
      // The right-hand leaf is the left one mirrored, so its boards run back
      // toward the middle and its straps still face the street. A negative
      // scale flips the winding; three flips the front face with it.
      if (side === 1) leaf.scale.x *= -1;
      pivot.add(leaf);
      group.add(pivot);
      // Leaves swing opposite ways to meet in the middle.
      pivots.push({ node: pivot, sign: -side, base: spec.rotY });
    }
    const door = lid ? {
      spec, pivots, lid, stored: !spec.closed, t: 0, buried: buriedAt(spec.x, spec.y, spec.z),
      // The lid's state, not this face's: see `lidOf`.
      get open() { return lid.open; },
      set open(v) { this.stored = !!v; },
    } : {
      spec, pivots, open: !spec.closed, target: spec.closed ? 0 : 1, t: spec.closed ? 0 : 1,
      buried: buriedAt(spec.x, spec.y, spec.z),
    };
    // Stand the leaves where `t` says they are. The updater only writes on a
    // change of t, so without this a door that starts open drew shut. A lid's
    // are stood once all its faces are in (below).
    if (!lid) for (const p of pivots) swingPivot(p, door.t);
    doors.push(door);
    if (lid) {
      lid.faces.push(door);
      if (spec.portals) lid.portals.push(...spec.portals);
      // What it stops a body with, shut (or, raised, open): build.js left
      // the spec there to be pointed at the lid.
      for (const item of [...(spec.colliders || []), ...(spec.platforms || [])]) item.door = lid;
      if (spec.collider) built.colliders.push({ ...spec.collider, door: lid });
      if (spec.leafless) continue;
      interactables.push({
        position: new THREE.Vector3(spec.x, spec.y + (spec.hatch ? 0 : spec.height / 2), spec.z),
        radius: 2.6,
        title: spec.keyword.split(/\s+/)[0] || 'door',
        get subtitle() { return spec.locked ? 'locked' : (lid.open ? 'open' : 'closed'); },
        body: 'Press E to open or close it; a locked one opens only to its key, or to a thief who can pick it.',
        kind: 'door',
        door,
      });
      continue;
    }
    // The far end of a one-way exit: shut against the room, never a thing to
    // open by hand, and swung by `update` for whoever comes down the street.
    if (spec.oneWay) {
      built.colliders.push({
        x0: spec.x - 1.2, x1: spec.x + 1.2, z0: spec.z - 1.2, z1: spec.z + 1.2,
        y0: spec.y, y1: spec.y + spec.height, door,
      });
      continue;
    }
    // Scenery: the round door in a turf bank has solid ground behind it, so it
    // is not something to be opened. Left interactive, E would swing it to
    // reveal a wall, which is worse than a door that stays shut.
    if (spec.scenery) continue;
    interactables.push({
      position: new THREE.Vector3(spec.x, spec.y + spec.height / 2, spec.z),
      radius: 2.6,
      title: spec.keyword.split(/\s+/)[0] || 'door',
      // The game owns the lock now (rules/actmove.js); this reads what it says.
      get subtitle() { return spec.locked ? 'locked' : (door.open ? 'open' : 'closed'); },
      body: 'Press E to open or close it; a locked one opens only to its key, or to a thief who can pick it.',
      kind: 'door',
      door,
    });
    // Every door gets its collider, shut or not: the mayor closes the city
    // gates at night, and a gate that was open at boot has to stop you then.
    // A grand gate's is as wide as the gate and no deeper than a door's.
    const along = spec.reach || 1.2;
    const alongZ = Math.abs(Math.sin(spec.rotY)) > 0.5;
    built.colliders.push({
      x0: spec.x - (alongZ ? 1.2 : along), x1: spec.x + (alongZ ? 1.2 : along),
      z0: spec.z - (alongZ ? along : 1.2), z1: spec.z + (alongZ ? along : 1.2),
      y0: spec.y, y1: spec.y + spec.height, door,
    });
  }

  // Every lid where all its faces say it is, and its portals with it.
  for (const lid of lids.values()) {
    const t = lid.open ? 1 : 0;
    for (const face of lid.faces) { face.t = t; for (const p of face.pivots) swingPivot(p, t); }
    showLidPortals(lid);
  }
  const doorLeaves = instanceDoorLeaves(doors, group);

  /**
   * A one-way gate opens for the eye coming at it from outside the room --
   * down the street the mud's exit runs along -- and shuts again once the
   * eye is well inside, past the collider's 1.2 m. From inside it never
   * opens, so the room keeps the way the mud refuses shut, to the arrow keys
   * (no exit) and to WASD (the collider) alike.
   */
  function oneWayGate(door, eye) {
    const { spec } = door;
    const [dx, , dz] = DIR_STEP4[spec.dir];
    const out = (eye.x - spec.x) * dx + (eye.z - spec.z) * dz;
    const lat = Math.abs((eye.x - spec.x) * dz - (eye.z - spec.z) * dx);
    const level = Math.abs(eye.y - spec.y - 1.6) < 2.5;
    if (!door.open) {
      if (level && out > 0.3 && out < 7 && lat < 3.5) door.open = true;
    } else if (!level || out < -1.9 || out > 9 || lat > 5) {
      door.open = false;
    }
  }

  // --- per-frame ----------------------------------------------------------

  // The cast smear first, then the contact patch over it, so the patch is not
  // diluted by having the smear drawn on top of it.
  const castShadows = figures.length ? makeContactShadows(figures.length, 0.34, 2) : null;
  const contactShadows = figures.length ? makeContactShadows(figures.length, 0.62, 3) : null;
  if (castShadows) group.add(castShadows);
  if (contactShadows) group.add(contactShadows);

  // Where the sun is, so the shadows know which way to lie. Direction points
  // from the ground *towards* the sun, matching main.js's sunDirection; `lift`
  // is how much of the light is the sun rather than sky, which is what decides
  // whether there is a sharp shadow at all.
  const sun = { x: 0.4, z: 0.4, elevation: 45, lift: 1 };
  // The sky the water answers to: its tone, and how much of the light is still
  // coming from a sun rather than from the whole dome. Both start at the values
  // the water shader shipped with, so nothing moves until setSky() is called.
  const overhead = { colour: new THREE.Color(0x9fc4e8), sun: 1 };
  /**
   * How much daylight a window is letting through. `level` is 0 at night and
   * 1 in the middle of the day; the colour is the hour's haze, so a dawn pane
   * is warm and a noon one is cold.
   */
  function setDaylight(colourHex, level) {
    if (glassMaterial) {
      glassMaterial.emissive.setHex(colourHex);
      glassMaterial.emissiveIntensity = Math.max(0, level);
    }
    // The other side of the same window. By day it is glass like any other and
    // barely glows; once the sun is off it, the fire behind it is the only
    // thing there is to see.
    if (glowMaterial) {
      glowMaterial.emissiveIntensity = 0.09 + 2.6 * Math.max(0, 1 - level / 0.55);
    }
  }

  function setSun(direction, elevationDeg, fraction = 1) {
    const len = Math.hypot(direction.x, direction.z) || 1;
    sun.x = direction.x / len;
    sun.z = direction.z / len;
    sun.elevation = elevationDeg;
    // Below the horizon there is no sun shadow at all, only the soft darkening
    // under the feet that any ambient occlusion would give you. `fraction` is
    // the same thing for weather rather than for the hour: under overcast
    // there is almost no directional light left, and without it every figure
    // would still throw a hard smear across the paving on a sunless day.
    sun.lift = THREE.MathUtils.clamp((elevationDeg + 2) / 12, 0, 1) * fraction;
    refreshWater(); // the water's glitter is the sun's, so it moves with it
    // Other players' figures are not this zone's (createPlayerFigure): they read it here.
    Object.assign(PLAYER_SUN, sun);
  }

  /**
   * What is over the water. `colourHex` is the hour's own sky -- the same
   * colour the hemisphere light is given -- and `sunFraction` is how much of
   * the light is still the sun rather than the whole dome, which is the number
   * the weather modifier already gives setSun().
   *
   * Under a stratus deck a river is a flat pale sheet: the deck is the only
   * source there is, so the water reads as the deck's own tone, its tint is
   * nearly gone, the chop has no sun to shade it, and there is no disc left to
   * glint off it. Under a clear sky none of that applies, and at sunFraction 1
   * every value below is exactly the constant the shader shipped with.
   */
  function setSky(colourHex, sunFraction = 1) {
    overhead.colour.setHex(colourHex);
    overhead.sun = THREE.MathUtils.clamp(sunFraction, 0, 1);
    refreshWater();
  }

  function refreshWater() {
    if (!waterMaterials.length) return;
    const cloud = 1 - overhead.sun; // 0 in the clear, 0.85 under the deck
    // A lobe this tight is a point source by construction, and cloud does not
    // dim the disc so much as remove it -- hence the square rather than a
    // straight fraction. sun.lift carries the hour as well as the weather, so
    // the glitter also goes out when the sun goes down.
    const disc = sun.lift * sun.lift;
    for (const material of waterMaterials) {
      const u = material.uniforms;
      u.skyColour.value.copy(overhead.colour);
      // Grazing angles have to be able to reach the sky's own tone, and the
      // sheet has to sit at the sky's own level to read as a mirror of it
      // rather than as a pane of coloured glass laid over the riverbed.
      u.skyMix.value = 1.3 + 1.2 * cloud;
      u.skyGain.value = 1 + 0.65 * cloud;
      u.bodySky.value = 0.45 * cloud;
      u.chop.value = material.userData.chopBase * (1 - 0.5 * cloud);
      u.glint.value = material.userData.glintBase * disc;
    }
  }

  const _shadowMatrix = new THREE.Matrix4();
  const _shadowPos = new THREE.Vector3();
  const _shadowQuat = new THREE.Quaternion();
  const _shadowScale = new THREE.Vector3();
  const _shadowAxis = new THREE.Vector3(0, 1, 0);

  const HIDDEN = { pos: new THREE.Vector3(0, -1000, 0), scale: new THREE.Vector3(0, 0, 0) };

  function updateContactShadows() {
    if (!contactShadows) return;
    // Away from the sun, on the ground.
    const dirX = -sun.x;
    const dirZ = -sun.z;
    const yaw = Math.atan2(dirX, dirZ);
    // No clamp on the elevation any more. A shadow is height/tan(elevation)
    // long, and at a 9.5 degree dusk sun that is eleven metres for a grown
    // figure -- which is exactly what the buildings in the same frame throw.
    // Capping the figure at 3.2x its own height put it beside a building
    // shadow three times longer, from the same sun, in the same shot.
    const tan = Math.max(0.06, Math.tan(THREE.MathUtils.degToRad(Math.max(3, sun.elevation))));
    for (let i = 0; i < figures.length; i++) {
      const fig = figures[i];
      const hidden = !fig.object.visible;
      const height = fig.height || 1.7;
      const width = Math.max(0.5, height * 0.42);
      const lift = hidden ? 0 : Math.max(0, fig.object.position.y - fig.home.y);
      // Feet leaving the ground shrink and lighten it, which is the whole
      // point: it is the cue that says how far up the figure is.
      const shrink = Math.max(0.45, 1 - lift * 1.6);
      let px = hidden ? 0 : fig.object.position.x;
      let pz = hidden ? 0 : fig.object.position.z;
      const y = hidden ? -1000 : fig.home.y + 0.02;
      // Someone lying down is lying along the ground: the patch goes under the
      // length of the body (which fell back from its feet), not round the feet.
      const down = !hidden && fig.m && fig.m.dead ? Math.min(1, fig.m.dead.t / 0.75) : 0;
      const fade = !hidden && fig.m ? fig.m.fade : 1;

      // The contact: a dense patch under the feet, which does not know where
      // the sun is and does not stretch. This is the one that says the figure
      // is touching the ground -- and it has to be wider than the figure, or
      // it does nothing. At 0.86x the shoulder width the whole patch hid
      // behind the body from any eye-level view, and a judge metering the
      // ground beside a pair of feet read 1.006x the surrounding paving:
      // present in the buffers, invisible in the frame.
      // An animal is longer than it is wide, so its patch is an ellipse laid
      // along its body, and what the sun throws is its outline seen from the
      // sun: the length across the light, the width along it, turned as the
      // animal turns. A fallen animal is already lying along that ellipse.
      const foot = fig.object.userData.footprint;
      const turn = foot ? yaw - fig.object.rotation.y : 0;
      const across = foot ? Math.abs(foot.length * Math.sin(turn)) + Math.abs(foot.width * Math.cos(turn)) : width;
      const along = foot ? Math.abs(foot.length * Math.cos(turn)) + Math.abs(foot.width * Math.sin(turn)) : width;
      if (down > 0 && !foot) {
        const back = fig.legs ? 0 : height * 0.45 * down;
        px -= Math.sin(fig.object.rotation.y) * back;
        pz -= Math.cos(fig.object.rotation.y) * back;
      }
      if (hidden || fade < 0.02) _shadowScale.copy(HIDDEN.scale);
      else if (foot) _shadowScale.set(foot.width * 1.25 * shrink * fade, 1, foot.length * 1.02 * shrink * fade);
      else _shadowScale.set(width * 1.32 * shrink * fade, 1, (width * 1.45 * shrink + (fig.legs ? 0 : height * 0.75 * down)) * fade);
      _shadowPos.set(px, y, pz);
      if (foot || down > 0) _shadowQuat.setFromAxisAngle(_shadowAxis, fig.object.rotation.y);
      else _shadowQuat.identity();
      contactShadows.setMatrixAt(i, _shadowMatrix.compose(_shadowPos, _shadowQuat, _shadowScale));

      // The cast shadow: long, faint, pointing away from the light.
      const length = along + ((foot ? height * 0.8 : height) / tan) * sun.lift;
      // Nothing standing, nothing to cast a long shadow: the dead lie in their
      // own contact patch.
      if (hidden || sun.lift <= 0.001 || down > 0 || fade < 0.02) _shadowScale.copy(HIDDEN.scale);
      else _shadowScale.set(across * shrink * fade, 1, length * shrink * fade);
      _shadowPos.set(
        px + dirX * (length / 2 - along * 0.35),
        y,
        pz + dirZ * (length / 2 - along * 0.35),
      );
      _shadowQuat.setFromAxisAngle(_shadowAxis, yaw);
      castShadows.setMatrixAt(i, _shadowMatrix.compose(_shadowPos, _shadowQuat, _shadowScale));
    }
    contactShadows.instanceMatrix.needsUpdate = true;
    castShadows.instanceMatrix.needsUpdate = true;
    // The contact patch is ambient occlusion and survives the sun going down;
    // the cast smear is the sun, so it fades with it, and a long one is fainter
    // because it is the same light spread over more ground. The tan term used
    // to be * 14, which reads as "short shadow, faint shadow" -- backwards: a
    // noon shadow is the short *dark* one, and at tan 1.6 the smear rendered
    // at opacity 0.079, which a judge correctly reported as no shadow at all.
    // At * 6 noon comes out at 0.17 and dusk keeps its full 0.46.
    contactShadows.material.opacity = 0.52 + 0.26 * sun.lift;
    castShadows.material.opacity = (0.30 + 0.16 * sun.lift) * Math.min(1, 4 / (1 + tan * 6));
  }

  const _look = new THREE.Vector3();
  let culledFrom = null;
  function cullFurniture(camera) {
    const p = camera.position;
    if (culledFrom && culledFrom.distanceToSquared(p) < 1) return;
    culledFrom = (culledFrom || new THREE.Vector3()).copy(p);
    const r2 = FURNITURE_REACH * FURNITURE_REACH;
    for (const { batch, at, on } of furnished) {
      for (let i = 0; i < on.length; i++) {
        const dx = at[i * 3] - p.x; const dy = at[i * 3 + 1] - p.y; const dz = at[i * 3 + 2] - p.z;
        const want = dx * dx + dy * dy + dz * dz < r2 ? 1 : 0;
        if (want !== on[i]) { on[i] = want; batch.setVisibleAt(i, !!want); }
      }
    }
  }

  /**
   * Whether each person is indoors, for the person material's light (see
   * dress.js): the room under their feet, looked up every eighth frame, and
   * eased over half a second so nobody switches on in a doorway.
   */
  let indoorTick = 0;
  function easeIndoor(fig, i, dt) {
    if (fig.indoorWant === undefined || (indoorTick + i) % 8 === 0) {
      const p = fig.object.position;
      const info = built.rooms.get(nav.roomAt(p.x, p.y, p.z));
      fig.indoorWant = info && !info.outdoor ? 1 : 0;
      fig.buriedWant = isBuriedRoom(info) ? 1 : 0;
    }
    if (dt === Infinity) {
      fig.indoor.value = fig.indoorWant;
      if (fig.buried) fig.buried.value = fig.buriedWant;
      return;
    }
    const u = fig.indoor;
    u.value += THREE.MathUtils.clamp(fig.indoorWant - u.value, -dt * 2, dt * 2);
    if (fig.buried) fig.buried.value += THREE.MathUtils.clamp(fig.buriedWant - fig.buried.value, -dt * 2, dt * 2);
  }

  function update(dt, time, camera, eye = camera.position) {
    if (flameSystem) flameSystem.material.uniforms.time.value = time;
    if (emberSystem) emberSystem.material.uniforms.time.value = time;
    if (mistSystem) {
      const ms = mistSystem;
      let root = ms.mesh; while (root.parent) root = root.parent;
      if (root.fog) {
        // The fog colour is a display value and the sky behind is HDR, so
        // taken as it is the cloud is a grey smudge at noon: lifted, and
        // whitened in proportion to how bright the hour is.
        const c = ms.mesh.material.color.copy(root.fog.color);
        const lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
        c.multiplyScalar(1.35).addScalar(lum * 0.45);
        c.r = Math.min(1, c.r); c.g = Math.min(1, c.g); c.b = Math.min(1, c.b);
        // With the sun well up the haze colour is a warm grey and the cloud
        // should be white: toward it as the sun climbs past ten degrees.
        const high = THREE.MathUtils.smoothstep(sun.elevation ?? 0, 6, 26) * (0.55 + 0.45 * overhead.sun);
        // The frame is tone mapped after everything is drawn and the noon
        // sky is ~3 in linear units, so a white of 1 comes out as grey
        // against it: by day the cloud is given the sky's own scale.
        c.lerp(ms.white, high).multiplyScalar(1 + 1.9 * high);
      }
      for (const p of ms.puffs) {
        ms.roll.setFromAxisAngle(ms.z, Math.sin(p.spin) * 0.25 + time * 0.004);
        ms.q.copy(camera.quaternion).multiply(ms.roll);
        ms.p.set(p.x + Math.sin(time * 0.05 + p.spin) * 0.8, p.y, p.z);
        ms.m.compose(ms.p, ms.q, ms.s.set(p.w, p.h, 1));
        ms.mesh.setMatrixAt(p.index, ms.m);
      }
      ms.mesh.instanceMatrix.needsUpdate = true;
    }
    if (furnished.length) cullFurniture(camera);
    for (const material of waterMaterials) material.uniforms.time.value = time;
    for (const fountain of fountains) fountain.update(time);
    for (const wheel of wheels) wheel.spin.rotation.x = -wheel.flow * time * 0.45;

    // Where everyone walks, and what their bodies do: motion.js. Beyond 46 m
    // a person is a few pixels tall and not worth a skinning pass, so there
    // it only moves the position along.
    motion.update(dt, camera, eye);
    indoorTick++;
    for (let i = 0; i < figures.length; i++) {
      const fig = figures[i];
      if (!fig.object.visible) continue;
      if (fig.indoor) easeIndoor(fig, i, dt);
      const dx = camera.position.x - fig.object.position.x;
      const dz = camera.position.z - fig.object.position.z;
      const distSq = dx * dx + dz * dz;
      if (fig.interactable) {
        fig.interactable.position.set(fig.at.x, fig.at.y + fig.height * 0.6, fig.at.z);
      }
      if (fig.head && distSq < 400) {
        // Whoever they are talking to, or else you.
        const other = fig.m.lookAt;
        if (other) _look.set(other.at.x - fig.at.x, 0, other.at.z - fig.at.z).normalize();
        else _look.set(dx, 0, dz).normalize();
        const want = Math.atan2(_look.x, _look.z);
        let delta = ((want - fig.object.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (delta < -Math.PI) delta += Math.PI * 2;
        fig.head.rotation.y = THREE.MathUtils.clamp(delta, -0.9, 0.9);
      }
    }

    if (smokeSystem) {
      const pos = smokeSystem.geo.attributes.position;
      for (let i = 0; i < smokeSystem.seeds.length; i++) {
        const life = (time * 0.14 + smokeSystem.seeds[i]) % 1;
        pos.array[i * 3] = smokeSystem.base[i * 3] + Math.sin(time * 0.4 + i) * life * 2.4;
        pos.array[i * 3 + 1] = smokeSystem.base[i * 3 + 1] + life * 9;
        pos.array[i * 3 + 2] = smokeSystem.base[i * 3 + 2] + Math.cos(time * 0.3 + i) * life * 1.8;
      }
      pos.needsUpdate = true;
    }

    for (const door of doors) {
      if (door.spec.oneWay && camera) oneWayGate(door, eye);
      const want = door.open ? 1 : 0;
      if (Math.abs(door.t - want) > 0.001) {
        door.t += Math.sign(want - door.t) * Math.min(Math.abs(want - door.t), dt * 2.2);
        for (const p of door.pivots) swingPivot(p, door.t);
        doorLeaves.update(door);
      }
    }
    for (const lid of lids.values()) showLidPortals(lid);

    updateContactShadows();
  }

  // Furniture only ever stands indoors, so its geometry carries the `aIndoor`
  // flag build.js writes on room kits: no sky bounce off a floor it cannot see.
  yield 0.82;
  if (instances) {
    for (const name of FURNITURE_NAMES) {
      const asset = assets.get(name);
      if (!asset) continue;
      for (const { geometry } of asset.primitives) {
        if (geometry.getAttribute('aIndoor')) continue;
        geometry.setAttribute('aIndoor', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(1), 1));
      }
    }
    instances.finish(group);
    // Instanced, a region's two dozen tankards or stools are one mesh with one
    // bounding sphere round the whole town, never culled: the furniture cost
    // ~120 draws in the Market Square, where none of it can be seen. In the
    // multi-draw batches each piece is culled on its own, and a batch with
    // nothing in view issues no draw at all.
    const batches = new StaticBatches(Infinity);
    furnishing.finish(group, batches, (chunk) => chunk);
    batches.finish(() => group);
    // Frustum culling is not occlusion culling: from the Market Square every
    // shop to the north is in view, walls and all, and its furniture was
    // drawn behind them -- 116 draws where none of it could be seen. Pieces
    // past FURNITURE_REACH are switched off; a batch with nothing left on
    // issues no draw.
    const m = new THREE.Matrix4();
    group.traverse((o) => {
      if (!o.isBatchedMesh || !/^batch furniture/.test(o.name)) return;
      const n = o._instanceInfo.length;
      const at = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        o.getMatrixAt(i, m);
        at[i * 3] = m.elements[12]; at[i * 3 + 1] = m.elements[13]; at[i * 3 + 2] = m.elements[14];
      }
      furnished.push({ batch: o, at, on: new Uint8Array(n).fill(1) });
    });
  }

  // The walkable grid, once every prop is placed: modelled clutter has no
  // collider for the player but a mobile still walks round it.
  const nav = createNav({ layout, built, world });
  if (assets) nav.addInstances([built.group, group], assets, THREE);
  yield 0.87;
  const motion = createMotion({ figures, nav, zones: built.zones || null, spots, furniture });
  figures.forEach((fig, i) => { if (fig.indoor) easeIndoor(fig, i, Infinity); });

  /**
   * Play a clip on a mobile's body -- `target` is a figure, a game slot
   * (`game.mobs[i]`) or a mobile instance (`slot.instance`). See
   * motion.js `perform`: `{ onContact, contactIn }`, returns seconds to contact.
   */
  function perform(target, clip, options) {
    const fig = target && (target.m ? target : (target.figure || (target.slot && target.slot.figure)));
    return motion.perform(fig || null, clip, options);
  }

  /**
   * A mobile's line in the reset table refilling (rules/world.js): the same
   * body it had -- built by populate's own path, so it looks as it did --
   * stood up out of its death pose, faded back in, and set down at `at`,
   * from where the game walks it to its post.
   */
  function respawn(fig, at) {
    if (!fig) return;
    const m = fig.m;
    if (m.overlay) { m.overlay.action.setEffectiveWeight(0); m.overlay.action.stop(); }
    if (fig.actions && fig.actions.death) { fig.actions.death.setEffectiveWeight(0); fig.actions.death.stop(); }
    Object.assign(m, {
      overlay: null, dead: null, gone: null, path: null, speed: 0, lunge: null, recoil: null, sway: null,
      pending: null, calls: [], order: null, fighting: false, stuck: 0, stage: null, fading: 0,
    });
    if (fig.awaken) fig.awaken.reset();
    fig.order = null;
    fig.sink = 0;
    fig.lift = 0;
    fig.pitch = 0;
    fig.roll = 0;
    fig.object.rotation.x = 0;
    fig.object.rotation.z = 0;
    fig.at.x = at.x; fig.at.y = at.y; fig.at.z = at.z;
    fig.home.y = at.y;
    fig.level = nav.levelOf(at.y);
    motion.setOpacity(fig, 1);
    fig.object.visible = true;
    if (fig.mixer) fig.mixer.update(0);
  }

  return {
    group, interactables, update, doors, lids, figures, nav, motion, perform, respawn, furniture,
    setSun, setDaylight, setSky, lights: windowLights,
  };
}


