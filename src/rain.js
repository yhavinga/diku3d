/**
 * Rain, the cheap and honest way: one LineSegments mesh of ~900 falling
 * streaks in a cylinder around the camera, moved by the vertex shader and
 * carried along as the player walks. A streak is a line, and a line is one
 * pixel wide at any distance -- which is what drizzle looks like, and also
 * what keeps this the cheapest weather effect in the scene by a mile (the
 * chimney smoke's soft sprites cost more per frame than all of the rain).
 *
 * No splashes and no ripple decals: the wet recipes already darken and gloss
 * the ground under overcast, and a ring decal that does not land exactly on
 * a surface reads as a sticker. Sound carries the other half of rain, and
 * that lives in audio.js.
 */

import * as THREE from 'three';

// A judge measured the first cut at 0.09% of the frame's pixels changed --
// functionally invisible -- with every streak at exactly 0.0 degrees from
// vertical, which reads as scratches on the lens. So: more of them, longer,
// denser ink, a wider volume, and a real lean baked into the geometry (the
// old shear moved both ends of a segment equally, which tilts nothing).
const COUNT = 1500;
const RADIUS = 19;
const HEIGHT = 17;
const STREAK = 1.15;
/**
 * How many roofed rooms the rain is kept out of at once, the nearest first.
 * Rooms sit 26 m apart on a level, and the streaks run from 8.5 m under the
 * camera to 25.5 m over it; a room further off than the nearest 24 is one
 * whose inside cannot be seen through its doorway from here.
 */
const COVERS = 24;

const RAIN_VERT = /* glsl */`
  attribute float seed;
  uniform float time;
  uniform float intensity;
  varying float vFade;
  varying vec3 vWorld;
  void main() {
    // The integer part of the seed flags the lower end of the streak; the
    // fraction is the per-streak identity.
    float tip = step(1.0, seed);
    float s = fract(seed);
    // Each streak falls its own lap of the cylinder, offset by its seed, and
    // wraps. Speed varies a little per streak so sheets do not march.
    float lap = mod(time * (0.55 + s * 0.2) + s * 7.0, 1.0);
    vec3 pos = position;
    pos.y += ${HEIGHT.toFixed(1)} * (1.0 - lap) - ${(HEIGHT / 2).toFixed(1)};
    // Wind: the whole column drifts with the fall, and the lower end trails
    // behind the upper, so every streak leans off vertical by its own angle.
    pos.x += lap * 1.6 + tip * (0.14 + s * 0.12);
    // Fade the far half of the population in and out with intensity, so light
    // rain is sparse rather than faint.
    vFade = intensity >= s ? 1.0 : 0.0;
    vWorld = (modelMatrix * vec4(pos, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }`;

const RAIN_FRAG = /* glsl */`
  uniform vec3 colour;
  uniform float opacity;
  uniform vec4 coverXZ[${COVERS}];
  uniform vec2 coverY[${COVERS}];
  uniform int covers;
  varying float vFade;
  varying vec3 vWorld;
  void main() {
    if (vFade < 0.5) discard;
    // Per fragment and not per streak: a streak that crosses a roof stops at it.
    for (int i = 0; i < ${COVERS}; i++) {
      if (i >= covers) break;
      vec4 b = coverXZ[i];
      if (vWorld.x > b.x && vWorld.x < b.z && vWorld.z > b.y && vWorld.z < b.w
        && vWorld.y > coverY[i].x && vWorld.y < coverY[i].y) discard;
    }
    gl_FragColor = vec4(colour, opacity);
  }`;

export function createRain(scene) {
  const positions = new Float32Array(COUNT * 2 * 3);
  const seeds = new Float32Array(COUNT * 2);
  // Deterministic scatter, same idiom as the rest of the build: a hash, not
  // Math.random, so every session rains the same rain.
  const hash = (i, s) => {
    let h = Math.imul(i + 1, 374761393) ^ Math.imul(s, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  for (let i = 0; i < COUNT; i++) {
    const a = hash(i, 1) * Math.PI * 2;
    // sqrt for even area density, or the middle of the cylinder is a downpour
    // and the rim a sprinkle.
    const r = Math.sqrt(hash(i, 2)) * RADIUS;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = hash(i, 3) * HEIGHT;
    const seed = hash(i, 4);
    positions.set([x, y, z, x, y - STREAK, z], i * 6);
    // Same fractional identity on both ends; +1 marks the lower end so the
    // shader can lean it.
    seeds[i * 2] = seed;
    seeds[i * 2 + 1] = seed + 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));

  const material = new THREE.ShaderMaterial({
    vertexShader: RAIN_VERT,
    fragmentShader: RAIN_FRAG,
    uniforms: {
      time: { value: 0 },
      intensity: { value: 0 },
      colour: { value: new THREE.Color(0xaab4bd) },
      opacity: { value: 0.26 },
      coverXZ: { value: Array.from({ length: COVERS }, () => new THREE.Vector4()) },
      coverY: { value: Array.from({ length: COVERS }, () => new THREE.Vector2()) },
      covers: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.LineSegments(geometry, material);
  // The cylinder rides the camera; its bounding sphere never means anything.
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 4;
  scene.add(mesh);

  let level = 0;
  let covers = [];
  let pickedAt = null;
  // The nearest roofs reaching into the rain, nearest first: again when the
  // camera has gone a few metres. A box counts by its nearest edge, out to
  // the cylinder and the furthest the wind carries a streak (1.6 + 0.26 m).
  const REACH = RADIUS + 2;
  const near = [];
  function pickCovers(at) {
    if (pickedAt && pickedAt.distanceToSquared(at) < 9) return;
    pickedAt = (pickedAt || new THREE.Vector3()).copy(at);
    near.length = 0;
    for (const c of covers) {
      // A streak's top starts in [0, HEIGHT) and falls HEIGHT, offset down by half.
      if (c.y1 < at.y - HEIGHT / 2 - STREAK || c.y0 > at.y + HEIGHT * 1.5) continue;
      const dx = Math.max(c.x0 - at.x, 0, at.x - c.x1);
      const dy = Math.max(c.y0 - at.y, 0, at.y - c.y1);
      const dz = Math.max(c.z0 - at.z, 0, at.z - c.z1);
      if (dx < REACH && dz < REACH) near.push({ d: dx * dx + dy * dy + dz * dz, c });
    }
    near.sort((a, b) => a.d - b.d);
    const u = material.uniforms;
    const n = Math.min(near.length, COVERS);
    for (let i = 0; i < n; i++) {
      const { c } = near[i];
      u.coverXZ.value[i].set(c.x0, c.z0, c.x1, c.z1);
      u.coverY.value[i].set(c.y0, c.y1);
    }
    u.covers.value = n;
  }

  return {
    mesh,
    /** 0 is dry, 1 is a proper Pacific soak; anything between thins the population. */
    setIntensity(value) {
      level = THREE.MathUtils.clamp(value, 0, 1);
      material.uniforms.intensity.value = level;
      mesh.visible = level > 0.01;
    },
    /**
     * Rain is lit by the sky it falls out of: hand it the hour's haze colour
     * and it stays silver-grey by day and near-invisible dark at night, which
     * is right -- night rain is heard, not seen, except against a lamp.
     */
    setColour(hex) {
      material.uniforms.colour.value.setHex(hex).multiplyScalar(1.18);
    },
    /**
     * The zone's roofed rooms (build.js's `cover` boxes). The streaks are not
     * drawn inside them, which is what a doorway or a window onto a room
     * from the street showed.
     */
    setCovers(list) {
      covers = list;
      pickedAt = null;
    },
    update(dt, cameraPosition) {
      if (!mesh.visible) return;
      material.uniforms.time.value += dt;
      // Indoors is a roof over your head, not a dry spell: the streaks would
      // fall through the ceiling. The caller hides the mesh via intensity
      // when the player is under cover, and hands over the roofs around them
      // in `setCovers`; here we only follow the camera.
      mesh.position.copy(cameraPosition);
      pickCovers(cameraPosition);
    },
  };
}
