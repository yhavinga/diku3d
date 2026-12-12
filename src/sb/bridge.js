/**
 * Hands what the storybook kit drew (an SbWorld's Geo) to diku3d's Batcher.
 *
 * Storybook names its surfaces after its own baked texture sets; each is
 * drawn here with the diku3d recipe nearest to it (`SURFACE`), so a
 * storybook house wears the same plaster, oak, tile and stone as the rest of
 * the town and takes its wetness, frost, AO and lighting hooks with them.
 * What a storybook material got from its shader is put into the vertex
 * colour instead:
 *
 *  - aux.x, the baked occlusion, multiplies the colour;
 *  - aux.y, a random per piece, shades each timber, stone or board a little
 *    lighter or darker (storybook's uAge.z): `piece`;
 *  - `gain` evens out the difference between storybook's albedo and the
 *    recipe's -- storybook paints its timber pale because its oak texture is
 *    dark, diku3d's `wood` is already a mid brown.
 *
 * UVs come in metres and are scaled by the recipe's own tile. Window glass
 * keeps its metres, its (w, h, kind) colour and its hour (aux.zw as `aSb`)
 * for sbglass.js. Cut-out foliage, rain stains and flames are not drawn
 * (`null`); the callers place diku3d's own lights and smoke for them.
 */

import * as THREE from 'three';
import { Geo } from './builder.js';
import { sbGlass, sbFestoon, sbDayPane } from '../sbglass.js';

const I = new THREE.Matrix4();

/** storybook material -> { name: diku3d recipe, gain: colour factor, piece: tone from piece to piece }. */
export const SURFACE = {
  stucco: { name: 'plaster', gain: 1.0, piece: 0 },
  plaster: { name: 'plaster', gain: 1.0, piece: 0 },
  fieldstone: { name: 'rubblewall', gain: 0.95, piece: 0.08 },
  rubble: { name: 'rubblewall', gain: 0.9, piece: 0.08 },
  pebble: { name: 'stonewall', gain: 0.95, piece: 0.08 },
  freestone: { name: 'dressing', gain: 1.0, piece: 0.08 },
  oldstone: { name: 'sboldstone', gain: 1.08, piece: 0.05 },
  ashlar: { name: 'dressing', gain: 1.0, piece: 0.06 },
  brick: { name: 'firebrick', gain: 1.0, piece: 0.06 },
  cobble: { name: 'sbcobble', gain: 1.0, piece: 0 },
  flagstone: { name: 'sbflagstone', gain: 1.0, piece: 0.06 },
  claytile: { name: 'rooftile', gain: 1.0, piece: 0.05 },
  shakes: { name: 'sbshakes', gain: 1.0, piece: 0.08 },
  slate: { name: 'sbslate', gain: 1.0, piece: 0.06 },
  timber: { name: 'wood', gain: 0.78, piece: 0.22 },
  planks: { name: 'planks', gain: 0.9, piece: 0.14 },
  boards: { name: 'boards', gain: 0.95, piece: 0.12 },
  thatch: { name: 'thatch', gain: 1.0, piece: 0.06 },
  iron: { name: 'iron', gain: 1.0, piece: 0 },
  copper: { name: 'sbcopper', gain: 1.05, piece: 0.05 },
  paint: { name: 'paint', gain: 1.0, piece: 0.04 },
  soil: { name: 'dirt', gain: 0.8, piece: 0 },
  cloth: { name: 'cloth', gain: 1.0, piece: 0.05 },
  water_still: { name: 'water', gain: 0.9, piece: 0 },
  bark: { name: 'bark', gain: 1.0, piece: 0.06 },
  sbleaf: { name: 'paint', gain: 1.0, piece: 0.25 },
  sbbloom: { name: 'paint', gain: 1.0, piece: 0.15 },
  window: 'glass',
  festoon: 'festoon',
  daypane: 'daypane',
  // Drawn by diku3d's own systems, or not at all.
  stain: null, plants: null, ivy: null, rose: null, hedge: null, leaves_linden: null, leaves_oak: null,
  crown_linden: null, crown_oak: null, lawn: null,
};

/** Where a storybook recipe has no diku3d counterpart yet, the one it falls back to. */
const STANDIN = {
  sbshakes: { name: 'rooftile', tint: [0.62, 0.52, 0.44] },
  sbslate: { name: 'rooftile', tint: [0.42, 0.46, 0.52] },
  sboldstone: { name: 'dressing', tint: [1.05, 1.03, 0.98] },
  sbcopper: { name: 'bronze', tint: [0.95, 1.15, 1.05] },
  sbcobble: { name: 'cobble', tint: [1.0, 0.98, 0.95] },
  sbflagstone: { name: 'flagstone', tint: [1.05, 1.02, 0.96] },
};

const warned = new Set();

/**
 * Empty `world.geo` into `batcher` under `chunk`, and give the world a fresh
 * Geo. Returns the triangles handed over.
 * @param {import('./shim.js').SbWorld} world
 * @param {object} batcher diku3d's Batcher (build.js)
 * @param {string} chunk
 * @param {{ indoor?: boolean }} [o]
 */
export function flushToBatcher(world, batcher, chunk, o = {}) {
  let triangles = 0;
  if (!batcher.materials.sbglass) batcher.materials.sbglass = sbGlass;
  if (!batcher.materials.sbfestoon) batcher.materials.sbfestoon = sbFestoon;
  if (!batcher.materials.sbdaypane) batcher.materials.sbdaypane = sbDayPane;
  for (const { mat, geometry } of world.geo.build()) {
    const map = SURFACE[mat];
    if (map === undefined) {
      if (!warned.has(mat)) { warned.add(mat); console.warn(`sb: no diku3d surface for storybook material "${mat}"; left out`); }
      continue;
    }
    if (map === null) continue;
    const geo = map === 'glass' ? glassGeometry(geometry, 'sbglass')
      : map === 'festoon' ? glassGeometry(geometry, 'sbfestoon')
        : map === 'daypane' ? glassGeometry(geometry, 'sbdaypane')
          : surfaceGeometry(geometry, map, batcher.materials, mat === 'cloth');
    if (!geo) continue;
    triangles += geo.attributes.position.count / 3;
    batcher.add(geo.geometry ?? geo, geo.materialName ?? 'sbglass', I, { chunk, normals: true, keepUv: true, keepColor: true, indoor: o.indoor ?? false });
  }
  // Lantern flames registered via world.add() (arch.lantern, oldwork.streetLamp,
  // gatehouse & hall lantern crowns): fold them into the shared sbfestoon batch
  // so every lantern glows amber at dusk/night with zero extra draw calls.
  for (const flame of world.flames) {
    if (!flame?.geometry) continue;
    flame.updateMatrix();
    const src = flame.geometry.index ? flame.geometry.toNonIndexed() : flame.geometry.clone();
    src.applyMatrix4(flame.matrix);
    if (!src.attributes.normal) src.computeVertexNormals();
    const n = src.attributes.position.count;
    const col = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const aSb = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      col[i * 3] = 1.0; col[i * 3 + 1] = 0.65; col[i * 3 + 2] = 0.18;
      aSb[i * 2] = 0; aSb[i * 2 + 1] = 0.08;
    }
    src.setAttribute('color', new THREE.BufferAttribute(col, 3));
    src.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    src.setAttribute('aSb', new THREE.BufferAttribute(aSb, 2));
    triangles += n / 3;
    batcher.add(src, 'sbfestoon', I, { chunk, normals: true, keepUv: true, keepColor: true, indoor: o.indoor ?? false });
    src.dispose();
    flame.geometry.dispose();
    flame.material?.dispose?.();
  }
  world.geo = new Geo();
  return triangles;
}

/** Expand an indexed, interleaved storybook geometry into plain arrays, with `each(i, out)` per vertex. */
function expand(geometry, extra = null) {
  const index = geometry.index.array;
  const n = index.length;
  const P = geometry.attributes.position, N = geometry.attributes.normal, U = geometry.attributes.uv;
  const C = geometry.attributes.color, A = geometry.attributes.aux;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const aux = extra ? new Float32Array(n * 2) : null;
  for (let k = 0; k < n; k++) {
    const i = index[k];
    pos[k * 3] = P.getX(i); pos[k * 3 + 1] = P.getY(i); pos[k * 3 + 2] = P.getZ(i);
    nor[k * 3] = N.getX(i); nor[k * 3 + 1] = N.getY(i); nor[k * 3 + 2] = N.getZ(i);
    uv[k * 2] = U.getX(i); uv[k * 2 + 1] = U.getY(i);
    col[k * 3] = C.getX(i); col[k * 3 + 1] = C.getY(i); col[k * 3 + 2] = C.getZ(i);
    if (aux) { aux[k * 2] = A.getZ(i); aux[k * 2 + 1] = A.getW(i); }
  }
  return { pos, nor, uv, col, aux, n, A, index };
}

function surfaceGeometry(geometry, map, materials, twoSided = false) {
  let name = map.name, tint = null;
  if (!materials[name]) {
    const s = STANDIN[name];
    if (!s || !materials[s.name]) {
      if (!warned.has(name)) { warned.add(name); console.warn(`sb: diku3d has no material "${name}"`); }
      return null;
    }
    name = s.name; tint = s.tint;
  }
  const scale = materials[name].userData.uvScale ?? 1;
  const { pos, nor, uv, col, n, A, index } = expand(geometry);
  for (let k = 0; k < n; k++) {
    const i = index[k];
    const ao = A.getX(i);
    const piece = 1 + (A.getY(i) - 0.5) * map.piece * 1.5;
    const g = map.gain * ao * piece;
    col[k * 3] *= g * (tint ? tint[0] : 1); col[k * 3 + 1] *= g * (tint ? tint[1] : 1); col[k * 3 + 2] *= g * (tint ? tint[2] : 1);
    uv[k * 2] *= scale; uv[k * 2 + 1] *= scale;
  }
  // Cloth -- an awning, a stall's skirt -- is seen from both sides; storybook
  // draws it double-sided, here it is drawn twice, the second time turned.
  if (twoSided) return plain(...backed(pos, nor, uv, col, n), name);
  return plain(pos, nor, uv, col, name);
}

function plain(pos, nor, uv, col, name) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return { geometry: geo, materialName: name, attributes: geo.attributes };
}

/** The triangles again, wound the other way and facing the other way. */
function backed(pos, nor, uv, col, n) {
  const P = new Float32Array(n * 6), N = new Float32Array(n * 6), U = new Float32Array(n * 4), C = new Float32Array(n * 6);
  P.set(pos); N.set(nor); U.set(uv); C.set(col);
  for (let t = 0; t < n / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const src = t * 3 + (2 - k), dst = n + t * 3 + k;
      for (let c = 0; c < 3; c++) { P[dst * 3 + c] = pos[src * 3 + c]; N[dst * 3 + c] = -nor[src * 3 + c]; C[dst * 3 + c] = col[src * 3 + c] * 0.85; }
      U[dst * 2] = uv[src * 2]; U[dst * 2 + 1] = uv[src * 2 + 1];
    }
  }
  return [P, N, U, C];
}

function glassGeometry(geometry, materialName) {
  const { pos, nor, uv, col, aux } = expand(geometry, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSb', new THREE.BufferAttribute(aux, 2));
  return { geometry: geo, materialName, attributes: geo.attributes };
}
