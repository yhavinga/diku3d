/**
 * What the storybook kit (src/sb/*.js, vendored from ../storybook) expects of
 * the world it draws into, made of diku3d's parts.
 *
 * The kit draws everything into a `Geo` (builder.js): merged triangles per
 * material, UVs in metres, a linear vertex colour and an `aux` attribute
 * (AO, a random per piece, sway). Storybook turns those into its own PBR
 * materials, shadow rig and lantern lights; here bridge.js hands them to the
 * Batcher and diku3d's own baked materials, lights and decor. So of the
 * storybook engine only two things are stood in for:
 *
 *  - `pbr`, `withAux` and `G` (core/pbr.js, core/globals.js upstream): the
 *    kit makes a material itself in two places only, the leaded glass and a
 *    lantern's flame. The glass is never made (`materials.window` is set
 *    before anything is drawn, so `ensureMaterials` returns at once: the
 *    glass is sbglass.js's), and a flame becomes a plain emissive mesh that
 *    the bridge turns into one of diku3d's lights.
 *  - `SbWorld`: storybook's World (world/world.js) without a scene, a shadow
 *    rig or a frame loop. What it records -- colliders, lamps, window glows,
 *    chimney smoke -- the caller reads back and places in diku3d's terms.
 *
 * Everything else in src/sb is storybook's own code with its imports
 * re-pointed (and the few edits README'd in src/sb/README.md).
 */

import * as THREE from 'three';
import { Geo } from './builder.js';
import { RNG } from './rng.js';

/** Stand-in for storybook's pbr(): only the flame of a lantern asks for one here. */
export function pbr(o = {}) {
  const m = new THREE.MeshBasicMaterial({ color: o.emissive ? 0xffc27a : (o.color ?? 0xffffff) });
  m.userData.uniforms = o.uniforms || {};
  return m;
}

export const withAux = (g) => g;
export const shadowDepthMaterial = () => null;

/** The shared uniforms the kit reads (only the rain-stain material, which is never made here). */
export const G = { uNoise: { value: null }, uTime: { value: 0 } };

/** Stubs for storybook's cityplan.js (only used by storybook's whole-city builders, never by diku3d). */
export const LEVEL = {};
export const E = [1, 0];
export const c2w = (a, b) => [a, b];
export const w2c = (x, z) => [x, z];
export const facing = (a, b) => Math.atan2(a, b);
export const polyDist = () => 0;

export class SbWorld {
  /**
   * @param {object} o
   * @param {string|number} [o.seed]
   * @param {(x:number, z:number)=>number} [o.heightAt] the ground under a point
   * @param {boolean} [o.city] windows keep the city's evening (arch.js cityHour)
   */
  constructor({ seed = 'diku3d', heightAt = () => 0, city = true } = {}) {
    this.geo = new Geo();
    this.rng = new RNG(seed);
    // Present before anything is drawn, so arch.js ensureMaterials makes no
    // material of its own: the glass is src/sbglass.js's.
    this.materials = { window: true, stain: true, festoon: true };
    this.cityGlass = city;
    this.sets = {};
    this.colliders = [];
    this.lamps = [];
    this.emitters = [];
    this.glows = [];
    this.sounds = [];
    this.flames = [];
    this.anchors = {};
    this.heightAt = heightAt;
    this.engine = { qualityName: 'high', light: { cur: { exposure: 1, night: 0 } } };
  }

  add(obj) { this.flames.push(obj); return obj; }
  onUpdate() {}
  anchor(name, pos, extra = {}) { this.anchors[name] = { pos, ...extra }; }
  sound(o) { this.sounds.push(o); }
  floor() {}
  floorAt(x, z) { return this.heightAt(x, z); }

  collideBox(x, z, halfW, halfD, rot = 0, height = 20) {
    this.colliders.push({ type: 'box', x, z, hw: halfW, hd: halfD, rot, h: height });
  }
  collideCircle(x, z, r, height = 20) {
    this.colliders.push({ type: 'circle', x, z, r, h: height });
  }
  collideWall(x0, z0, x1, z1, thickness = 0.4, height = 20) {
    const dx = x1 - x0, dz = z1 - z0;
    this.collideBox((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(dx, dz) / 2, thickness / 2, -Math.atan2(dz, dx), height);
  }

  lamp(o) {
    const lamp = {
      id: o.id, pos: o.pos, radius: o.radius ?? 11, color: o.color || null,
      story: !!o.story, flame: o.flame || null, reach: o.reach || null, lit: !!o.lit, level: o.lit ? 1 : 0,
    };
    this.lamps.push(lamp);
    return lamp;
  }

  glow(o) { this.glows.push(o); }

  /** storybook World.site: draw at (x, z) on the ground (or at `y`), turned by `rot` about y. */
  site(x, z, rot, fn, y = this.heightAt(x, z)) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const toWorld = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    this.geo.pushTRS([x, y, z], [0, rot, 0]);
    try { return fn({ y, rot, toWorld }); } finally { this.geo.pop(); }
  }

  /** Forget what was recorded since the last flush; the geometry is the bridge's to empty. */
  clearRecords() {
    this.colliders.length = 0;
    this.lamps.length = 0;
    this.emitters.length = 0;
    this.glows.length = 0;
    this.flames.length = 0;
  }
}
