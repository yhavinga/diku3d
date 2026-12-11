import { RNG, clamp } from './rng.js';
import {
  TINT, SWEPT, FIRST_SIGNS, frameMatrix, houseBlock, windowOn, doorOn, lantern, chimney, roofSeam, firewall, timberPiece, settled,
  wallRect, wallGable, timberBays, timberGable, bayEdges, jetty, roofProfile, pitchedRoof, dormer, signBracket, porchHood, cityHour,
} from './arch.js';
import { boxFlowers } from './flora.js';

// The house generator: one call draws a whole house on a plot. Everything the
// caller leaves open is drawn from the seed, so a village is a list of plots
// and seeds.
//
//   house(world, { x, z, rot, w, d }, seed, { kind: 'cottage' | 'town', ... })
//
// 'cottage' is one storey with an attic, loose in a garden, in the family of
// the hamlet's houses. 'town' is two storeys and an attic on a narrow plot,
// shoulder to shoulder with its neighbours: a jettied, half-timbered upper
// floor over a plain ground floor, gable or eaves to the street.

const X = [1, 0, 0], Z = [0, 0, 1], NX = [-1, 0, 0], NZ = [0, 0, -1];

const INFILL = [TINT.butter, TINT.rose, TINT.sage, TINT.sky, TINT.cream, TINT.white, 0xf3dcae, 0xeccfb8];
const COTTAGE_TINTS = [TINT.cream, TINT.white, TINT.butter, TINT.rose, TINT.sage];
const TIMBERS = [TINT.timber, 0xcdb8a2, 0xc8a48c, 0xd8d0c6];
// Paint over doors: warm bare oaks use textured planks; muted greens, blues, teal and oxblood render as painted timber.
const DOORS = [0xd8a878, 0x5c7e56, 0x507290, 0x8c4236, 0xe0bc82, 0x4c6b64, 0xb8845c];
const SHUTTERS = [TINT.doorGreen, TINT.doorBlue, 0x8a5a40, 0x7a3b2e, 0x6b6f4a];
const TILE_TINTS = [0xffffff, 0xf2e2d6, 0xe8d6c8, 0xfff2e2];
const SHAKE_TINTS = [TINT.shake, TINT.shakeDark, 0xe2d8cc];
const BOARDS = [0xa8443a, 0x3f6a54, 0x35527a, 0xc9a24e];

// Which figure stands in each bay of an upper front, by number of bays (see timberBays).
const CELLS = {
  3: [['B<', 'W', 'B>'], ['W', 'S', 'W']],
  4: [['B<', 'W', 'W', 'B>'], ['W', 'X', 'X', 'W'], ['W', 'S', 'S', 'W']],
  5: [['B<', 'W', 'X', 'W', 'B>'], ['W', 'S', 'W', 'S', 'W'], ['B<', 'W', 'W', 'W', 'B>']],
  6: [['B<', 'W', 'X', 'X', 'W', 'B>'], ['B<', 'W', 'S', 'S', 'W', 'B>'], ['W', 'S', 'W', 'W', 'S', 'W']],
};

// What the caller fixed, else what the seed drew. The drawn value is always computed, so
// fixing one thing leaves every other choice of the seed as it was.
const or = (given, drawn) => (given === undefined || given === null ? drawn : given);

/**
 * Draws a house.
 *
 * @param {import('./world.js').World} world
 * @param {{x:number, z:number, rot?:number, w?:number, d?:number, y?:number}} plot centre of the footprint on the
 *   ground, rotation about y (the front is local +z), frontage w and depth d in metres; y: the height the
 *   house stands at where that is not the ground under its middle (on a slope: the street at its door)
 * @param {string|number} seed everything `style` leaves open is drawn from it, and from nothing else
 * @param {object} [style]
 * @param {'cottage'|'town'} [style.kind]
 * @param {number} [style.storeys] town only: 2, 3 or 4
 * @param {number} [style.foot] town only: how far the base course reaches down below the floor (default 0.8);
 *   on a slope, as far as the lowest corner of the plot, or to under the water for a house on a canal
 * @param {'full'|'lean'} [style.detail] 'lean' draws timbers and bars in their plainest form (see Geo.lean)
 * @param {boolean} [style.city] its windows keep the city's evening (see arch.js cityHour)
 * @param {number|number[]} [style.timber] town only: the colour of its frame (default: drawn from the seed)
 * @param {'braced'|'close'|'square'|'cross'|'curved'|'plain'} [style.framing] town only: the frame's manner (see manner());
 *   'plain': plastered over, no frame shows
 * @param {'ashlar'|'brick'} [style.masonry] town only: upper floors of stone or brick: no frame, no jetty, a stepped gable
 * @param {'casement'|'mullion'|'small'|'tall'} [style.glazing] town only: the kind of window in its upper front
 * @param {number} [style.frameTint] the colour of its window frames; framePaint: they are painted, not bare wood
 * @param {number} [style.lift] town only: metres by which its ground floor is taller than the seed made it
 * @param {number} [style.stack] town only: metres by which its chimney stack is taller than the seed made it
 * @param {string} [style.plaster] the material of its plastered walls (default 'stucco')
 * @param {{top:number, reach:number, free:number[], kind?:string}} [style.onWall] town only: it stands with its back on
 *   the town wall and has built out on it (see wallBack)
 * @param {boolean} [style.backDoor] town only: a door in the back wall, where a lane runs behind
 * @param {number} [style.arcade] town only: metres by which the upper floors stand out over the street on
 *   posts, so that one walks under the house (the posts stand before the plot, on the street's own ground)
 * @param {{depth:number}} [style.water] town only: the front rises from a canal whose water lies `depth`
 *   below the floor: a gallery before the door, a boat door in the foot, a mooring pole
 * @param {'left'|'right'|{side:string, kind:'round'|'eight'}} [style.turret] town only: a turret on that front corner,
 *   from the first floor to above the eaves: round, or eight-sided and framed
 * @param {{tall?:boolean}} [style.oriel] town only: a bay window standing out from the first floor (tall: through two floors)
 * @param {number[]} [style.band] town only: upper storeys (1 = the first floor) whose every bay is a window
 * @param {boolean} [style.nogging] town only: brick between the timbers of the upper floors, not plaster
 * @param {boolean} [style.gableFront] town only: gable (true) or eaves (false) to the street
 * @param {number} [style.jetty] town only: overhang of the upper floor in metres, 0 for none
 * @param {number} [style.dormers] how many, on the street side (town: only with eaves to the street)
 * @param {'shakes'|'claytile'|'slate'} [style.roofMat] @param {number} [style.roofTint] its colour (default: drawn from the seed)
 * @param {number} [style.tint] wall colour (the infill between the timbers)
 * @param {boolean} [style.timbered] town: half-timbered upper floors; cottage: timbered gables
 * @param {{left?:boolean, right?:boolean}} [style.attached] town only: party walls
 * @param {boolean} [style.shop] town only: a shop window and a hanging sign
 * @param {string} [style.sign] town only: what the shop's sign shows (one of arch.js SIGNS)
 * @param {{id?:string, lit?:boolean, story?:boolean, radius?:number}} [style.lantern] a wall lantern by the door
 * @param {boolean} [style.chimney]
 * @param {'left'|'centre'|'right'} [style.door]
 * @param {boolean} [style.wing] cottage only: a gabled cross wing at the front
 * @param {{out?:number, side?:number, sag?:number}} [style.lean] town only: how far the upper floors have moved out
 *   of true (see arch.js settled); what is left open is drawn from the seed. A house between party walls
 *   racks sideways only if the plan says so, and then its neighbours should rack as far.
 * @returns {{x:number, z:number, rot:number, w:number, d:number, ridge:number, doorstep:number[], lamp:object|null}}
 *   `doorstep` is the world point 1 m in front of the door, `ridge` the ridge height above the ground; a house on
 *   the town wall also says what it built there (`back`, see wallBack)
 */
export function house(world, plot, seed, style = {}) {
  const kind = style.kind ?? 'cottage';
  const p = { rot: 0, w: kind === 'town' ? 6.2 : 8.5, d: kind === 'town' ? 9 : 6, ...plot };
  // The kit draws its own random numbers from world.rng. While this house is drawn they come
  // from generators made from the seed alone, so a house never depends on what was built
  // before it; and each part of the house has its own, so a change to one part (another
  // door, a party wall) leaves the others as they were.
  const saved = world.rng;
  const use = (part) => (world.rng = new RNG(`house:${seed}:${part}`));
  const y = p.y ?? world.heightAt(p.x, p.z);
  const draw = () => world.site(p.x, p.z, p.rot, (site) => {
    const r = (kind === 'town' ? town : cottage)(world, p, use, style, site, seed);
    return { x: p.x, z: p.z, rot: p.rot, w: p.w, d: p.d, y, ...r };
  }, y);
  const wasLean = world.geo.lean;
  world.geo.lean = style.detail !== undefined ? style.detail === 'lean' : wasLean;
  try {
    if (kind !== 'town') return draw();
    // No old town house stands plumb: each has moved its own way, forward over the street more often than back.
    const lean = new RNG(`house:${seed}:lean`), att = style.attached || {};
    const drawn = { out: lean.range(-0.006, 0.03), side: att.left || att.right ? 0 : lean.range(-0.014, 0.014), sag: lean.range(0.03, 0.09) };
    return settled(world, { ...p, y }, { w: p.w, ...drawn, ...(style.lean || {}) }, draw);
  } finally {
    world.rng = saved;
    world.geo.lean = wasLean;
  }
}

// When a window of this household lights up (see the window material): spread around the
// household's own hour; now and then a room stays dark all evening. In the city (see arch.js
// cityHour) half a household's windows light at its own hour and the rest each at theirs, so
// that one house is early and its neighbour late, and no house is ever lit from top to bottom.
function phases(world, household, city = false) {
  if (city) return () => cityHour(world.rng.chance(0.5) ? (household - 0.08) / 0.82 : world.rng.next());
  return () => (world.rng.chance(0.1) ? 1.15 : clamp(household + world.rng.range(-0.25, 0.25), 0.03, 0.97));
}

// A wall frame moved out a little. On a framed wall by the depth of the timbering: windows and
// their shutters lie on the timbers, not behind them. On a plain wall by a finger's width, so
// the back of a window frame is not in the wall's own plane, where the two would flicker.
function proud(f, timbered = false) {
  const by = timbered ? 0.065 : 0.02;
  return { ...f, origin: [f.origin[0] + f.normal[0] * by, f.origin[1], f.origin[2] + f.normal[2] * by], proud: by };
}

// ---------------------------------------------------------------- town house

function town(world, plot, use, style, site, seed) {
  const { geo } = world;
  const { w, d } = plot;
  const att = { left: false, right: false, ...(style.attached || {}) };
  const storeys = clamp(Math.round(style.storeys ?? 2), 2, 4);
  // A front of stone or brick has neither frame nor jetty; one plastered over hides its frame.
  const masonry = style.masonry ?? null, framing = style.framing ?? 'braced';
  const timbered = (style.timbered ?? true) && !masonry && framing !== 'plain';
  // What its plastered walls are of: Honeywick's trowelled lime, or whatever the caller's town uses.
  const PLASTER = style.plaster ?? 'stucco';
  // What the caller says of its windows goes to every one of them: the colour of their frames.
  const fx = style.frameTint !== undefined ? { frameTint: style.frameTint, ...(style.framePaint ? { frameMat: 'paint' } : {}) } : {};

  let rng = use('plan');
  const gableFront = or(style.gableFront, rng.chance(0.5));
  const jetDraw = rng.range(0.3, 0.45), jet = masonry ? 0 : or(style.jetty, jetDraw);
  const tint = or(style.tint, rng.pick(INFILL));
  const timberTint = or(style.timber, rng.pick(TIMBERS));
  const roofMat = or(style.roofMat, rng.chance(0.7) ? 'claytile' : 'shakes');
  // Both tints are drawn whatever the roof is of, so the seed's later choices do not depend on it. Slate keeps its own colour.
  const tints = [rng.pick(TILE_TINTS), rng.pick(SHAKE_TINTS)];
  const roofTint = style.roofTint ?? (roofMat === 'slate' ? 0xffffff : tints[roofMat === 'claytile' ? 0 : 1]);
  const ground = rng.weighted([['stucco', 3], ['ashlar', 2], ['brick', 1.4]]);
  const plaster = rng.pick([TINT.white, TINT.cream, tint]);
  const groundTint = ground === 'stucco' ? plaster : ground === 'ashlar' ? 0xf6eee0 : 0xffffff;
  const uvo = [rng.range(0, 3), rng.range(0, 3)];
  const pitch = [rng.range(52, 60), rng.range(47, 52)][gableFront ? 0 : 1];
  const sag = rng.range(0.05, 0.14);
  const phase = phases(world, rng.range(0.08, 0.9), !!style.city);
  const shutterTint = rng.pick(SHUTTERS);
  const shutters = rng.chance(0.6), boxes = rng.chance(0.65);
  // What fills the panel under a window goes with the frame's own manner, where the caller names one.
  const under = or({ close: 'studs', square: 'plain', cross: 'saltire', curved: 'plain' }[framing], rng.pick(['saltire', 'saltire', 'studs', 'plain']));
  // The fourth storey's height comes from a generator of its own: houses of two and three storeys stay as the seed made them.
  const heights = [rng.range(2.7, 3.1) + (style.lift ?? 0), rng.range(2.4, 2.8), rng.range(2.4, 2.8), new RNG(`house:${seed}:fourth`).range(2.25, 2.55)];
  const atticStep = [rng.chance(0.6), rng.range(0.18, 0.26)];
  const doorDraw = rng.pick(['left', 'right', 'centre']), sideDraw = rng.pick(['left', 'right']);
  const doorIn = rng.range(1.0, 1.2);
  const shop = or(style.shop, rng.chance(0.3));
  // A shop window needs 2.1 m of wall next to the door, so on a narrow front the door moves aside for it.
  const doorSide = or(style.door, shop && doorDraw === 'centre' && w < 6.6 ? sideDraw : doorDraw);
  if (style.shop && doorSide === 'centre' && w < 6.6) {
    throw new Error(`house "${seed}": a shop window does not fit beside a centre door on a front of ${w} m (6.6 m or more, or leave the door to the seed)`);
  }
  const rail = 0.8;
  // The door, the sign and the party walls draw from a generator of their own, so the windows keep the hours the seed gave them.
  const look = new RNG(`house:${seed}:look`);

  // Storeys, each with its wall frames; an upper floor's front stands out over the one below.
  const arcade = style.arcade ?? 0;
  const floors = [];
  let y = 0, out = 0;
  for (let k = 0; k < storeys; k++) {
    const h = heights[k];
    if (k > 0) out += k === 1 ? jet + arcade : k === 2 ? jet * 0.6 : jet * 0.35;
    floors.push({
      y0: y, h, out,
      front: { origin: [-w / 2, y, d / 2 + out], right: X, normal: Z, w },
      back: { origin: [w / 2, y, -d / 2], right: NX, normal: NZ, w },
      right: { origin: [w / 2, y, d / 2 + out], right: NZ, normal: X, w: d + out },
      left: { origin: [-w / 2, y, -d / 2], right: Z, normal: NX, w: d + out },
    });
    y += h;
  }
  const Htop = y, J = out, g0 = floors[0], top = floors[storeys - 1];
  // A gable may step out once more at attic level.
  const attJ = gableFront && jet > 0 && atticStep[0] ? atticStep[1] : 0;
  const ends = [att.left ? 0 : 0.04, att.right ? 0 : 0.04];

  // Base course. Next to a party wall it stops at the plot's edge: two of them in one plane would flicker.
  const eL = att.left ? 0 : 0.07, eR = att.right ? 0 : 0.07;
  const foot = style.foot ?? 0.8;
  // A deep foot is a wall of its own (a cellar storey on a slope, a house rising from a canal): dressed stone, lighter towards its top.
  const deep = foot > 1.6;
  geo.box((eR - eL) / 2, (0.45 - foot) / 2, 0, w + eL + eR, 0.45 + foot, d + 0.14, {
    mat: ground === 'ashlar' || deep ? 'freestone' : 'fieldstone', color: ground === 'ashlar' ? 0xe9dcc4 : deep ? 0xeee4d2 : 0xffffff, skip: ['-y'],
    ao: deep ? (p) => 0.62 + 0.3 * Math.min(1, Math.max(0, (p[1] - site.y + foot) / 2.2)) : 0.75,
  });
  // A weathered course on top of it throws the rain clear of the base and draws the line a plinth is read by.
  geo.box((eR - eL) / 2, 0.45 + 0.025, 0, w + eL + eR + (att.left ? 0 : 0.03) + (att.right ? 0 : 0.03) - 0.001, 0.05, d + 0.2, { mat: 'flagstone', color: 0xddd2bf, skip: ['-y'] });

  // ---- roof
  rng = use('roof');
  const roofOpts = { H: Htop, pitch, sag, mat: roofMat, tint: roofTint, uvOffset: uvo };
  let pr;
  if (gableFront) {
    // In the roof's frame x runs towards the street and +z is the house's left.
    geo.pushTRS([0, 0, 0], [0, -Math.PI / 2, 0]);
    pr = pitchedRoof(world, {
      ...roofOpts, x0: -d / 2 - 0.3, x1: d / 2 + J + attJ + 0.38, d: w,
      ov: [att.left ? 0.06 : 0.42, att.right ? 0.06 : 0.42],
    });
    geo.pop();
  } else {
    const gl = att.left ? 0.03 : 0.36, gr = att.right ? 0.03 : 0.36;
    geo.pushTRS([0, 0, J / 2]);
    pr = pitchedRoof(world, { ...roofOpts, x0: -w / 2 - gl, x1: w / 2 + gr, d: d + J, ov: 0.45 });
    const nd = style.dormers ?? (w >= 6.4 ? 2 : 1);
    for (let i = 0; i < nd; i++) {
      const xd = -w / 2 + (w * (i + 0.5)) / nd + rng.range(-0.15, 0.15);
      const u = (xd + w / 2 + gl) / (w + gl + gr);
      dormer(world, pr, {
        x: xd, side: 1, w: rng.range(1.2, 1.4), h: 1.05, tint, mat: PLASTER, roofMat, roofTint, sink: sag * Math.sin(Math.PI * u) * 0.85,
        window: { cols: 2, rows: 2, phase: phase() },
      });
    }
    geo.pop();
  }
  const ridge = Htop + pr.rise;

  // ---- walls
  floors.forEach((fl, k) => {
    const isGround = k === 0, isTop = k === storeys - 1;
    const mat = isGround ? (ground === 'stucco' ? PLASTER : ground) : masonry || (style.nogging ? 'brick' : PLASTER), wt = isGround ? groundTint : masonry ? MASONRY[masonry] : style.nogging ? 0xffffff : tint;
    // Under the eaves a wall runs on up to the roof's underside; a gap there shows the sky.
    const upFB = isTop && !gableFront ? pr.yAt(pr.half) - Htop - 0.04 : 0;
    const upL = isTop && gableFront ? pr.sides[0].yAt(pr.half) - Htop - 0.04 : 0;
    const upR = isTop && gableFront ? pr.sides[1].yAt(pr.half) - Htop - 0.04 : 0;
    const o = { mat, tint: wt, uvOffset: uvo, ground: isGround };
    wallRect(world, fl.front, 0, 0, w, fl.h + upFB, { ...o, eaves: isGround ? J > 0 : isTop && !gableFront });
    wallRect(world, fl.back, 0, 0, w, fl.h + upFB, { ...o, eaves: isTop && !gableFront });
    wallRect(world, fl.left, 0, 0, d + fl.out, fl.h + upL, { ...o, eaves: isTop && gableFront });
    wallRect(world, fl.right, 0, 0, d + fl.out, fl.h + upR, { ...o, eaves: isTop && gableFront });
  });

  rng = use('gable');
  const fireMat = look.chance(0.6) ? 'brick' : 'fieldstone';
  const infill = masonry ? { mat: masonry, tint: MASONRY[masonry] } : style.nogging ? { mat: 'brick', tint: 0xffffff } : { mat: PLASTER };
  if (gableFront) {
    const zg = d / 2 + J + attJ;
    const fg = { origin: [-w / 2, Htop, zg], right: X, normal: Z, w };
    const fb = { origin: [w / 2, Htop, -d / 2], right: NX, normal: NZ, w };
    // The gable walls stop just under the shingles (see roofSeam).
    const drop = roofSeam(sag, 0.38, d + J + attJ + 0.68);
    wallGable(world, fg, 0, 0, w, pr.rise, { tint, uvOffset: uvo, drop, ...infill });
    wallGable(world, fb, 0, 0, w, pr.rise, { tint, uvOffset: uvo, drop, ...infill });
    if (attJ > 0) jetty(world, top.front, { y: top.h, w, out: attJ, tint: timberTint, ends });
    if (masonry) crowSteps(world, fg, { w, rise: pr.rise, mat: masonry, tint: MASONRY[masonry] });
    const aw = 0.72;
    if (timbered) timberGable(world, fg, { w, rise: pr.rise, tint: timberTint, tie: attJ === 0, window: { w: aw } });
    const foot = attJ > 0 ? 0.26 : 0.2;
    if (rng.chance(0.35)) {
      // A loft door under a hoist beam, as merchants' houses have.
      const y0 = Htop + foot, yb = Htop + pr.rise - 0.75, hatch = rng.pick(DOORS);
      geo.samePiece(() => {
        geo.box(0, y0 + 0.57, zg + 0.035, 0.72, 1.14, 0.05, { mat: 'planks', color: hatch });
        for (const yy of [0.25, 0.9]) geo.box(-0.06, y0 + yy, zg + 0.065, 0.5, 0.045, 0.012, { mat: 'iron', color: TINT.iron });
      });
      geo.beam([0, yb, zg - 0.2], [0, yb, zg + 0.75], 0.12, 0.14, { ...SWEPT, mat: 'timber', color: timberTint, up: [0, 1, 0], segs: 1 });
      geo.tube([[0, yb - 0.07, zg + 0.62], [0, yb - 0.25, zg + 0.62]], 0.012, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    } else {
      windowOn(world, proud(fg, timbered), [w / 2, foot + 0.18], { w: aw, h: Math.min(0.95, pr.rise * 0.5 - 0.6), cols: 2, rows: 2, phase: phase(), ...fx });
    }
    // (On the town wall the back gable is framed and gets its light with the rest of what shows there.)
    if (pr.rise > 3.4 && !style.onWall) windowOn(world, proud(fb), [w / 2, 0.5], { w: 0.7, h: 0.85, phase: phase() });
  } else {
    for (const [name, sx] of [['left', -1], ['right', 1]]) {
      if (att[name]) {
        // Where the roof ends against a neighbour it ends at a party wall carried up through the
        // roofs. From the street a bare verge between two houses is a sheet of tiles on edge.
        geo.pushTRS([0, 0, J / 2]);
        firewall(world, pr, { x: sx * (w / 2 + 0.02), mat: fireMat, tint: fireMat === 'brick' ? 0xffffff : 0xf3e4c4 });
        geo.pop();
        continue;
      }
      wallGable(world, top[name], 0, top.h, d + J, pr.rise, { tint, uvOffset: uvo, drop: roofSeam(sag, 0.36, w + 0.72), ...infill });
      if (timbered) timberGable(world, top[name], { y0: top.h, w: d + J, rise: pr.rise, tint: timberTint });
    }
  }

  // ---- ground floor front: the door up a step, windows or a shop window beside it
  rng = use('ground');
  const xd = doorSide === 'left' ? doorIn : doorSide === 'right' ? w - doorIn : w / 2;
  const step = 0.16;
  const doorKind = shop ? look.pick(['glazed', 'glazed', 'panel']) : look.pick(['plank', 'panel', 'panel', 'glazed']);
  doorOn(world, g0.front, [xd, step], { w: 1.0, h: 2.0, tint: rng.pick(DOORS), arched: rng.chance(0.4), kind: doorKind });
  if (!style.water) geo.box(-w / 2 + xd, -0.07, d / 2 + 0.45, 1.9, 0.26, 0.9, { ...SWEPT, mat: 'flagstone', color: 0xf0e8dc, chamfer: 0.02 });
  const openings = [[xd - 0.75, xd + 0.75]];
  let shopDone = false;
  for (const [a, b] of [[0.4, xd - 0.8], [xd + 0.8, w - 0.4]]) {
    const len = b - a;
    if (len < 1.15) continue;
    if (shop && !shopDone && len >= 2.1) {
      const sw = Math.min(len - 0.25, 2.9), xc = (a + b) / 2;
      // A shop lights its window before the households do, a little before sunset (in the city's measure: between golden hour and sunset).
      const early = rng.range(0.28, 0.42);
      windowOn(world, proud(g0.front), [xc, 0.8], { w: sw, h: 1.5, cols: Math.round(sw / 0.48), rows: 3, phase: style.city ? 0.3 + (early - 0.28) * 2 : early, kind: 'shop' });
      // The stall board the wares are set out on.
      geo.box(-w / 2 + xc, 0.66, d / 2 + 0.24, sw + 0.3, 0.06, 0.34, { mat: 'planks', color: TINT.timber });
      for (const s of [-1, 1]) {
        const bx = -w / 2 + xc + s * (sw / 2 - 0.1);
        geo.beam([bx, 0.3, d / 2 + 0.08], [bx, 0.62, d / 2 + 0.36], 0.06, 0.07, { ...SWEPT, mat: 'timber', color: TINT.timber, up: [0, 1, 0], segs: 1 });
      }
      openings.push([xc - sw / 2 - 0.12, xc + sw / 2 + 0.12]);
      shopDone = true;
    } else {
      const n = len >= 3.1 ? 2 : 1;
      const ww = clamp(len / n - 0.55, 0.8, 1.15);
      for (let i = 0; i < n; i++) {
        const xc = a + (len * (i + 0.5)) / n;
        windowOn(world, proud(g0.front), [xc, 1.0], { w: ww, h: 1.25, cols: 2, rows: 3, shutters: len / n >= 2.5 ? shutterTint : null, phase: phase(), ...fx });
        openings.push([xc - ww / 2 - 0.15, xc + ww / 2 + 0.15]);
      }
    }
  }
  openings.sort((p, q) => p[0] - q[0]);

  // ---- the jetty over the street, its brackets between the openings
  if (J > 0) {
    const br = [0.13, w - 0.13];
    for (let i = 0; i < openings.length - 1; i++) {
      const a = openings[i][1], b = openings[i + 1][0];
      if (b - a > 0.3) br.push((a + b) / 2);
    }
    jetty(world, g0.front, { y: g0.h, w, out: jet + arcade, tint: timberTint, brackets: arcade ? [] : br, posts: ground === 'stucco', ends });
    if (arcade) arcadePosts(world, g0, { w, out: arcade, tint: timberTint, att, site, d, stone: !!masonry });
    for (let k = 2; k < storeys && jet > 0; k++) {
      jetty(world, floors[k - 1].front, { y: floors[k - 1].h, w, out: floors[k].out - floors[k - 1].out, tint: timberTint, ends });
    }
  }

  // ---- upper fronts: timbering in bays, windows standing on the rail
  // A turret is named by its corner alone, or with its kind: { side, kind: 'round' | 'eight' }.
  const turret = style.turret ? (typeof style.turret === 'string' ? { side: style.turret, kind: 'round' } : style.turret) : null;
  // An oriel takes the middle of the first floor (and of the second, if it is a tall one).
  const bay = style.oriel ? { k0: 1, k1: style.oriel.tall && storeys >= 3 ? 2 : 1, x0: w / 2 - Math.min(1.0, w * 0.17), x1: w / 2 + Math.min(1.0, w * 0.17) } : null;
  rng = use('upper');
  let signAt = null;
  for (let k = 1; k < storeys; k++) {
    const fl = floors[k];
    const nb = clamp(Math.round(w / 1.28), 3, 6);
    const drawn = rng.pick(CELLS[nb]);
    // A storey that is all windows, as a merchant shows what he can afford: braces only in the end bays of a wide front.
    const cells = (style.band && style.band.includes(k) ? drawn.map((c, i) => (nb >= 5 && (i === 0 || i === nb - 1) ? c : 'W')) : drawn).map((c, i) => manner(framing, c, i, nb));
    // Below another jetty the posts stop under its wall plate.
    const jettied = k < storeys - 1 ? J > 0 : attJ > 0;
    const hh = jettied ? fl.h - 0.35 : fl.h;
    if (timbered) timberBays(world, fl.front, { w, h: hh, cells, rail, under, tint: timberTint, sill: J === 0, plate: !jettied });
    const spans = bayEdges(w, nb);
    const wh = Math.min(1.3, hh - 1.3);
    const fw = proud(fl.front, timbered);
    cells.forEach((c, i) => {
      if (c !== 'W') { if (k === 1 && signAt === null && i > 0 && i < nb - 1) signAt = (i * w) / nb; return; }
      const [a, b] = spans[i], xc = (a + b) / 2, ww = Math.min(1.1, b - a - 0.24);
      // Where the oriel or the turret stands there is no window in the wall behind it.
      if (bay && k >= bay.k0 && k <= bay.k1 && xc > bay.x0 - 0.2 && xc < bay.x1 + 0.2) return;
      if (turret && (turret.side === 'left' ? xc < 1.25 : xc > w - 1.25)) return;
      const lone = cells[i - 1] !== 'W' && cells[i + 1] !== 'W';
      // The household's kind of window: a pair of casements; a row of narrow lights that fills the bay; or a small one, shuttered.
      const glazing = style.glazing ?? 'casement';
      const gw = glazing === 'mullion' ? b - a - 0.2 : glazing === 'small' ? Math.min(0.72, ww) : ww, gh = glazing === 'small' ? Math.min(0.95, wh) : glazing === 'tall' ? Math.min(1.55, hh - 1.05) : wh;
      windowOn(world, fw, [xc, rail + 0.165], {
        w: gw, h: gh, cols: glazing === 'mullion' ? 3 : 2, rows: glazing === 'mullion' ? 2 : gh > 1.1 ? 3 : 2, box: boxes && glazing !== 'tall', phase: phase(), ...fx,
        shutters: (glazing === 'small' ? lone || shutters : glazing === 'mullion' ? false : shutters && lone) ? shutterTint : null,
      });
      if (masonry) stoneSurround(world, fw, [xc, rail + 0.165], gw, gh);
      // On a front plastered over, every window stands in a painted band: the colour of its frame, or lime white.
      else if (framing === 'plain') stoneSurround(world, fw, [xc, rail + 0.165], gw, gh, { mat: 'paint', color: style.frameTint ?? 0xf2ead8 });
      if (boxes && glazing !== 'tall') boxFlowers(world, fw, [xc, rail + 0.165], gw);
    });
  }
  // Beside an oriel the sign hangs clear of it.
  if (shopDone) signBracket(world, floors[1].front, [bay ? (xd > w / 2 ? 0.7 : w - 0.7) : signAt ?? w / 2, 0.62], { board: rng.pick(BOARDS), emblem: style.sign ?? look.pick(FIRST_SIGNS), turn: look.sign() * look.range(0.4, 0.65) });
  if (bay) oriel(world, floors, bay, { tint, timberTint, roofMat, roofTint, phase, seed, nogging: !!style.nogging, plaster: PLASTER });
  if (turret) cornerTurret(world, floors, { ...turret, w, d, Htop, tint, timberTint, roofMat, roofTint, phase, seed, plaster: PLASTER, fx });
  if (style.water) waterFront(world, g0.front, { w, xd, step, depth: style.water.depth, tint: timberTint, seed });

  // ---- sides that stand free, and the back
  use('sides');
  for (const name of ['left', 'right']) {
    if (att[name]) {
      // Next to a neighbour whose floors stand out less, the side of the overhang shows: a corner post, not bare plaster.
      if (timbered) {
        floors.forEach((fl, k) => {
          if (k === 0 || fl.out <= 0) return;
          // Over an arcade the overhang is a room deep: there the post is a post, at the front corner.
          const len = d + fl.out, wide = fl.out > 1 ? 0.24 : fl.out, xc = name === 'left' ? len - wide / 2 : wide / 2;
          timberPiece(world, fl[name], [xc, 0], [xc, fl.h], wide, timberTint);
        });
      }
      continue;
    }
    floors.forEach((fl, k) => {
      const f = fl[name], len = d + fl.out;
      const n = clamp(Math.round(len / 1.5), 4, 7);
      // Two windows a floor; a third storey makes do with one (and keeps the house within its budget).
      const lit = k < 2 ? [1, n - 2] : [n - 2];
      const cells = Array.from({ length: n }, (_, i) => manner(framing, i === 0 ? 'B<' : i === n - 1 ? 'B>' : lit.includes(i) ? 'W' : i % 2 ? 'S' : 'P', i, n));
      if (k > 0 && timbered) timberBays(world, f, { w: len, h: fl.h, cells, rail, under: 'plain', tint: timberTint });
      const spans = bayEdges(len, n);
      cells.forEach((c, i) => {
        if (c !== 'W') return;
        const [a, b] = spans[i], ww = Math.min(1.0, b - a - 0.24);
        windowOn(world, proud(f, k > 0 && timbered), [(a + b) / 2, k === 0 ? 1.0 : rail + 0.165], { w: ww, h: k === 0 ? 1.2 : Math.min(1.25, fl.h - 1.3), phase: phase(), ...fx });
      });
    });
  }
  use('back');
  // A house on the town wall has no window that looks at the wall's inner face: its back is what shows over the wall.
  const back = style.onWall ? wallBack(world, floors, { w, d, Htop, pr, gableFront, tint, timberTint, roofMat, roofTint, shutterTint, phase, seed, timbered, rail, infill, on: style.onWall }) : null;
  if (!back) floors.forEach((fl, k) => {
    for (const u of w >= 6 && storeys < 3 ? [0.27, 0.73] : [0.5]) {
      // Where a lane runs behind, the back door takes the place of the ground floor's window, or stands beside the two.
      if (style.backDoor && k === 0 && u === 0.5) continue;
      windowOn(world, proud(fl.back), [w * u, k === 0 ? 1.0 : 0.95], { w: 0.9, h: 1.2, phase: phase() });
    }
  });
  if (style.backDoor) {
    const lane = new RNG(`house:${seed}:lane`);
    doorOn(world, g0.back, [w / 2, step], { w: 0.95, h: 1.95, tint: lane.pick(DOORS), kind: 'plank' });
    geo.box(0, -0.07, -d / 2 - 0.4, 1.6, 0.26, 0.8, { ...SWEPT, mat: 'flagstone', color: 0xf0e8dc, chamfer: 0.02 });
  }

  // ---- chimney, lantern
  rng = use('chimney');
  if (style.chimney ?? true) {
    const s = rng.sign();
    const c = gableFront
      ? { x: s * rng.range(0.7, 0.95), z: rng.range(-d * 0.3, d * 0.1), y0: ridge - 1.9 }
      : { x: s * (w / 2 - 0.8), z: J / 2 + rng.range(-0.5, 0.5), y0: ridge - 1.4 };
    chimney(world, { ...c, top: ridge + rng.range(0.7, 1.1) + (style.stack ?? 0), w: 1.0, d: 0.75, mat: rng.chance(0.75) ? 'brick' : 'pebble' });
    // Not every hearth is lit.
    if (rng.chance(0.4)) world.emitters.pop();
  }
  use('lamp');
  let lamp = null;
  if (style.lantern) {
    const i = openings.findIndex((o) => o[0] === xd - 0.75);
    const roomL = openings[i][0] - (i > 0 ? openings[i - 1][1] : 0), roomR = (i < openings.length - 1 ? openings[i + 1][0] : w) - openings[i][1];
    const lx = roomR >= roomL ? openings[i][1] + Math.min(0.3, roomR / 2) : openings[i][0] - Math.min(0.3, roomL / 2);
    lamp = lantern(world, {
      id: style.lantern.id ?? `house:${seed}`, pos: [-w / 2 + lx, 2.0, d / 2 + 0.02], normal: Z,
      story: !!style.lantern.story, lit: !!style.lantern.lit, radius: style.lantern.radius ?? 9,
    });
  }

  world.collideBox(...site.toWorld(0, 0), w / 2, d / 2, site.rot);
  return { ridge, doorstep: site.toWorld(-w / 2 + xd, d / 2 + 1.0), lamp, ...(back ? { back } : {}) };
}

// The frame's manner (style.framing): what stands in a bay the seed drew, by its place among `n` bays.
//   'close'   studs set close, no braces    'square'  panels halved by a second rail
//   'cross'   a cross in every bay          'curved'  braces cut from bent boughs
function manner(framing, c, i, n) {
  if (c === 'W' || framing === 'braced' || framing === 'plain') return c;
  if (framing === 'close') return 'C';
  if (framing === 'square') return 'Q';
  if (framing === 'cross') return (c === 'B<' || c === 'B>') && n >= 5 ? c : 'X';
  // 'curved': every brace and cross becomes a bent brace, leaning to the nearer end of the wall.
  return c === 'B<' ? 'K<' : c === 'B>' ? 'K>' : c === 'P' ? 'P' : i < n / 2 ? 'K<' : 'K>';
}

// The colour of a front of dressed stone, and of one of brick.
const MASONRY = { ashlar: 0xf6eee0, brick: 0xffffff };

// A window in a stone or brick front stands in a surround of cut stone: jambs and a lintel a little
// proud of the wall. Given `paint`, the surround is a band painted on the plaster instead.
function stoneSurround(world, f, at, w, h, paint = null) {
  const { geo } = world;
  geo.push(frameMatrix([f.origin[0] + f.right[0] * at[0], f.origin[1] + at[1], f.origin[2] + f.right[2] * at[0]], f.right, [0, 1, 0], f.normal));
  const so = paint || { mat: 'freestone', color: 0xf2e6d2 }, deep = paint ? 0.024 : 0.09, z = paint ? -0.008 : 0.01;
  for (const sx of [-1, 1]) geo.box(sx * (w / 2 + 0.17), h / 2, z, 0.14, h + 0.04, deep, so);
  geo.box(0, h + 0.14, z + 0.005, w + 0.56, 0.2, deep + 0.01, so);
  geo.pop();
}

// A gable of stone or brick stands up past the roof in steps, each under a flag (drawn on the gable's own frame).
function crowSteps(world, f, { w, rise, mat, tint }) {
  const { geo } = world;
  geo.push(frameMatrix(f.origin, f.right, [0, 1, 0], f.normal));
  const n = Math.max(4, Math.round(rise / 0.62)), dx = w / 2 / (n + 0.5), dy = rise / (n + 0.5), T = 0.36;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      // From the eaves inwards: each step as high as the roof stands at its inner edge, and a little more.
      const x = sx > 0 ? w - (i + 0.5) * dx : (i + 0.5) * dx, top = (i + 1) * dy + 0.3, foot = Math.max(0, i * dy - 0.5);
      geo.box(x, (foot + top) / 2, -T / 2 + 0.08, dx + 0.02, top - foot, T, { mat, color: tint, skip: ['-y'] });
      geo.box(x, top + 0.035, -T / 2 + 0.08, dx + 0.12, 0.07, T + 0.1, { mat: 'flagstone', color: 0xe2d8c8 });
    }
  }
  // The topmost step, astride the ridge.
  geo.box(w / 2, rise - 0.2 + 0.45, -T / 2 + 0.08, dx + 0.1, 1.1, T, { mat, color: tint, skip: ['-y'] });
  geo.box(w / 2, rise + 0.84, -T / 2 + 0.08, dx + 0.22, 0.08, T + 0.1, { mat: 'flagstone', color: 0xe2d8c8 });
  geo.pop();
}

// ---------------------------------------------------------------- what a town house may have besides

// The posts an arcade stands on: a plate under the joists along the street, a post on a stone
// base at every bay (the one on a party line is the left-hand house's), a brace to either side.
function arcadePosts(world, g0, { w, out, tint, att, site, d, stone = false }) {
  const { geo } = world;
  geo.push(frameMatrix(g0.front.origin, X, [0, 1, 0], Z));
  const to = { ...SWEPT, mat: 'timber', color: tint };
  const zp = out - 0.1, yp = g0.h - 0.17 - 0.11;
  const bays = Math.max(1, Math.round(w / 2.7));
  if (stone) {
    // A house of stone stands on piers of it, under a lintel course.
    geo.box(w / 2, yp - 0.03, zp - 0.06, w + (att.left ? 0 : 0.03) + (att.right ? 0 : 0.03), 0.36, 0.5, { mat: 'freestone', color: 0xe9dcc4 });
    for (let i = 0; i <= bays; i++) {
      if (i === bays && att.right) continue;
      const x = i === 0 ? (att.left ? 0 : 0.2) : i === bays ? w - 0.2 : (w * i) / bays;
      geo.box(x, (yp - 0.2) / 2 - 0.1, zp - 0.06, 0.5, yp - 0.2 + 0.2, 0.5, { ...SWEPT, mat: 'freestone', color: 0xeadfc9, chamfer: 0.04 });
      geo.box(x, yp - 0.28, zp - 0.06, 0.62, 0.14, 0.62, { mat: 'freestone', color: 0xe2d6bf });
      world.collideCircle(...site.toWorld(-w / 2 + x, d / 2 + zp - 0.06), 0.26);
    }
    geo.pop();
    return;
  }
  geo.beam([att.left ? 0 : -0.03, yp, zp], [att.right ? w : w + 0.03, yp, zp], 0.24, 0.22, { ...to, up: [0, 1, 0], rough: 0.14, segs: Math.max(1, Math.round(w / 1.6)) });
  for (let i = 0; i <= bays; i++) {
    if (i === bays && att.right) continue;
    const x = i === 0 ? (att.left ? 0 : 0.14) : i === bays ? w - 0.14 : (w * i) / bays;
    geo.box(x, 0.1, zp, 0.44, 0.7, 0.44, { ...SWEPT, mat: 'freestone', color: 0xeadfc9, chamfer: 0.05 });
    geo.beam([x, 0.45, zp], [x, yp - 0.11, zp], 0.25, 0.25, { ...to, up: Z, rough: 0.16 });
    for (const s of [-1, 1]) {
      if ((s < 0 && x < 0.3) || (s > 0 && x > w - 0.3)) continue;
      geo.beam([x + s * 0.1, yp - 0.88, zp], [x + s * 0.82, yp - 0.1, zp], 0.13, 0.11, { ...to, up: Z, segs: 1 });
    }
    world.collideCircle(...site.toWorld(-w / 2 + x, d / 2 + zp), 0.2);
  }
  geo.pop();
}

// An oriel: a bay window standing out from the front on a corbel, under a little roof of its own.
function oriel(world, floors, bay, { tint, timberTint, roofMat, roofTint, phase, seed, nogging, plaster }) {
  const { geo } = world;
  const fl = floors[bay.k0], f = fl.front, tall = bay.k1 > bay.k0;
  const rng = new RNG(`house:${seed}:oriel`);
  const ow = bay.x1 - bay.x0, od = rng.range(0.5, 0.62), y0 = 0.42, y1 = tall ? fl.h + floors[bay.k1].h - 0.2 : fl.h - 0.12;
  geo.push(frameMatrix([f.origin[0] + f.right[0] * bay.x0, f.origin[1], f.origin[2] + f.right[2] * bay.x0], f.right, [0, 1, 0], f.normal));
  const wall = { mat: nogging ? 'brick' : plaster, color: nogging ? 0xffffff : tint };
  const to = { ...SWEPT, mat: 'timber', color: timberTint };
  geo.samePiece(() => {
    // Stepped timber sill plate & carved corbel brackets supporting the bay (replaces smooth dark funnel).
    geo.box(ow / 2, y0 - 0.05, od / 2, ow + 0.06, 0.1, od + 0.04, { mat: 'timber', color: timberTint, ao: 0.72 });
    geo.box(ow / 2, y0 - 0.14, od * 0.34, ow - 0.1, 0.09, od * 0.68, { mat: 'timber', color: timberTint, ao: 0.66 });
    const nCorb = ow > 1.7 ? 3 : 2;
    for (let i = 0; i < nCorb; i++) {
      const cx = nCorb === 2 ? (i === 0 ? 0.18 : ow - 0.18) : 0.16 + ((ow - 0.32) * i) / (nCorb - 1);
      geo.beam([cx, y0 - 0.56, 0.02], [cx, y0 - 0.08, od - 0.06], 0.11, 0.12, { ...to, up: Z, segs: 1 });
      geo.box(cx, y0 - 0.58, 0.06, 0.13, 0.14, 0.12, { mat: 'timber', color: timberTint, ao: 0.65 });
    }
    // Front and cheeks.
    geo.quad([0, y0, od], [ow, y0, od], [ow, y1, od], [0, y1, od], wall);
    geo.quad([0, y0, 0], [0, y0, od], [0, y1, od], [0, y1, 0], wall);
    geo.quad([ow, y0, od], [ow, y0, 0], [ow, y1, 0], [ow, y1, od], wall);
  });
  for (const x of [0.06, ow - 0.06]) geo.beam([x, y0, od - 0.02], [x, y1, od - 0.02], 0.13, 0.13, { ...to, up: Z });
  for (const yy of [y0 + 0.07, y1 - 0.07, ...(tall ? [fl.h + 0.05] : [])]) {
    geo.beam([0, yy, od + 0.01], [ow, yy, od + 0.01], 0.13, 0.1, { ...to, up: Z, segs: 1 });
    for (const x of [0.0, ow]) geo.beam([x + (x ? 0.01 : -0.01), yy, 0], [x + (x ? 0.01 : -0.01), yy, od], 0.13, 0.1, { ...to, up: X, segs: 1 });
  }
  // The little roof: a pent against the wall above.
  geo.samePiece(() => {
    geo.mesh([[-0.14, y1 - 0.03, od + 0.16], [ow + 0.14, y1 - 0.03, od + 0.16], [ow + 0.1, y1 + 0.52, 0.0], [-0.1, y1 + 0.52, 0.0]], [[0, 1, 2, 3]], { mat: roofMat, color: roofTint, uv: (p) => [p[0], p[1] + p[2]] });
    geo.mesh([[0, y1, 0], [0, y1, od], [0, y1 + 0.5, 0]], [[0, 1, 2]], wall);
    geo.mesh([[ow, y1, od], [ow, y1, 0], [ow, y1 + 0.5, 0]], [[0, 1, 2]], wall);
    geo.quad([-0.14, y1 - 0.06, od + 0.16], [-0.14, y1 - 0.06, 0], [ow + 0.14, y1 - 0.06, 0], [ow + 0.14, y1 - 0.06, od + 0.16], { mat: 'planks', color: TINT.timberDark, ao: 0.5 });
  });
  geo.pop();
  // Its lights: a wide one in front on every floor it passes, a narrow one in each cheek.
  const origin = [f.origin[0] + f.right[0] * bay.x0 + f.normal[0] * od, f.origin[1], f.origin[2] + f.right[2] * bay.x0 + f.normal[2] * od];
  const front = { origin, right: f.right, normal: f.normal, w: ow, proud: 0.02 };
  for (let k = bay.k0; k <= bay.k1; k++) {
    const yy = (k === bay.k0 ? 0 : fl.h) + 0.98, hh = Math.min(1.3, (k === bay.k0 ? fl.h : floors[k].h) - 1.5);
    windowOn(world, front, [ow / 2, yy], { w: ow - 0.5, h: hh, cols: 3, rows: 3, phase: phase(), stain: false });
    for (const sx of [0, 1]) {
      // A cheek's wall runs from the house out to the front on one side, and back again on the other.
      const cheek = sx
        ? { origin: [origin[0] + f.right[0] * ow, origin[1], origin[2] + f.right[2] * ow], right: [-f.normal[0], 0, -f.normal[2]], normal: f.right, w: od }
        : { origin: [origin[0] - f.normal[0] * od, origin[1], origin[2] - f.normal[2] * od], right: f.normal, normal: [-f.right[0], 0, -f.right[2]], w: od };
      windowOn(world, cheek, [od / 2, yy], { w: od - 0.26, h: hh, cols: 1, rows: 3, phase: phase(), stain: false });
    }
  }
}

// A turret hanging on a front corner, from a corbel at the first floor to a pointed roof above the eaves:
// round under a cone ('round'), or eight-sided and framed under a spire that sweeps out at its foot ('eight').
function cornerTurret(world, floors, { side, kind = 'round', w, d, Htop, tint, timberTint, roofMat, roofTint, phase, seed, plaster, fx = {} }) {
  const { geo } = world;
  const rng = new RNG(`house:${seed}:turret`);
  const sx = side === 'left' ? -1 : 1, f1 = floors[1], eight = kind === 'eight';
  const draws = [rng.range(0.98, 1.12), rng.range(0.5, 0.9), rng.range(2.5, 3.0)];
  const R = eight ? draws[0] + 0.1 : draws[0], y0 = f1.y0 - 0.15, y1 = Htop + draws[1] + (eight ? 0.5 : 0), rh = R * (eight ? draws[2] + 0.7 : draws[2]);
  const segs = eight ? 8 : 14, turn = Math.PI / segs;
  const cx = sx * (w / 2 - 0.12), cz = d / 2 + f1.out - 0.12;
  // Turned by half a side, so that a flat side and not a corner looks down the street.
  geo.pushTRS([cx, 0, cz], [0, turn, 0]);
  geo.samePiece(() => {
    // Stepped carved stone corbel courses (architectural masonry, never a smooth dark funnel).
    geo.lathe([
      [0.24, y0 - 1.1], [0.46, y0 - 0.92], [0.46, y0 - 0.78],
      [R * 0.68, y0 - 0.62], [R * 0.68, y0 - 0.46],
      [R * 0.88, y0 - 0.30], [R * 0.88, y0 - 0.16],
      [R + 0.03, y0 - 0.10], [R + 0.03, y0 + 0.02],
    ], { mat: 'freestone', color: 0xe6decb, segs, crease: 15, ao: 0.82 });
    geo.lathe([[R, y0], [R, y1]], { mat: plaster, color: tint, segs, ao: 0.95, ...(eight ? { crease: 0 } : {}) });
    for (const yy of [y0 + 0.08, ...floors.slice(2).map((fl) => fl.y0), y1 - 0.1]) geo.lathe([[R, yy - 0.09], [R + 0.05, yy - 0.07], [R + 0.05, yy + 0.07], [R, yy + 0.09]], { mat: 'timber', color: timberTint, segs, crease: 50 });
    geo.lathe([[R - 0.02, y1 - 0.02], [R + 0.34, y1 - 0.12]], { mat: 'planks', color: TINT.timberDark, segs, ao: 0.5 });
    if (eight) geo.lathe([[R + 0.4, y1 - 0.16], [R + 0.16, y1 + 0.22], [R * 0.56, y1 + rh * 0.3], [R * 0.3, y1 + rh * 0.6], [0.1, y1 + rh * 0.93], [0.03, y1 + rh]], { mat: roofMat, color: roofTint, segs, crease: 0, wobble: 0.02 });
    else geo.lathe([[R + 0.36, y1 - 0.14], [R + 0.22, y1 + 0.12], [R * 0.6, y1 + rh * 0.46], [R * 0.26, y1 + rh * 0.8], [0.04, y1 + rh]], { mat: roofMat, color: roofTint, segs, crease: 60, wobble: 0.025 });
    geo.tube([[0, y1 + rh - 0.05, 0], [0, y1 + rh + 0.42, 0]], 0.016, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 5 });
    geo.blob([0, y1 + rh + 0.46, 0], 0.055, { mat: 'iron', color: TINT.iron, detail: 1, lump: 0 });
  });
  // A post up every corner of the eight-sided one.
  if (eight) for (let j = 0; j < segs; j++) { const a = j * 2 * turn; geo.beam([Math.cos(a) * (R + 0.01), y0 + 0.17, -Math.sin(a) * (R + 0.01)], [Math.cos(a) * (R + 0.01), y1 - 0.19, -Math.sin(a) * (R + 0.01)], 0.14, 0.12, { ...SWEPT, mat: 'timber', color: timberTint, up: [Math.cos(a), 0, -Math.sin(a)], segs: 1 }); }
  geo.pop();
  // Lights looking down the street both ways and out over the corner, on every floor it passes: each
  // on a flat side of the wall, the one that looks nearest the way wanted.
  const apothem = R * Math.cos(turn), wide = 2 * R * Math.sin(turn), used = new Set();
  for (const want of eight ? [0.2, 1.05, 1.9] : [0.35, 1.2]) {
    // The angle is measured from the front towards the turret's own side; the sides' middles stand at odd multiples of `turn`, less the turret's own turn.
    let best = 0, miss = Infinity;
    for (let j = 0; j < segs; j++) { const a = (j + 0.5) * 2 * turn - turn, m = Math.hypot(Math.cos(a) - sx * Math.sin(want), -Math.sin(a) - Math.cos(want)); if (m < miss) { miss = m; best = j; } }
    if (used.has(best)) continue;
    used.add(best);
    const a = (best + 0.5) * 2 * turn - turn, nx = Math.cos(a), nz = -Math.sin(a), right = [nz, 0, -nx], ww = Math.min(0.62, wide * 0.84);
    for (let k = 1; k < floors.length; k++) {
      windowOn(world, { origin: [cx + nx * (apothem + 0.012) - right[0] * (ww / 2), floors[k].y0, cz + nz * (apothem + 0.012) - right[2] * (ww / 2)], right, normal: [nx, 0, nz], w: ww, proud: 0.012 }, [ww / 2, 1.0], {
        w: ww - 0.1, h: Math.min(1.15, floors[k].h - 1.4), cols: ww > 0.5 ? 2 : 1, rows: 3, phase: phase(), stain: false, ...fx,
      });
    }
  }
}

// A front that rises from a canal: a timber gallery before the door, a boat door with its steps in the
// stone foot, a mooring pole standing in the water. Drawn on the ground floor's front frame.
function waterFront(world, f, { w, xd, step, depth, tint, seed }) {
  const { geo } = world;
  const rng = new RNG(`house:${seed}:water`);
  const gallery = rng.chance(0.78), boat = rng.chance(0.55), pole = rng.chance(0.65);
  const thin = { ...SWEPT, mat: 'timber', color: tint, chamfer: 0, segs: 1 };
  geo.push(frameMatrix(f.origin, f.right, [0, 1, 0], f.normal));
  if (gallery) {
    const x0 = 0.22, x1 = w - 0.22, D = rng.range(1.0, 1.2), yd = step - 0.02, zr = D - 0.06;
    geo.box((x0 + x1) / 2, yd - 0.035, D / 2 + 0.02, x1 - x0, 0.07, D, { mat: 'planks', color: TINT.timber, skip: ['-z'] });
    const n = Math.max(2, Math.round((x1 - x0) / 1.5)), xs = [];
    for (let i = 0; i <= n; i++) xs.push(x0 + 0.07 + ((x1 - x0 - 0.14) * i) / n);
    xs.forEach((x, i) => {
      geo.beam([x, yd - 0.14, 0], [x, yd - 0.14, D], 0.12, 0.14, { ...thin, up: [0, 1, 0] });
      geo.beam([x, yd - 0.22, D - 0.14], [x, yd - 1.1, 0.05], 0.1, 0.1, { ...thin, up: X });
      geo.beam([x, yd, zr], [x, yd + 1.0, zr], 0.085, 0.085, { ...thin, up: X });
      if (i === xs.length - 1) return;
      const xn = xs[i + 1];
      geo.beam([x + 0.05, yd + 0.16, zr], [xn - 0.05, yd + 0.9, zr], 0.05, 0.04, { ...thin, up: Z });
      geo.beam([x + 0.05, yd + 0.9, zr], [xn - 0.05, yd + 0.16, zr], 0.05, 0.04, { ...thin, up: Z });
    });
    for (const yy of [yd + 0.12, yd + 0.98]) geo.beam([xs[0], yy, zr], [xs[xs.length - 1], yy, zr], 0.1, 0.07, { ...thin, up: [0, 1, 0] });
    for (const x of [xs[0], xs[xs.length - 1]]) {
      geo.beam([x, yd + 0.98, 0.02], [x, yd + 0.98, zr], 0.1, 0.07, { ...thin, up: [0, 1, 0] });
      geo.beam([x, yd + 0.14, 0.04], [x, yd + 0.9, zr - 0.04], 0.05, 0.04, { ...thin, up: X });
    }
  }
  const xb = xd < w / 2 ? w - 1.35 : 1.35;
  if (boat) {
    // Two more steps under the door's own threshold, the lower one awash.
    for (const [yy, zz, ww] of [[-depth + 0.12, 0.62, 2.3], [-depth - 0.06, 0.95, 2.7]]) geo.box(xb, yy, zz / 2 + 0.07, ww, 0.18, zz, { mat: 'freestone', color: 0xe4d8c0, skip: ['-y', '-z'] });
    const ring = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ring.push([xb + (xb < w / 2 ? 1.2 : -1.2) + Math.cos(a) * 0.1, -depth + 1.05 + Math.sin(a) * 0.1, 0.1 + 0.035 * (1 - Math.sin(a))]); }
    geo.tube(ring, 0.016, { ...SWEPT, mat: 'iron', color: TINT.iron, sides: 4, closed: true, caps: false });
  }
  if (pole) {
    // A mooring pole a boat's length out, its head painted in the household's colours.
    const xp = xd < w / 2 ? rng.range(0.6, 1.4) : w - rng.range(0.6, 1.4), zp = rng.range(1.7, 2.2), lean = rng.range(-0.05, 0.05);
    geo.tube([[xp, -depth - 1.3, zp], [xp + lean, -depth + 1.9, zp + lean * 0.6]], 0.09, { ...SWEPT, mat: 'timber', color: 0xc9b8a4, sides: 6, scale: (t) => 1 - 0.2 * t });
    geo.tube([[xp + lean * 0.82, -depth + 1.32, zp + lean * 0.5], [xp + lean * 0.94, -depth + 1.72, zp + lean * 0.56]], 0.1, { ...SWEPT, mat: 'paint', color: rng.pick(BOARDS), sides: 6, caps: false });
  }
  geo.pop();
  if (boat) {
    const foot = { origin: [f.origin[0] + f.normal[0] * 0.07, f.origin[1], f.origin[2] + f.normal[2] * 0.07], right: f.right, normal: f.normal, w };
    doorOn(world, foot, [xb, -depth + 0.34], { w: 1.5, h: 1.5, tint: 0x5a4636, arched: true });
  }
}

// ---------------------------------------------------------------- a house on the town wall

// Which figure stands in each bay of what is built out on the wall, by number of bays.
const WING_CELLS = {
  2: [['W', 'W'], ['W', 'S'], ['S', 'W']],
  3: [['B<', 'W', 'B>'], ['W', 'S', 'W'], ['W', 'W', 'W']],
  4: [['B<', 'W', 'W', 'B>'], ['W', 'X', 'X', 'W'], ['W', 'S', 'S', 'W']],
};
// Boards on an outbuilding: tarred, weathered grey, ox-blood, green.
const WEATHERBOARDS = [0x6e5e52, 0xb9b2a6, 0x9a4a3c, 0x66785c, 0x8a735c];
const LINEN = [0xd6cdb8, 0xcfc6b0, 0xd9d0bc, 0xc4baa2, 0x5f748a, 0xa8584a, 0xc9a24e];

/**
 * The back of a house that stands on the town wall (style.onWall), which is what the traveller
 * sees of it from the bridge: the house's own wall framed and lit where it shows over the wall,
 * and what the household has built out on the wall's top since. That is one of
 *   'wing'     a room under its own gable, one or two floors, looking out over the water
 *   'pent'     a lean-to under a roof that comes down from the house, with a row of small lights
 *   'gallery'  an open gallery on posts, with the wash hung out
 * and each stands out beyond the wall's outer face on a jetty. Beside it there may be a privy.
 *
 * on: { top: the wall's top above the house's floor, reach: metres from the back wall to the
 *   wall's outer face, free: [from, to] the part of the width (from the middle, towards the
 *   house's right) behind which the wall's top is clear, kind: one of the three above, or 'none' }
 * @returns {{ kind: string, out: number, x0: number, x1: number, top: number }} how far it reaches out from the
 *   back wall, between which x (the house's own) and how high above the house's floor
 */
function wallBack(world, floors, { w, d, Htop, pr, gableFront, tint, timberTint, roofMat, roofTint, shutterTint, phase, seed, timbered, rail, infill, on }) {
  const { geo } = world;
  const rng = new RNG(`house:${seed}:wall`);
  const T = on.top, R = on.reach, ridgeMain = Htop + pr.rise;
  // Drawn in a frame that looks out from the back wall: x along the wall as someone on the bridge
  // sees it, z out over the water, y from the house's own floor.
  const xa = -on.free[1], xb = -on.free[0], F = xb - xa;
  const y0 = T + 0.2;
  let kind = F < 2.5 ? 'none' : on.kind || rng.weighted([['wing', 5], ['pent', 2.2], ['gallery', 2.8]]);
  // A lean-to against a gable needs a house a floor taller than the wall's top.
  if (kind === 'pent' && gableFront && Htop - y0 < 3.4) kind = 'wing';
  const to = { ...SWEPT, mat: 'timber', color: timberTint };
  const under = { mat: 'planks', color: TINT.timberDark, ao: 0.5 };
  const draw = { boards: rng.chance(0.3), board: rng.pick(WEATHERBOARDS), other: rng.chance(0.3), cells: rng.next(), shut: rng.chance(0.55), box: rng.chance(0.4), hoist: rng.chance(0.4), privy: rng.chance(0.6), wash: rng.chance(0.75) };
  // Built later than the house, so not always of its colour; or boarded, where a frame was too dear.
  const skin = draw.boards ? { mat: 'planks', tint: draw.board } : { ...infill, tint: infill.mat === 'brick' ? 0xffffff : draw.other ? TINT.white : tint };
  const framed = timbered && !draw.boards;
  // What of the back wall is hidden: between c0 and c1 (in this frame's x), up to top(x).
  let cover = { c0: 0, c1: 0, eave: 0, top: () => 0 }, reach = 0;
  // And the ground it stands over, roof and all: between which x, in this frame.
  let ext = [0, 0];

  geo.pushTRS([0, 0, -d / 2], [0, Math.PI, 0]);

  // One slope from a line on the house (z = zt, at height yt) down to an eave out over the water, between x0 and x1.
  const slope = (x0, x1, zt, yt, ze, ye) => {
    const L = Math.hypot(ze - zt, yt - ye), nx = Math.max(2, Math.round((x1 - x0) / 1.4));
    const at = (u, v, drop = 0) => [x0 + (x1 - x0) * u, ye + (yt - ye) * v - 0.035 * Math.sin(Math.PI * u) * (1 - v) - drop, ze + (zt - ze) * v];
    geo.grid(nx, 3, (u, v) => at(u, v), { mat: roofMat, color: roofTint, wobble: 0.02, uvFn: (u, v) => [u * (x1 - x0), v * L] });
    geo.grid(nx, 1, (u, v) => at(1 - u, v, 0.07), { ...under, wobble: 0.02 });
    geo.beam(at(0, 0, 0.06), at(1, 0, 0.06), 0.05, 0.16, { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: [0, 1, 0], segs: nx });
    for (const u of [0, 1]) geo.beam(at(u, 0, 0.05), at(u, 1, 0.05), 0.06, 0.2, { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: [0, 1, 0], segs: 1 });
  };
  // Where such a slope leaves the house: from up its own roof, where that comes down at the back
  // (the roof then runs on over the outbuilding); or from its back gable, as steep as there is room for.
  const leaveAt = (ze, ye, wide) => {
    if (!gableFront) {
      for (const up of [0.7, 1.1, 1.6, 2.2]) {
        const yt = pr.yAt(pr.half - up) + 0.07;
        if ((yt - ye) / (ze + up) > 0.3 || up === 2.2) return [-up, yt];
      }
    }
    // Against a gable its top corners must stay under the gable's own verges.
    const room = Htop + pr.rise * Math.max(0, 1 - (wide / 2 + 0.25) / (w / 2)) - 0.25;
    return [-0.05, Math.min(ye + (ze + 0.05) * Math.tan((rng.range(28, 36) * Math.PI) / 180), room)];
  };
  // The floor that stands out beyond the wall's face: plate, joists, bressummer and brackets on corbels.
  const standOut = (x0, x1, J) => {
    const ww = x1 - x0;
    jetty(world, { origin: [x0, 0, R], right: X, normal: Z, w: ww }, { y: y0, w: ww, out: J, tint: timberTint, brackets: ww > 3.3 ? [0.18, ww / 2, ww - 0.18] : [0.18, ww - 0.18], posts: false, ends: [0.05, 0.05] });
    // Across the wall's own top it lies on two sleepers.
    for (const x of [x0 + 0.1, x1 - 0.1]) geo.beam([x, T + 0.09, 0.02], [x, T + 0.09, R + 0.04], 0.2, 0.2, { ...to, up: [0, 1, 0], segs: 1 });
    // What stands far out is held by struts as well: from a stone let into the wall's face up to the bressummer.
    if (J > 0.68) {
      for (const x of ww > 3.3 ? [x0 + ww * 0.3, x1 - ww * 0.3] : [(x0 + x1) / 2]) {
        geo.beam([x, T - 1.45, R + 0.05], [x, y0 + 0.02, R + J - 0.12], 0.13, 0.13, { ...to, up: X, segs: 1 });
        geo.box(x, T - 1.5, R + 0.06, 0.26, 0.2, 0.2, { ...SWEPT, mat: 'ashlar', color: 0xf2e6d2, chamfer: 0.02 });
      }
    }
  };

  if (kind === 'wing') {
    const ww = clamp(F * rng.range(0.62, 0.96), 2.4, Math.min(F - 0.55, 4.4));
    const xc = rng.range(xa + ww / 2 + 0.27, xb - ww / 2 - 0.27), J = rng.range(0.5, 0.9), Zf = R + J;
    const h1 = rng.range(2.2, 2.5);
    let two = Htop - T > 4.7 && rng.chance(0.85), pitch = rng.range(48, 56);
    const h2 = rng.range(2.0, 2.25), j2 = rng.range(0.16, 0.26);
    const riseOf = (deg) => (ww / 2) * Math.tan((deg * Math.PI) / 180);
    // Its ridge stays under the house's own.
    if (two && y0 + h1 + h2 + riseOf(pitch) > ridgeMain - 0.4) two = false;
    while (y0 + h1 + (two ? h2 : 0) + riseOf(pitch) > ridgeMain - 0.4 && pitch > 34) pitch -= 3;
    const E = y0 + h1 + (two ? h2 : 0), rise = riseOf(pitch), Zt = Zf + (two ? j2 : 0);
    // Back into the house's roof as far as its ridge stands above that; into the back gable, a hand's breadth.
    const zBack = gableFront ? -0.3 : pr.sAt(Math.min(E + rise, ridgeMain - 0.1)) - pr.half - 0.4;
    // Its side walls begin where the house's own roof stands as high as their top.
    const zc = gableFront ? -0.25 : Math.min(-0.25, pr.sAt(Math.min(E + 0.1, ridgeMain - 0.1)) - pr.half - 0.15);
    geo.pushTRS([xc, 0, 0], [0, -Math.PI / 2, 0]);
    const wr = pitchedRoof(world, { x0: zBack, x1: Zt + 0.32, d: ww, H: E, pitch, ov: 0.24, sag: 0.03, mat: roofMat, tint: roofTint });
    geo.pop();
    standOut(xc - ww / 2, xc + ww / 2, J);
    const nb = ww < 2.9 ? 2 : ww < 3.9 ? 3 : 4, options = WING_CELLS[nb];
    const storeysUp = two ? [[y0, h1, Zf], [y0 + h1, h2, Zt]] : [[y0, h1, Zf]];
    storeysUp.forEach(([ys, hs, zs], k) => {
      const last = k === storeysUp.length - 1, up = last ? wr.yAt(wr.half) - E - 0.04 : 0;
      const front = { origin: [xc - ww / 2, ys, zs], right: X, normal: Z, w: ww };
      const left = { origin: [xc - ww / 2, ys, zc], right: Z, normal: NX, w: zs - zc };
      const right = { origin: [xc + ww / 2, ys, zs], right: NZ, normal: X, w: zs - zc };
      wallRect(world, front, 0, 0, ww, hs, skin);
      for (const f of [left, right]) wallRect(world, f, 0, 0, f.w, hs + up, { ...skin, eaves: last });
      // Below a second floor's jetty the posts stop under its plate.
      const hh = last ? hs : hs - 0.3;
      const cells = options[Math.floor(((draw.cells + k * 0.37) % 1) * options.length)];
      if (framed) {
        timberBays(world, front, { w: ww, h: hh, cells, rail, under: k ? 'plain' : 'saltire', tint: timberTint, sill: k === 0, plate: last });
        // (Only the part of a side wall that stands clear of the house is framed.)
        const ns = clamp(Math.round((zs + 0.25) / 1.2), 2, 4), side = Array.from({ length: ns }, (_, i) => (i === 0 ? 'B<' : i === ns - 1 ? 'B>' : 'S'));
        timberBays(world, left, { x0: -0.25 - zc, w: zs + 0.25, h: hs, cells: side, rail, under: 'plain', tint: timberTint, sill: k === 0 });
        timberBays(world, right, { w: zs + 0.25, h: hs, cells: side, rail, under: 'plain', tint: timberTint, sill: k === 0 });
      }
      const fw = proud(front, framed);
      bayEdges(ww, nb).forEach(([a, b], i) => {
        if (cells[i] !== 'W') return;
        const lone = cells[i - 1] !== 'W' && cells[i + 1] !== 'W';
        windowOn(world, fw, [(a + b) / 2, rail + 0.165], { w: Math.min(1.0, b - a - 0.24), h: Math.min(1.2, hh - 1.3), cols: 2, rows: 2, shutters: draw.shut && lone ? shutterTint : null, box: draw.box && k === 0, phase: phase() });
      });
      if (!last) jetty(world, front, { y: hs, w: ww, out: j2, tint: timberTint });
      if (last) {
        const fg = { ...front, origin: [front.origin[0], ys + hs, zs] };
        wallGable(world, fg, 0, 0, ww, rise, { ...skin, drop: roofSeam(0.03, 0.32, Zt + 0.32 - zBack) });
        if (framed) timberGable(world, fg, { w: ww, rise, tint: timberTint, window: { w: 0.55 } });
        if (draw.hoist && rise > 1.7) {
          // A hatch under a beam that reaches out over the water, and the rope that hangs from it.
          const yb = rise - 0.6, hatch = rng.pick(DOORS), drop = rng.range(1.6, 3.4);
          geo.box(xc, ys + hs + 0.22 + 0.42, zs + 0.035, 0.6, 0.84, 0.05, { mat: 'planks', color: hatch });
          geo.beam([xc, ys + hs + yb, zs - 0.2], [xc, ys + hs + yb, zs + 0.95], 0.12, 0.14, { ...to, up: [0, 1, 0], segs: 1 });
          geo.tube([[xc, ys + hs + yb - 0.07, zs + 0.8], [xc, ys + hs + yb - drop, zs + 0.8]], 0.012, { ...SWEPT, mat: 'paint', color: 0xcabd9c, sides: 4 });
          geo.cylinder(xc, ys + hs + yb - drop - 0.3, zs + 0.8, 0.15, 0.12, 0.3, { mat: 'planks', color: TINT.timber, segs: 8 });
        } else if (rise > 1.75) windowOn(world, proud(fg, framed), [ww / 2, 0.34], { w: 0.55, h: Math.min(0.8, rise * 0.5 - 0.5), cols: 2, rows: 2, phase: phase(), stain: false });
      }
    });
    // A flue of its own, where the room has a hearth: brick through the slope beside the ridge, under a pot.
    if (rng.chance(0.45)) {
      const sx = rng.sign(), fx0 = xc + sx * ww * 0.24, fz = rng.range(R * 0.35, R * 0.8), top = E + rise + rng.range(0.35, 0.7);
      geo.box(fx0, (E + top) / 2, fz, 0.46, top - E, 0.46, { mat: 'brick', color: 0xffffff, skip: ['-y', '+y'] });
      geo.box(fx0, top + 0.04, fz, 0.58, 0.08, 0.58, { mat: 'flagstone', color: 0xe6dccb, skip: ['-y'] });
      geo.cylinder(fx0, top + 0.08, fz, 0.11, 0.09, 0.3, { mat: 'paint', color: TINT.pot, segs: 6, capTop: false });
    }
    // The wash out on a pole from under a window, where there is no yard to dry it in.
    if (draw.wash && !draw.hoist) {
      const yp = y0 + rail + 0.05, xp = xc + rng.range(-ww * 0.25, ww * 0.25), len = rng.range(1.3, 1.8);
      geo.tube([[xp, yp, Zf + 0.05], [xp, yp + 0.12, Zf + len]], 0.018, { ...SWEPT, mat: 'timber', color: timberTint, sides: 5 });
      let lz = Zf + 0.3;
      while (lz < Zf + len - 0.35) {
        const cw = rng.range(0.3, 0.5), ch = rng.range(0.4, 0.75), ph = rng.range(0, 6), col = rng.pick(LINEN), z0 = lz;
        geo.grid(3, 3, (u, v) => [xp + Math.sin(u * 3.4 + ph) * 0.06 * v, yp + 0.1 * ((z0 + u * cw - Zf) / len) - 0.03 - v * ch, z0 + u * cw], {
          mat: 'cloth', color: col, wobble: 0, e: (q) => [Math.min(1, Math.max(0, (yp + 0.1 - q[1]) / ch)) * 0.9, ph / 6],
        });
        lz += cw + rng.range(0.06, 0.2);
      }
    }
    cover = { c0: xc - ww / 2 - 0.24, c1: xc + ww / 2 + 0.24, eave: E, top: (x) => E + rise * Math.max(0, 1 - Math.abs(x - xc) / (ww / 2)) + 0.3 };
    ext = [cover.c0, cover.c1];
    reach = Zt;
  } else if (kind === 'pent') {
    const pw = clamp(F * rng.range(0.7, 1.0), 2.3, F - 0.5), xc = rng.range(xa + pw / 2 + 0.25, xb - pw / 2 - 0.25);
    const x0 = xc - pw / 2, x1 = xc + pw / 2, J = rng.range(0.3, 0.6), Zf = R + J, hf = rng.range(1.8, 2.05);
    const ze = Zf + 0.3, ye = y0 + hf + 0.1, [zt, yt] = leaveAt(ze, ye, 2 * (Math.abs(xc) + pw / 2));
    slope(x0 - 0.2, x1 + 0.2, zt, yt, ze, ye);
    standOut(x0, x1, J);
    // The roof's underside at z, which the cheeks reach up to.
    const yRoof = (z) => ye + ((yt - ye) * (ze - z)) / (ze - zt) - 0.09;
    const front = { origin: [x0, y0, Zf], right: X, normal: Z, w: pw }, hw = yRoof(Zf) - y0;
    wallRect(world, front, 0, 0, pw, hw, { ...skin, eaves: true });
    const zb = -0.2, cheek = { ...(skin.mat ? { mat: skin.mat } : {}), color: skin.tint, uv: (q) => [q[2], q[1]], ao: 0.9 };
    geo.mesh([[x0, y0, zb], [x0, y0, Zf], [x0, yRoof(Zf), Zf], [x0, yRoof(zb), zb]], [[0, 1, 2, 3]], cheek);
    geo.mesh([[x1, y0, Zf], [x1, y0, zb], [x1, yRoof(zb), zb], [x1, yRoof(Zf), Zf]], [[0, 1, 2, 3]], cheek);
    if (framed) {
      const nb = Math.max(2, Math.round(pw / 1.15));
      timberBays(world, front, { w: pw, h: hw, cells: Array.from({ length: nb }, () => 'P'), rail: 0.78, under: 'plain', tint: timberTint });
      for (const [f, len] of [[{ origin: [x0, y0, zb], right: Z, normal: NX, w: Zf - zb }, Zf - zb], [{ origin: [x1, y0, Zf], right: NZ, normal: X, w: Zf - zb }, Zf - zb]]) {
        timberPiece(world, f, [0, 0.09], [len, 0.09], 0.18, timberTint);
        timberPiece(world, f, [f.right === Z ? len - 0.1 : 0.1, 0.18], [f.right === Z ? len - 0.1 : 0.1, hw - 0.1], 0.18, timberTint);
        timberPiece(world, f, [f.right === Z ? 0.3 : len - 0.3, 0.18], [f.right === Z ? len - 0.2 : 0.2, hw - 0.25], 0.13, timberTint);
      }
    }
    // A row of small lights under the eaves, all along it.
    const lw = pw - 0.56, lh = Math.min(0.72, hw - 0.78 - 0.4);
    windowOn(world, proud(front, framed), [pw / 2, 0.78 + 0.165], { w: lw, h: lh, cols: Math.max(3, Math.round(lw / 0.4)), rows: 2, phase: phase() });
    cover = { c0: x0 - 0.2, c1: x1 + 0.2, eave: yt, top: () => yt + 0.25 };
    ext = [cover.c0, cover.c1];
    reach = Zf;
  } else if (kind === 'gallery') {
    const x0 = xa + 0.18, x1 = xb - 0.18, gw = x1 - x0, J = rng.range(0.55, 0.95), Zf = R + J, hp = 2.1;
    const ze = Zf + 0.3, ye = y0 + hp + 0.2, [zt, yt] = leaveAt(ze, ye, 2 * Math.max(Math.abs(x0), Math.abs(x1)) + 0.3), roofed = yt - ye > 0.7;
    standOut(x0, x1, J);
    geo.box((x0 + x1) / 2, y0 - 0.03, Zf / 2 + 0.01, gw, 0.06, Zf, { mat: 'planks', color: TINT.timber, skip: ['-z'] });
    const n = Math.max(2, Math.round(gw / 1.5)), zr = Zf - 0.07, xs = [], fill = rng.pick(['cross', 'slats', 'cross']);
    for (let i = 0; i <= n; i++) xs.push(x0 + 0.07 + ((gw - 0.14) * i) / n);
    const thin = { ...to, chamfer: 0, segs: 1 }, top = roofed ? hp : 1.0;
    const railing = (a, b) => {
      // Between two posts: a rail to lean on, one at the foot, and what fills the panel.
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, p = (t, y) => [a[0] + ux * t, y, a[1] + uz * t];
      for (const yy of [y0 + 0.13, y0 + 0.98]) geo.beam(p(0, yy), p(L, yy), 0.09, 0.07, { ...thin, up: [0, 1, 0] });
      if (fill === 'cross') { geo.beam(p(0.05, y0 + 0.17), p(L - 0.05, y0 + 0.92), 0.05, 0.04, { ...thin, up: [-uz, 0, ux] }); geo.beam(p(0.05, y0 + 0.92), p(L - 0.05, y0 + 0.17), 0.05, 0.04, { ...thin, up: [-uz, 0, ux] }); }
      else { const m = Math.max(2, Math.round(L / 0.24)); for (let i = 1; i < m; i++) geo.beam(p((L * i) / m, y0 + 0.16), p((L * i) / m, y0 + 0.95), 0.07, 0.025, { ...thin, up: [-uz, 0, ux] }); }
    };
    xs.forEach((x, i) => {
      geo.beam([x, y0, zr], [x, y0 + top + (roofed ? 0 : 0.04), zr], 0.11, 0.11, { ...to, up: X });
      if (i < xs.length - 1) railing([x, zr], [xs[i + 1], zr]);
    });
    for (const x of [xs[0], xs[xs.length - 1]]) railing([x, 0.06], [x, zr]);
    if (roofed) {
      geo.beam([x0 - 0.1, y0 + hp + 0.07, zr], [x1 + 0.1, y0 + hp + 0.07, zr], 0.13, 0.14, { ...to, up: [0, 1, 0], segs: n });
      // A brace from every post up to the plate.
      xs.forEach((x, i) => { if (i < xs.length - 1) geo.beam([x + 0.04, y0 + hp - 0.5, zr], [x + 0.5, y0 + hp + 0.02, zr], 0.07, 0.07, { ...thin, up: Z }); if (i > 0) geo.beam([x - 0.04, y0 + hp - 0.5, zr], [x - 0.5, y0 + hp + 0.02, zr], 0.07, 0.07, { ...thin, up: Z }); });
      slope(x0 - 0.18, x1 + 0.18, zt, yt, ze, ye);
      if (draw.wash) {
        // The wash, on a line under the plate where the wind off the water dries it.
        const yl = y0 + hp - 0.08, zl = zr - 0.16;
        geo.tube([[x0 + 0.1, yl, zl], [(x0 + x1) / 2, yl - 0.05, zl], [x1 - 0.1, yl, zl]], 0.008, { mat: 'paint', color: 0xcabd9c, sides: 4, caps: false });
        let lx = x0 + rng.range(0.25, 0.6);
        while (lx < x1 - 0.7) {
          const cw = rng.range(0.32, 0.75), ch = rng.range(0.45, 0.78), ph = rng.range(0, 6), col = rng.pick(LINEN), xl = lx;
          geo.grid(Math.max(3, Math.round(cw / 0.15)), 3, (u, v) => [xl + u * cw, yl - 0.03 - v * ch * (1 + 0.08 * Math.sin(u * 5 + ph)), zl + Math.sin(u * 3.4 + ph) * 0.08 * v], {
            mat: 'cloth', color: col, wobble: 0, e: (q) => [Math.min(1, Math.max(0, (yl - q[1]) / ch)) * 0.9, ph / 6],
          });
          lx += cw + rng.range(0.08, 0.5);
        }
      }
    }
    // The door out on to it, and a window beside the door.
    const back = { origin: [-w / 2, 0, 0], right: X, normal: Z, w }, xd = rng.chance(0.5) ? x0 + 0.75 : x1 - 0.75;
    doorOn(world, back, [xd + w / 2, y0 - 0.05], { w: 0.85, h: 1.85, tint: rng.pick(DOORS), kind: 'plank' });
    if (gw > 2.9) windowOn(world, proud(back, false), [(xd < (x0 + x1) / 2 ? x1 - 0.95 : x0 + 0.95) + w / 2, y0 + 0.95], { w: 0.85, h: 1.05, phase: phase(), stain: false });
    cover = { c0: x0 - 0.2, c1: x1 + 0.2, eave: roofed ? yt : y0 + 2.1, top: () => (roofed ? yt + 0.25 : y0 + 2.2) };
    ext = [x0 - 0.18, x1 + 0.18];
    reach = Zf;
  }

  // A privy beside it, where the wall's top is still free: a boarded closet that hangs out over the water.
  if (draw.privy) {
    const room = (kind === 'none' ? [[xa + 0.1, xb - 0.1]] : [[xa + 0.1, cover.c0 - 0.12], [cover.c1 + 0.12, xb - 0.1]]).filter(([a, b]) => b - a >= 1.1);
    if (room.length) {
      const [a, b] = rng.pick(room), px = rng.range(a + 0.5, b - 0.5), pz0 = R - 0.5, pz1 = R + 0.62, ph = 1.95, wall = { mat: 'planks', color: rng.pick(WEATHERBOARDS) };
      geo.box(px, T + 0.12 + ph / 2, (pz0 + pz1) / 2, 0.95, ph, pz1 - pz0, { ...wall, skip: ['+y'] });
      geo.quad([px - 0.57, T + ph + 0.02, pz1 + 0.14], [px + 0.57, T + ph + 0.02, pz1 + 0.14], [px + 0.57, T + ph + 0.36, pz0 - 0.05], [px - 0.57, T + ph + 0.36, pz0 - 0.05], { mat: roofMat, color: roofTint });
      geo.quad([px + 0.57, T + ph, pz1 + 0.14], [px - 0.57, T + ph, pz1 + 0.14], [px - 0.57, T + ph + 0.34, pz0 - 0.05], [px + 0.57, T + ph + 0.34, pz0 - 0.05], under);
      for (const sx of [-1, 1]) {
        geo.mesh([[px + sx * 0.475, T + ph + 0.1, pz1], [px + sx * 0.475, T + ph + 0.1, pz0], [px + sx * 0.475, T + ph + 0.36, pz0]], [sx > 0 ? [0, 1, 2] : [2, 1, 0]], wall);
        geo.beam([px + sx * 0.36, T - 0.75, R + 0.03], [px + sx * 0.36, T + 0.1, pz1 - 0.08], 0.09, 0.09, { ...to, up: X, segs: 1 });
      }
      geo.box(px, T + 1.5, pz1 + 0.012, 0.22, 0.3, 0.02, { mat: 'paint', color: 0x14110e });
      if (kind === 'none') reach = pz1;
    }
  }

  // ---- what shows of the house's own back wall over the wall, and over what stands on it
  const backs = { origin: [-w / 2, 0, 0], right: X, normal: Z, w };
  floors.forEach((fl, k) => {
    if (k === 0 || fl.y0 + fl.h < T + 1.2) return;
    const f = { ...backs, origin: [-w / 2, fl.y0, 0] }, n = clamp(Math.round(w / 1.3), 3, 4), spans = bayEdges(w, n);
    const light = (x, room, shut) => windowOn(world, proud(f, timbered), [x, rail + 0.165], { w: Math.min(1.0, room - 0.24), h: Math.min(1.2, fl.h - 1.3), cols: 2, rows: 2, shutters: shut ? shutterTint : null, phase: phase() });
    if (fl.y0 + fl.h <= cover.eave + 0.2) {
      // Behind the outbuilding's own walls nothing shows: only the strips that stand clear of it are framed, and lit where they are wide enough.
      for (const [a, b] of [[0, cover.c0 + w / 2], [cover.c1 + w / 2, w]]) {
        if (b - a < 0.55) continue;
        const m = Math.max(1, Math.round((b - a) / 1.25)), strip = Array.from({ length: m }, (_, i) => (b - a >= 1.3 && i % 2 === 0 ? 'W' : 'P'));
        if (timbered) timberBays(world, f, { x0: a, w: b - a, h: fl.h, cells: strip, rail, under: 'plain', tint: timberTint });
        bayEdges(b - a, m).forEach(([u, v], i) => { if (strip[i] === 'W') light(a + (u + v) / 2, v - u, false); });
      }
      return;
    }
    // A bay is hidden where the outbuilding's roof stands before this floor's windows.
    const hidden = spans.map(([a, b]) => { const x = (a + b) / 2 - w / 2; return x > cover.c0 - 0.35 && x < cover.c1 + 0.35 && fl.y0 + rail + 0.2 < cover.top(x); });
    const cells = spans.map((_, i) => (hidden[i] ? 'P' : i === 0 && n > 3 ? 'B<' : i === n - 1 && n > 3 ? 'B>' : (i + k) % 2 || n === 3 ? 'W' : 'S'));
    if (timbered) timberBays(world, f, { w, h: fl.h, cells, rail, under: 'plain', tint: timberTint });
    cells.forEach((c, i) => { if (c === 'W') light((spans[i][0] + spans[i][1]) / 2, spans[i][1] - spans[i][0], draw.shut && n === 3 && i === 1); });
  });
  if (gableFront) {
    // The back gable: framed like the front one, with its light where the outbuilding leaves it free.
    const fg = { ...backs, origin: [-w / 2, Htop, 0] };
    if (timbered) timberGable(world, fg, { w, rise: pr.rise, tint: timberTint, window: { w: 0.7 } });
    if (pr.rise > 2.6 && Htop + 0.6 > cover.top(0) && !(0 > cover.c0 && 0 < cover.c1 && cover.eave > Htop)) windowOn(world, proud(fg, timbered), [w / 2, 0.42], { w: 0.7, h: Math.min(0.85, pr.rise * 0.5 - 0.6), cols: 2, rows: 2, phase: phase() });
  }
  geo.pop();
  return { kind, out: reach, x0: -ext[1], x1: -ext[0], top: cover.top((cover.c0 + cover.c1) / 2) };
}

// ---------------------------------------------------------------- cottage

function cottage(world, plot, use, style, site, seed) {
  const { geo } = world;
  const { w, d } = plot;

  let rng = use('plan');
  const H = rng.range(2.55, 2.95), pitch = rng.range(48, 56), sag = rng.range(0.08, 0.2);
  const tint = or(style.tint, rng.pick(COTTAGE_TINTS));
  const roofMat = or(style.roofMat, rng.chance(0.65) ? 'shakes' : 'claytile');
  const roofTint = [rng.pick(TILE_TINTS), rng.pick(SHAKE_TINTS)][roofMat === 'claytile' ? 0 : 1];
  const timbered = or(style.timbered, rng.chance(0.45));
  const timberTint = rng.pick(TIMBERS);
  const shutterTint = rng.pick(SHUTTERS);
  const phase = phases(world, rng.range(0.08, 0.9));
  const wingDraw = [rng.chance(0.45), rng.sign()];
  const wingSide = or(style.wing, w >= 8 && wingDraw[0]) ? wingDraw[1] : 0;
  const doorSide = or(style.door, rng.pick(['left', 'centre', 'right']));
  const nd = or(style.dormers, rng.pick([0, 1, 1, 2]));
  const stack = { side: rng.sign(), z: rng.range(-0.7, 0.4), over: rng.range(1.1, 1.6), mat: rng.chance(0.6) ? 'pebble' : 'brick' };
  const cs = (style.chimney ?? true) ? stack.side : 0;
  const hood = rng.chance(0.6);

  use('body');
  const b = houseBlock(world, { w, d, H, pitch, tint, roofMat, roofTint, sag });
  const pr = roofProfile({ d, H, pitch, ov: 0.5 });

  // A gabled cross wing at the front, on one side.
  rng = use('wing');
  let free = [0.5, w - 0.5];      // the stretch of front wall left for the door and windows
  let wingBox = null;
  if (wingSide) {
    const ww = rng.range(4.4, 5.2), wd = Math.min(rng.range(3.6, 4.2), w * 0.46);
    const cx = wingSide * (w / 2 - wd / 2 - rng.range(0.25, 0.6)), cz = d / 2 + ww / 2 - 1.4;
    geo.pushTRS([cx, 0, cz], [0, -Math.PI / 2, 0]);
    const wing = houseBlock(world, { w: ww, d: wd, H, pitch: pitch + 3, tint, roofMat, roofTint, sag: 0.06, gov: 0.35 });
    const gw = Math.min(1.5, wd - 2.0);
    windowOn(world, proud(wing.right), [wd / 2, 0.9], { w: gw, h: 1.35, cols: 3, rows: 3, box: true, phase: phase() });
    boxFlowers(world, proud(wing.right), [wd / 2, 0.9], gw);
    windowOn(world, proud(wing.right, timbered), [wd / 2, H + 0.7], { w: 0.62, round: true, phase: phase() });
    if (timbered) timberGable(world, wing.right, { y0: H, w: wd, rise: wing.rise, tint: timberTint, window: { w: 0.62 } });
    geo.pop();
    wingBox = [cx, cz, wd / 2, ww / 2];
    free = wingSide > 0 ? [0.5, w / 2 + cx - wd / 2 - 0.4] : [w / 2 + cx + wd / 2 + 0.4, w - 0.5];
  }

  // The door, in front of the base course, and windows in what is left of the front.
  rng = use('front');
  const [fa, fb] = free;
  const xd = clamp(doorSide === 'centre' ? (fa + fb) / 2 : doorSide === 'left' ? fa + 1.3 : fb - 1.3, fa + 0.8, fb - 0.8);
  const look = new RNG(`house:${seed}:look`);
  doorOn(world, b.front, [xd, 0.03], { w: 1.0, h: 2.0, tint: rng.pick(DOORS), arched: rng.chance(0.5), kind: look.pick(['plank', 'plank', 'panel', 'glazed']) });
  if (!wingSide && hood) porchHood(world, b.front, [xd, 2.34], { tint: timberTint, roofMat, roofTint });
  for (const [a, c] of [[fa, xd - 0.95], [xd + 0.95, fb]]) {
    const len = c - a;
    if (len < 1.3) continue;
    const n = len >= 4.6 ? 2 : 1;
    const ww = clamp(len / n - 0.5, 0.8, 1.05), shut = len / n >= ww * 2 + 0.3;
    for (let i = 0; i < n; i++) {
      const xc = a + (len * (i + 0.5)) / n;
      windowOn(world, proud(b.front), [xc, 1.0], { w: ww, h: 1.2, shutters: shut ? shutterTint : null, box: true, phase: phase() });
      boxFlowers(world, proud(b.front), [xc, 1.0], ww);
    }
  }

  // Dormers over the free stretch of the front.
  use('dormers');
  for (let i = 0; i < nd; i++) {
    const xf = fa + ((fb - fa) * (i + 0.5)) / nd;
    dormer(world, pr, {
      x: -w / 2 + xf, side: 1, w: 1.25, h: 1.0, tint, roofMat, roofTint, sink: sag * Math.sin((Math.PI * (xf + 0.4)) / (w + 0.8)) * 0.85,
      window: { cols: 2, rows: 2, phase: phase() },
    });
  }

  // Gable ends: the chimney stands against one, the other has the windows.
  rng = use('ends');
  if (cs) chimney(world, { x: cs * (w / 2 + 0.45), z: stack.z, top: H + b.rise + stack.over, mat: stack.mat });
  for (const [name, s] of [['right', 1], ['left', -1]]) {
    const f = b[name];
    if (s === cs) {
      if (d >= 5.6) windowOn(world, proud(f), [s > 0 ? d * 0.2 : d * 0.8, 1.0], { w: 0.8, h: 1.1, phase: phase() });
      continue;
    }
    windowOn(world, proud(f), [d / 2, 1.0], { w: 0.95, h: 1.2, shutters: shutterTint, phase: phase() });
    const round = rng.chance(0.5);
    windowOn(world, proud(f, timbered), [d / 2, H + 0.75], round ? { w: 0.7, round: true, phase: phase() } : { w: 0.75, h: 0.9, phase: phase() });
    if (timbered) timberGable(world, f, { y0: H, w: d, rise: b.rise, tint: timberTint, window: { w: 0.75 } });
  }
  for (const u of [0.25, 0.75]) windowOn(world, proud(b.back), [w * u, 1.0], { w: 0.95, h: 1.2, phase: phase() });

  use('lamp');
  let lamp = null;
  if (style.lantern) {
    lamp = lantern(world, {
      id: style.lantern.id ?? `house:${seed}`, pos: [-w / 2 + xd + (xd > w / 2 ? -0.95 : 0.95), 2.0, d / 2 + 0.02], normal: Z,
      story: !!style.lantern.story, lit: !!style.lantern.lit, radius: style.lantern.radius ?? 9,
    });
  }

  world.collideBox(...site.toWorld(0, 0), w / 2, d / 2, site.rot);
  if (wingBox) world.collideBox(...site.toWorld(wingBox[0], wingBox[1]), wingBox[2], wingBox[3], site.rot);
  if (cs) world.collideBox(...site.toWorld(cs * (w / 2 + 0.5), stack.z), 0.8, 0.5, site.rot);
  return { ridge: H + b.rise, doorstep: site.toWorld(-w / 2 + xd, d / 2 + 1.0), lamp };
}

// ---------------------------------------------------------------- preview

/**
 * For the preview scene: /?scene=preview&mod=house
 * A cobbled lane with a row of eight town houses on its north side, their fronts to the
 * south-west sun, and four cottages on the other side, gable to the lane.
 *
 * Query: `stats=1` prints the triangles per house; `variant=<n>:<json>` overrides the style
 * of town house n, to try an option: variant=4:{"storeys":3}
 */
export function preview(world, params) {
  const { geo } = world;
  geo.set({ mat: 'cobble', color: 0xffffff, wobble: 0 });
  geo.grid(40, 3, (u, v) => [(u - 0.5) * 76, 0.03, (0.5 - v) * 5.2], { uvFn: (u, v) => [u * 76, v * 5.2] });

  const stats = [];
  const count = (label, fn) => {
    const before = world.geo.stats().triangles;
    const r = fn();
    stats.push(`${label}: ${world.geo.stats().triangles - before}`);
    return r;
  };
  const variants = {};
  for (const v of (params ? params.getAll('variant') : [])) {
    const cut = v.indexOf(':');
    variants[Number(v.slice(0, cut))] = JSON.parse(v.slice(cut + 1));
  }

  const widths = [6.2, 5.4, 7.2, 5.8, 6.6, 5.2, 7.4, 6.0];
  const total = widths.reduce((a, b) => a + b, 0);
  let x = -total / 2;
  widths.forEach((w, i) => {
    const d = 8.4 + ((i * 7) % 4) * 0.5;
    count(`town ${i} (${w} m)`, () => house(world, { x: x + w / 2, z: -2.9 - d / 2, rot: 0, w, d }, `row-${i}`, {
      kind: 'town', attached: { left: i > 0, right: i < widths.length - 1 }, lantern: i % 3 === 1 ? { lit: true } : null,
      shop: i === 2 || i === 5 ? true : undefined, ...(variants[i] || {}),
    }));
    x += w;
  });
  [[-20, 8.6, 6.0], [-5, 9.4, 6.4], [10, 8.0, 5.6], [24, 9.0, 6.2]].forEach(([cx, w, d], i) => {
    count(`cottage ${i}`, () => house(world, { x: cx, z: 14.5, rot: -Math.PI / 2, w, d }, `cot-${i}`, { kind: 'cottage', lantern: i === 1 ? { lit: true } : null }));
  });
  if (params && params.get('stats')) console.warn(stats.join(' | '));

  return {
    focus: [0, 0, 0],
    shots: {
      row: { pos: [-27, 1.6, 0.6], look: [6, 4.6, -4.5], fov: 55 },
      front: { pos: [2.5, 1.6, 9.0], look: [2.5, 4.5, -4], fov: 60 },
      cottages: { pos: [-34, 1.6, 9.5], look: [-19, 2.6, 14.5], fov: 55 },
      rowDusk: { pos: [-27, 1.6, 0.6], look: [6, 4.6, -4.5], fov: 55, time: 0.55 },
      rowNight: { pos: [-27, 1.6, 0.6], look: [6, 4.6, -4.5], fov: 55, time: 1 },
      close: { pos: [-6, 1.6, 4.2], look: [-9.5, 3.4, -3], fov: 55 },
      rowEast: { pos: [27, 1.6, 0.8], look: [-6, 4.6, -4.5], fov: 55 },
      high: { pos: [-8, 15, 30], look: [0, 3, -2], fov: 50 },
    },
  };
}
