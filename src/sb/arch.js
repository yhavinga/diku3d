import * as THREE from 'three';
import { smoothstep } from './rng.js';
import { pbr, withAux } from './shim.js';
import { G } from './shim.js';
import { Geo, toLinear } from './builder.js';

// Architecture kit: the pieces a storybook cottage is assembled from.
// Everything is drawn into world.geo in the transform that is current when
// the function is called, so a house is: pushTRS(position, rotation), draw
// the parts in house-local coordinates (x across, z towards the front), pop.

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const NX = [-1, 0, 0], NZ = [0, 0, -1];

export const TINT = {
  cream: 0xfff3dc, white: 0xfffaf0, butter: 0xffe9b8, rose: 0xf6d5c4, sage: 0xdfe6cf, sky: 0xd8e4ea,
  timber: 0xe0cdb8, timberDark: 0xa08c78, door: 0x5a3d2a, doorGreen: 0x4f6a4a, doorBlue: 0x4a6278,
  shake: 0xffffff, shakeDark: 0xcbbfb2, iron: 0x17171a, sill: 0xe8dfcf, pot: 0xb5623c,
};

/** Matrix that maps local (x, y, z) to origin + right*x + up*y + normal*z. */
export function frameMatrix(origin, right, up, normal) {
  return new THREE.Matrix4()
    .makeBasis(new THREE.Vector3(...right), new THREE.Vector3(...up), new THREE.Vector3(...normal))
    .setPosition(origin[0], origin[1], origin[2]);
}

// Walls are darker where they meet the ground (splash, damp, less sky) and under the eaves.
const wallAO = (y0, H) => (p) => (0.6 + 0.4 * smoothstep(0, 1.3, p[1] - y0)) * (1 - 0.32 * smoothstep(H - 0.8, H + 0.1, p[1] - y0));

const GLASS_FRAG = /* glsl */ `
{
  vec2 sz = max( vColor.rg, vec2( 0.05 ) );
  vec2 q = vMapUv / sz;
  float gKind = vColor.b;
  float gSeed = vAux.w;
#ifdef SB_CITY_GLASS
  // In the city a pane's hour is the evening's own measure at which it lights (see cityHour): past one, never.
  float on = smoothstep( vAux.z - 0.015, vAux.z + 0.015, uWindowGlow );
#else
  // Of the windows that light late, one in five never does: someone is out, or abed.
  float on = smoothstep( vAux.z * 0.9, vAux.z * 0.9 + 0.08, uWindowGlow ) * max( step( vAux.z, 0.32 ), step( fract( gSeed * 7.31 ), 0.8 ) );
#endif
  // An open doorway shows the fire inside at any hour.
  on = max( on, 0.3 * ( 1.0 - step( 0.25, gKind ) ) );

  // The pane's own axes in view space, from how uv (metres) changes across the screen.
  vec3 gP = - vViewPosition;
  vec3 gD1 = dFdx( gP ), gD2 = dFdy( gP );
  vec2 gU1 = dFdx( vMapUv ), gU2 = dFdy( vMapUv );
  vec3 gN = nonPerturbedNormal;
  vec3 gC2 = cross( gD2, gN ), gC1 = cross( gN, gD1 );
  vec3 gT = gC2 * gU1.x + gC1 * gU2.x;
  vec3 gB = gC2 * gU1.y + gC1 * gU2.y;
  float gInv = inversesqrt( max( max( dot( gT, gT ), dot( gB, gB ) ), 1e-16 ) );
  gT *= gInv; gB *= gInv;
  vec3 gV = normalize( gP );
  // The line of sight in the pane's frame: x along the wall, y up, z out of the room.
  vec3 gR = normalize( vec3( dot( gV, gT ), dot( gV, gB ), min( dot( gV, gN ), - 0.06 ) ) ) + vec3( 1e-5, 1e-5, 0.0 );

  // The room: no two alike in depth, width and height.
  float gDepth = mix( 2.4, 4.2, fract( gSeed * 11.3 ) );
  float gWide = mix( 0.4, 1.5, fract( gSeed * 5.9 ) );
  float gFloor = gKind < 0.25 ? 1.1 : ( gKind < 0.75 ? 0.75 : 0.95 );
  float gHead = mix( 0.3, 0.7, fract( gSeed * 3.1 ) );
  vec3 gO = vec3( vMapUv, 0.0 );
  vec3 gLo = vec3( - gWide, - gFloor, - gDepth ), gHi = vec3( sz.x + gWide, sz.y + gHead, 1.0 );
  vec3 gTs = ( mix( gHi, gLo, step( gR, vec3( 0.0 ) ) ) - gO ) / gR;
  float gHit = min( gTs.x, min( gTs.y, gTs.z ) );
  vec3 gH = gO + gR * gHit;
  float gY = gH.y + gFloor;
  vec3 gPaint = mix( vec3( 0.74, 0.66, 0.52 ), mix( vec3( 0.62, 0.68, 0.6 ), vec3( 0.78, 0.6, 0.48 ), step( 0.5, fract( gSeed * 9.7 ) ) ), step( 0.45, fract( gSeed * 4.3 ) ) );
  vec3 gPanel = vec3( 0.3, 0.19, 0.11 );
  vec3 gAlb;
  if ( gTs.z <= gHit + 1e-4 ) {
    // The back wall: panelling below, plaster above, a picture on it.
    gAlb = mix( gPanel, gPaint, smoothstep( 0.92, 0.96, gY ) );
    vec2 gPd = abs( gH.xy - vec2( sz.x * ( 0.15 + 0.7 * fract( gSeed * 6.1 ) ), 1.6 - gFloor ) ) - vec2( 0.28, 0.2 + 0.15 * fract( gSeed * 2.3 ) );
    float gEdge = max( gPd.x, gPd.y );
    gAlb = mix( gAlb, mix( vec3( 0.34, 0.4, 0.3 ), vec3( 0.2, 0.13, 0.07 ), step( - 0.035, gEdge ) ), step( gEdge, 0.0 ) );
  } else if ( gTs.y <= gHit + 1e-4 ) {
    // Floor boards, or the beams of the ceiling.
    gAlb = gR.y < 0.0
      ? vec3( 0.27, 0.17, 0.1 ) * ( 0.75 + 0.25 * step( 0.06, fract( gH.x * 5.5 ) ) )
      : mix( gPaint * 0.9, vec3( 0.16, 0.1, 0.06 ), step( 0.72, fract( gH.z * 1.7 + gSeed ) ) );
  } else {
    gAlb = mix( gPanel, gPaint * 0.92, smoothstep( 0.92, 0.96, gY ) );
  }

  // A lamp on a table somewhere in the room; its flame shows where the line of sight passes it.
  vec3 gL = vec3( sz.x * mix( 0.2, 0.8, fract( gSeed * 7.7 ) ), 1.15 - gFloor + 0.5 * fract( gSeed * 8.9 ), - gDepth * mix( 0.3, 0.6, fract( gSeed * 1.9 ) ) );
  vec3 gToL = gL - gH;
  float gFall = 1.0 / ( 1.0 + dot( gToL, gToL ) * 0.5 );
  vec3 gFromO = gL - gO;
  float gAlong = dot( gFromO, gR );
  vec3 gPerp = gFromO - gR * gAlong;
  float gFlame = exp( - dot( gPerp, gPerp ) * 90.0 ) * step( 0.0, gAlong ) * step( gAlong, gHit );

  // A shop sets its wares out on shelves behind the glass.
  float gWares = 0.0;
  if ( gKind > 0.25 && gKind < 0.75 ) {
    vec3 gS = gO + gR * ( 0.35 / - gR.z );
    float gRow = floor( gS.y / 0.5 );
    float gUp = gS.y - 0.5 * gRow - 0.06;
    float gCell = gS.x * 3.3 + gRow * 0.37;
    // Jars, crocks and loaves: each its own girth and height, a gap here and there.
    float gWhich = fract( floor( gCell ) * 0.618 + gSeed );
    vec2 gSize = vec2( 0.06 + 0.05 * fract( gWhich * 5.3 ), 0.07 + 0.09 * fract( gWhich * 9.1 ) );
    float gJar = step( length( vec2( ( fract( gCell ) - 0.5 ) / 3.3, gUp - gSize.y ) / gSize ), 1.0 ) * step( 0.2, gWhich );
    float gBoard = step( abs( gUp + 0.015 ), 0.015 );
    gWares = max( gJar, gBoard ) * step( 0.0, gS.x ) * step( gS.x, sz.x ) * step( 0.0, gS.y ) * step( gS.y, sz.y );
    vec3 gWareCol = mix( mix( vec3( 0.62, 0.36, 0.2 ), vec3( 0.78, 0.7, 0.52 ), step( 0.5, fract( gWhich * 3.7 ) ) ), vec3( 0.36, 0.44, 0.3 ), step( 0.78, fract( gWhich * 7.9 ) ) );
    gAlb = mix( gAlb, mix( gWareCol, vec3( 0.22, 0.14, 0.08 ), gBoard ), gWares );
    // Lit from the room behind, they stand dark against it but not black; by day the street lights them.
    gFall = mix( gFall, 0.13, gWares );
    gH.z = mix( gH.z, - 0.35, gWares );
  }

  // Curtains hang in the plane of the glass, drawn back to the sides.
  float gSide = abs( q.x - 0.5 );
  float gDrawn = mix( 0.18, 0.36, fract( gSeed * 12.1 ) );
  float gCurt = step( 0.75, gKind ) * step( 0.3, fract( gSeed * 5.3 ) ) * smoothstep( gDrawn, gDrawn + 0.03, gSide + 0.012 * sin( q.y * 23.0 + gSeed * 40.0 ) );
  float gFold = 0.72 + 0.28 * sin( vMapUv.x * 70.0 + sin( q.y * 9.0 ) );
  vec3 gCloth = mix( vec3( 0.75, 0.7, 0.6 ), mix( vec3( 0.58, 0.4, 0.34 ), vec3( 0.46, 0.52, 0.44 ), step( 0.5, fract( gSeed * 2.9 ) ) ), step( 0.6, fract( gSeed * 6.7 ) ) ) * gFold;

  vec2 m = vMapUv / uGlass.y;
  float dl = min( abs( fract( m.x + m.y ) - 0.5 ), abs( fract( m.x - m.y ) - 0.5 ) );
  float gGlass = step( 0.25, gKind );
  float lead = mix( 1.0, smoothstep( 0.035, 0.075, dl ), gGlass );
#ifdef SB_CITY_GLASS
  // A candle, a lamp, or a fire and a lamp: two rooms in five are dim and deep orange, a few blaze.
  // A candle wavers.
  float gSrc = fract( gSeed * 3.17 );
  float bright = gSrc < 0.4 ? mix( 0.3, 0.52, gSrc * 2.5 ) : ( gSrc < 0.86 ? mix( 0.62, 1.0, ( gSrc - 0.4 ) / 0.46 ) : mix( 1.25, 1.8, ( gSrc - 0.86 ) / 0.14 ) );
  bright *= 1.0 + ( gSrc < 0.4 ? 0.14 : 0.03 ) * sin( uTime * ( 4.0 + 7.0 * fract( gSeed * 8.3 ) ) + gSeed * 50.0 ) * sin( uTime * 1.7 + gSeed * 31.0 );
  vec3 gWarm = gSrc < 0.4 ? vec3( 1.0, 0.43, 0.11 ) : ( gSrc < 0.86 ? mix( vec3( 1.0, 0.58, 0.22 ), vec3( 1.0, 0.74, 0.4 ), fract( gSeed * 4.9 ) ) : vec3( 1.0, 0.52, 0.2 ) );
#else
  // Some rooms have one candle and some a fire and a lamp.
  float bright = 0.32 + 1.0 * fract( gSeed * 3.17 );
  vec3 gWarm = mix( vec3( 1.0, 0.5, 0.16 ), vec3( 1.0, 0.68, 0.32 ), fract( gSeed * 4.9 ) );
#endif
  vec3 gRoomLit = gAlb * gWarm * ( 0.1 + 2.4 * gFall ) + vec3( 1.0, 0.8, 0.5 ) * ( gFlame * 5.0 * ( 1.0 - gWares ) );
  vec3 gLit = mix( gRoomLit, gCloth * gWarm * 0.55, gCurt );
#ifdef SB_CITY_GLASS
  // From across the water a window is a few pixels. There the whole pane glows, and the more the
  // farther off it is, so that the town still shows its lights from the road.
  // Old glass is neither clear nor clean: a lit pane glows of itself. Seen along the wall, or from
  // across a street, that glow is most of what shows of the room.
  float gGraze = 1.0 + gR.z, gAway = length( vViewPosition );
  gLit = mix( gLit, gWarm * 0.26, min( 0.22 + 0.6 * gGraze * gGraze + 0.4 * smoothstep( 8.0, 40.0, gAway ), 1.0 ) );
  float gFar = smoothstep( 40.0, 230.0, gAway );
  gLit = mix( gLit, pow( gWarm, vec3( 1.5 ) ) * 0.11, gFar ) * ( 1.0 + uGlass.z * gFar );
#endif
  totalEmissiveRadiance += gLit * ( on * bright * uGlass.x * ( 0.25 + 0.75 * lead ) );

  // By day the room is dim, darker the deeper one looks; curtains catch the light outside.
  vec3 gDay = gAlb * ( 0.05 + 0.3 * exp( gH.z * 0.45 ) );
  diffuseColor.rgb = mix( vec3( 0.03 ), mix( gDay, gCloth * 0.5, gCurt ), lead );
#ifdef SB_CITY_GLASS
  // The sun on the pane does not light the room behind it as it lights the wall beside it: unlit glass is dark.
  diffuseColor.rgb *= mix( 0.4, 1.0, gCurt );
  gGlint = gGlass * lead * ( 0.25 + 0.75 * fract( gSeed * 5.1 ) ) * ( 1.0 - 0.6 * gCurt );
  // No window hangs quite true in its wall: each flashes the sun back to its own place.
  gTilt = ( gT * ( fract( gSeed * 13.7 ) - 0.5 ) + gB * ( fract( gSeed * 17.3 ) - 0.5 ) ) * 0.12;
#endif
#ifdef SB_CITY_GLASS
  // The leads are dull: seen along the wall they must not shine paler than the glass they hold.
  roughnessFactor = mix( 0.9, mix( 1.0, 0.06, gGlass ), lead );
#else
  roughnessFactor = mix( 0.4, mix( 1.0, 0.06, gGlass ), lead );
#endif

  // Old glass: every quarry sits at its own small angle and catches its own piece of sky, so
  // an unlit window shimmers and never reads as a hole.
  float gQuarry = fract( sin( dot( floor( vec2( m.x + m.y, m.x - m.y ) ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  normal = normalize( normal + ( gT * ( gQuarry - 0.5 ) + gB * ( fract( gQuarry * 7.3 ) - 0.5 ) ) * ( 0.07 * gGlass ) );
  float gFres = pow( 1.0 - abs( dot( gV, gN ) ), 3.0 );
  totalEmissiveRadiance += uFogColor * ( gGlass * lead * ( 0.06 + 0.5 * gFres ) * ( 0.55 + 0.9 * gQuarry ) * ( 1.0 - 0.7 * on ) );
}`;

// What the city's glass adds last of all: a low sun flashed back by the panes that face it, each
// quarry at its own angle, so that from the road the town's western windows burn. It takes the
// shade the pane stands in (sbShadow), and the moon gives a paler one.
const GLASS_GLINT = /* glsl */ `
#ifdef SB_CITY_GLASS
{
  vec3 gNw = normalize( ( vec4( normalize( normal + gTilt ), 0.0 ) * viewMatrix ).xyz );
  vec3 gVw = normalize( cameraPosition - vSbWorld );
  float gSun = max( dot( reflect( - uSunDir, gNw ), gVw ), 0.0 );
  // A lobe some eight degrees wide: a pane flashes for whoever stands where it throws the sun, and for few others.
  float gFlash = gSun * gSun * gSun * gSun;
  gFlash *= gFlash; gFlash *= gFlash; gFlash *= gFlash;
  gFlash = gFlash * gFlash;
  gl_FragColor.rgb += uSunColor * ( gFlash * gGlint * sbShadow * uGlass.w );
}
#endif`;

// Dirt that rain has washed down a wall. It is drawn over the wall and darkens it: the red of
// the vertex colour is what is left of the wall's own colour. The scene target's second output
// (normal and occlusion) is multiplied by one, so it stays as the wall wrote it.
const STAIN_VERT = /* glsl */ `
varying float vKeep;
varying vec2 vWallUv;
void main() {
  vKeep = color.r;
  vWallUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
const STAIN_FRAG = /* glsl */ `
layout(location = 0) out highp vec4 oColor;
layout(location = 1) out highp vec4 gAux;
uniform sampler2D uNoise;
varying float vKeep;
varying vec2 vWallUv;
void main() {
  // The noise's streaked channel, long down the wall: a stain runs in threads, not in a sheet.
  float run = texture( uNoise, vWallUv * vec2( 1.9, 0.16 ) ).r;
  float dirt = ( 1.0 - vKeep ) * ( 0.25 + 1.5 * run );
  oColor = vec4( 1.0 - dirt * vec3( 0.92, 0.9, 1.0 ), 1.0 );
  gAux = vec4( 1.0 );
}`;

/**
 * When a window of the city lights up, as the value of the evening's `windowGlow` at which it does
 * (how the city's glass reads a pane's hour; see ensureMaterials). The moods give 0.35 at golden
 * hour, 0.6 at sunset, 0.9 at dusk and 1 by night: of all windows under a tenth are lit at golden
 * hour, a quarter at sunset, a good half at dusk and two thirds by night. The rest stay dark.
 * @param {number} u 0..1, drawn evenly: the earlier, the sooner
 */
export function cityHour(u) {
  // [share of the windows lit, the glow at which the last of them lights], with a gap round each mood's own value.
  for (const [u0, u1, g0, g1] of [[0, 0.07, 0.12, 0.33], [0.07, 0.25, 0.38, 0.57], [0.25, 0.56, 0.63, 0.87], [0.56, 0.68, 0.925, 0.985]]) {
    if (u < u1) return g0 + ((g1 - g0) * (u - u0)) / (u1 - u0);
  }
  return 1.3;
}

/**
 * Makes the materials the kit needs beyond the library (leaded glass, rain stains), once per world.
 * o.city: the glass keeps the city's evening (see cityHour): fewer windows lit and not all alike,
 * dark glass that flashes a low sun back, lights that carry across the water. Whoever wants that
 * asks first; Honeywick's glass stays as it is.
 */
export function ensureMaterials(world, o = {}) {
  if (world.materials.window) {
    if (o.city && !world.cityGlass) throw new Error('arch.js: the window glass was already made without the city\'s evening; ask for it before anything is built');
    return;
  }
  world.cityGlass = !!o.city;
  const stain = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: STAIN_VERT, fragmentShader: STAIN_FRAG, uniforms: { uNoise: G.uNoise },
    vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    // It lies a few millimetres off the wall; from across the green that is less than the depth buffer resolves.
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  stain.name = 'stain';
  stain.userData.castShadow = false;
  world.materials.stain = stain;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.colorSpace = THREE.SRGBColorSpace;
  white.wrapS = white.wrapT = THREE.RepeatWrapping;
  white.needsUpdate = true;
  // Leaded glass with a room behind it. uv is in metres, vertex colour carries (width, height) of
  // the pane area and what stands behind it (b: 1 a room, 0.5 a shop window, 0 an open doorway
  // without glass), aux.z says how early in the evening this household lights its lamp, aux.w
  // is the household's seed.
  //
  // The room is not built: the shader follows the line of sight through the pane into a box
  // (floor below the sill, ceiling above the head, walls beyond the jambs, a back wall) and
  // paints what it meets, so the room shifts behind the glass as the viewer walks past.
  // uGlass: x: how bright a lit room is, y: the size of a quarry (m); for the city, z: how much
  // brighter a window is from far off, w: how strongly a pane flashes the sun back.
  const glass = pbr({
    maps: { color: white }, roughness: 0.07, macro: 0, envIntensity: 1.5, aoGbuffer: 0.25,
    uniforms: { uGlass: { value: new THREE.Vector4(7.0, 0.12, 2.6, 1.6) } },
    ...(o.city ? { defines: { SB_CITY_GLASS: 1 } } : {}),
    hooks: o.city
      ? { fragmentPars: 'uniform vec4 uGlass;\nfloat gGlint;\nvec3 gTilt;', fragment: GLASS_FRAG, gbuffer: GLASS_GLINT }
      : { fragmentPars: 'uniform vec4 uGlass;', fragment: GLASS_FRAG },
  });
  glass.name = 'window';
  glass.userData.castShadow = false;
  world.materials.window = glass;
}

// ---------------------------------------------------------------- walls

/** A rectangular wall panel in a frame; origin is its lower left corner seen from outside. */
export function wallPanel(world, origin, right, normal, w, h, o = {}) {
  const { geo } = world;
  const y0 = geo.toWorld(origin)[1];
  geo.push(frameMatrix(origin, right, Y, normal));
  const uo = o.uvOffset || [0, 0];
  geo.grid(Math.max(1, Math.round(w / 0.9)), Math.max(1, Math.round(h / 0.9)), (u, v) => [u * w, v * h, 0], {
    mat: o.mat || 'stucco', color: o.tint ?? TINT.cream, smooth: false,
    uvFn: (u, v) => [u * w + uo[0], v * h + uo[1]], ao: wallAO(y0, o.aoTop ?? h),
  });
  geo.pop();
}

/**
 * A gable end: a rectangle w by h with a triangle up to `rise` above it. `o.drop` lowers the
 * triangle's sloping edges by that much, parallel to themselves, to keep them under a roof (see roofSeam).
 */
export function gablePanel(world, origin, right, normal, w, h, rise, o = {}) {
  const { geo } = world;
  const y0 = geo.toWorld(origin)[1];
  geo.push(frameMatrix(origin, right, Y, normal));
  const uo = o.uvOffset || [0, 0];
  const nx = Math.max(2, Math.round(w / 0.9) & ~1);
  const P = [], faces = [];
  // Rows up the rectangle, then rows narrowing to the apex.
  const rows = Math.max(1, Math.round(h / 0.9)), tri = Math.max(2, Math.round(rise / 0.8));
  const ring = (y, half) => { for (let i = 0; i <= nx; i++) P.push([w / 2 + (i / nx - 0.5) * 2 * half, y, 0]); };
  for (let j = 0; j <= rows; j++) ring((j / rows) * h, w / 2);
  for (let j = 1; j <= tri; j++) ring(h + (j / tri) * rise - (o.drop || 0), (w / 2) * (1 - j / tri) + 0.001);
  const total = rows + tri, row = nx + 1;
  for (let j = 0; j < total; j++) {
    for (let i = 0; i < nx; i++) faces.push([j * row + i, j * row + i + 1, (j + 1) * row + i + 1, (j + 1) * row + i]);
  }
  geo.mesh(P, faces, {
    mat: o.mat || 'stucco', color: o.tint ?? TINT.cream, uv: (p) => [p[0] + uo[0], p[1] + uo[1]], ao: wallAO(y0, h + rise * 0.6),
  });
  geo.pop();
}

// ---------------------------------------------------------------- roofs

/**
 * A gable roof with its ridge along local x, standing on walls of height H over a span d.
 * L is the ridge length including the gable overhangs.
 */
export function gableRoof(world, { L, d, H, pitch = 50, ov = 0.5, sag = 0.12, mat = 'shakes', tint = TINT.shake, uvOffset = [0, 0] }) {
  const { geo } = world;
  const tanP = Math.tan((pitch * Math.PI) / 180);
  const half = d / 2, S = half + ov, s0 = half * 0.72;
  const rise = half * tanP;
  // Height of the roof surface at horizontal distance s from the ridge; the lower part
  // flattens out towards the eave (a bell-cast), which is what makes a roof look thatched-soft.
  const yAt = (s) => {
    if (s <= s0) return H + rise - s * tanP;
    const t = (s - s0) / (S - s0);
    return H + rise - s0 * tanP - (S - s0) * tanP * (t - 0.24 * t * t);
  };
  const slopeLen = Math.hypot(S, rise + ov * tanP * 0.76);
  const sagAt = (u) => sag * Math.sin(Math.PI * u);
  // The plain way: a roof of a few dozen faces still sags and still has its bell-cast.
  const nu = geo.lean ? Math.max(2, Math.round(L / 2.2)) : Math.max(2, Math.round(L / 0.8)), nv = geo.lean ? 4 : 9;
  for (const side of [1, -1]) {
    const pt = (u, v, drop = 0) => {
      const s = (1 - v) * S;
      return [(u - 0.5) * L * side, yAt(s) - sagAt(u) * (0.35 + 0.65 * v) - drop, s * side];
    };
    geo.grid(nu, nv, (u, v) => pt(u, v), {
      mat, color: tint, wobble: 0.03, uvFn: (u, v) => [u * L + uvOffset[0], v * slopeLen + uvOffset[1]],
      ao: 1,
    });
    // The underside, all of it: under the eave it is seen from the garden, and under the verge
    // from beside the gable, where a roof without one is paper with sky behind the barge board.
    geo.grid(nu, 6, (u, v) => pt(1 - u, v, 0.07), { mat: 'planks', color: TINT.timberDark, wobble: 0.03, ao: 0.55 });
    // Fascia along the eave and barge boards up the rakes.
    geo.beam(pt(0, 0, 0.06), pt(1, 0, 0.06), 0.05, 0.16, { mat: 'timber', color: TINT.timberDark, up: Y, segs: nu });
    for (const u of [0, 1]) {
      const a = pt(u, 0, 0.05), b = pt(u, 1 - s0 / S, 0.05), c = pt(u, 1, 0.03);
      geo.beam(a, b, 0.06, 0.2, { mat: 'timber', color: TINT.timberDark, up: Y });
      geo.beam(b, c, 0.06, 0.2, { mat: 'timber', color: TINT.timberDark, up: Y });
    }
  }
  // Ridge cap following the sag.
  const ridge = [];
  for (let i = 0; i <= nu; i++) { const u = i / nu; ridge.push([(u - 0.5) * L, H + rise - sagAt(u) + 0.03, 0]); }
  geo.sweep([[-0.11, -0.04], [0.11, -0.04], [0.04, 0.07], [-0.04, 0.07]], ridge, { mat: 'timber', color: 0x5b4d42, up: Y, caps: true, smooth: 40 });
  return { rise, yAt, S };
}

/**
 * How far below the roof's unsagged line a gable wall must stop so that it stays under the
 * shingles: the roof's sag where the wall stands (`inset` from the end of a ridge `L` long), and
 * a little for the slow wobble, which moves a roof more than a wall.
 */
export const roofSeam = (sag, inset, L) => sag * Math.sin((Math.PI * inset) / L) + 0.045;

// ---------------------------------------------------------------- house

/**
 * A simple house block: four walls and a gable roof with the ridge along local x.
 * Draw it inside a transform; windows, doors and the rest are added by the caller.
 *
 * @returns {{ rise: number, front: object, back: object, left: object, right: object }}
 *   wall frames (origin, right, normal, w) for placing fixtures
 */
export function houseBlock(world, { w, d, H = 3, pitch = 50, tint = TINT.cream, roofMat = 'shakes', roofTint, ov = 0.5, gov = 0.4, sag = 0.12, plinth = 0.5, timbered = false }) {
  const { geo, rng } = world;
  const uvo = [rng.range(0, 3), rng.range(0, 3)];
  const rise = (d / 2) * Math.tan((pitch * Math.PI) / 180);
  const frames = {
    front: { origin: [-w / 2, 0, d / 2], right: X, normal: Z, w },
    back: { origin: [w / 2, 0, -d / 2], right: NX, normal: NZ, w },
    right: { origin: [w / 2, 0, d / 2], right: NZ, normal: X, w: d },
    left: { origin: [-w / 2, 0, -d / 2], right: Z, normal: NX, w: d },
  };
  wallPanel(world, frames.front.origin, X, Z, w, H, { tint, uvOffset: uvo });
  wallPanel(world, frames.back.origin, NX, NZ, w, H, { tint, uvOffset: uvo });
  // The gable walls stop a little under the roof's surface. The roof sags between its ends; a
  // wall drawn up to the unsagged line shows through the shingles as a bright seam.
  const drop = roofSeam(sag, gov, w + 2 * gov);
  gablePanel(world, frames.right.origin, NZ, X, d, H, rise, { tint, uvOffset: uvo, drop });
  gablePanel(world, frames.left.origin, Z, NX, d, H, rise, { tint, uvOffset: uvo, drop });
  if (plinth > 0) {
    geo.box(0, plinth / 2 - 0.4, 0, w + 0.14, plinth + 0.8, d + 0.14, { mat: 'fieldstone', color: 0xffffff, skip: ['-y'], ao: 0.75 });
    // A weathered course on top throws the rain clear and draws the line a plinth is read by.
    geo.box(0, plinth + 0.025, 0, w + 0.2, 0.05, d + 0.2, { mat: 'flagstone', color: 0xddd2bf, skip: ['-y'] });
  }
  if (timbered) {
    for (const f of [frames.front, frames.back]) timberFrame(world, f, f.w, H, 0);
    for (const f of [frames.right, frames.left]) timberFrame(world, f, f.w, H, rise);
  }
  gableRoof(world, { L: w + 2 * gov, d, H, pitch, ov, sag, mat: roofMat, tint: roofTint ?? (roofMat === 'shakes' ? TINT.shake : 0xffffff), uvOffset: uvo });
  return { rise, H, ...frames };
}

/** Half-timbering laid over a wall: sill, plate, posts, a mid rail and braces in the end bays. */
export function timberFrame(world, f, w, h, rise) {
  const { geo } = world;
  geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
  // With up along the wall's normal, a beam's first size lies in the wall and its second stands out from it.
  const o = { mat: 'timber', color: TINT.timber, up: Z, rough: 0.18 };
  const z = 0.035, t = 0.07;
  const base = 0.55;
  geo.beam([0, base, z], [w, base, z], 0.2, t, o);
  geo.beam([0, h, z], [w, h, z], 0.2, t, o);
  geo.beam([0, (base + h) / 2 + 0.2, z], [w, (base + h) / 2 + 0.2, z], 0.15, t, o);
  const bays = Math.max(2, Math.round(w / 1.35));
  for (let i = 0; i <= bays; i++) {
    const x = (i / bays) * w;
    geo.beam([x, base, z], [x, h, z], 0.18, t, o);
  }
  const bw = w / bays;
  geo.beam([0.05, base + 0.1, z + 0.01], [bw - 0.05, h - 0.1, z + 0.01], 0.14, t, o);
  geo.beam([w - 0.05, base + 0.1, z + 0.01], [w - bw + 0.05, h - 0.1, z + 0.01], 0.14, t, o);
  if (rise > 0) {
    geo.beam([w / 2, h, z], [w / 2, h + rise - 0.25, z], 0.18, t, o);
    geo.beam([w * 0.25, h, z], [w * 0.25, h + rise * 0.5 - 0.2, z], 0.16, t, o);
    geo.beam([w * 0.75, h, z], [w * 0.75, h + rise * 0.5 - 0.2, z], 0.16, t, o);
    // Short of the verges: a collar that reaches them comes out through the roof.
    geo.beam([w * 0.26, h + rise * 0.45, z], [w * 0.74, h + rise * 0.45, z], 0.15, t, o);
  }
  geo.pop();
}

// ---------------------------------------------------------------- fixtures

/**
 * A window on a wall. `at` is [x along the wall, y of the sill] in the wall frame `f`.
 * o: { w, h, cols, rows, shutters (tint or null), box (flower box), frameTint, frameMat ('paint' for a
 *      painted frame; bare timber if left out), round, phase,
 *      kind ('room' by default; 'shop': wares on shelves behind the glass),
 *      stain (false: no streaks down the wall below the sill; needed where no wall is behind them) }
 * If the frame stands out from its wall (f.proud, metres), the streaks are drawn back on the wall.
 * Returns what a light thrown by the window would need: its place, size, phase and seed.
 */
export function windowOn(world, f, at, o = {}) {
  ensureMaterials(world);
  const { geo, rng } = world;
  const w = o.w ?? 0.9, h = o.h ?? 1.2;
  const phase = o.phase ?? (world.cityGlass ? cityHour(rng.next()) : rng.next()), seed = rng.next();
  const behind = o.kind === 'shop' ? 0.5 : 1;
  const frameTint = o.frameTint ?? TINT.timberDark, frameMat = o.frameMat ?? 'timber';
  const origin = [
    f.origin[0] + f.right[0] * at[0], f.origin[1] + at[1], f.origin[2] + f.right[2] * at[0],
  ];
  geo.push(frameMatrix(origin, f.right, Y, f.normal));
  // Its light on the ground before it, unless this is one of the windows that stay dark (see the glass shader).
  if (world.cityGlass ? phase <= 1 : phase <= 0.32 || (seed * 7.31) % 1 <= 0.8) {
    const mid = geo.toWorld([0, (o.round ? w : h) / 2, 0]), ahead = geo.toWorld([0, (o.round ? w : h) / 2, 1]);
    world.glow({ pos: mid, normal: [ahead[0] - mid[0], ahead[2] - mid[2]], w, h: o.round ? w : h, early: phase <= (world.cityGlass ? 0.36 : 0.32) });
  }
  geo.samePiece(() => {
    if (o.round) {
      const r = w / 2, seg = 20;
      const ring = [];
      for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; ring.push([Math.cos(a) * r, r + Math.sin(a) * r, 0.03]); }
      geo.mesh([[0, r, 0.02], ...ring.map((p) => [p[0], p[1], 0.02])], ring.map((_, i) => [0, 1 + i, 1 + ((i + 1) % seg)]), {
        mat: 'window', color: [w, w, behind], uv: (p) => [p[0] + r, p[1]], e: [phase, seed], wobble: 0,
      });
      geo.tube(ring.map((p) => [p[0] * 1.06, r + (p[1] - r) * 1.06, 0.05]), 0.055, { closed: true, caps: false, sides: 6, mat: 'fieldstone', color: 0xfff4e0 });
      geo.beam([-r, r, 0.04], [r, r, 0.04], 0.03, 0.03, { mat: frameMat, color: frameTint, up: Z });
      geo.beam([0, 0, 0.04], [0, w, 0.04], 0.03, 0.03, { mat: frameMat, color: frameTint, up: Z });
      return;
    }
    const x0 = -w / 2, x1 = w / 2;
    geo.quad([x0, 0, 0.02], [x1, 0, 0.02], [x1, h, 0.02], [x0, h, 0.02], {
      mat: 'window', color: [w, h, behind], uv: [[0, 0], [w, 0], [w, h], [0, h]], e: [phase, seed], wobble: 0,
    });
    // A frame is a few short timbers and a town has thousands of them: one length each, and the
    // glazing bars (two fingers thick) square and without end faces, which lie against the frame.
    const fo = { mat: frameMat, color: frameTint, up: Z, segs: 1 };
    const bar = { ...fo, chamfer: 0, caps: false };
    const fw = 0.085;
    geo.beam([x0 - fw / 2, -0.02, 0.04], [x0 - fw / 2, h + 0.02, 0.04], fw, 0.08, fo);
    geo.beam([x1 + fw / 2, -0.02, 0.04], [x1 + fw / 2, h + 0.02, 0.04], fw, 0.08, fo);
    geo.beam([x0 - fw, h + fw / 2, 0.045], [x1 + fw, h + fw / 2, 0.045], 0.09, fw + 0.03, fo);
    const cols = o.cols ?? 2, rows = o.rows ?? 2;
    // The plain way a window keeps one upright and one cross bar: the leading is in the glass itself.
    for (let i = 1; i < cols; i++) { if (geo.lean && i !== Math.ceil(cols / 2)) continue; const x = x0 + (w * i) / cols; geo.beam([x, 0, 0.035], [x, h, 0.035], 0.04, 0.035, bar); }
    for (let j = 1; j < rows; j++) { if (geo.lean && j !== Math.ceil(rows / 2)) continue; const y = (h * j) / rows; geo.beam([x0, y, 0.035], [x1, y, 0.035], 0.035, 0.04, bar); }
    geo.box(0, -0.05, 0.08, w + 0.3, 0.09, 0.22, { mat: 'flagstone', color: TINT.sill, skip: ['-z'] });
    if (o.shutters) {
      const sw = w / 2 + 0.02;
      for (const s of [-1, 1]) {
        const cx = s * (w / 2 + fw + sw / 2 + 0.02);
        geo.box(cx, h / 2, 0.035, sw, h + 0.04, 0.035, { mat: 'planks', color: o.shutters });
        geo.box(cx, h * 0.22, 0.06, sw - 0.04, 0.05, 0.02, { mat: 'planks', color: o.shutters });
        geo.box(cx, h * 0.78, 0.06, sw - 0.04, 0.05, 0.02, { mat: 'planks', color: o.shutters });
      }
    }
    if (o.box) {
      geo.box(0, -0.24, 0.17, w + 0.2, 0.2, 0.24, { mat: 'planks', color: TINT.timber });
      geo.box(0, -0.15, 0.17, w + 0.14, 0.03, 0.18, { mat: 'soil', color: 0x8a7a6a });
    }
  });
  if (!o.round && o.stain !== false && !geo.lean) {
    // Where the sill ends, the rain it sheds runs down the wall and leaves the dirt behind. Not
    // past the foot of the storey the window stands in: below it there may be no wall.
    const top = o.box ? -0.37 : -0.1, len = Math.min(0.75, at[1] + top - 0.12), z = 0.006 - (f.proud || 0);
    if (len > 0.15) {
      const hw = w / 2 + 0.15, strong = 0.35 + 0.65 * seed;
      const xs = [-hw - 0.14, -hw, -hw + 0.14, 0, hw - 0.14, hw, hw + 0.14];
      // What is left of the wall's colour at the top of each column; the streaks hang from the sill's two ends.
      const keep = [1, 1 - 0.38 * strong, 0.92, 0.94, 0.92, 1 - 0.38 * strong * (0.5 + phase), 1];
      const rows = [[top, 1], [top - len * 0.4, 0.45], [top - len, 0]];
      const P = [], C = [], faces = [];
      for (const [y, k] of rows) for (let i = 0; i < xs.length; i++) { P.push([xs[i], y, z]); const v = 1 - (1 - keep[i]) * k; C.push([v, v, v]); }
      for (let j = 0; j < rows.length - 1; j++) {
        for (let i = 0; i < xs.length - 1; i++) { const a = j * xs.length + i; faces.push([a + xs.length, a + xs.length + 1, a + 1, a]); }
      }
      geo.mesh(P, faces, { mat: 'stain', colors: C, uv: (p) => [p[0] + seed * 7, p[1]], smooth: true });
    }
  }
  geo.pop();
  // The light a lit window throws on the wall and the ground is registered here (world-space
  // light map in pbr.js): the pane is w by h at `origin` in the current transform, facing
  // f.normal, and lights up by `phase` and `seed` exactly as the glass shader decides.
  return { origin, w, h, normal: f.normal, phase, seed };
}

// A strap hinge: the strap with its leaf-shaped end, and the pin it hangs on. From x0 (at the jamb) to x1.
function strapHinge(geo, x0, x1, y, z, o) {
  geo.box((x0 + x1) / 2, y, z, Math.abs(x1 - x0), 0.042, 0.012, o);
  geo.pushTRS([x1, y, z], [0, 0, Math.PI / 4]);
  geo.box(0, 0, 0, 0.066, 0.066, 0.012, o);
  geo.pop();
  geo.box(x0, y, z + 0.006, 0.032, 0.1, 0.03, o);
}

// A ring to pull the door to, hanging from a boss on a back plate.
function ringHandle(geo, x, y, z, o, r = 0.052) {
  geo.box(x, y + r * 0.6, z, 0.07, 0.13, 0.008, o);
  const ring = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ring.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.016 + (1 - Math.sin(a)) * 0.007]); }
  geo.tube(ring, 0.0085, { ...o, sides: 4, closed: true, caps: false });
}

// A number that belongs to a place: the same door always gets the same room behind its glass.
const placeHash = (p, k = 1) => { const v = Math.sin(p[0] * 12.9898 * k + p[1] * 4.1414 + p[2] * 78.233) * 43758.5453; return v - Math.floor(v); };

/**
 * A door in a stone surround. `at` is [x of its centre along the wall, y of the threshold].
 * o: { w, h, tint, arched,
 *      kind   'plank': boards held by ledges and a brace, on strap hinges (two leaves when wider than 1.7 m);
 *             'panel': stiles, rails and sunk panels; 'glazed': the same with lights in the upper half
 *             (an arched door is always of planks),
 *      trim   colour of the ledges or of the sunk panels (default: a shade of the tint),
 *      phase  when the light behind a glazed door comes on (see the window material) }
 */
export function doorOn(world, f, at, o = {}) {
  ensureMaterials(world);
  const { geo } = world;
  const w = o.w ?? 1.05, h = o.h ?? 2.05, tint = o.tint ?? TINT.door;
  const kind = o.arched ? 'plank' : (o.kind ?? 'plank');
  if (!['plank', 'panel', 'glazed'].includes(kind)) throw new Error(`arch.js: no door of kind "${kind}"; there are plank, panel and glazed`);
  const base = toLinear(tint);
  // Painted doors (green, slate blue, teal, oxblood) use `paint` so dark oak planks don't crush them to black;
  // bare wood doors stay on `planks` with lifted grain visibility.
  const isPainted = base[1] > base[0] * 0.9 || base[2] > base[1] * 0.9 || base[0] > base[1] * 2.1;
  const doorMat = isPainted ? 'paint' : 'planks';
  const origin = [f.origin[0] + f.right[0] * at[0], f.origin[1] + at[1], f.origin[2] + f.right[2] * at[0]];
  geo.push(frameMatrix(origin, f.right, Y, f.normal));
  const seed = placeHash(geo.toWorld([0, 0, 0]));
  geo.samePiece(() => {
    // The whole door stands 7 cm out from the wall: a base course runs along the wall's foot, and a
    // door set in the wall's own plane would be buried in it to the knee.
    const hw = w / 2, zl = 0.12, sy = o.arched ? h - hw : h;
    // Where boots and rain reach, the paint has gone and the wood shows grey.
    const worn = base.map((v, i) => v * 0.55 + [0.32, 0.29, 0.25][i] * 0.45);
    const rows = [0, 0.32, Math.min(1.0, sy * 0.6), sy];
    geo.grid(2, 3, (u, v) => [(u - 0.5) * w, rows[Math.round(v * 3)], zl], {
      mat: doorMat, wobble: 0, uvFn: (u, v) => [u * w + seed * 3, rows[Math.round(v * 3)]],
      colors: (p) => (p[1] < 0.01 ? worn : base),
    });
    if (o.arched) {
      const arc = [];
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; arc.push([Math.cos(a) * hw, sy + Math.sin(a) * hw, zl]); }
      geo.mesh([[0, sy, zl], ...arc], arc.slice(1).map((_, i) => [0, 1 + i, 2 + i]), { mat: doorMat, color: base, wobble: 0, uv: (p) => [p[0] + hw + seed * 3, p[1]] });
    }
    // Nothing on the door takes part in the slow wobble: its parts lie millimetres apart and must stay in their order.
    const io = { mat: 'iron', color: TINT.iron, wobble: 0 };
    if (kind === 'plank') {
      const trim = o.trim !== undefined ? toLinear(o.trim) : base.map((v) => v * 0.78);
      const lo = { mat: doorMat, color: trim, wobble: 0 };
      const leaves = w > 1.7 ? [[-hw, -0.008, 1], [0.008, hw, -1]] : [[-hw, hw, 1]];
      const ledges = [0.26, sy - (o.arched ? 0.06 : 0.3)];
      for (const [x0, x1, hinge] of leaves) {
        // hinge: +1 hangs on its left edge, -1 on its right.
        const xh = hinge > 0 ? x0 : x1, xo = hinge > 0 ? x1 : x0;
        for (const y of [...ledges, (ledges[0] + ledges[1]) / 2]) geo.box((x0 + x1) / 2, y, zl + 0.011, x1 - x0 - 0.07, 0.115, 0.022, lo);
        if (!o.arched) {
          // The brace runs up from the hinge side: it carries the latch side of the door.
          geo.beam([xh + hinge * 0.1, ledges[0] + 0.075, zl + 0.01], [xo - hinge * 0.1, (ledges[0] + ledges[1]) / 2 - 0.075, zl + 0.01], 0.1, 0.02, { ...lo, up: Z, chamfer: 0, segs: 1 });
          geo.beam([xh + hinge * 0.1, (ledges[0] + ledges[1]) / 2 + 0.075, zl + 0.01], [xo - hinge * 0.1, ledges[1] - 0.075, zl + 0.01], 0.1, 0.02, { ...lo, up: Z, chamfer: 0, segs: 1 });
        }
        for (const y of ledges) strapHinge(geo, xh + hinge * 0.01, xh + hinge * Math.min(x1 - x0 - 0.12, 0.68), y, zl + 0.028, io);
        ringHandle(geo, xo - hinge * 0.15, 1.0, zl + 0.027, io);
      }
      if (leaves.length > 1) geo.box(0, sy / 2, zl + 0.002, 0.016, sy, 0.004, { mat: 'paint', color: 0x0e0b09, wobble: 0 });
    } else {
      // Stiles and rails stand proud of the panels they hold.
      const panel = o.trim !== undefined ? toLinear(o.trim) : base.map((v) => v * 0.78);
      const fo = { mat: doorMat, color: base, wobble: 0 }, zf = zl + 0.02, st = 0.105, lock = 0.92;
      for (const sx of [-1, 1]) geo.box(sx * (hw - st / 2), h / 2, zf, st, h, 0.04, fo);
      for (const [y, t] of [[0.1, 0.2], [lock, 0.15], [h - 0.055, 0.11]]) geo.box(0, y, zf, w - 2 * st, t, 0.04, fo);
      geo.box(0, (0.2 + lock - 0.075) / 2, zf, 0.09, lock - 0.275, 0.04, fo);
      const top = [lock + 0.075, h - 0.11], pw = (w - 2 * st - 0.09) / 2;
      geo.box(0, (top[0] + top[1]) / 2, zf, 0.09, top[1] - top[0], 0.04, fo);
      for (const sx of [-1, 1]) {
        const cx = sx * (0.045 + pw / 2);
        geo.box(cx, (0.2 + lock - 0.075) / 2, zl + 0.003, pw, lock - 0.275, 0.006, { mat: doorMat, color: panel, wobble: 0 });
        if (kind === 'glazed') {
          const x0 = cx - pw / 2, y0 = top[0], ph = top[1] - top[0];
          geo.quad([x0, y0, zl + 0.004], [x0 + pw, y0, zl + 0.004], [x0 + pw, y0 + ph, zl + 0.004], [x0, y0 + ph, zl + 0.004], {
            mat: 'window', color: [pw, ph, 1], uv: [[0, 0], [pw, 0], [pw, ph], [0, ph]], wobble: 0,
            e: [o.phase ?? (world.cityGlass ? cityHour(placeHash([seed, sx, 1], 7)) : 0.2 + 0.5 * placeHash([seed, sx, 1], 7)), seed],
          });
        } else geo.box(cx, (top[0] + top[1]) / 2, zl + 0.003, pw, top[1] - top[0], 0.006, { mat: doorMat, color: panel, wobble: 0 });
      }
      // A knob on its rose, and the keyhole under it.
      geo.blob([hw - st / 2, lock + 0.1, zf + 0.021], 0.036, { ...io, detail: 1, lump: 0, scale: [1, 1, 0.22] });
      geo.blob([hw - st / 2, lock + 0.1, zf + 0.05], 0.03, { mat: 'paint', color: 0xb8892e, detail: 1, lump: 0 });
      geo.box(hw - st / 2, lock - 0.02, zf + 0.021, 0.022, 0.055, 0.004, io);
    }
    // Stone surround, deep enough that the door stands back in it.
    // It reaches back into the wall, so nothing shows between it and the plaster above the base course.
    const so = { mat: 'freestone', color: 0xf4ead8, up: Z }, zs = 0.105, ds = 0.25;
    geo.beam([-hw - 0.1, 0, zs], [-hw - 0.1, sy, zs], 0.2, ds, so);
    geo.beam([hw + 0.1, 0, zs], [hw + 0.1, sy, zs], 0.2, ds, so);
    if (o.arched) {
      const arc = [];
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; arc.push([Math.cos(a) * (hw + 0.1), sy + Math.sin(a) * (hw + 0.1), zs]); }
      geo.sweep([[-0.1, -ds / 2], [0.1, -ds / 2], [0.1, ds / 2], [-0.1, ds / 2]], arc, { mat: 'freestone', color: 0xf4ead8, up: Z });
    } else geo.beam([-hw - 0.2, h + 0.1, zs], [hw + 0.2, h + 0.1, zs], 0.2, ds, so);
    geo.box(0, -0.06, 0.32, w + 0.5, 0.12, 0.6, { mat: 'flagstone', color: 0xffffff, chamfer: 0.02 });
  });
  geo.pop();
}

/**
 * A lantern. kind 'wall': on a bracket from a wall point `pos` with outward `normal`;
 * kind 'post': on a post standing at pos (x, z on the ground).
 * Registers the lamp with the world and returns its record.
 */
export function lantern(world, { id, pos, normal = Z, kind = 'wall', story = false, lit = false, height = 2.7, radius = 11 }) {
  const { geo } = world;
  const io = { mat: 'iron', color: TINT.iron };
  let c; // centre of the lantern body, in the current transform
  if (kind === 'wall') {
    const n = normal;
    const tip = [pos[0] + n[0] * 0.42, pos[1] + 0.12, pos[2] + n[2] * 0.42];
    geo.tube([pos, [pos[0] + n[0] * 0.2, pos[1] + 0.2, pos[2] + n[2] * 0.2], tip], 0.016, { ...io, sides: 6 });
    geo.box(pos[0] + n[0] * 0.01, pos[1], pos[2] + n[2] * 0.01, 0.1, 0.22, 0.1, io);
    c = [tip[0], tip[1] - 0.2, tip[2]];
  } else {
    const g = pos[1] ?? 0;
    geo.cylinder(pos[0], g - 0.2, pos[2], 0.07, 0.045, height + 0.2, { ...io, segs: 8 });
    geo.cylinder(pos[0], g - 0.05, pos[2], 0.13, 0.08, 0.3, { ...io, segs: 8 });
    geo.tube([[pos[0], g + height, pos[2]], [pos[0] + 0.12, g + height + 0.22, pos[2]], [pos[0] + 0.34, g + height + 0.2, pos[2]]], 0.02, { ...io, sides: 6 });
    c = [pos[0] + 0.34, g + height + 0.0, pos[2]];
  }
  // Cage: base, four posts, a pitched cap with a ring.
  const s = 0.085, hh = 0.13;
  geo.box(c[0], c[1] - hh - 0.012, c[2], 2 * s + 0.03, 0.024, 2 * s + 0.03, io);
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    geo.beam([c[0] + dx * s, c[1] - hh, c[2] + dz * s], [c[0] + dx * s, c[1] + hh, c[2] + dz * s], 0.014, 0.014, { ...io, chamfer: 0 });
  }
  geo.lathe([[s * 1.75, 0], [s * 0.5, 0.11], [0.02, 0.14]], { at: [c[0], c[1] + hh, c[2]], segs: 4, crease: 0, ...io });
  geo.tube([[c[0], c[1] + hh + 0.14, c[2]], [c[0], c[1] + hh + 0.2, c[2]]], 0.01, { ...io, sides: 5 });

  // The glowing panes are a separate mesh, so each lantern can be lit on its own.
  const wc = geo.toWorld(c);
  const mat = pbr({
    color: 0x2a2a28, roughness: 0.25, macro: 0, vertexColors: false, aoGbuffer: 0,
    emissive: new THREE.Color(26, 13.5, 4.2), emissiveIntensity: 0,
  });
  const flame = new THREE.Mesh(withAux(new THREE.BoxGeometry(2 * s - 0.01, 2 * hh - 0.01, 2 * s - 0.01)), mat);
  flame.position.set(wc[0], wc[1], wc[2]);
  flame.rotation.y = Math.atan2(geo.matrix.elements[8], geo.matrix.elements[0]);
  world.add(flame);
  return world.lamp({ id, pos: wc, radius, story, lit, flame, reach: [wc[0], 0, wc[2]] });
}

// ---------------------------------------------------------------- larger parts

/** A stone chimney stack against a gable, tapering upwards, with a cap and two pots. */
export function chimney(world, { x, z, y0 = -0.3, top, w = 1.5, d = 0.85, mat = 'pebble' }) {
  const { geo } = world;
  const hw = w / 2, hd = d / 2;
  const sec = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  const shoulder = y0 + (top - y0) * 0.45;
  geo.sweep(sec, [[x, y0, z], [x, shoulder, z], [x, shoulder + 0.9, z], [x, top, z]], {
    mat, color: 0xffffff, up: Z, caps: 'end',
    scale: (_t, i) => (i < 2 ? [1, 1] : [0.62, 0.86]),
    ao: (p) => 0.65 + 0.35 * smoothstep(0, 1.5, p[1] - geo.toWorld([x, y0, z])[1]),
  });
  geo.box(x, top + 0.07, z, w * 0.62 + 0.2, 0.14, d * 0.86 + 0.2, { mat: 'flagstone', color: 0xe6dccb, chamfer: 0.02 });
  for (const s of [-1, 1]) {
    geo.lathe([[0.13, 0], [0.11, 0.3], [0.14, 0.34], [0.13, 0.42]], { at: [x + s * w * 0.15, top + 0.14, z], segs: 10, mat: 'paint', color: TINT.pot, capTop: true });
  }
  world.emitters.push({ kind: 'smoke', pos: geo.toWorld([x - w * 0.15, top + 0.6, z]), strength: 1 });
}

/** A round turret with a conical shake roof. */
export function turret(world, { x, z, r = 1.5, h = 4.4, roofH = 3.4, tint = TINT.cream }) {
  const { geo } = world;
  const y0 = geo.toWorld([x, 0, z])[1];
  geo.lathe([[r + 0.07, -0.4], [r + 0.07, 0.75], [r + 0.02, 0.82]], { at: [x, 0, z], segs: 24, mat: 'fieldstone', color: 0xffffff, ao: 0.75 });
  geo.lathe([[r, 0.8], [r, h]], { at: [x, 0, z], segs: 24, mat: 'stucco', color: tint, ao: wallAO(y0, h) });
  // The boards under the eave. A profile that runs outwards faces down as the lathe draws it.
  geo.lathe([[r - 0.02, h - 0.02], [r + 0.46, h - 0.14]], { at: [x, 0, z], segs: 24, mat: 'planks', color: TINT.timberDark, ao: 0.5 });
  geo.lathe([[r + 0.48, h - 0.16], [r + 0.36, h + 0.1], [r * 0.6, h + roofH * 0.46], [r * 0.26, h + roofH * 0.8], [0.04, h + roofH]], {
    at: [x, 0, z], segs: 24, mat: 'shakes', color: TINT.shake, crease: 60, wobble: 0.025,
  });
  geo.tube([[x, h + roofH - 0.05, z], [x, h + roofH + 0.45, z]], 0.018, { mat: 'iron', color: TINT.iron, sides: 5 });
  geo.blob([x, h + roofH + 0.5, z], 0.06, { mat: 'iron', color: TINT.iron, detail: 1, lump: 0 });
}

/**
 * A fieldstone entry porch standing against a wall at z = zWall and reaching d towards +z,
 * with an arched opening in its gabled front.
 */
export function porch(world, { x, zWall, w = 2.7, d = 1.9, h = 2.35, gable = 1.25, archW = 1.5, archH = 2.15 }) {
  const { geo } = world;
  const t = 0.4, r = archW / 2, sy = archH - r;
  const poly = [[-w / 2, 0], [-r, 0], [-r, sy]];
  for (let i = 9; i >= 1; i--) { const a = (i / 10) * Math.PI; poly.push([Math.cos(a) * r, sy + Math.sin(a) * r]); }
  poly.push([r, sy], [r, 0], [w / 2, 0], [w / 2, h], [0, h + gable], [-w / 2, h]);
  const y0 = geo.toWorld([x, 0, zWall])[1];
  const ao = wallAO(y0, h + gable);
  geo.pushTRS([x, 0, zWall + d - t]);
  geo.extrude(poly, t, { mat: 'fieldstone', color: 0xffffff, back: true, ao });
  // Arch stones, proud of the wall: wedges that close up against one another, a taller keystone
  // in the middle, and long and short stones down the jambs.
  const n = 11, at = (a, rad) => [Math.cos(a) * rad, sy + Math.sin(a) * rad];
  geo.pushTRS([0, 0, t]);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI + 0.01, a1 = ((i + 1) / n) * Math.PI - 0.01, key = i === (n - 1) / 2;
    const ro = r + (key ? 0.38 : 0.3 - (i % 2) * 0.035);
    geo.extrude([at(a0, r - 0.02), at(a0, ro), at(a1, ro), at(a1, r - 0.02)], key ? 0.13 : 0.1, { mat: 'freestone', color: i % 2 ? 0xf2e6d2 : 0xe7d9c2 });
  }
  for (const s of [-1, 1]) {
    const rows = Math.max(1, Math.floor(sy / 0.36)), hs = sy / rows;
    for (let j = 0; j < rows; j++) {
      const len = j % 2 ? 0.2 : 0.3;
      geo.box(s * (r - 0.02 + len / 2), (j + 0.5) * hs, 0.045, len, hs - 0.012, 0.09, { mat: 'freestone', color: j % 2 ? 0xe7d9c2 : 0xf2e6d2 });
    }
  }
  geo.pop();
  geo.pop();
  for (const s of [-1, 1]) {
    geo.box(x + s * (w / 2 - t / 2), h / 2 - 0.2, zWall + (d - t) / 2, t, h + 0.4, d - t, { mat: 'fieldstone', color: 0xffffff, ao });
  }
  geo.box(x, 0.02, zWall + d / 2, w - 2 * t, 0.1, d + 0.5, { mat: 'flagstone', color: 0xffffff });
  // Its own little roof, ridge running back into the house.
  geo.pushTRS([x, 0, zWall + d / 2 - 0.1], [0, Math.PI / 2, 0]);
  gableRoof(world, { L: d + 0.75, d: w, H: h, pitch: Math.atan2(gable, w / 2) * 180 / Math.PI, ov: 0.3, sag: 0.03 });
  geo.pop();
}

/**
 * A low wall of rough stone along a path of [x, z] points, with a collider per segment: big
 * stones roughly bedded, mossy, and capped with flat stones laid one by one, no two of a length
 * or quite level. `tint` colours the stone.
 */
export function stoneWall(world, pts, { h = 0.95, t = 0.42, tint = 0xfff8ec } = {}) {
  const { geo } = world;
  const path = pts.map(([x, z]) => [x, world.heightAt(x, z) - 0.3, z]);
  geo.sweep([[-t / 2, 0], [t / 2, 0], [t / 2 * 0.86, h + 0.3], [-t / 2 * 0.86, h + 0.3]], path, {
    mat: 'rubble', color: tint, up: Y, caps: true, wobble: 0.03,
    ao: (p) => 0.6 + 0.4 * smoothstep(0, 0.8, p[1] - world.heightAt(p[0], p[2])),
  });
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(1, Math.round(len / 0.62));
    let u = 0;
    for (let k = 0; k < n; k++) {
      // Lengths from a place hash, not from the world's generator: a wall must not change what is built after it.
      const j = placeHash([a[0] + k * 1.7, i * 3.1, a[2]]), u1 = k === n - 1 ? 1 : u + (1 / n) * (0.75 + 0.5 * j);
      const p = (v) => [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v + h + 0.3 + 0.045 + 0.02 * j, a[2] + (b[2] - a[2]) * v];
      geo.beam(p(u + 0.012 / len), p(Math.min(1, u1) - 0.012 / len), t + 0.06 + 0.05 * j, 0.09 + 0.03 * j, { mat: 'flagstone', color: j > 0.5 ? 0xd9d3bd : 0xc6c6a6, up: Y, chamfer: 0.02, segs: 1, wobble: 0.025 });
      u = u1;
      if (u >= 1) break;
    }
  }
  for (let i = 0; i < pts.length - 1; i++) world.collideWall(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], t + 0.1, h);
}

/** A roofed draw-well. */
export function well(world, { x, z }) {
  const { geo } = world;
  const y = world.heightAt(x, z);
  geo.pushTRS([x, y, z]);
  geo.lathe([[1.0, -0.3], [1.0, 0.82], [0.92, 0.9], [0.72, 0.9], [0.72, 0.2]], { segs: 18, mat: 'fieldstone', color: 0xffffff, ao: 0.8 });
  geo.lathe([[0.0, 0.25], [0.72, 0.25]], { segs: 18, mat: 'iron', color: 0x0b1418 });
  const po = { mat: 'timber', color: TINT.timber, up: X };
  for (const s of [-1, 1]) geo.beam([s * 0.95, 0.4, 0], [s * 0.95, 2.5, 0], 0.14, 0.14, po);
  geo.beam([-1.05, 1.75, 0], [1.05, 1.75, 0], 0.1, 0.1, { ...po, up: Y });
  geo.tube([[0, 1.75, 0], [0, 1.15, 0]], 0.012, { mat: 'iron', color: 0x6a5a48, sides: 5 });
  geo.lathe([[0.13, 0], [0.16, 0.26], [0.17, 0.28]], { at: [0, 0.88, 0], segs: 10, mat: 'planks', color: TINT.timber });
  gableRoof(world, { L: 2.6, d: 1.5, H: 2.45, pitch: 42, ov: 0.25, sag: 0.03 });
  geo.pop();
  world.collideCircle(x, z, 1.15, 1);
}

// ---------------------------------------------------------------- storeys, jetties, dormers
//
// What a town house needs on top of the cottage kit: wall panels that start at
// any height, half-timbering laid out in bays, a jetty that carries an
// overhanging upper floor, a roof that can stand between party walls, dormers.

const framePoint = (f, x, y) => [f.origin[0] + f.right[0] * x, f.origin[1] + y, f.origin[2] + f.right[2] * x];

// Geo.sweep() winds what it makes inside out: of a beam, a tube or a chamfered box the far
// inner faces are what shows. On the older parts above that passes, but a timber bedded in a
// wall then disappears behind it. The parts below turn theirs right side out. The probe asks
// the builder which way it winds, so this stays right once sweep() itself is repaired.
export const SWEPT = (() => {
  const g = new Geo();
  g.set({ wobble: 0 });
  g.beam([0, 0, 0], [0, 1, 0], 0.2, 0.2, { chamfer: 0, caps: false, segs: 1 });
  const d = g.buckets.values().next().value.data;
  // The first vertex's normal should point away from the beam's axis.
  return d[0] * d[3] + d[2] * d[5] < 0 ? { flip: true } : {};
})();

/**
 * A rectangular wall panel on the wall frame f, its lower left corner at (x0, y0) in the frame.
 * o: { mat, tint, uvOffset, ground (it stands on the ground: darker towards the foot),
 *      eaves (something overhangs its top: darker there) }
 */
export function wallRect(world, f, x0, y0, w, h, o = {}) {
  const { geo } = world;
  const origin = framePoint(f, x0, y0);
  const yw = geo.toWorld(origin)[1];
  const uo = o.uvOffset || [0, 0];
  const ao = (p) => (o.ground ? 0.6 + 0.4 * smoothstep(0, 1.3, p[1] - yw) : 1)
    * (o.eaves ? 1 - 0.32 * smoothstep(h - 0.8, h + 0.1, p[1] - yw) : 1);
  geo.push(frameMatrix(origin, f.right, Y, f.normal));
  // Drawn the plain way a wall is a few large sheets: enough rows to carry the shade at its foot and under the eaves.
  const cell = geo.lean ? 2.8 : 0.9;
  geo.grid(Math.max(1, Math.round(w / cell)), Math.max(geo.lean && (o.ground || o.eaves) ? 2 : 1, Math.round(h / cell)), (u, v) => [u * w, v * h, 0], {
    mat: o.mat || 'stucco', color: o.tint ?? TINT.cream, smooth: false,
    // Measured from the frame's origin, so the texture runs on from one storey into the next.
    uvFn: (u, v) => [u * w + x0 + uo[0], v * h + y0 + uo[1]], ao,
  });
  geo.pop();
}

/**
 * The triangle of a gable on the wall frame f: its base w wide from (x0, y0), the apex `rise`
 * above the middle. `o.drop` lowers its sloping edges, as in gablePanel().
 */
export function wallGable(world, f, x0, y0, w, rise, o = {}) {
  const { geo } = world;
  const uo = o.uvOffset || [0, 0];
  geo.push(frameMatrix(framePoint(f, x0, y0), f.right, Y, f.normal));
  const nx = geo.lean ? 2 : Math.max(2, Math.round(w / 0.9) & ~1), rows = geo.lean ? 2 : Math.max(2, Math.round(rise / 0.8));
  const P = [], faces = [], row = nx + 1;
  for (let j = 0; j <= rows; j++) {
    const half = (w / 2) * (1 - j / rows) + 0.001;
    for (let i = 0; i <= nx; i++) P.push([w / 2 + (i / nx - 0.5) * 2 * half, (j / rows) * rise - (j ? o.drop || 0 : 0), 0]);
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < nx; i++) faces.push([j * row + i, j * row + i + 1, (j + 1) * row + i + 1, (j + 1) * row + i]);
  }
  geo.mesh(P, faces, {
    mat: o.mat || 'stucco', color: o.tint ?? TINT.cream, uv: (p) => [p[0] + x0 + uo[0], p[1] + y0 + uo[1]], ao: o.ao ?? 0.92,
  });
  geo.pop();
}

// A timber lying on the wall whose frame is current: from a to b ([x, y] in the wall), `width`
// wide, bedded in the wall and standing `proud` of it.
function timberOn(geo, a, b, width, tint, proud = 0.06) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  // Hewn by hand from whatever tree came: no two of one width, none of them true along its length.
  const h1 = placeHash([a[0] * 1.3 + b[0], a[1] + b[1] * 1.7, width * 9]), h2 = placeHash([b[0] * 2.1 - a[0], b[1] + a[1] * 0.7, width * 5]);
  const wide = width * (0.9 + 0.24 * h1);
  // The lesser timbers are a little out of true as well; sills, plates and posts keep the frame square.
  if (L >= 0.7 && width < 0.17) {
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, ja = (h1 - 0.5) * 0.03, jb = (h2 - 0.5) * 0.03;
    a = [a[0] + nx * ja, a[1] + ny * ja]; b = [b[0] + nx * jb, b[1] + ny * jb];
  }
  geo.beam([a[0], a[1], proud - 0.05], [b[0], b[1], proud - 0.05], wide, 0.1, {
    ...SWEPT, mat: 'timber', color: tint, up: Z, rough: 0.3, segs: Math.max(1, Math.round(L / 2.2)),
    // Studs and struts go without the eased edges of the main timbers: nobody sees them, and they are many.
    ...(width < 0.14 ? { chamfer: 0 } : {}),
    // Only sills and plates end in the open, at a house's corner; every other timber ends against one of them.
    caps: width >= 0.175,
  });
  // An oak peg through each joint, its head left a little proud.
  if (L < 0.7 || geo.lean) return;
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, r = 0.017, z = proud + 0.004;
  for (const t of [0.085, L - 0.085]) {
    const x = a[0] + ux * t, y = a[1] + uy * t;
    geo.quad([x - r, y, z], [x, y - r, z], [x + r, y, z], [x, y + r, z], { mat: 'timber', color: 0x4a3a2c });
  }
}

/** One timber lying on the wall frame f, from a to b ([x, y] in the wall), `width` wide. */
export function timberPiece(world, f, a, b, width, tint = TINT.timber) {
  const { geo } = world;
  geo.push(frameMatrix(f.origin, f.right, Y, f.normal));
  timberOn(geo, a, b, width, tint);
  geo.pop();
}

/** The clear spans [a, b] between the posts of a wall w wide framed in n bays by timberBays(). */
export function bayEdges(w, n) {
  const bw = w / n, out = [];
  for (let i = 0; i < n; i++) {
    out.push([i === 0 ? 0.2 : i * bw + 0.085, i === n - 1 ? w - 0.2 : (i + 1) * bw - 0.085]);
  }
  return out;
}

/**
 * Half-timbering for one storey of a wall: sill, plate, a rail at window-sill height, posts
 * between the bays and a figure in each bay.
 *
 * cells, one per bay:
 *   'W'   a window stands on the rail (the caller draws it); `under` says what fills the panel
 *         below: 'saltire' (St Andrew's cross), 'studs' or 'plain'
 *   'X'   a cross above the rail
 *   'B<'  a brace leaning to the left post, 'B>' to the right post (for the end bays)
 *   'S'   a stud
 *   'P'   nothing but the rail
 *   'C'   close studding: two studs to the bay
 *   'Q'   a second rail above the first: square panels
 *   'K<'  a brace that curves up to the left post, 'K>' to the right post
 * Leave the sill out when the storey stands on a jetty: its bressummer is the sill.
 */
export function timberBays(world, f, { x0 = 0, y0 = 0, w, h, cells, rail = 0.8, under = 'saltire', tint = TINT.timber, sill = true, plate = true }) {
  const { geo } = world;
  geo.push(frameMatrix(framePoint(f, x0, y0), f.right, Y, f.normal));
  const m = (a, b, width, proud) => timberOn(geo, a, b, width, tint, proud);
  const n = cells.length, bw = w / n;
  const lo = sill ? 0.18 : 0, hi = plate ? h - 0.18 : h;
  if (sill) m([0, 0.09], [w, 0.09], 0.18);
  if (plate) m([0, h - 0.09], [w, h - 0.09], 0.18);
  for (let i = 0; i <= n; i++) {
    const x = i === 0 ? 0.1 : i === n ? w - 0.1 : i * bw;
    m([x, lo], [x, hi], i === 0 || i === n ? 0.2 : 0.17);
  }
  m([0.2, rail], [w - 0.2, rail], 0.13);
  const r0 = rail - 0.065, r1 = rail + 0.065;
  bayEdges(w, n).forEach(([a, b], i) => {
    const c = cells[i], mid = (a + b) / 2;
    if (c === 'W') {
      if (under === 'saltire') { m([a, lo], [b, r0], 0.11, 0.07); m([a, r0], [b, lo], 0.11, 0.07); }
      else if (under === 'studs') { m([a + (b - a) / 3, lo], [a + (b - a) / 3, r0], 0.11); m([b - (b - a) / 3, lo], [b - (b - a) / 3, r0], 0.11); }
    } else if (c === 'X') {
      m([a, r1], [b, hi], 0.12, 0.07); m([a, hi], [b, r1], 0.12, 0.07);
    } else if (c === 'B<') m([b, lo], [a, hi], 0.14, 0.07);
    else if (c === 'B>') m([a, lo], [b, hi], 0.14, 0.07);
    else if (c === 'S') m([mid, lo], [mid, hi], 0.13);
    else if (c === 'C') { m([a + (b - a) / 3, lo], [a + (b - a) / 3, hi], 0.12); m([b - (b - a) / 3, lo], [b - (b - a) / 3, hi], 0.12); }
    else if (c === 'Q') m([a, (r1 + hi) / 2 + 0.03], [b, (r1 + hi) / 2 + 0.03], 0.11);
    else if (c === 'K<' || c === 'K>') {
      // Cut from a bough that grew bent: it leaves the sill flat and comes up steep under the post's head.
      const from = c === 'K<' ? b : a, to = c === 'K<' ? a : b, top = hi - 0.12;
      const at = (t) => [from + (to - from) * Math.sin((t * Math.PI) / 2), lo + (top - lo) * (1 - Math.cos((t * Math.PI) / 2))];
      for (let i = 0; i < 3; i++) m(at(i / 3), at((i + 1) / 3), 0.15, 0.07);
    }
  });
  geo.pop();
}

/**
 * Timbering for a gable triangle (base w from (x0, y0), apex `rise` above the middle): rafters
 * under the verges, a collar, posts and struts. `window` ({ w }) keeps the middle below the
 * collar clear; leave the tie out when the gable stands on a jetty.
 */
export function timberGable(world, f, { x0 = 0, y0 = 0, w, rise, tint = TINT.timber, tie = true, window = null }) {
  const { geo } = world;
  geo.push(frameMatrix(framePoint(f, x0, y0), f.right, Y, f.normal));
  const m = (a, b, width, proud) => timberOn(geo, a, b, width, tint, proud);
  const c = w / 2, lo = tie ? 0.18 : 0;
  // The rafter's centre line: the verge, moved in so the timber shows below the barge board.
  const drop = 0.2 * Math.hypot(1, rise / c);
  const reach = (y) => c * (1 - (y + drop) / rise);       // half width of the framed triangle at height y
  if (tie) m([0, 0.09], [w, 0.09], 0.18);
  m([c - reach(lo), lo], [c, rise - drop], 0.16);
  m([c + reach(lo), lo], [c, rise - drop], 0.16);
  const yc = rise * 0.5;
  m([c - reach(yc), yc], [c + reach(yc), yc], 0.14);
  if (window) {
    const hw = window.w / 2 + 0.16;
    m([c - hw, lo], [c - hw, yc - 0.07], 0.13);
    m([c + hw, lo], [c + hw, yc - 0.07], 0.13);
  } else m([c, lo], [c, yc - 0.07], 0.16);
  for (const s of [-1, 1]) {
    const x = c + s * c * 0.6, top = rise * 0.4 - drop;
    if (top > lo + 0.35) m([x, lo], [x, top], 0.12);
    // Struts from the collar up towards the apex.
    m([c + s * reach(yc) * 0.72, yc + 0.07], [c + s * 0.05, yc + (rise - drop - yc) * 0.62], 0.11, 0.07);
  }
  m([c, yc + 0.07], [c, rise - drop - 0.12], 0.14);
  geo.pop();
}

/**
 * A jetty: what carries an upper floor that stands out over the wall below. Drawn on the lower
 * wall's frame f, with y the floor level of the storey above (in that frame): a wall plate,
 * joist ends, the bressummer lying on them, boards between, and a curved bracket at each of
 * `brackets` (positions along the wall). Under a bracket stands a post (`posts`, for a framed
 * wall) or a stone corbel (for masonry). `ends` lengthens the bressummer past the wall's ends.
 */
export function jetty(world, f, { x0 = 0, y, w, out, tint = TINT.timber, brackets = [], posts = true, postFoot = 0.45, ends = [0.04, 0.04] }) {
  const { geo } = world;
  geo.push(frameMatrix(framePoint(f, x0, 0), f.right, Y, f.normal));
  const to = { ...SWEPT, mat: 'timber', color: tint };
  const jh = 0.17;
  // Seen from the street below: the floor boards between the joists.
  geo.quad([0, y - 0.03, 0], [w, y - 0.03, 0], [w, y - 0.03, out], [0, y - 0.03, out], { mat: 'planks', color: TINT.timberDark, ao: 0.5, wobble: 0 });
  geo.beam([0, y - jh - 0.09, 0.02], [w, y - jh - 0.09, 0.02], 0.18, 0.12, { ...to, up: Z, rough: 0.14, segs: Math.max(1, Math.round(w / 1.4)) });
  const n = Math.max(2, Math.round(w / (geo.lean ? 1.16 : 0.58)));
  const xs = [];
  for (let i = 0; i <= n; i++) xs.push(0.09 + (i / n) * (w - 0.18));
  // Joist ends: many, small and in the shade of the floor they carry, so square.
  for (const x of xs) geo.beam([x, y - jh / 2, -0.02], [x, y - jh / 2, out + 0.03], 0.13, jh, { ...to, up: Y, segs: 1, chamfer: 0, caps: 'end' });
  geo.beam([-ends[0], y + 0.11, out - 0.06], [w + ends[1], y + 0.11, out - 0.06], 0.22, 0.2, { ...to, up: Z, rough: 0.14, segs: Math.max(1, Math.round(w / 1.4)) });
  const hb = Math.min(0.8, Math.max(0.5, out * 1.9));
  for (const want of brackets) {
    // A bracket carries a joist, so it stands under the nearest one.
    const x = xs.reduce((best, v) => (Math.abs(v - want) < Math.abs(best - want) ? v : best), xs[0]);
    const poly = [[0, -hb], [0.07, -hb]];
    for (let i = 1; i < 6; i++) {
      const th = (i / 6) * Math.PI / 2;
      poly.push([0.07 + (out - 0.07) * (1 - Math.cos(th)), -hb + (hb - 0.08) * Math.sin(th)]);
    }
    poly.push([out, -0.08], [out, 0], [0, 0]);
    geo.push(frameMatrix([x + 0.055, y - jh, 0], Z, Y, NX));
    geo.extrude(poly, 0.11, { mat: 'timber', color: tint, back: true });
    geo.pop();
    if (posts) geo.beam([x, postFoot, 0.01], [x, y - jh - hb + 0.03, 0.01], 0.16, 0.1, { ...to, up: Z, rough: 0.16 });
    else geo.box(x, y - jh - hb - 0.07, 0.07, 0.22, 0.16, 0.16, { ...SWEPT, mat: 'ashlar', color: 0xf2e6d2, chamfer: 0.02 });
  }
  geo.pop();
}

/**
 * The section of a pitched roof over a span d on walls of height H, as gableRoof() draws it:
 * `rise`, the height yAt(s) of the surface at horizontal distance s from the ridge, its
 * inverse sAt(y), and the slope's reach S (half the span plus the eaves overhang).
 */
export function roofProfile({ d, H, pitch = 50, ov = 0.5 }) {
  const tanP = Math.tan((pitch * Math.PI) / 180);
  const half = d / 2, S = half + ov, s0 = half * 0.72;
  const rise = half * tanP;
  const yAt = (s) => {
    if (s <= s0) return H + rise - s * tanP;
    const t = (s - s0) / (S - s0);
    return H + rise - s0 * tanP - (S - s0) * tanP * (t - 0.24 * t * t);
  };
  const sAt = (y) => {
    let a = 0, b = S;
    for (let i = 0; i < 24; i++) { const mid = (a + b) / 2; if (yAt(mid) > y) a = mid; else b = mid; }
    return (a + b) / 2;
  };
  return { tanP, half, S, s0, rise, yAt, sAt, H };
}

/**
 * A gable roof like gableRoof(), for houses in a row: the ridge runs along local x from x0 to
 * x1 at z = 0, each end as far past its wall as the caller wants (next to nothing at a party
 * wall), and the eaves overhang `ov` may differ per side ([+z side, -z side]).
 * Returns the profile of the +z side, with both in `sides`.
 */
export function pitchedRoof(world, { x0, x1, d, H, pitch = 50, ov = 0.5, sag = 0.12, mat = 'shakes', tint = TINT.shake, uvOffset = [0, 0] }) {
  const { geo } = world;
  const sides = (Array.isArray(ov) ? ov : [ov, ov]).map((o) => roofProfile({ d, H, pitch, ov: o }));
  const L = x1 - x0, xm = (x0 + x1) / 2;
  const sagAt = (u) => sag * Math.sin(Math.PI * u);
  // The plain way: a roof of a few dozen faces still sags and still has its bell-cast.
  const nu = geo.lean ? Math.max(2, Math.round(L / 2.2)) : Math.max(2, Math.round(L / 0.8)), nv = geo.lean ? 4 : 9;
  for (const side of [1, -1]) {
    const pr = sides[side > 0 ? 0 : 1];
    const { S, s0, tanP, rise } = pr;
    const slopeLen = Math.hypot(S, rise + (S - pr.half) * tanP * 0.76);
    const pt = (u, v, drop = 0) => {
      const s = (1 - v) * S;
      return [xm + (u - 0.5) * L * side, pr.yAt(s) - sagAt(u) * (0.35 + 0.65 * v) - drop, s * side];
    };
    geo.grid(nu, nv, (u, v) => pt(u, v), {
      mat, color: tint, wobble: 0.03, uvFn: (u, v) => [u * L + uvOffset[0], v * slopeLen + uvOffset[1]], ao: 1,
    });
    // The whole underside, as in gableRoof: eaves and verges are both seen from below.
    geo.grid(nu, geo.lean ? 2 : 6, (u, v) => pt(1 - u, v, 0.07), { mat: 'planks', color: TINT.timberDark, wobble: 0.03, ao: 0.55 });
    geo.beam(pt(0, 0, 0.06), pt(1, 0, 0.06), 0.05, 0.16, { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: Y, segs: nu });
    for (const u of [0, 1]) {
      const a = pt(u, 0, 0.05), b = pt(u, 1 - s0 / S, 0.05), c = pt(u, 1, 0.03);
      geo.beam(a, b, 0.06, 0.2, { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: Y });
      geo.beam(b, c, 0.06, 0.2, { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: Y });
    }
  }
  const ridge = [];
  for (let i = 0; i <= nu; i++) { const u = i / nu; ridge.push([xm + (u - 0.5) * L, H + sides[0].rise - sagAt(u) + 0.03, 0]); }
  geo.sweep([[-0.11, -0.04], [0.11, -0.04], [0.04, 0.07], [-0.04, 0.07]], ridge, { ...SWEPT, mat: 'timber', color: 0x5b4d42, up: Y, caps: true, smooth: 40 });
  return { ...sides[0], sides };
}

/**
 * A party wall carried up above the roofs and capped with stone, as towns built them against
 * fire. Drawn in the roof's frame (ridge along x at z = 0) across the roof at `x`: it follows
 * both slopes of the profile `pr`, standing `above` them, from just outside one eaves wall to
 * just outside the other. A roof that ends at such a wall needs no verge of its own, and the
 * neighbour's roof dies into it.
 */
export function firewall(world, pr, { x, thick = 0.3, above = 0.3, mat = 'brick', tint = 0xffffff }) {
  const { geo } = world;
  const sides = pr.sides || [pr, pr];
  const top = [];
  for (const side of [1, -1]) {
    const q = sides[side > 0 ? 0 : 1], S = q.half + 0.14;
    const ss = [S, (S + q.s0) / 2, q.s0, q.s0 * 0.5, 0];
    for (const s of side > 0 ? ss : ss.slice(0, -1).reverse()) top.push([s * side, q.yAt(s) + above]);
  }
  const foot = pr.H - 0.3;
  geo.push(frameMatrix([x + thick / 2, 0, 0], Z, Y, NX));
  // In this frame the polygon's x is the roof's z: along the eaves wall's foot, then back over the top.
  geo.extrude([[top[top.length - 1][0], foot], [top[0][0], foot], ...top], thick, { mat, color: tint, back: true, ao: 0.9 });
  geo.pop();
  const hw = thick / 2;
  geo.sweep([[-hw - 0.045, 0], [hw + 0.045, 0], [hw + 0.02, 0.075], [-hw - 0.02, 0.075]], top.map(([z, y]) => [x, y, z]), {
    mat: 'flagstone', color: 0xe2d8c8, up: Y, caps: true, wobble: 0.02,
  });
}

/**
 * A gabled dormer standing on a roof slope. Drawn in the roof's frame (ridge along x at
 * z = 0); `pr` is that roof's profile, `side` +1 for the +z slope and -1 for the other.
 * `back` is how far behind the wall below its front stands, `sink` lowers it where the
 * roof sags. `mat` is what its plastered front and cheeks are of. o.window goes to windowOn().
 */
export function dormer(world, pr, { x, side = 1, w = 1.3, h = 1.05, back = 0.25, pitch = 48, sink = 0, tint = TINT.cream, mat = 'stucco', roofMat = 'shakes', roofTint = TINT.shake, window = {} }) {
  const { geo } = world;
  const a = w / 2, sf = pr.half - back;
  const tanD = Math.tan((pitch * Math.PI) / 180), rise = a * tanD;
  const ovS = 0.14, ovF = 0.22, foot = 0.14;
  const yb = pr.yAt(sf), yt = yb + h, ye = yt - ovS * tanD, yr = yt + rise;
  // Where the cheeks' tops, the eaves and the ridge run into the main roof.
  const sT = pr.sAt(yt), sE = pr.sAt(ye), sR = Math.max(0.05, pr.sAt(yr));
  const zf = sf * side;
  const f = side > 0
    ? { origin: [x - a, yb - foot - sink, zf], right: X, normal: Z, w }
    : { origin: [x + a, yb - foot - sink, zf], right: NX, normal: NZ, w };
  wallRect(world, f, 0, 0, w, h + foot, { tint, mat });
  wallGable(world, f, 0, h + foot, w, rise, { tint, mat });
  // A finger's width proud, so the back of the window frame is not in the wall's own plane.
  const fw = { ...f, origin: [f.origin[0], f.origin[1], f.origin[2] + side * 0.02] };
  // No streaks below this sill: under a dormer's front there is roof, not wall.
  windowOn(world, fw, [a, foot + 0.16], { w: w - 0.46, h: h - 0.36, stain: false, ...window });
  for (const sx of [1, -1]) {
    const flip = sx * side < 0;
    const xc = x + sx * a;
    geo.tri([xc, yb - foot - sink, zf], [xc, yt - sink, side * (sT - 0.04)], [xc, yt - sink, zf], { mat, color: tint, flip, ao: 0.85 });
    const xe = x + sx * (a + ovS);
    const A = [xe, ye - sink, side * (sf + ovF)], B = [x, yr - sink, side * (sf + ovF)];
    const C = [x, yr - sink, side * (sR - 0.08)], D = [xe, ye - sink, side * (sE - 0.08)];
    const plane = (drop) => (u, v) => {
      const p = [0, 1, 2].map((i) => A[i] + (D[i] - A[i]) * u), q = [0, 1, 2].map((i) => B[i] + (C[i] - B[i]) * u);
      return [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v - drop, p[2] + (q[2] - p[2]) * v];
    };
    const lu = Math.abs(D[2] - A[2]), lv = Math.hypot(a + ovS, yr - ye);
    geo.grid(2, 2, plane(0), { mat: roofMat, color: roofTint, flip, wobble: 0.01, smooth: false, uvFn: (u, v) => [u * lu, v * lv] });
    geo.grid(1, 1, plane(0.05), { mat: 'planks', color: TINT.timberDark, flip: !flip, wobble: 0.01, smooth: false, ao: 0.55 });
    geo.beam([A[0], A[1] - 0.04, A[2]], [B[0], B[1] - 0.04, B[2]], 0.05, 0.14, { ...SWEPT, mat: 'timber', color: TINT.timberDark, up: Y, segs: 1 });
  }
}

const GILT = 0xe6b548;

// What hangs from a sign's bracket. Each draws in a frame whose x runs along the sign (away from
// the wall), y up and z through its thickness, centred on the origin and about half a metre tall.
const EMBLEMS = {
  // The cobbler's boot.
  boot(geo) {
    geo.pushTRS([0.02, 0, -0.03]);
    geo.extrude([[-0.15, -0.31], [0, -0.31], [0, -0.28], [0.27, -0.28], [0.32, -0.25], [0.32, -0.19], [0.27, -0.12], [0.15, -0.08], [0.04, -0.02], [0.03, 0.22], [-0.17, 0.22], [-0.18, -0.1]],
      0.06, { mat: 'paint', color: 0x6a3320, back: true });
    geo.pop();
    geo.box(-0.05, 0.26, 0, 0.26, 0.09, 0.075, { mat: 'paint', color: GILT });
  },
  // The locksmith's key, bow uppermost.
  key(geo) {
    const g = { mat: 'paint', color: GILT };
    const bow = [];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; bow.push([Math.cos(a) * 0.1, 0.2 + Math.sin(a) * 0.1, 0]); }
    geo.tube(bow, 0.024, { ...g, sides: 6, closed: true, caps: false });
    geo.tube([[0, 0.1, 0], [0, -0.3, 0]], 0.022, { ...g, sides: 6 });
    geo.box(0, 0.06, 0, 0.08, 0.035, 0.06, g);
    geo.box(0.07, -0.19, 0, 0.11, 0.04, 0.035, g);
    geo.box(0.085, -0.27, 0, 0.14, 0.05, 0.035, g);
  },
  // The tailor's shears, points up.
  shears(geo) {
    const g = { mat: 'paint', color: GILT };
    for (const s of [-1, 1]) {
      geo.pushTRS([0, 0, s * 0.01], [0, 0, s * 0.17]);
      geo.pushTRS([0, 0, -0.009]);
      geo.extrude(s > 0 ? [[-0.04, -0.02], [0.03, -0.02], [0.004, 0.36]] : [[-0.03, -0.02], [0.04, -0.02], [-0.004, 0.36]], 0.018, { ...g, back: true });
      geo.pop();
      geo.tube([[0, 0, 0], [-s * 0.035, -0.11, 0]], 0.016, { ...g, sides: 5 });
      const bow = [];
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; bow.push([-s * 0.045 + Math.cos(a) * 0.055, -0.18 + Math.sin(a) * 0.07, 0]); }
      geo.tube(bow, 0.015, { ...g, sides: 5, closed: true, caps: false });
      geo.pop();
    }
    geo.blob([0, 0, 0], 0.024, { mat: 'iron', color: TINT.iron, detail: 0, lump: 0 });
  },
  // The coppersmith's kettle: round, so it reads from the front of the house as well as from along the street.
  kettle(geo) {
    const c = { mat: 'iron', color: 0xc8733c };
    geo.lathe([[0.0, -0.22], [0.13, -0.22], [0.2, -0.14], [0.21, -0.04], [0.16, 0.06], [0.07, 0.1], [0.05, 0.115], [0.0, 0.12]], { segs: 14, crease: 80, ...c });
    geo.blob([0, 0.14, 0], 0.03, { ...c, detail: 1, lump: 0 });
    geo.tube([[0.17, -0.1, 0], [0.27, -0.03, 0], [0.32, 0.07, 0]], 0.03, { ...c, sides: 6, scale: (t) => 1 - 0.4 * t });
    const handle = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; handle.push([Math.cos(a) * 0.15, 0.05 + Math.sin(a) * 0.19, 0]); }
    geo.tube(handle, 0.014, { mat: 'iron', color: TINT.iron, sides: 5 });
  },
  // What follows hangs in the city; Honeywick's shops draw their signs from the four above (see FIRST_SIGNS).
  // The baker's pretzel: one rope of dough, knotted.
  pretzel(geo) {
    const path = [];
    for (let i = 0; i <= 22; i++) {
      const t = (i / 22) * Math.PI * 2, r = 0.2 + 0.07 * Math.cos(2 * t);
      path.push([Math.sin(t) * r * (1 - 0.55 * Math.max(0, -Math.cos(t))), -0.06 + Math.cos(t) * 0.2 + 0.05 * Math.sin(2 * t), 0.02 * Math.sin(3 * t)]);
    }
    geo.tube(path, 0.036, { mat: 'paint', color: 0xb9762f, sides: 6, closed: true, caps: false });
  },
  // The fishmonger's fish, head towards the wall.
  fish(geo) {
    const g = { mat: 'paint', color: 0x8fa9b4 };
    geo.blob([-0.03, -0.02, 0], 0.17, { ...g, detail: 1, lump: 0, scale: [1.5, 0.72, 0.3] });
    geo.pushTRS([0, 0, -0.012]);
    geo.extrude([[0.2, -0.02], [0.34, -0.15], [0.31, -0.02], [0.34, 0.11]], 0.024, { ...g, color: 0x6f8b98, back: true });
    geo.extrude([[-0.08, 0.08], [0.06, 0.09], [-0.02, 0.17]], 0.024, { ...g, color: 0x6f8b98, back: true });
    geo.pop();
    for (const s of [-1, 1]) geo.blob([-0.17, 0.01, s * 0.045], 0.018, { mat: 'paint', color: 0x14110e, detail: 0, lump: 0 });
  },
  // The chandler's candle on its pricket, the flame gilded.
  candle(geo) {
    geo.cylinder(0, -0.2, 0, 0.055, 0.05, 0.36, { mat: 'paint', color: 0xf1e6cf, segs: 8 });
    geo.lathe([[0.0, -0.3], [0.16, -0.3], [0.17, -0.27], [0.06, -0.21], [0.05, -0.2]], { segs: 10, crease: 60, mat: 'paint', color: GILT });
    geo.blob([0, 0.24, 0], 0.05, { mat: 'paint', color: GILT, detail: 1, lump: 0, scale: [0.8, 1.7, 0.8] });
  },
  // The bookbinder's book, half open.
  book(geo) {
    for (const s of [-1, 1]) {
      geo.pushTRS([0, -0.02, 0], [0, s * 0.42, 0]);
      geo.box(s * 0.13, 0, 0, 0.26, 0.36, 0.035, { mat: 'paint', color: 0x7a3024 });
      geo.box(s * 0.125, 0, s > 0 ? -0.022 : 0.022, 0.22, 0.32, 0.03, { mat: 'paint', color: 0xf3ead6 });
      geo.pop();
    }
    geo.box(0, -0.02, 0.03, 0.03, 0.37, 0.05, { mat: 'paint', color: GILT });
  },
  // The founder's bell.
  bell(geo) {
    geo.lathe([[0.22, -0.26], [0.2, -0.2], [0.14, -0.05], [0.11, 0.1], [0.07, 0.17], [0.0, 0.19]], { segs: 12, crease: 80, mat: 'iron', color: 0xc9953f });
    geo.blob([0, -0.26, 0], 0.04, { mat: 'iron', color: TINT.iron, detail: 1, lump: 0 });
    geo.tube([[0, 0.18, 0], [0, 0.27, 0]], 0.018, { mat: 'iron', color: 0xc9953f, sides: 5 });
  },
  // The boatwright's anchor.
  anchor(geo) {
    const g = { mat: 'paint', color: 0x2b3238 };
    geo.tube([[0, 0.24, 0], [0, -0.26, 0]], 0.022, { ...g, sides: 6 });
    geo.tube([[-0.11, 0.15, 0], [0.11, 0.15, 0]], 0.018, { ...g, sides: 5 });
    const arms = [];
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.12 + 0.76 * (i / 10)); arms.push([Math.cos(a) * 0.2, -0.08 + Math.sin(a) * 0.2, 0]); }
    geo.tube(arms, 0.022, { ...g, sides: 6 });
    const ring = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ring.push([Math.cos(a) * 0.045, 0.29 + Math.sin(a) * 0.045, 0]); }
    geo.tube(ring, 0.012, { ...g, sides: 4, closed: true, caps: false });
  },
};

/** The emblems a shop may hang out: see signBracket(). */
export const SIGNS = Object.keys(EMBLEMS);
/** The four Honeywick knows. A house that is left to choose its own sign chooses among these, as it did before there were more. */
export const FIRST_SIGNS = SIGNS.slice(0, 4);

/**
 * An iron bracket standing out from a wall with the shop's sign hanging from it: a cut and
 * painted emblem in an iron hoop (`emblem`, one of SIGNS), or a plain board. at: [x along the
 * wall, y of the bar]; `turn` (radians) swings the emblem round on its chains.
 */
export function signBracket(world, f, at, { out = 0.95, board = 0x6a4a34, w = 0.6, h = 0.46, emblem = null, turn = 0 } = {}) {
  if (emblem && !EMBLEMS[emblem]) throw new Error(`arch.js: no sign "${emblem}"; there are ${SIGNS.join(', ')}`);
  const { geo } = world;
  geo.push(frameMatrix(framePoint(f, at[0], at[1]), f.right, Y, f.normal));
  const io = { mat: 'iron', color: TINT.iron }, bar = { ...SWEPT, ...io };
  geo.samePiece(() => {
    geo.tube([[0, 0, 0], [0, 0, out]], 0.016, { ...bar, sides: 6 });
    geo.tube([[0, -0.45, 0], [0, -0.3, out * 0.3], [0, -0.03, out * 0.6]], 0.012, { ...bar, sides: 5 });
    const scroll = [];
    for (let i = 0; i <= 8; i++) { const th = (i / 8) * Math.PI * 1.5; scroll.push([0, 0.07 - Math.cos(th) * 0.07, out + Math.sin(th) * 0.07]); }
    geo.tube(scroll, 0.01, { ...bar, sides: 5 });
    geo.box(0, -0.2, 0.01, 0.06, 0.62, 0.02, io);
    if (!emblem) {
      for (const z of [out * 0.62 - w * 0.36, out * 0.62 + w * 0.36]) geo.tube([[0, 0, z], [0, -0.12, z]], 0.007, { ...bar, sides: 4 });
      geo.box(0, -0.12 - h / 2, out * 0.62, 0.035, h, w, { mat: 'paint', color: board });
      return;
    }
    const R = 0.36, zc = out * 0.6, yc = -0.1 - R;
    for (const dz of [-0.14, 0.14]) geo.tube([[0, 0, zc + dz], [0, yc + Math.sqrt(R * R - dz * dz), zc + dz]], 0.007, { ...bar, sides: 4 });
    // Turned so that the emblem's own x runs out along the bar; `turn` swings it round a little,
    // as the wind leaves a sign, so that it also shows from the front of the house.
    geo.pushTRS([0, yc, zc], [0, turn - Math.PI / 2, 0]);
    const hoop = [];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; hoop.push([Math.cos(a) * R, Math.sin(a) * R, 0]); }
    geo.tube(hoop, 0.013, { ...bar, sides: 5, closed: true, caps: false });
    geo.pop();
  });
  if (emblem) {
    geo.pushTRS([0, -0.1 - 0.36, out * 0.6], [0, turn - Math.PI / 2, 0]);
    geo.samePiece(() => EMBLEMS[emblem](geo));
    geo.pop();
  }
  geo.pop();
}

/** A small gabled hood over a door, on two struts. at: [x of the door's centre, y of the hood's eaves]. */
export function porchHood(world, f, at, { w = 1.8, out = 0.95, pitch = 42, tint = TINT.timber, roofMat = 'shakes', roofTint = TINT.shake } = {}) {
  const { geo } = world;
  geo.push(frameMatrix(framePoint(f, at[0], 0), f.right, Y, f.normal));
  const y = at[1], hw = w / 2, rise = hw * Math.tan((pitch * Math.PI) / 180);
  const to = { ...SWEPT, mat: 'timber', color: tint };
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.07);
    geo.beam([x, y - 0.8, 0.03], [x, y - 0.03, out - 0.1], 0.09, 0.1, { ...to, up: Y, segs: 1 });
    geo.beam([x, y, -0.02], [x, y, out], 0.1, 0.12, { ...to, up: Y, segs: 1 });
  }
  geo.beam([-hw, y, out - 0.06], [hw, y, out - 0.06], 0.1, 0.12, { ...to, up: Y, segs: 1 });
  geo.beam([0, y + 0.06, out - 0.06], [0, y + rise - 0.08, out - 0.06], 0.09, 0.08, { ...to, up: Z, segs: 1 });
  geo.pushTRS([0, 0, out / 2 - 0.03], [0, Math.PI / 2, 0]);
  gableRoof(world, { L: out + 0.36, d: w, H: y + 0.06, pitch, ov: 0.18, sag: 0.02, mat: roofMat, tint: roofTint });
  geo.pop();
  geo.pop();
}

/**
 * Draws something that has stood for centuries: above `from` metres whatever draw() builds is a
 * little out of true. A timber frame moves with the years: the upper floors hang forward over the
 * street (`out`, metres per metre of height) or rack sideways (`side`), and the floors sag between
 * the party walls (`sag`, metres in the middle of a front `w` wide). Below `from` everything stays
 * as built, so doors, steps and the lanterns that hang by them need not follow.
 *
 * @param {{x:number, z:number, rot?:number}} frame as given to world.site: local +z is the front
 * @param {{w:number, from?:number, out?:number, side?:number, sag?:number}} o
 * @param {() => any} draw @returns whatever draw() returns
 */
export function settled(world, { x, z, rot = 0, y = null }, { w, from = 2.55, out = 0, side = 0, sag = 0 }, draw) {
  if (!out && !side && !sag) return draw();
  const y0 = y ?? world.heightAt(x, z), c = Math.cos(rot), s = Math.sin(rot);
  const bend = (px, py, pz) => {
    const t = py - y0 - from;
    if (t <= 0) return [px, py, pz];
    const dx = px - x, dz = pz - z;
    const lx = dx * c - dz * s + side * t, lz = dx * s + dz * c + out * t;
    const u = Math.min(1, Math.max(0, (dx * c - dz * s) / w + 0.5));
    return [x + lx * c + lz * s, py - sag * Math.sin(Math.PI * u) * Math.min(1, t / 0.8), z - lx * s + lz * c];
  };
  const glows = world.glows.length, smoke = world.emitters.length;
  const result = world.geo.warp(bend, draw);
  // What the builders noted down by position follows: the light of an upper window, the smoke of a chimney.
  for (const g of world.glows.slice(glows)) g.pos = bend(...g.pos);
  for (const e of world.emitters.slice(smoke)) if (e.pos) e.pos = bend(...e.pos);
  return result;
}
