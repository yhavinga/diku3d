import * as THREE from 'three';
import { noise3 } from './rng.js';

// The geometry builder. Every static thing in the town is drawn through it
// into a handful of large merged meshes, one per (chunk, material).
//
// Conventions
//   - Points are plain [x, y, z] arrays, in metres, in the current transform.
//   - Faces are counter-clockwise seen from outside.
//   - UVs are in metres; the material decides how many metres a texture spans.
//   - Colours are sRGB hex numbers or linear [r, g, b] arrays.
//   - Each primitive gets its own random "piece" value (aux.y) unless it is drawn
//     inside samePiece(); materials use it to vary tone from piece to piece.
//   - Every vertex is nudged by a slow noise field ("wobble"), so old walls and
//     beams are never ruler-straight. The field is a function of world position,
//     which keeps touching pieces touching.
//
// No DOM or WebGL is used here, so the same code runs in Node for the AO bake.

const FLOATS_PER_VERTEX = 15; // position 3, normal 3, uv 2, color 3, aux 4

class Bucket {
  constructor() {
    // Small to start with: a chunked town has thousands of buckets, most of them holding little.
    this.data = new Float32Array(FLOATS_PER_VERTEX * 128);
    this.count = 0;
    this.index = new Uint32Array(512);
    this.indexCount = 0;
  }

  vertex(px, py, pz, nx, ny, nz, u, v, r, g, b, a0, a1, a2, a3) {
    if ((this.count + 1) * FLOATS_PER_VERTEX > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    const d = this.data;
    let o = this.count * FLOATS_PER_VERTEX;
    d[o++] = px; d[o++] = py; d[o++] = pz;
    d[o++] = nx; d[o++] = ny; d[o++] = nz;
    d[o++] = u; d[o++] = v;
    d[o++] = r; d[o++] = g; d[o++] = b;
    d[o++] = a0; d[o++] = a1; d[o++] = a2; d[o] = a3;
    return this.count++;
  }

  tri(a, b, c) {
    if (this.indexCount + 3 > this.index.length) {
      const next = new Uint32Array(this.index.length * 2);
      next.set(this.index);
      this.index = next;
    }
    this.index[this.indexCount++] = a;
    this.index[this.indexCount++] = b;
    this.index[this.indexCount++] = c;
  }
}

const _color = new THREE.Color();

/** sRGB hex or linear [r,g,b] to linear [r,g,b]. */
export function toLinear(c) {
  if (Array.isArray(c)) return c;
  _color.set(c);
  return [_color.r, _color.g, _color.b];
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const V = { sub, add, mul, dot, cross, len, norm, mix: mix3 };

const GOLDEN = 0.6180339887498949;

/**
 * Converts a sprite entry of an atlas meta.json (rect in pixels from the top-left) to the
 * [u0, v0, u1, v1] rectangle Geo.card() expects. `inset` shrinks it by that many pixels so
 * mipmaps do not bleed in the neighbouring sprite.
 */
export function spriteUV(sprite, atlasW, atlasH, inset = 2) {
  const [x, y, w, h] = sprite.rect;
  return [(x + inset) / atlasW, 1 - (y + h - inset) / atlasH, (x + w - inset) / atlasW, 1 - (y + inset) / atlasH];
}

export class Geo {
  constructor() {
    this.buckets = new Map();
    this.chunk = 'main';
    // With a cell size (metres), every piece drawn into the default chunk is filed under the
    // square cell it stands in, so each cell becomes its own mesh and the renderer can leave
    // out the cells behind the camera. A piece much larger than a cell defeats that; draw
    // ground and paths in parts.
    this.cellSize = 0;
    this.matrix = new THREE.Matrix4();
    this.stack = [];
    this.state = { mat: 'stucco', color: [1, 1, 1], wobble: 0.012, ao: 1, e: [0, 0] };
    this._pieceCounter = 0;
    this._pieceLock = null;
    this._wobbleFreq = 0.55;
    // While set, timbers, bars and chamfered boxes are drawn in their plainest form: four sides, one
    // length, no eased edges. For what is only seen from across a street or farther:
    // a house front drawn this way has a third of the triangles and the same outline.
    this.lean = false;
    // Triangles below which a cell's mesh of one material is not worth a draw call of its own: such
    // meshes are joined, one per material, into a mesh that is always drawn. 0: every cell keeps its own.
    this.mergeBelow = 0;
  }

  // ---------------------------------------------------------------- state

  /** Sets drawing state: { mat, color, wobble, ao, e }. Returns the previous values for restoring. */
  set(s) {
    const prev = {};
    for (const k in s) {
      prev[k] = this.state[k];
      this.state[k] = k === 'color' ? toLinear(s[k]) : s[k];
    }
    return prev;
  }

  /** Runs fn with temporary state, then restores. */
  with(s, fn) {
    const prev = this.set(s);
    try { return fn(); } finally { Object.assign(this.state, prev); }
  }

  /** Everything drawn inside fn counts as one piece and shares one random value. */
  samePiece(fn) {
    if (this._pieceLock !== null) return fn();
    this._pieceLock = this._nextPiece();
    try { return fn(); } finally { this._pieceLock = null; }
  }

  _nextPiece() {
    this._pieceCounter++;
    // Low-discrepancy sequence: neighbours in creation order get clearly different values.
    return (this._pieceCounter * GOLDEN) % 1;
  }

  _piece() { return this._pieceLock !== null ? this._pieceLock : this._nextPiece(); }

  push(m) {
    this.stack.push(this.matrix.clone());
    if (m) this.matrix.multiply(m);
    return this;
  }

  pop() { this.matrix.copy(this.stack.pop()); return this; }

  /** push() with a translation / rotation (radians, applied Y then X then Z) / scale. */
  pushTRS(t = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(t[0], t[1], t[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')),
      Array.isArray(s) ? new THREE.Vector3(s[0], s[1], s[2]) : new THREE.Vector3(s, s, s),
    );
    return this.push(m);
  }

  /** Runs fn inside a pushed transform. */
  at(t, r, s, fn) {
    if (typeof r === 'function') { fn = r; r = undefined; s = undefined; }
    else if (typeof s === 'function') { fn = s; s = undefined; }
    this.pushTRS(t, r, s);
    try { return fn(); } finally { this.pop(); }
  }

  /** Transforms a local point by the current matrix (no wobble). */
  toWorld(p) {
    const e = this.matrix.elements;
    return [
      e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12],
      e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13],
      e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14],
    ];
  }

  /** @param {string} mat @param {Float32Array} W world positions of the piece being drawn */
  _bucket(mat, W) {
    let chunk = this.chunk;
    if (this.cellSize > 0 && chunk === 'main') {
      let cx = 0, cz = 0;
      const n = W.length / 3;
      for (let i = 0; i < n; i++) { cx += W[i * 3]; cz += W[i * 3 + 2]; }
      chunk = `${Math.floor(cx / n / this.cellSize)},${Math.floor(cz / n / this.cellSize)}`;
    }
    const key = chunk + '|' + mat;
    let b = this.buckets.get(key);
    if (!b) { b = new Bucket(); this.buckets.set(key, b); }
    return b;
  }

  // ---------------------------------------------------------------- core

  /**
   * Adds an arbitrary mesh.
   *
   * @param {number[][]} P vertex positions
   * @param {number[][]} faces each face lists 3 or 4 vertex indices, counter-clockwise
   * @param {object} [o]
   * @param {number[][][]|function|null} [o.uv] per face, per corner [u, v]; or (p, n, vertexIndex) => [u, v]
   *        evaluated in local space; default is a box projection in local metres
   * @param {boolean|number} [o.smooth] false: faceted; true: fully smooth; number: crease angle in degrees
   * @param {number|function} [o.ao] constant, or (worldPoint, worldNormal) => 0..1
   * @param {number[]|function} [o.e] the two free aux values, constant or (localPoint, vertexIndex) => [z, w]
   * @param {number[][]|function} [o.colors] per vertex linear rgb, or (localPoint, vertexIndex) => rgb | hex
   * @param {string} [o.mat] @param {number|number[]} [o.color] @param {number} [o.wobble] @param {number} [o.piece]
   * @param {boolean} [o.flip] reverse winding
   * @param {number[]|function} [o.normal] overrides the computed normals: a vector in the current
   *        transform's space, or (worldPoint, vertexIndex) => vector. Used for foliage cards, which are shaded as part of a
   *        rounded mass, not as flat quads.
   */
  mesh(P, faces, o = {}) {
    const st = this.state;
    const base = o.color !== undefined ? toLinear(o.color) : st.color;
    const wob = o.wobble !== undefined ? o.wobble : st.wobble;
    const piece = o.piece !== undefined ? o.piece : this._piece();
    const aoOpt = o.ao !== undefined ? o.ao : st.ao;
    const eOpt = o.e !== undefined ? o.e : st.e;
    const e = this.matrix.elements;
    const n = P.length;
    const f = this._wobbleFreq;

    // World positions, wobbled.
    const W = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = P[i];
      let x = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12];
      let y = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13];
      let z = e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14];
      if (wob > 0) {
        const dx = noise3(x * f, y * f, z * f, 1) - 0.5;
        const dy = noise3(x * f, y * f, z * f, 2) - 0.5;
        const dz = noise3(x * f, y * f, z * f, 3) - 0.5;
        x += dx * 2 * wob; y += dy * 2 * wob * 0.6; z += dz * 2 * wob;
      }
      W[i * 3] = x; W[i * 3 + 1] = y; W[i * 3 + 2] = z;
    }
    const bucket = this._bucket(o.mat || st.mat, W);

    // Face normals (area weighted) in world space, and local-space normals for box UVs.
    const nf = faces.length;
    const FN = new Float32Array(nf * 3);
    const flip = !!o.flip;
    for (let fi = 0; fi < nf; fi++) {
      const face = faces[fi];
      let nx = 0, ny = 0, nz = 0;
      // Newell's method handles quads that are not perfectly planar.
      for (let k = 0; k < face.length; k++) {
        const a = face[k] * 3, b = face[(k + 1) % face.length] * 3;
        nx += (W[a + 1] - W[b + 1]) * (W[a + 2] + W[b + 2]);
        ny += (W[a + 2] - W[b + 2]) * (W[a] + W[b]);
        nz += (W[a] - W[b]) * (W[a + 1] + W[b + 1]);
      }
      if (flip) { nx = -nx; ny = -ny; nz = -nz; }
      FN[fi * 3] = nx; FN[fi * 3 + 1] = ny; FN[fi * 3 + 2] = nz;
    }

    const smooth = o.smooth === true ? 180 : (o.smooth || 0);
    const cosT = Math.cos((smooth * Math.PI) / 180);
    let adj = null;
    if (smooth > 0) {
      adj = new Array(n);
      for (let fi = 0; fi < nf; fi++) {
        for (const vi of faces[fi]) (adj[vi] || (adj[vi] = [])).push(fi);
      }
    }

    // Inverse rotation for local-space normals (box projection picks its axis in local space).
    const uvOpt = o.uv;
    const boxUV = uvOpt === undefined || uvOpt === null;
    const inv3 = boxUV ? new THREE.Matrix3().setFromMatrix4(this.matrix).invert().elements : null;

    const cache = new Array(n); // per vertex: [nx, ny, nz, u, v, index, ...]
    const out = [0, 0, 0, 0];
    for (let fi = 0; fi < nf; fi++) {
      const face = faces[fi];
      let fx = FN[fi * 3], fy = FN[fi * 3 + 1], fz = FN[fi * 3 + 2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      const ux = fx / fl, uy = fy / fl, uz = fz / fl;

      let axis = 0;
      if (boxUV) {
        const lx = Math.abs(inv3[0] * ux + inv3[3] * uy + inv3[6] * uz);
        const ly = Math.abs(inv3[1] * ux + inv3[4] * uy + inv3[7] * uz);
        const lz = Math.abs(inv3[2] * ux + inv3[5] * uy + inv3[8] * uz);
        axis = lx >= ly && lx >= lz ? 0 : ly >= lz ? 1 : 2;
      }

      for (let k = 0; k < face.length; k++) {
        const vi = face[k];
        let nx = ux, ny = uy, nz = uz;
        if (smooth > 0) {
          nx = 0; ny = 0; nz = 0;
          for (const fj of adj[vi]) {
            const gx = FN[fj * 3], gy = FN[fj * 3 + 1], gz = FN[fj * 3 + 2];
            const gl = Math.hypot(gx, gy, gz) || 1;
            if ((gx * ux + gy * uy + gz * uz) / gl >= cosT - 1e-6) { nx += gx; ny += gy; nz += gz; }
          }
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l; ny /= l; nz /= l;
        }
        if (o.normal) {
          const cn = typeof o.normal === 'function' ? o.normal([W[vi * 3], W[vi * 3 + 1], W[vi * 3 + 2]], vi) : o.normal;
          // Given in the current transform's space, like the positions.
          const rx = e[0] * cn[0] + e[4] * cn[1] + e[8] * cn[2];
          const ry = e[1] * cn[0] + e[5] * cn[1] + e[9] * cn[2];
          const rz = e[2] * cn[0] + e[6] * cn[1] + e[10] * cn[2];
          const l = Math.hypot(rx, ry, rz) || 1;
          nx = rx / l; ny = ry / l; nz = rz / l;
        }

        let u, v;
        const p = P[vi];
        if (boxUV) {
          if (axis === 0) { u = p[2]; v = p[1]; } else if (axis === 1) { u = p[0]; v = p[2]; } else { u = p[0]; v = p[1]; }
        } else if (typeof uvOpt === 'function') {
          const r = uvOpt(p, [nx, ny, nz], vi);
          u = r[0]; v = r[1];
        } else {
          u = uvOpt[fi][k][0]; v = uvOpt[fi][k][1];
        }

        let c = cache[vi];
        let found = -1;
        if (c) {
          for (let j = 0; j < c.length; j += 6) {
            if (c[j] * nx + c[j + 1] * ny + c[j + 2] * nz > 0.9995 && Math.abs(c[j + 3] - u) < 1e-5 && Math.abs(c[j + 4] - v) < 1e-5) {
              found = c[j + 5];
              break;
            }
          }
        } else c = cache[vi] = [];
        if (found < 0) {
          const wx = W[vi * 3], wy = W[vi * 3 + 1], wz = W[vi * 3 + 2];
          let col = base;
          if (o.colors) {
            const cc = typeof o.colors === 'function' ? o.colors(p, vi) : o.colors[vi];
            col = toLinear(cc);
          }
          const ao = typeof aoOpt === 'function' ? aoOpt([wx, wy, wz], [nx, ny, nz]) : aoOpt;
          const ee = typeof eOpt === 'function' ? eOpt(p, vi) : eOpt;
          found = bucket.vertex(wx, wy, wz, nx, ny, nz, u, v, col[0], col[1], col[2], ao, piece, ee[0], ee[1]);
          c.push(nx, ny, nz, u, v, found);
        }
        out[k] = found;
      }
      if (flip) {
        bucket.tri(out[0], out[2], out[1]);
        if (face.length === 4) bucket.tri(out[0], out[3], out[2]);
      } else {
        bucket.tri(out[0], out[1], out[2]);
        if (face.length === 4) bucket.tri(out[0], out[2], out[3]);
      }
    }
    return this;
  }

  // ---------------------------------------------------------------- primitives

  /** A flat quad; corners counter-clockwise. o.uv: four [u, v] pairs. */
  quad(a, b, c, d, o = {}) {
    return this.mesh([a, b, c, d], [[0, 1, 2, 3]], o.uv ? { ...o, uv: [o.uv] } : o);
  }

  tri(a, b, c, o = {}) {
    return this.mesh([a, b, c], [[0, 1, 2]], o.uv ? { ...o, uv: [o.uv] } : o);
  }

  /**
   * A box centred on (cx, cy, cz). o.chamfer rounds its edges; o.skip lists
   * faces to leave out: '+x', '-x', '+y', '-y', '+z', '-z'.
   */
  box(cx, cy, cz, sx, sy, sz, o = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const ch = this.lean ? 0 : o.chamfer || 0;
    if (ch > 0) {
      // A box swept from its bottom to its top with an eight-sided section.
      const c = Math.min(ch, hx * 0.49, hz * 0.49);
      const sec = [
        [-hx + c, -hz], [hx - c, -hz], [hx, -hz + c], [hx, hz - c],
        [hx - c, hz], [-hx + c, hz], [-hx, hz - c], [-hx, -hz + c],
      ];
      return this.sweep(sec, [[cx, cy - hy, cz], [cx, cy + hy, cz]], { ...o, up: [0, 0, 1], smooth: o.smooth ?? 50, caps: true });
    }
    const P = [
      [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
    ];
    const all = { '-z': [1, 0, 3, 2], '+z': [4, 5, 6, 7], '-x': [0, 4, 7, 3], '+x': [5, 1, 2, 6], '+y': [3, 7, 6, 2], '-y': [0, 1, 5, 4] };
    const skip = o.skip || [];
    const faces = Object.keys(all).filter((k) => !skip.includes(k)).map((k) => all[k]);
    return this.mesh(P, faces, o);
  }

  /**
   * Sweeps a closed 2D section along a path.
   *
   * @param {number[][]} section [[x, y], ...] counter-clockwise in its own (x, y), x to the side and y along `up`
   * @param {number[][]} path [[x, y, z], ...]
   * @param {object} [o] mesh options plus:
   *   up        reference up vector for the section's y axis (default world up)
   *   caps      true | 'start' | 'end' | false
   *   scale     (t, i) => number | [sx, sy]  section scale along the path, t in 0..1
   *   twist     (t) => radians
   *   closed    the path is a loop
   *   uOff      offset of u (metres along the path)
   */
  sweep(section, path, o = {}) {
    const ns = section.length, np = path.length;
    const upRef = o.up || [0, 1, 0];
    const closed = !!o.closed;
    const P = [];
    const uvs = [];
    // Perimeter positions for v.
    const per = [0];
    for (let i = 0; i < ns; i++) {
      const a = section[i], b = section[(i + 1) % ns];
      per.push(per[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    let dist = o.uOff || 0;
    let prevSide = null;
    for (let i = 0; i < np; i++) {
      const p = path[i];
      const a = path[closed ? (i - 1 + np) % np : Math.max(i - 1, 0)];
      const b = path[closed ? (i + 1) % np : Math.min(i + 1, np - 1)];
      const t = norm(sub(b, a));
      let side = cross(upRef, t);
      if (len(side) < 1e-4) side = prevSide || cross([0, 0, 1], t);
      if (len(side) < 1e-4) side = [1, 0, 0];
      side = norm(side);
      const up = cross(t, side);
      prevSide = side;
      if (i > 0) dist += len(sub(p, path[i - 1]));
      const tt = np > 1 ? i / (np - 1) : 0;
      let s = o.scale ? o.scale(tt, i) : 1;
      if (!Array.isArray(s)) s = [s, s];
      const tw = o.twist ? o.twist(tt) : 0;
      const cs = Math.cos(tw), sn = Math.sin(tw);
      for (let j = 0; j <= ns; j++) {
        const q = section[j % ns];
        const x = (q[0] * cs - q[1] * sn) * s[0], y = (q[0] * sn + q[1] * cs) * s[1];
        P.push([p[0] + side[0] * x + up[0] * y, p[1] + side[1] * x + up[1] * y, p[2] + side[2] * x + up[2] * y]);
        // uvSwap puts the distance along the path on v (bark runs up a trunk, not around it).
        uvs.push(o.uvSwap ? [per[j], dist] : [dist, per[j]]);
      }
    }
    const faces = [];
    const fuv = [];
    const row = ns + 1;
    const rings = closed ? np : np - 1;
    for (let i = 0; i < rings; i++) {
      const i1 = (i + 1) % np;
      for (let j = 0; j < ns; j++) {
        const a = i * row + j, b = i * row + j + 1, c = i1 * row + j + 1, d = i1 * row + j;
        // Outwards for a counter-clockwise section: (side, up, tangent) is a right-handed frame.
        faces.push([a, b, c, d]);
        fuv.push([uvs[a], uvs[b], uvs[c], uvs[d]]);
      }
    }
    // Seam columns are separate vertices with the same position; weld their normals by smoothing on position.
    const weld = (o.smooth ?? 0) !== 0;
    const mo = { ...o, uv: fuv };
    if (weld) {
      // Remap seam duplicates to the first column for adjacency, but keep their own UVs.
      const Pw = P;
      const remap = (idx) => (idx % row === ns ? idx - ns : idx);
      const wf = faces.map((f) => f.map(remap));
      this.mesh(Pw, wf, mo);
    } else {
      this.mesh(P, faces, mo);
    }
    if (o.caps && !closed) {
      const capOpts = { ...o, uv: undefined, smooth: 0 };
      delete capOpts.uv;
      const contour = section.map((q) => new THREE.Vector2(q[0], q[1]));
      const tris = orient(THREE.ShapeUtils.triangulateShape(contour, []), section);
      // A counter-clockwise triangle of the section faces along the path: right for the far end, reversed for the start.
      if (o.caps === true || o.caps === 'start') {
        this.mesh(P.slice(0, ns), tris.map((t) => [t[2], t[1], t[0]]), capOpts);
      }
      if (o.caps === true || o.caps === 'end') {
        const off = (np - 1) * row;
        this.mesh(P.slice(off, off + ns), tris.map((t) => [t[0], t[1], t[2]]), capOpts);
      }
    }
    return this;
  }

  /**
   * A timber: a rectangular (optionally chamfered) section from p0 to p1.
   * w is its width across, h its height along `up`.
   * o: { up, segs, chamfer, taper (end scale), rough (0..1 hand-hewn irregularity), caps }
   */
  beam(p0, p1, w, h, o = {}) {
    const L = len(sub(p1, p0));
    const lean = this.lean;
    const segs = lean ? 1 : o.segs || Math.max(1, Math.round(L / 0.7));
    const path = [];
    for (let i = 0; i <= segs; i++) path.push(mix3(p0, p1, i / segs));
    const hw = w / 2, hh = h / 2;
    const c = lean ? 0 : o.chamfer === undefined ? Math.min(w, h) * 0.14 : o.chamfer;
    const sec = c > 0
      ? [[-hw + c, -hh], [hw - c, -hh], [hw, -hh + c], [hw, hh - c], [hw - c, hh], [-hw + c, hh], [-hw, hh - c], [-hw, -hh + c]]
      : [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const rough = o.rough || 0;
    const taper = o.taper === undefined ? 1 : o.taper;
    const seed = (p0[0] * 13.7 + p0[1] * 7.1 + p0[2] * 3.3 + p1[0] * 5.9) | 0;
    const scale = (t, i) => {
      const s = 1 + (taper - 1) * t;
      if (!rough) return s;
      return [s * (1 + (noise3(i * 0.9, seed, 0.5, 7) - 0.5) * rough), s * (1 + (noise3(i * 0.9, seed, 3.5, 9) - 0.5) * rough)];
    };
    return this.samePiece(() => this.sweep(sec, path, {
      ...o, scale, smooth: c > 0 ? 50 : 0, caps: o.caps === undefined ? true : o.caps,
    }));
  }

  /** A round bar or rope along a path. o: { sides, closed, scale, caps } */
  tube(path, radius, o = {}) {
    const sides = this.lean ? Math.min(4, o.sides || 6) : o.sides || 6;
    const sec = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      sec.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    return this.samePiece(() => this.sweep(sec, path, { smooth: 80, caps: true, ...o }));
  }

  /**
   * Revolves a profile around the y axis.
   *
   * @param {number[][]} profile [[radius, y], ...] from bottom to top
   * @param {object} [o] mesh options plus: segs, at ([x,y,z]), arc ([start, end] radians), crease (degrees),
   *   squash ([sx, sz] makes it oval), capTop, capBottom
   */
  lathe(profile, o = {}) {
    const segs = o.segs || 12;
    const at = o.at || [0, 0, 0];
    const arc = o.arc || [0, Math.PI * 2];
    const full = Math.abs(arc[1] - arc[0] - Math.PI * 2) < 1e-6;
    const sq = o.squash || [1, 1];
    const np = profile.length;
    const P = [];
    const uvs = [];
    const plen = [0];
    let rMax = 0;
    for (let i = 0; i < np; i++) {
      rMax = Math.max(rMax, profile[i][0]);
      if (i > 0) plen.push(plen[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
    }
    for (let j = 0; j <= segs; j++) {
      const a = arc[0] + ((arc[1] - arc[0]) * j) / segs;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let i = 0; i < np; i++) {
        const r = profile[i][0];
        P.push([at[0] + ca * r * sq[0], at[1] + profile[i][1], at[2] - sa * r * sq[1]]);
        uvs.push([(a - arc[0]) * rMax, plen[i]]);
      }
    }
    const faces = [], fuv = [];
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < np - 1; i++) {
        const a = j * np + i, b = (j + 1) * np + i, c = (j + 1) * np + i + 1, d = j * np + i + 1;
        if (profile[i][0] < 1e-6 && profile[i + 1][0] < 1e-6) continue;
        faces.push([a, b, c, d]);
        fuv.push([uvs[a], uvs[b], uvs[c], uvs[d]]);
      }
    }
    const remap = (idx) => (full && idx >= segs * np ? idx - segs * np : idx);
    const crease = o.crease === undefined ? 40 : o.crease;
    return this.samePiece(() => {
      this.mesh(P, faces.map((f) => f.map(remap)), { ...o, uv: fuv, smooth: crease });
      const cap = (i, flip) => {
        const r = profile[i][0];
        if (r < 1e-6) return;
        const ring = [];
        for (let j = 0; j < segs; j++) ring.push(P[j * np + i]);
        const centre = [at[0], at[1] + profile[i][1], at[2]];
        const CP = [centre, ...ring];
        const cf = [];
        for (let j = 0; j < segs; j++) {
          const a = 1 + j, b = 1 + ((j + 1) % segs);
          cf.push(flip ? [0, b, a] : [0, a, b]);
        }
        const co = { ...o };
        delete co.uv;
        this.mesh(CP, cf, { ...co, smooth: 0 });
      };
      if (full && o.capTop) cap(np - 1, false);
      if (full && o.capBottom) cap(0, true);
    });
  }

  /**
   * A parametric surface. fn(u, v) returns a point for u, v in 0..1.
   * o: mesh options plus uvFn(u, v) => [u, v] in metres, closedU, closedV.
   */
  grid(nu, nv, fn, o = {}) {
    const P = [], uvs = [];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        P.push(fn(u, v));
        uvs.push(o.uvFn ? o.uvFn(u, v) : null);
      }
    }
    const faces = [], fuv = [];
    const row = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * row + i, b = a + 1, c = a + row + 1, d = a + row;
        faces.push([a, b, c, d]);
        if (o.uvFn) fuv.push([uvs[a], uvs[b], uvs[c], uvs[d]]);
      }
    }
    let wf = faces;
    if (o.closedU || o.closedV) {
      const remap = (idx) => {
        let i = idx % row, j = (idx - i) / row;
        if (o.closedU && i === nu) i = 0;
        if (o.closedV && j === nv) j = 0;
        return j * row + i;
      };
      wf = faces.map((f) => f.map(remap));
    }
    const mo = { ...o, smooth: o.smooth === undefined ? true : o.smooth };
    if (o.uvFn) mo.uv = fuv;
    return this.samePiece(() => this.mesh(P, wf, mo));
  }

  /**
   * Extrudes a 2D polygon (counter-clockwise, in the local xy plane) from z = 0 to z = depth.
   * o: mesh options plus holes ([[x,y]...][]), back (draw the z = 0 cap), front (draw the far cap; default true),
   *    sides (default true), sideSmooth (crease angle for the side wall).
   */
  extrude(poly, depth, o = {}) {
    const holes = o.holes || [];
    const contour = poly.map((q) => new THREE.Vector2(q[0], q[1]));
    const holeV = holes.map((h) => h.map((q) => new THREE.Vector2(q[0], q[1])));
    const tris = orient(THREE.ShapeUtils.triangulateShape(contour, holeV), [...poly, ...holes.flat()]);
    const all = [...poly];
    for (const h of holes) all.push(...h);
    const co = { ...o };
    delete co.holes; delete co.uv;
    return this.samePiece(() => {
      if (o.front !== false) {
        this.mesh(all.map((q) => [q[0], q[1], depth]), tris.map((t) => [t[0], t[1], t[2]]), { ...co, smooth: 0 });
      }
      if (o.back) {
        this.mesh(all.map((q) => [q[0], q[1], 0]), tris.map((t) => [t[2], t[1], t[0]]), { ...co, smooth: 0 });
      }
      if (o.sides !== false && depth !== 0) {
        const wall = (loop, reverse) => {
          const n = loop.length;
          const P = [], faces = [], fuv = [];
          let d = 0;
          for (let i = 0; i <= n; i++) {
            const q = loop[i % n];
            if (i > 0) { const pq = loop[i - 1]; d += Math.hypot(q[0] - pq[0], q[1] - pq[1]); }
            P.push([q[0], q[1], 0], [q[0], q[1], depth]);
            fuv.push(d);
          }
          const uvs = [];
          for (let i = 0; i < n; i++) {
            const a = i * 2, b = i * 2 + 1, c = i * 2 + 3, e2 = i * 2 + 2;
            faces.push(reverse ? [a, b, c, e2] : [a, e2, c, b]);
            const ua = [fuv[i], 0], ub = [fuv[i], depth], uc = [fuv[i + 1], depth], ue = [fuv[i + 1], 0];
            uvs.push(reverse ? [ua, ub, uc, ue] : [ua, ue, uc, ub]);
          }
          const remap = (idx) => (idx >= n * 2 ? idx - n * 2 : idx);
          this.mesh(P, faces.map((f) => f.map(remap)), { ...co, uv: uvs, smooth: o.sideSmooth || 0 });
        };
        wall(poly, false);
        for (const h of holes) wall(h, false);
      }
    });
  }

  /**
   * A lumpy ball: an icosphere pushed around by noise. Good for foliage masses, stones, sacks, bread.
   * o: mesh options plus detail (0..3), scale ([sx, sy, sz]), lump (0..1), lumpFreq, seed, flatBottom (y below which it is cut flat)
   */
  blob(center, radius, o = {}) {
    const ico = icosphere(o.detail === undefined ? 2 : o.detail);
    const sc = o.scale || [1, 1, 1];
    const lump = o.lump === undefined ? 0.18 : o.lump;
    const lf = o.lumpFreq || 1.6;
    const seed = o.seed || 0;
    const P = ico.positions.map((p) => {
      const k = 1 + (noise3(p[0] * lf + seed, p[1] * lf + seed * 1.7, p[2] * lf - seed, 5) - 0.5) * 2 * lump;
      let y = p[1] * radius * k * sc[1];
      if (o.flatBottom !== undefined && y < o.flatBottom) y = o.flatBottom;
      return [center[0] + p[0] * radius * k * sc[0], center[1] + y, center[2] + p[2] * radius * k * sc[2]];
    });
    return this.samePiece(() => this.mesh(P, ico.faces, { smooth: true, ...o }));
  }

  /** A cylinder or cone frustum standing on y = y0. */
  cylinder(x, y0, z, r0, r1, h, o = {}) {
    return this.lathe([[r0, 0], [r1, h]], { at: [x, y0, z], capTop: r1 > 0, capBottom: o.capBottom, segs: o.segs || 10, ...o });
  }

  /**
   * A textured quad showing one sprite of an atlas: a leaf cluster, a plant, a patch of ivy.
   *
   * @param {number[]} center @param {number[]} right unit vector @param {number[]} up unit vector
   * @param {number} w @param {number} h size in metres
   * @param {number[]} rect sprite rectangle in uv: [u0, v0, u1, v1] with v up (see spriteUV())
   * @param {object} [o] mesh options plus:
   *   pivot    [px, py] in 0..1: which point of the quad sits on `center` (default the middle)
   *   sway     [bottom, top] sway weights (default [1, 1]); a plant rooted in the ground is [0, 1]
   *   phase    sway phase 0..1
   */
  card(center, right, up, w, h, rect, o = {}) {
    const pv = o.pivot || [0.5, 0.5];
    const x0 = -pv[0] * w, x1 = (1 - pv[0]) * w, y0 = -pv[1] * h, y1 = (1 - pv[1]) * h;
    const at = (x, y) => [
      center[0] + right[0] * x + up[0] * y,
      center[1] + right[1] * x + up[1] * y,
      center[2] + right[2] * x + up[2] * y,
    ];
    const sw = o.sway || [1, 1];
    const ph = o.phase || 0;
    return this.mesh([at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], [[0, 1, 2, 3]], {
      wobble: 0,
      ...o,
      uv: [[[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]]],
      e: (_p, vi) => [vi < 2 ? sw[0] : sw[1], ph],
    });
  }

  /**
   * Runs draw(), then moves every vertex it added: fn(x, y, z) gives the vertex's new place as
   * [x, y, z], in world space. For what no matrix on the stack can do: a wall that leans more the
   * higher it goes, a floor that sags between its ends. The normals follow the bend.
   * @returns whatever draw() returns
   */
  warp(fn, draw) {
    const before = new Map();
    for (const [key, b] of this.buckets) before.set(key, b.count);
    const out = draw();
    const h = 0.01;
    for (const [key, b] of this.buckets) {
      const d = b.data;
      for (let v = before.get(key) || 0; v < b.count; v++) {
        const o = v * FLOATS_PER_VERTEX, x = d[o], y = d[o + 1], z = d[o + 2];
        const p = fn(x, y, z), px = fn(x + h, y, z), py = fn(x, y + h, z), pz = fn(x, y, z + h);
        // The bend's derivative, column by column. A normal turns with its inverse transpose, whose
        // columns are the cross products of these.
        const ax = px[0] - p[0], ay = px[1] - p[1], az = px[2] - p[2];
        const bx = py[0] - p[0], by = py[1] - p[1], bz = py[2] - p[2];
        const cx = pz[0] - p[0], cy = pz[1] - p[1], cz = pz[2] - p[2];
        const nx = d[o + 3], ny = d[o + 4], nz = d[o + 5];
        const mx = (by * cz - bz * cy) * nx + (cy * az - cz * ay) * ny + (ay * bz - az * by) * nz;
        const my = (bz * cx - bx * cz) * nx + (cz * ax - cx * az) * ny + (az * bx - ax * bz) * nz;
        const mz = (bx * cy - by * cx) * nx + (cx * ay - cy * ax) * ny + (ax * by - ay * bx) * nz;
        const l = Math.hypot(mx, my, mz) || 1;
        d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2];
        d[o + 3] = mx / l; d[o + 4] = my / l; d[o + 5] = mz / l;
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- output

  /**
   * Returns [{ chunk, mat, geometry }] with one BufferGeometry per (chunk, material); with
   * `mergeBelow` set, the small ones of a material are joined into one under the chunk "rest".
   */
  build() {
    const groups = [], rest = new Map();
    for (const [key, b] of this.buckets) {
      if (b.count === 0) continue;
      const [chunk, mat] = key.split('|');
      if (this.mergeBelow > 0 && b.indexCount / 3 < this.mergeBelow) {
        if (!rest.has(mat)) rest.set(mat, { chunk: 'rest', mat, parts: [] });
        rest.get(mat).parts.push(b);
      } else groups.push({ chunk, mat, parts: [b] });
    }
    groups.push(...rest.values());
    const out = [];
    for (const { chunk, mat, parts } of groups) {
      let nv = 0, ni = 0;
      for (const b of parts) { nv += b.count; ni += b.indexCount; }
      const data = new Float32Array(nv * FLOATS_PER_VERTEX), index = new Uint32Array(ni);
      let vo = 0, io = 0;
      for (const b of parts) {
        data.set(b.data.subarray(0, b.count * FLOATS_PER_VERTEX), vo * FLOATS_PER_VERTEX);
        for (let k = 0; k < b.indexCount; k++) index[io + k] = b.index[k] + vo;
        vo += b.count; io += b.indexCount;
      }
      const geometry = new THREE.BufferGeometry();
      const ib = new THREE.InterleavedBuffer(data, FLOATS_PER_VERTEX);
      geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
      geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
      geometry.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 6));
      geometry.setAttribute('color', new THREE.InterleavedBufferAttribute(ib, 3, 8));
      geometry.setAttribute('aux', new THREE.InterleavedBufferAttribute(ib, 4, 11));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      out.push({ chunk, mat, geometry });
    }
    return out;
  }

  /** Vertex and triangle totals, for the performance budget. */
  stats() {
    let vertices = 0, triangles = 0;
    for (const b of this.buckets.values()) { vertices += b.count; triangles += b.indexCount / 3; }
    return { vertices, triangles, buckets: this.buckets.size };
  }
}

// Makes every triangle of a 2D triangulation counter-clockwise, whatever the triangulator returned.
function orient(tris, pts) {
  return tris.map((t) => {
    const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]];
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0 ? [t[0], t[2], t[1]] : t;
  });
}

const _icoCache = new Map();

function icosphere(detail) {
  if (_icoCache.has(detail)) return _icoCache.get(detail);
  const t = (1 + Math.sqrt(5)) / 2;
  let positions = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(norm);
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let d = 0; d < detail; d++) {
    const mid = new Map();
    const next = [];
    const midpoint = (a, b) => {
      const key = a < b ? a * 100000 + b : b * 100000 + a;
      let m = mid.get(key);
      if (m === undefined) {
        m = positions.length;
        positions.push(norm(add(positions[a], positions[b])));
        mid.set(key, m);
      }
      return m;
    };
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  const result = { positions, faces };
  _icoCache.set(detail, result);
  return result;
}
